from django.shortcuts import render, redirect
from .models import Book
from .forms import BookForm

def index(request):
    books = Book.objects.all()
    return render(request, 'app/index.html', {'books': books})

def addbook(request):
    if request.method == "POST":
        form = BookForm(request.POST)
    
        if form.is_valid():
            form.save()
            return redirect('/')
    else:
        form = BookForm()

  
    return render(request, 'app/addbook.html', {'form': form})