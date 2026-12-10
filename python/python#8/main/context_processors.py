from django.conf import settings

from .cart import Cart


def store(request):
    return {
        "cart": Cart(request),
        "store_name": getattr(settings, "STORE_NAME", "ShopName"),
    }
