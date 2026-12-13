from django.contrib import admin
from .models import Booking, Training


@admin.register(Training)
class TrainingAdmin(admin.ModelAdmin):
    list_display = ("title", "direction", "trainer", "start_at", "free_places")
    list_filter = ("direction",)


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ("training", "user", "comment", "status")
    list_filter = ("training", "status")
