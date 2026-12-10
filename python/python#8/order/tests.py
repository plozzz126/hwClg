from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import DatabaseError
from django.test import TestCase
from django.urls import reverse

from main.models import Category, Product
from .models import Order, OrderItem


class CheckoutTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        category = Category.objects.create(name="gadzhety", slug="gadgets")
        cls.keyboard = Product.objects.create(
            category=category, name="Клавиатура", slug="keyboard", price="1500.50"
        )
        cls.mouse = Product.objects.create(
            category=category, name="Мышь", slug="mouse", price="2000.00"
        )

    def fill_cart(self):
        for product in (self.keyboard, self.keyboard, self.mouse):
            self.client.post(reverse("add_cart", args=[product.pk]))

    def customer_data(self, **changes):
        data = {
            "user_name": "Алия",
            "phone_number": "+7 700 123 45 67",
            "address": "Алматы, Абая, 10",
            "delivery_method": "pickup",
            "comment": "Позвонить перед доставкой",
        }
        data.update(changes)
        return data

    def test_checkout_shows_cart_summary_above_customer_form(self):
        self.fill_cart()
        response = self.client.get(reverse("create_order"))
        cart_response = self.client.get(reverse("cart_detail"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, self.keyboard.name)
        self.assertContains(response, self.mouse.name)
        self.assertContains(response, "3001.00")
        self.assertContains(response, "5001.00")
        self.assertContains(response, 'name="comment"')
        self.assertContains(response, 'name="email"')
        self.assertFalse(response.context["form"].fields["email"].required)
        self.assertContains(response, 'name="delivery_method"')
        self.assertEqual(response.context["form"]["delivery_method"].value(), "pickup")
        self.assertNotContains(response, 'name="status"')
        self.assertEqual(response.context["total_price"], Decimal("5001.00"))
        self.assertEqual(response.context["items"], cart_response.context["items"])
        self.assertEqual(response.context["total_price"], cart_response.context["total_price"])
        html = response.content.decode()
        self.assertLess(html.index("Состав заказа"), html.index("<form"))

    def test_two_products_comment_prices_and_cart_clearing(self):
        self.fill_cart()
        response = self.client.post(
            reverse("create_order"),
            self.customer_data(status="completed", price="0.01", email="aliya@example.com"),
        )
        self.assertRedirects(response, reverse("main"))
        order = Order.objects.get()
        self.assertEqual(order.comment, "Позвонить перед доставкой")
        self.assertEqual(order.email, "aliya@example.com")
        self.assertEqual(order.status, Order.Status.NEW)
        self.assertEqual(order.delivery_method, Order.DeliveryMethod.PICKUP)
        items = OrderItem.objects.filter(order=order)
        self.assertEqual(items.count(), 2)
        keyboard_item = items.get(product=self.keyboard)
        self.assertEqual(keyboard_item.quantity, 2)
        self.assertEqual(keyboard_item.price, Decimal("1500.50"))
        self.assertEqual(items.get(product=self.mouse).quantity, 1)
        self.assertEqual(
            sum(item.price * item.quantity for item in items), Decimal("5001.00")
        )
        self.assertFalse(self.client.session.get("cart"))
        self.assertRedirects(self.client.get(reverse("create_order")), reverse("cart_detail"))

    def test_checkout_with_empty_or_omitted_comment(self):
        for include_comment in (True, False):
            with self.subTest(include_comment=include_comment):
                self.fill_cart()
                data = self.customer_data(comment="")
                if include_comment:
                    data["email"] = ""
                data["delivery_method"] = "pickup" if include_comment else "delivery"
                if not include_comment:
                    del data["comment"]
                self.assertRedirects(
                    self.client.post(reverse("create_order"), data), reverse("main")
                )
                order = Order.objects.latest("pk")
                self.assertEqual(order.comment, "")
                self.assertEqual(order.email, "")
                self.assertEqual(order.delivery_method, data["delivery_method"])
                self.assertEqual(OrderItem.objects.filter(order=order).count(), 2)
                self.assertFalse(self.client.session.get("cart"))

    def test_empty_or_unavailable_cart_cannot_be_checked_out(self):
        for cart in ({}, {"999999": 1}, {str(self.keyboard.pk): 0}):
            with self.subTest(cart=cart):
                session = self.client.session
                session["cart"] = cart
                session.save()
                self.assertRedirects(
                    self.client.get(reverse("create_order")), reverse("cart_detail")
                )
                self.assertRedirects(
                    self.client.post(reverse("create_order"), self.customer_data()),
                    reverse("cart_detail"),
                )
        self.fill_cart()
        Product.objects.update(available=False)
        self.assertRedirects(
            self.client.post(reverse("create_order"), self.customer_data()),
            reverse("cart_detail"),
        )
        self.assertFalse(Order.objects.exists())

    def test_invalid_form_preserves_cart_and_summary(self):
        self.fill_cart()
        response = self.client.post(
            reverse("create_order"), self.customer_data(user_name="")
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.context["form"].errors)
        self.assertContains(response, self.mouse.name)
        self.assertEqual(response.context["total_price"], Decimal("5001.00"))
        self.assertTrue(self.client.session["cart"])
        self.assertFalse(Order.objects.exists())

    def test_failed_item_save_rolls_back_order_and_preserves_cart(self):
        self.fill_cart()
        with patch("order.views.OrderItem.objects.bulk_create", side_effect=DatabaseError):
            with self.assertRaises(DatabaseError):
                self.client.post(reverse("create_order"), self.customer_data())
        self.assertFalse(Order.objects.exists())
        self.assertFalse(OrderItem.objects.exists())
        self.assertTrue(self.client.session["cart"])

    def test_pickup_with_email_and_delivery_without_email_in_admin(self):
        customers = [
            self.customer_data(
                user_name="Алия Самовывоз", phone_number="+7 700 111 22 33",
                delivery_method="pickup", email="aliya@example.com",
            ),
            self.customer_data(
                user_name="Данияр Доставка", phone_number="+7 700 444 55 66",
                delivery_method="delivery", email="",
            ),
        ]
        orders = []
        for data in customers:
            with self.subTest(delivery_method=data["delivery_method"]):
                self.fill_cart()
                response = self.client.post(reverse("create_order"), data)
                self.assertRedirects(response, reverse("main"))
                order = Order.objects.latest("pk")
                for field, value in data.items():
                    self.assertEqual(getattr(order, field), value)
                self.assertEqual(order.status, Order.Status.NEW)
                self.assertEqual(OrderItem.objects.filter(order=order).count(), 2)
                self.assertFalse(self.client.session.get("cart"))
                orders.append(order)
        self.assertEqual(Order.objects.count(), 2)

        admin = get_user_model().objects.create_superuser(
            username="checkout-admin", password="test-password", email="admin@example.com"
        )
        self.client.force_login(admin)
        for order, data in zip(orders, customers):
            response = self.client.get(reverse("admin:order_order_change", args=[order.pk]))
            self.assertEqual(response.status_code, 200)
            initial = response.context["adminform"].form.initial
            for field, value in data.items():
                self.assertEqual(initial[field], value)
            self.assertEqual(initial["status"], "new")

        list_url = reverse("admin:order_order_changelist")
        response = self.client.get(list_url)
        self.assertEqual(response.status_code, 200)
        for order in orders:
            self.assertContains(response, order.user_name)
            self.assertContains(response, order.phone_number)
            self.assertContains(response, order.get_delivery_method_display())
            self.assertContains(response, reverse("admin:order_order_change", args=[order.pk]))

        for order in orders:
            for query in (
                {"delivery_method__exact": order.delivery_method},
                {"q": order.user_name},
                {"q": order.phone_number},
            ):
                with self.subTest(query=query):
                    response = self.client.get(list_url, query)
                    self.assertEqual(list(response.context["cl"].queryset), [order])

    def test_admin_displays_comment_filters_and_changes_status(self):
        self.fill_cart()
        self.client.post(reverse("create_order"), self.customer_data())
        order = Order.objects.get()
        admin = get_user_model().objects.create_superuser(
            username="admin", password="test-password", email="admin@example.com"
        )
        self.client.force_login(admin)
        change_url = reverse("admin:order_order_change", args=[order.pk])
        response = self.client.get(change_url)
        self.assertContains(response, order.comment)
        self.assertContains(response, "В обработке")
        self.assertContains(response, "Завершён")
        self.assertRedirects(
            self.client.post(change_url, self.customer_data(status="processing", _save="Save")),
            reverse("admin:order_order_changelist"),
        )
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PROCESSING)
        changelist = self.client.get(reverse("admin:order_order_changelist"))
        self.assertContains(changelist, 'name="form-0-status"')
        processing = self.client.get(
            reverse("admin:order_order_changelist"), {"status__exact": "processing"}
        )
        self.assertEqual(list(processing.context["cl"].queryset), [order])
        new = self.client.get(
            reverse("admin:order_order_changelist"), {"status__exact": "new"}
        )
        self.assertEqual(new.context["cl"].queryset.count(), 0)
