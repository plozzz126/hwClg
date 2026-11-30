from django.db import models

class Category(models.Model):
    name = models.CharField('Название', max_length=100)

    def __str__(self):
        return self.name

class Event(models.Model):
    title = models.CharField('название', max_length=200)
    description = models.TextField('Описание')
    place = models.CharField('Место', max_length=255)
    date = models.DateTimeField('Дата и время')
    price = models.DecimalField('цена', max_digits=8, decimal_places=2, default=0)
    category = models.ForeignKey(Category, on_delete=models.CASCADE, verbose_name='Категории')

    def __str__(self):
        return self.title