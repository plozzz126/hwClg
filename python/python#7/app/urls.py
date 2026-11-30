from django.urls import path
from . import views

urlpatterns = [
    path('', views.EventList.as_view(), name='home'),
    path('event/<int:pk>/', views.EventDetail.as_view(), name='detail'),
    path('add/', views.EventCreate.as_view(), name='add'),
]
