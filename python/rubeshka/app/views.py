from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.contrib.auth.mixins import LoginRequiredMixin
from django.db import transaction
from django.db.models import F
from django.shortcuts import get_object_or_404, redirect
from django.views.decorators.http import require_POST
from django.views.generic import ListView, DetailView
from django.utils import timezone
from django.db.models import Count, Sum, Avg, Min, Max, Q
from .forms import BookingForm
from .models import Booking, Training


class TrainingListView(ListView):
    model = Training
    template_name = "app/training_list.html"
    context_object_name = "trainings"

    def get_filtered(self):
        qs = Training.objects.filter(start_at__gt=timezone.now())

        q = self.request.GET.get("q")
        if q:
            qs = qs.filter(title__icontains=q)

        direction = self.request.GET.get("direction")
        if direction:
            qs = qs.filter(direction=direction)

        return qs

    def get_queryset(self):
        qs = self.get_filtered()
        qs = qs.annotate(active_count=Count("bookings", filter=Q(bookings__status="active")))
        return qs.order_by("start_at")

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context["summary"] = self.get_filtered().aggregate(
            count=Count("id"),
            total=Sum("free_places"),
            avg=Avg("free_places"),
            min=Min("free_places"),
            max=Max("free_places"),
        )
        context["directions"] = Training.DIRECTION_CHOICES
        return context


class TrainingDetailView(DetailView):
    model = Training
    template_name = "app/training_detail.html"
    context_object_name = "training"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context["form"] = BookingForm()
        return context


@login_required
@require_POST
def book_training(request, pk):
    training = get_object_or_404(Training, pk=pk)  # тренировка из адреса
    form = BookingForm(request.POST)

    # 1. Тренировка ещё не началась?
    if training.start_at <= timezone.now():
        messages.error(request, "Тренировка уже началась, записаться нельзя.")
        return redirect("training_detail", pk=pk)

    # 2. Нет ли уже активной записи?
    if Booking.objects.filter(training=training, user=request.user, status="active").exists():
        messages.error(request, "Вы уже записаны на эту тренировку.")
        return redirect("training_detail", pk=pk)

    if not form.is_valid():
        messages.error(request, "Проверьте комментарий.")
        return redirect("training_detail", pk=pk)

    with transaction.atomic():
        # 3. Есть свободное место? Проверка и уменьшение — одним запросом к базе.
        updated = Training.objects.filter(pk=pk, free_places__gt=0).update(
            free_places=F("free_places") - 1
        )
        if updated == 0:
            messages.error(request, "Свободных мест больше нет")
            return redirect("training_detail", pk=pk)

        booking = form.save(commit=False)
        booking.training = training
        booking.user = request.user  # пользователь из request.user
        booking.save()

    messages.success(request, "Вы записаны на тренировку!")
    return redirect("my_bookings")


class MyBookingsView(LoginRequiredMixin, ListView):
    template_name = "app/my_bookings.html"
    context_object_name = "bookings"

    def get_queryset(self):
        return Booking.objects.filter(user=self.request.user).select_related("training")


@login_required
@require_POST
def cancel_booking(request, pk):
    with transaction.atomic():
        # Меняем статус, только если запись своя, активная и тренировка впереди.
        updated = Booking.objects.filter(
            pk=pk, user=request.user, status="active", training__start_at__gt=timezone.now()
        ).update(status="cancelled")

        if updated:
            # Место возвращаем только если статус реально поменялся.
            booking = Booking.objects.get(pk=pk)
            Training.objects.filter(pk=booking.training_id).update(free_places=F("free_places") + 1)
            messages.success(request, "Запись отменена.")
        else:
            messages.error(request, "Эту запись нельзя отменить.")

    return redirect("my_bookings")
