from django import forms
from .models import Booking


class BookingForm(forms.ModelForm):
    class Meta:
        model = Booking
        fields = ["comment"]
        labels = {"comment": "Комментарий для тренера"}
        widgets = {"comment": forms.Textarea(attrs={"rows": 3, "placeholder": "Например: Впервые на занятии"})}
