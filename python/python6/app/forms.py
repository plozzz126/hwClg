from django import forms
from .models import Book

class BookForm(forms.ModelForm):
    class Meta:
        model = Book
        fields = ['title', 'author', 'description', 'is_read']
        labels = {
            'title': 'Название',
            'author': 'Автор',
            'description': 'Описание',
            'is_read': 'Прочитана',
        }