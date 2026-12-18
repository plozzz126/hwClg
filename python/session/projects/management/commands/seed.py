"""Заполняет базу тестовыми данными: python manage.py seed

Создаёт администратора, трёх пользователей, проекты и задачи с разными
статусами, приоритетами и дедлайнами (в том числе просроченными),
чтобы на защите было что фильтровать и считать.
Повторный запуск сначала очищает старые проекты.
"""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from projects.models import Comment, Project, Task

PASSWORD = 'demo12345'
ADMIN_PASSWORD = 'admin12345'

USERS = [
    # username, имя, фамилия, email
    ('ivan', 'Иван', 'Петров', 'ivan@example.com'),
    ('maria', 'Мария', 'Смирнова', 'maria@example.com'),
    ('oleg', 'Олег', 'Кузнецов', 'oleg@example.com'),
]

# Проект: (название, описание, владелец, участники, дедлайн через N дней, задачи)
# Задача: (название, исполнитель, статус, приоритет, часы, дедлайн через N дней или None)
PROJECTS = [
    (
        'Сайт кофейни «Зерно»',
        'Лендинг с меню, онлайн-бронированием столиков и картой.',
        'ivan', ['maria', 'oleg'], 30,
        [
            ('Сделать макет главной страницы', 'maria', 'done', 3, '6', -10),
            ('Сверстать меню', 'oleg', 'done', 2, '4', -5),
            ('Форма бронирования столика', 'ivan', 'in_progress', 3, '8', 7),
            ('Подключить карту', 'oleg', 'review', 1, '2', 3),
            ('Адаптивная вёрстка под телефоны', 'maria', 'in_progress', 2, '5', -2),
            ('Настроить хостинг и домен', 'ivan', 'new', 2, '1.5', 20),
            ('Написать тексты для страниц', None, 'new', 1, '3', None),
        ],
    ),
    (
        'Мобильное приложение для спортзала',
        'Расписание тренировок, запись к тренеру и абонементы.',
        'maria', ['ivan'], 60,
        [
            ('Собрать требования у клиента', 'maria', 'done', 3, '4', -20),
            ('Спроектировать базу данных', 'ivan', 'done', 3, '6', -12),
            ('Экран расписания', 'ivan', 'in_progress', 2, '10', 14),
            ('Экран профиля', 'maria', 'new', 2, '6', 25),
            ('Push-уведомления', 'ivan', 'new', 1, '12', 40),
            ('Оплата абонемента', 'maria', 'review', 3, '16', -1),
        ],
    ),
    (
        'Курсовая по базам данных',
        'Личный проект: отчёт, ER-диаграмма и презентация.',
        'oleg', [], 14,
        [
            ('ER-диаграмма', 'oleg', 'done', 3, '3', -3),
            ('Написать SQL-запросы', 'oleg', 'in_progress', 2, '5', 5),
            ('Оформить отчёт', 'oleg', 'new', 2, '6', 10),
            ('Подготовить презентацию', 'oleg', 'new', 1, '2', 13),
        ],
    ),
    (
        'Переезд офиса',
        'Организация переезда в новый офис: техника, мебель, сеть.',
        'ivan', ['oleg'], None,
        [
            ('Составить список техники', 'oleg', 'done', 2, '2', -15),
            ('Заказать грузчиков', 'ivan', 'done', 3, '1', -8),
            ('Проложить сеть в новом офисе', 'oleg', 'in_progress', 3, '12', -4),
            ('Расставить мебель', None, 'new', 1, '6', None),
        ],
    ),
]

COMMENTS = [
    ('Форма бронирования столика', 'maria', 'Не забудь проверку, чтобы нельзя было забронировать на прошедшую дату.'),
    ('Форма бронирования столика', 'ivan', 'Да, уже добавил валидацию.'),
    ('Подключить карту', 'ivan', 'Посмотрел, всё работает. Можно закрывать.'),
    ('Оплата абонемента', 'ivan', 'Тестовые платежи проходят, жду ревью.'),
    ('Проложить сеть в новом офисе', 'ivan', 'Олег, как успехи? Срок уже прошёл.'),
]


class Command(BaseCommand):
    help = 'Заполняет базу тестовыми пользователями, проектами и задачами'

    @transaction.atomic
    def handle(self, *args, **options):
        today = timezone.localdate()

        def day(offset):
            return None if offset is None else today + timedelta(days=offset)

        admin, _ = User.objects.get_or_create(username='admin', defaults={'email': 'admin@example.com'})
        admin.is_staff = admin.is_superuser = True
        admin.set_password(ADMIN_PASSWORD)
        admin.save()

        users = {}
        for username, first, last, email in USERS:
            user, _ = User.objects.get_or_create(username=username)
            user.first_name, user.last_name, user.email = first, last, email
            user.set_password(PASSWORD)
            user.save()
            users[username] = user

        Project.objects.all().delete()  # задачи и комментарии удалятся каскадом

        tasks = {}
        for title, descr, owner, members, deadline, task_rows in PROJECTS:
            project = Project.objects.create(
                title=title, description=descr, owner=users[owner], deadline=day(deadline)
            )
            project.members.set([users[m] for m in members])
            for t_title, assignee, status, prio, hours, t_deadline in task_rows:
                tasks[t_title] = Task.objects.create(
                    project=project,
                    title=t_title,
                    description=f'Задача по проекту «{title}».',
                    author=users[owner],
                    assignee=users[assignee] if assignee else None,
                    status=status,
                    priority=prio,
                    estimate_hours=Decimal(hours),
                    deadline=day(t_deadline),
                )

        for t_title, author, text in COMMENTS:
            Comment.objects.create(task=tasks[t_title], author=users[author], text=text)

        self.stdout.write(self.style.SUCCESS(
            f'Готово: {Project.objects.count()} проектов, {Task.objects.count()} задач, '
            f'{Comment.objects.count()} комментариев.\n'
            f'Админ: admin / {ADMIN_PASSWORD}\n'
            f'Пользователи: ivan, maria, oleg / {PASSWORD}'
        ))
