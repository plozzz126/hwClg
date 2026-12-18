from django import template

register = template.Library()


@register.filter
def person(user, empty='—'):
    """Имя пользователя для вывода: «Имя Фамилия», если есть, иначе логин.
    Использование в шаблоне: {{ task.assignee|person }}"""
    if not user:
        return empty
    return user.get_full_name() or user.username
