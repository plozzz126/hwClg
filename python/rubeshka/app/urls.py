from django.urls import path
from . import views

urlpatterns = [
    path("", views.TrainingListView.as_view(), name="training_list"),
    path("training/<int:pk>/", views.TrainingDetailView.as_view(), name="training_detail"),
    path("training/<int:pk>/book/", views.book_training, name="book_training"),
    path("my/", views.MyBookingsView.as_view(), name="my_bookings"),
    path("booking/<int:pk>/cancel/", views.cancel_booking, name="cancel_booking"),
]
