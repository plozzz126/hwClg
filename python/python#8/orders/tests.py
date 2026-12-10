from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import DatabaseError, IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.test import Client, TestCase
from django.urls import reverse

from main.models import Category, Product
from .models import Order, OrderItem


class OrderCheckoutTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        category = Category.objects.create(name="Техника", slug="tech")
        cls.product = Product.objects.create(
            category=category, name="Клавиатура", slug="keyboard", price="1500.50"
        )
        cls.second_product = Product.objects.create(
            category=category, name="Мышь", slug="mouse", price="2000.00"
        )
        cls.unavailable = Product.objects.create(
            category=category, name="Недоступный товар", slug="hidden",
            price="500.00", available=False,
        )

    def checkout_data(self):
        return {
            "first_name": "Алия", "last_name": "Тестовая",
            "email": "aliya@example.com", "phone": "+7 700 123 45 67",
            "city": "Алматы", "address": "Абая, 10", "postal_code": "050000",
            "comment": "Позвонить перед доставкой",
            "items-TOTAL_FORMS": "3", "items-INITIAL_FORMS": "0",
            "items-0-product": str(self.product.pk), "items-0-quantity": "2",
            "items-1-product": str(self.second_product.pk), "items-1-quantity": "1",
            "items-2-product": "", "items-2-quantity": "1",
        }

    def submit_order(self, data=None):
        return self.client.post(
            reverse("orders:create_order"),
            self.checkout_data() if data is None else data,
        )

    def test_form_and_navigation_are_available(self):
        response = self.client.get(reverse("orders:create_order"))
        self.assertEqual(response.status_code, 200)
        self.assertTemplateUsed(response, "orders/create_order.html")
        self.assertContains(response, "csrfmiddlewaretoken")
        self.assertContains(response, "Клавиатура — 1500.50 ₸")
        self.assertNotContains(response, self.unavailable.name)
        self.assertContains(self.client.get(reverse("main")), reverse("orders:create_order"))

    def test_checkout_saves_items_and_server_prices_then_redirects(self):
        data = self.checkout_data()
        data.update({"price": "0.01", "items-0-price": "0.01", "status": "completed"})
        response = self.submit_order(data)
        self.assertRedirects(response, reverse("orders:order_created"))
        order = Order.objects.get()
        self.assertEqual(order.status, Order.Status.NEW)
        self.assertEqual(order.items.count(), 2)
        self.assertEqual(order.items.get(product=self.product).price, Decimal("1500.50"))
        self.assertEqual(order.get_total_cost(), Decimal("5001.00"))
        self.assertEqual(order.email, "aliya@example.com")

        Product.objects.filter(pk=self.product.pk).update(price="9000.00")
        order.refresh_from_db()
        self.assertEqual(order.get_total_cost(), Decimal("5001.00"))
        confirmation = self.client.get(reverse("orders:order_created"))
        self.assertContains(confirmation, "5\u00a0001\u00a0₸")
        self.assertContains(confirmation, f"Заказ №{order.pk} оформлен")
        self.client.get(reverse("orders:order_created"))
        self.assertEqual(Order.objects.count(), 1)

    def test_single_product_and_blank_optional_rows(self):
        data = self.checkout_data()
        data["items-1-product"] = ""
        data["postal_code"] = ""
        data["comment"] = ""
        self.assertRedirects(self.submit_order(data), reverse("orders:order_created"))
        self.assertEqual(Order.objects.get().items.count(), 1)

    def test_invalid_orders_do_not_create_database_records(self):
        invalid_inputs = (
            {"email": "invalid"},
            {"first_name": ""},
            {"items-0-quantity": "0"},
            {"items-0-quantity": "-1"},
            {"items-0-quantity": "1.5"},
            {"items-0-quantity": "1000"},
            {"items-0-product": str(self.unavailable.pk)},
            {"items-0-product": "999999"},
            {"items-1-product": str(self.product.pk)},
            {"items-0-product": "", "items-1-product": ""},
            {"items-TOTAL_FORMS": "0"},
            {"items-TOTAL_FORMS": "4"},
        )
        for changes in invalid_inputs:
            with self.subTest(changes=changes):
                data = self.checkout_data()
                data.update(changes)
                response = self.submit_order(data)
                self.assertEqual(response.status_code, 200)
                self.assertTrue(
                    response.context["form"].errors
                    or response.context["item_formset"].errors
                    or response.context["item_formset"].non_form_errors()
                )
                self.assertFalse(Order.objects.exists())
                self.assertFalse(OrderItem.objects.exists())

    def test_missing_formset_management_data_is_rejected(self):
        data = self.checkout_data()
        del data["items-TOTAL_FORMS"]
        response = self.submit_order(data)
        self.assertContains(response, "Форма устарела")
        self.assertFalse(Order.objects.exists())

    def test_confirmation_requires_the_order_session(self):
        self.submit_order()
        other_customer = Client()
        self.assertRedirects(
            other_customer.get(reverse("orders:order_created")),
            reverse("orders:create_order"),
        )

    def test_post_requires_csrf_token(self):
        response = Client(enforce_csrf_checks=True).post(
            reverse("orders:create_order"), self.checkout_data()
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(Order.objects.exists())

    def test_failed_item_save_rolls_back_the_order(self):
        with patch("orders.views.OrderItem.objects.bulk_create", side_effect=DatabaseError):
            with self.assertRaises(DatabaseError):
                self.submit_order()
        self.assertFalse(Order.objects.exists())
        self.assertFalse(OrderItem.objects.exists())

    def test_product_in_an_order_cannot_be_deleted(self):
        self.submit_order()
        with self.assertRaises(ProtectedError):
            self.product.delete()

    def test_database_rejects_zero_quantity_and_negative_price(self):
        self.submit_order()
        item = OrderItem.objects.first()
        for changes in ({"quantity": 0}, {"price": Decimal("-1.00")}):
            with self.subTest(changes=changes):
                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        OrderItem.objects.filter(pk=item.pk).update(**changes)

    def test_admin_order_pages_render(self):
        self.submit_order()
        admin = get_user_model().objects.create_superuser(
            username="admin", email="admin@example.com", password="test-password"
        )
        self.client.force_login(admin)
        urls = (
            reverse("admin:orders_order_changelist"),
            reverse("admin:orders_order_add"),
            reverse("admin:orders_order_change", args=[Order.objects.get().pk]),
        )
        for url in urls:
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 200)
