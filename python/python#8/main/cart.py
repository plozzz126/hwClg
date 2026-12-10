from decimal import Decimal

from .models import Product

CART_SESSION_KEY = "cart"
MAX_QUANTITY = 999

class Cart:
    """Корзина, которая хранится в сессии в виде {"<id товара>": количество}."""

    def __init__(self, request):
        self.session = request.session
        raw = self.session.get(CART_SESSION_KEY)
        self.cart = {}
        if isinstance(raw, dict):
            for key, value in raw.items():
                if str(key).isdigit() and isinstance(value, int) and value > 0:
                    self.cart[str(key)] = min(value, MAX_QUANTITY)
        self._items = None

    def add(self, product, quantity=1, override=False):
        key = str(product.pk)
        current = 0 if override else self.cart.get(key, 0)
        new_quantity = max(0, min(current + quantity, MAX_QUANTITY))
        if new_quantity:
            self.cart[key] = new_quantity
        else:
            self.cart.pop(key, None)
        self.save()

    def remove(self, product):
        if self.cart.pop(str(product.pk), None) is not None:
            self.save()

    def clear(self):
        self.cart = {}
        self.save()

    def save(self):
        self.session[CART_SESSION_KEY] = self.cart
        self.session.modified = True
        self._items = None

    def quantity_of(self, product):
        return self.cart.get(str(product.pk), 0)

    @property
    def items(self):
        if self._items is None:
            products = Product.objects.filter(
                pk__in=[int(key) for key in self.cart], available=True
            ).select_related("category")
            by_id = {str(product.pk): product for product in products}
            self._items = [
                {
                    "product": by_id[key],
                    "quantity": quantity,
                    "total_price": by_id[key].price * quantity,
                }
                for key, quantity in self.cart.items()
                if key in by_id
            ]
        return self._items

    def __iter__(self):
        return iter(self.items)

    def __len__(self):
        return sum(item["quantity"] for item in self.items)

    def __bool__(self):
        return bool(self.items)

    @property
    def total_price(self):
        return sum((item["total_price"] for item in self.items), Decimal("0.00"))
