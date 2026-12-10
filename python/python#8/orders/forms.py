from django import forms
from django.forms import BaseFormSet, formset_factory

from main.models import Product
from .models import Order


class OrderCreateForm(forms.ModelForm):
    class Meta:
        model = Order
        fields = (
            "first_name", "last_name", "email", "phone", "city", "address",
            "postal_code", "comment",
        )
        widgets = {
            "phone": forms.TextInput(attrs={"type": "tel", "autocomplete": "tel"}),
            "comment": forms.Textarea(attrs={"rows": 3}),
        }
        help_texts = {"postal_code": "Необязательно", "comment": "Необязательно"}


class ProductChoiceField(forms.ModelChoiceField):
    def label_from_instance(self, product):
        return f"{product.name} — {product.price} ₸"


class OrderItemForm(forms.Form):
    product = ProductChoiceField(
        label="Товар", queryset=Product.objects.none(), empty_label="Выберите товар",
        error_messages={
            "required": "Выберите товар.",
            "invalid_choice": "Этот товар больше недоступен. Выберите другой.",
        },
    )
    quantity = forms.IntegerField(
        label="Количество", min_value=1, max_value=999, initial=1,
        error_messages={
            "required": "Укажите количество.",
            "invalid": "Введите целое число.",
            "min_value": "Количество должно быть не меньше 1.",
            "max_value": "За один раз можно заказать не больше 999 единиц товара.",
        },
    )

    def has_changed(self):
        # Строка считается заполненной, только если выбран товар: так строки,
        # заранее заполненные из корзины, не теряются, а пустые — пропускаются.
        if self.is_bound:
            return bool(self.data.get(self.add_prefix("product")))
        return super().has_changed()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["product"].queryset = Product.objects.filter(
            available=True, price__gte=0
        )


class BaseOrderItemFormSet(BaseFormSet):
    default_error_messages = {
        "too_few_forms": "Добавьте хотя бы один товар.",
        "too_many_forms": "В заказе может быть не больше трёх разных товаров.",
        "missing_management_form": "Форма устарела. Обновите страницу и повторите заказ.",
    }

    def initial_form_count(self):
        # Значения из корзины — подсказка, а не «существующие» строки,
        # поэтому любую из них покупатель может очистить.
        if self.is_bound:
            return super().initial_form_count()
        return 0

    def clean(self):
        if any(self.errors):
            return
        product_ids = set()
        for form in self.forms:
            product = form.cleaned_data.get("product")
            if product is None:
                continue
            if product.pk in product_ids:
                raise forms.ValidationError(
                    "Выберите каждый товар один раз, а количество укажите рядом."
                )
            product_ids.add(product.pk)


OrderItemFormSet = formset_factory(
    OrderItemForm, formset=BaseOrderItemFormSet, extra=2,
    min_num=1, validate_min=True, max_num=3, validate_max=True,
)
