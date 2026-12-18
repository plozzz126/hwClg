# TaskFlow — менеджер проектов

Экзаменационный проект по Django (тема 10). Пользователь создаёт проект, добавляет
участников, распределяет задачи и назначает исполнителей. Исполнители меняют статусы,
владелец видит прогресс и статистику.

**Стек:** Django 6.1, PostgreSQL, Bootstrap 5 (лежит локально в `static/vendor`).

## Запуск

```bash
# 1. Один раз: поднять PostgreSQL, создать пользователя и базу (нужен sudo)
sudo bash setup_postgres.sh

# 2. Окружение (уже создано в .venv; на новом компьютере:)
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 3. Таблицы и тестовые данные
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed

# 4. Запуск
.venv/bin/python manage.py runserver
```

Открыть http://127.0.0.1:8000/

### Вариант без sudo (свой PostgreSQL в папке `.pgdata`, порт 5433)

```bash
pg_ctl -D .pgdata -o "-p 5433 -k /tmp -c listen_addresses=localhost" -l .pgdata/server.log start
DB_PORT=5433 .venv/bin/python manage.py runserver
# остановить базу: pg_ctl -D .pgdata stop
```

Параметры БД по умолчанию (`config/settings.py`): база `taskflow`, пользователь `taskflow`,
пароль `taskflow`, `localhost:5432`. Их можно переопределить через переменные окружения
`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`.

## Аккаунты (создаёт `manage.py seed`)

| Логин | Пароль | Роль |
|---|---|---|
| admin | admin12345 | администратор, есть доступ к /admin/ |
| ivan | demo12345 | владелец «Сайт кофейни» и «Переезд офиса», участник «Спортзала» |
| maria | demo12345 | владелец «Мобильное приложение для спортзала», участник «Кофейни» |
| oleg | demo12345 | владелец «Курсовой», участник «Кофейни» и «Переезда» |

`seed` можно запускать повторно: он пересоздаёт проекты и задачи с нуля.

## Тесты

```bash
.venv/bin/python manage.py test projects
```

## Структура

```
config/              настройки проекта (settings.py, корневой urls.py)
projects/
    models.py        Project, Task, Comment
    forms.py         формы и правила валидации
    views.py         представления (функции + классы)
    urls.py          маршруты приложения
    admin.py         настройки админки
    templatetags/    фильтр |person для вывода имени
    management/commands/seed.py   заполнение БД тестовыми данными
    templates/       base.html и страницы
    tests.py         автотесты
static/              css/style.css и Bootstrap
```
