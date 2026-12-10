from django.forms import ModelForm, Textarea
from .models import Order

class OrderForm(ModelForm):
    class Meta:
        model = Order
        fields = ['user_name', 'phone_number', 'email', 'delivery_method', 'address', 'comment']
        widgets = {'comment': Textarea(attrs={'rows': 3})}
        help_texts = {'comment': 'Необязательно', 'email': 'Необязательно'}
