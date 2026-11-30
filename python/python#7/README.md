# Афиша мероприятий

Сайт на Django для просмотра и добавления мероприятий.

## Функции
- Список мероприятий с сортировкой по дате
- Страница с подробной информацией
- Добавление мероприятия через форму
- Поиск по названию и фильтр по категории (работают вместе)
- Административная панель

## Запуск
```bash
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```
