from django.shortcuts import render
from django.views.generic import ListView, DetailView, CreateView
from .models import Event, Category
from .forms import EventForm
from django.urls import reverse_lazy

class EventList(ListView):
    model = Event
    template_name = 'app/list.html'
    context_object_name = 'events'

    def get_queryset(self):
        qs = Event.objects.select_related('category').order_by('date')
        q = self.request.GET.get('q', '').strip()
        cat = self.request.GET.get('category', '')
        if q:
            qs = qs.filter(title__icontains=q)
        if cat:
            qs = qs.filter(category_id=cat)
        return qs

    def get_context_data(self, **kwargs):
        ctx = super().get_context_data(**kwargs)
        ctx['categories'] = Category.objects.all()
        ctx['q'] = self.request.GET.get('q', '').strip()
        ctx['cat'] = self.request.GET.get('category', '')
        return ctx


class EventDetail(DetailView):
    model = Event
    template_name = 'app/detail.html'


class EventCreate(CreateView):
    model = Event
    form_class = EventForm
    template_name = 'app/form.html'
    success_url = reverse_lazy('home')
