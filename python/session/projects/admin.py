from django.contrib import admin

from .models import Comment, Project, Task

admin.site.site_header = 'TaskFlow — администрирование'
admin.site.site_title = 'TaskFlow'


class TaskInline(admin.TabularInline):
    """Задачи прямо на странице проекта в админке."""
    model = Task
    extra = 0
    fields = ('title', 'assignee', 'status', 'priority', 'deadline')
    show_change_link = True


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ('title', 'owner', 'deadline', 'task_count', 'created_at')
    search_fields = ('title', 'description', 'owner__username')
    list_filter = ('owner', 'deadline', 'created_at')
    filter_horizontal = ('members',)
    date_hierarchy = 'created_at'
    inlines = [TaskInline]

    @admin.display(description='Задач')
    def task_count(self, obj):
        return obj.tasks.count()


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ('title', 'project', 'assignee', 'status', 'priority', 'estimate_hours', 'deadline')
    list_display_links = ('title',)
    list_editable = ('status', 'priority')  # менять статус прямо из списка
    search_fields = ('title', 'description', 'project__title', 'assignee__username')
    list_filter = ('status', 'priority', 'project', 'assignee')
    list_select_related = ('project', 'assignee')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ('task', 'author', 'short_text', 'created_at')
    search_fields = ('text', 'task__title', 'author__username')
    list_filter = ('author', 'created_at')

    @admin.display(description='Текст')
    def short_text(self, obj):
        return obj.text[:50]
