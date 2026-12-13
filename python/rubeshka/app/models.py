from django.contrib.auth.models import User
from django.db import models
from django.utils import timezone


class Training(models.Model):
    DIRECTION_CHOICES = [
        ("yoga", "Йога"),
        ("pilates", "Пилатес"),
        ("crossfit", "Кроссфит"),
        ("stretching", "Стретчинг"),
    ]

    title = models.CharField("Название", max_length=200)
    direction = models.CharField("Направление", max_length=20, choices=DIRECTION_CHOICES)
    trainer = models.CharField("Тренер", max_length=100)
    start_at = models.DateTimeField("Дата и время начала")
    free_places = models.PositiveIntegerField("Свободных мест")

    class Meta:
        ordering = ["start_at"]
        verbose_name = "Тренировка"
        verbose_name_plural = "Тренировки"

    def __str__(self):
        return f"{self.title} ({timezone.localtime(self.start_at):%d.%m.%Y %H:%M})"


class Booking(models.Model):
    STATUS_CHOICES = [
        ("active", "Активна"),
        ("cancelled", "Отменена"),
    ]

    training = models.ForeignKey(
        Training, on_delete=models.CASCADE, related_name="bookings", verbose_name="Тренировка"
    )
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="bookings", verbose_name="Клиент"
    )
    comment = models.TextField("Комментарий для тренера", blank=True)
    created_at = models.DateTimeField("Дата создания", auto_now_add=True)
    status = models.CharField("Статус", max_length=20, choices=STATUS_CHOICES, default="active")

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Запись"
        verbose_name_plural = "Записи"

    def __str__(self):
        return f"{self.user.username} → {self.training.title}"

    def can_cancel(self):
        """Отменить можно только активную запись на тренировку, которая ещё не началась."""
        return self.status == "active" and self.training.start_at > timezone.now()
