from django.db import transaction
from django.shortcuts import render, redirect
from django.views.decorators.http import require_http_methods

from main.cart import Cart
from .models import OrderItem
from .forms import OrderForm


@require_http_methods(["GET", "POST"])
def create_order(request):
    cart = Cart(request)
    if not cart:
        return redirect('cart_detail')
    if request.method == "POST":
        form = OrderForm(request.POST)
        if form.is_valid():
            with transaction.atomic():
                order = form.save()
                OrderItem.objects.bulk_create([
                    OrderItem(
                        order=order,
                        product=item["product"],
                        price=item["product"].price,
                        quantity=item["quantity"],
                    )
                    for item in cart
                ])
            cart.clear()

            return redirect('main')
    else:
        form = OrderForm()
    
    context = {
        "form": form,
        "items": cart.items,
        "total_price": cart.total_price,
    }

    return render(request, "order/create_order.html", context)

