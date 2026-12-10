from decimal import Decimal, InvalidOperation

from django import template

register = template.Library()

NBSP = " "


@register.filter
def money(value):
    """1500.5 -> «1 500,50 ₸», 5001.00 -> «5 001 ₸» (разделитель — неразрывный пробел)."""
    try:
        amount = Decimal(value).quantize(Decimal("0.01"))
    except (InvalidOperation, TypeError, ValueError):
        return ""
    whole, _, cents = f"{abs(amount):.2f}".partition(".")
    groups = []
    while whole:
        groups.insert(0, whole[-3:])
        whole = whole[:-3]
    text = NBSP.join(groups)
    if cents != "00":
        text += "," + cents
    sign = "−" if amount < 0 else ""
    return f"{sign}{text}{NBSP}₸"


@register.filter
def hue(value):
    """Стабильный оттенок для заглушки товара без фото."""
    try:
        return (int(value) * 47 + 18) % 360
    except (TypeError, ValueError):
        return 18


@register.filter
def initials(value):
    words = str(value).split()
    return "".join(word[0] for word in words[:2]).upper() or "•"


@register.simple_tag(takes_context=True)
def query_with(context, **kwargs):
    """Текущая строка запроса с заменой отдельных параметров (для фильтров и пагинации)."""
    params = context["request"].GET.copy()
    for key, value in kwargs.items():
        if value in (None, ""):
            params.pop(key, None)
        else:
            params[key] = value
    if "page" not in kwargs:
        params.pop("page", None)
    encoded = params.urlencode()
    return f"?{encoded}" if encoded else "?"
