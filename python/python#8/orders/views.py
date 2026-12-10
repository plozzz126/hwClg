from django.db import transaction
from django.shortcuts import redirect, render
from django.views.decorators.http import require_GET, require_http_methods

from main.cart import Cart
from main.models import Product
from .forms import OrderCreateForm, OrderItemFormSet
from .models import Order, OrderItem


@require_http_methods(["GET", "POST"])
def create_order(request):
    data = request.POST if request.method == "POST" else None
    cart = Cart(request)
    max_items = OrderItemFormSet.max_num
    initial = [
        {"product": item["product"].pk, "quantity": item["quantity"]}
        for item in cart.items[:max_items]
    ]
    form = OrderCreateForm(data)
    item_formset = OrderItemFormSet(data, prefix="items", initial=initial or None)

    if request.method == "POST":
        form_valid = form.is_valid()
        items_valid = item_formset.is_valid()
        if form_valid and items_valid:
            selected_forms = [
                item_form for item_form in item_formset
                if item_form.cleaned_data.get("product") is not None
            ]
            with transaction.atomic():
                products = {
                    product.pk: product
                    for product in Product.objects.select_for_update().filter(
                        pk__in=[f.cleaned_data["product"].pk for f in selected_forms],
                        available=True, price__gte=0,
                    )
                }
                for item_form in selected_forms:
                    if item_form.cleaned_data["product"].pk not in products:
                        item_form.add_error("product", "Этот товар больше недоступен.")

                if all(not item_form.errors for item_form in selected_forms):
                    order = form.save()
                    OrderItem.objects.bulk_create([
                        OrderItem(
                            order=order,
                            product=products[item_form.cleaned_data["product"].pk],
                            price=products[item_form.cleaned_data["product"].pk].price,
                            quantity=item_form.cleaned_data["quantity"],
                        )
                        for item_form in selected_forms
                    ])
                    request.session["last_order_id"] = order.pk
                    cart.clear()
                    return redirect("orders:order_created")

    prices = {
        str(product.pk): str(product.price)
        for product in item_formset.forms[0].fields["product"].queryset
    } if item_formset.forms else {}
    return render(request, "orders/create_order.html", {
        "form": form, "item_formset": item_formset, "prices": prices,
        "cart_overflow": len(cart.items) > max_items, "max_items": max_items,
    })


@require_GET
def order_created(request):
    order = Order.objects.prefetch_related("items__product").filter(
        pk=request.session.get("last_order_id")
    ).first()
    if order is None:
        return redirect("orders:create_order")
    return render(request, "orders/order_created.html", {"order": order})
