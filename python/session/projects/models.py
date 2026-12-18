from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.validators import MinValueValidator
from django.db import models
from django.urls import reverse
from django.utils import timezone


class Project(models.Model):
    """Проект. У проекта есть владелец и участники, в проекте лежат задачи."""

    title = models.CharField('Название', max_length=200)
    description = models.TextField('Описание', blank=True)
    # Владелец: если удалить пользователя, удалятся и его проекты (CASCADE)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='owned_projects',
        verbose_name='Владелец',
    )
    # Участники: связь "многие ко многим" (в одном проекте много людей, у человека много проектов)
    members = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        related_name='projects',
        blank=True,
        verbose_name='Участники',
    )
    deadline = models.DateField('Дедлайн', null=True, blank=True)
    created_at = models.DateTimeField('Создан', auto_now_add=True)

    class Meta:
        verbose_name = 'Проект'
        verbose_name_plural = 'Проекты'
        ordering = ['-created_at']

    def __str__(self):
        return self.title

    def get_absolute_url(self):
        return reverse('project_detail', args=[self.pk])

    def has_access(self, user):
        """Видеть проект могут владелец и участники."""
        return user == self.owner or self.members.filter(pk=user.pk).exists()

    def team(self):
        """Все, кому можно назначать задачи: владелец + участники."""
        User = get_user_model()
        return User.objects.filter(
            models.Q(pk=self.owner_id) | models.Q(projects=self)
        ).distinct().order_by('username')


class Task(models.Model):
    """Задача внутри проекта."""

    # Варианты значений (choices) для статуса
    class Status(models.TextChoices):
        NEW = 'new', 'Новая'
        IN_PROGRESS = 'in_progress', 'В работе'
        REVIEW = 'review', 'На проверке'
        DONE = 'done', 'Готово'

    class Priority(models.IntegerChoices):
        LOW = 1, 'Низкий'
        MEDIUM = 2, 'Средний'
        HIGH = 3, 'Высокий'

    # Задача принадлежит проекту: удалили проект, удалились и его задачи
    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name='tasks',
        verbose_name='Проект',
    )
    title = models.CharField('Название', max_length=200)
    description = models.TextField('Описание', blank=True)
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='created_tasks',
        verbose_name='Автор',
    )
    # Исполнитель: если пользователя удалят, задача останется, но без исполнителя (SET_NULL)
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tasks',
        verbose_name='Исполнитель',
    )
    status = models.CharField(
        'Статус', max_length=20, choices=Status.choices, default=Status.NEW
    )
    priority = models.IntegerField(
        'Приоритет', choices=Priority.choices, default=Priority.MEDIUM
    )
    estimate_hours = models.DecimalField(
        'Оценка, ч',
        max_digits=5,
        decimal_places=1,
        default=1,
        validators=[MinValueValidator(0.5, 'Оценка должна быть не меньше 0.5 часа')],
    )
    deadline = models.DateField('Дедлайн', null=True, blank=True)
    created_at = models.DateTimeField('Создана', auto_now_add=True)
    updated_at = models.DateTimeField('Изменена', auto_now=True)

    class Meta:
        verbose_name = 'Задача'
        verbose_name_plural = 'Задачи'
        ordering = ['-created_at']

    def __str__(self):
        return self.title

    def get_absolute_url(self):
        return reverse('task_detail', args=[self.pk])

    @property
    def is_overdue(self):
        return (
            self.deadline is not None
            and self.status != self.Status.DONE
            and self.deadline < timezone.localdate()
        )

    # --- проверки прав (используются во views) ---
    def can_edit(self, user):
        """Редактировать задачу может владелец проекта или автор задачи."""
        return user == self.project.owner or user == self.author

    def can_delete(self, user):
        """Удалять задачи может только владелец проекта."""
        return user == self.project.owner

    def can_change_status(self, user):
        """Статус меняет исполнитель или владелец проекта."""
        return user == self.assignee or user == self.project.owner


class Comment(models.Model):
    """Комментарий к задаче."""

    task = models.ForeignKey(
        Task, on_delete=models.CASCADE, related_name='comments', verbose_name='Задача'
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, verbose_name='Автор'
    )
    text = models.TextField('Текст')
    created_at = models.DateTimeField('Создан', auto_now_add=True)

    class Meta:
        verbose_name = 'Комментарий'
        verbose_name_plural = 'Комментарии'
        ordering = ['created_at']

    def __str__(self):
        return f'{self.author}: {self.text[:30]}'
