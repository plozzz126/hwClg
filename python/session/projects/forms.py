from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User
from django.utils import timezone

from .models import Comment, Project, Task


class BootstrapMixin:
    """Добавляет полям CSS-классы Bootstrap, чтобы формы выглядели аккуратно."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for field in self.fields.values():
            widget = field.widget
            if isinstance(widget, (forms.CheckboxInput, forms.CheckboxSelectMultiple)):
                widget.attrs.setdefault('class', 'form-check-input')
            elif isinstance(widget, forms.Select):
                widget.attrs.setdefault('class', 'form-select')
            else:
                widget.attrs.setdefault('class', 'form-control')

    def full_clean(self):
        super().full_clean()
        # поля с ошибками подсвечиваем красным
        for name in self.errors:
            if name in self.fields:
                widget = self.fields[name].widget
                widget.attrs['class'] = widget.attrs.get('class', '') + ' is-invalid'


class SignUpForm(BootstrapMixin, UserCreationForm):
    """Регистрация: стандартная форма Django + имя, фамилия, email."""

    first_name = forms.CharField(label='Имя', max_length=150)
    last_name = forms.CharField(label='Фамилия', max_length=150, required=False)
    email = forms.EmailField(label='Email')

    class Meta(UserCreationForm.Meta):
        model = User
        fields = ('username', 'first_name', 'last_name', 'email')

    def clean_email(self):
        email = self.cleaned_data['email'].lower()
        if User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError('Пользователь с таким email уже зарегистрирован.')
        return email


class ProjectForm(BootstrapMixin, forms.ModelForm):
    class Meta:
        model = Project
        fields = ('title', 'description', 'deadline', 'members')
        widgets = {
            'description': forms.Textarea(attrs={'rows': 4}),
            'deadline': forms.DateInput(attrs={'type': 'date'}, format='%Y-%m-%d'),
            'members': forms.CheckboxSelectMultiple,
        }

    def __init__(self, *args, owner=None, **kwargs):
        super().__init__(*args, **kwargs)
        # владельца нет смысла добавлять в участники: он и так в команде
        if owner is not None:
            self.fields['members'].queryset = User.objects.exclude(pk=owner.pk).order_by('username')
        self.fields['members'].help_text = 'Кому можно будет назначать задачи'

    def clean_deadline(self):
        deadline = self.cleaned_data.get('deadline')
        # Правило: новый дедлайн не может быть в прошлом
        if deadline and 'deadline' in self.changed_data and deadline < timezone.localdate():
            raise forms.ValidationError('Дедлайн проекта не может быть в прошлом.')
        return deadline


class TaskForm(BootstrapMixin, forms.ModelForm):
    class Meta:
        model = Task
        fields = ('title', 'description', 'assignee', 'status', 'priority', 'estimate_hours', 'deadline')
        widgets = {
            'description': forms.Textarea(attrs={'rows': 4}),
            'deadline': forms.DateInput(attrs={'type': 'date'}, format='%Y-%m-%d'),
        }

    def __init__(self, *args, project, **kwargs):
        super().__init__(*args, **kwargs)
        self.project = project
        # Исполнителя можно выбрать только из команды проекта
        self.fields['assignee'].queryset = project.team()
        self.fields['assignee'].empty_label = 'Не назначен'

    def clean_title(self):
        title = self.cleaned_data['title'].strip()
        # Правило: в одном проекте не может быть двух задач с одинаковым названием
        same = Task.objects.filter(project=self.project, title__iexact=title)
        if self.instance.pk:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise forms.ValidationError('В этом проекте уже есть задача с таким названием.')
        return title

    def clean(self):
        cleaned = super().clean()
        deadline = cleaned.get('deadline')
        # Правило: задача не может заканчиваться позже, чем весь проект
        if deadline and self.project.deadline and deadline > self.project.deadline:
            self.add_error(
                'deadline',
                f'Дедлайн задачи не может быть позже дедлайна проекта '
                f'({self.project.deadline:%d.%m.%Y}).',
            )
        return cleaned


class StatusForm(BootstrapMixin, forms.ModelForm):
    """Маленькая форма для быстрой смены статуса."""

    class Meta:
        model = Task
        fields = ('status',)


class CommentForm(BootstrapMixin, forms.ModelForm):
    class Meta:
        model = Comment
        fields = ('text',)
        labels = {'text': ''}
        widgets = {'text': forms.Textarea(attrs={'rows': 3, 'placeholder': 'Написать комментарий...'})}
