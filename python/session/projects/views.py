from django.contrib import messages
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.mixins import LoginRequiredMixin
from django.db.models import Avg, Count, Max, Min, Q, Sum
from django.http import Http404
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse_lazy
from django.utils import timezone
from django.views.decorators.http import require_POST
from django.views.generic import CreateView, DeleteView, ListView, UpdateView

from .forms import CommentForm, ProjectForm, SignUpForm, StatusForm, TaskForm
from .models import Project, Task


# ---------- вспомогательные функции ----------

def user_projects(user):
    """Проекты, к которым у пользователя есть доступ: он владелец или участник.
    Сначала находим id подходящих проектов (подзапрос), потом берём сами проекты.
    Так нет дублей строк, и annotate()/Sum() считают правильно."""
    ids = Project.objects.filter(Q(owner=user) | Q(members=user)).values('pk')
    return Project.objects.filter(pk__in=ids)


def user_tasks(user):
    """Задачи из всех доступных пользователю проектов."""
    return Task.objects.filter(project__in=user_projects(user))


def get_project_or_404(pk, user):
    """Проект по id, но только если у пользователя есть к нему доступ.
    Чужой проект отдаёт 404, чтобы не выдавать даже факт его существования."""
    project = get_object_or_404(Project, pk=pk)
    if not project.has_access(user):
        raise Http404
    return project


def get_task_or_404(pk, user):
    task = get_object_or_404(Task.objects.select_related('project', 'assignee', 'author'), pk=pk)
    if not task.project.has_access(user):
        raise Http404
    return task


# ---------- главная, регистрация, личный кабинет ----------

def index(request):
    context = {
        'projects_total': Project.objects.count(),
        'tasks_total': Task.objects.count(),
        'tasks_done': Task.objects.filter(status=Task.Status.DONE).count(),
    }
    if request.user.is_authenticated:
        context['my_tasks'] = (
            Task.objects.filter(assignee=request.user)
            .exclude(status=Task.Status.DONE)
            .select_related('project')
            .order_by('deadline')[:5]
        )
    return render(request, 'projects/index.html', context)


def signup(request):
    if request.user.is_authenticated:
        return redirect('profile')
    if request.method == 'POST':
        form = SignUpForm(request.POST)
        if form.is_valid():
            user = form.save()  # пароль хешируется внутри UserCreationForm
            login(request, user)  # сразу входим после регистрации
            messages.success(request, f'Добро пожаловать, {user.first_name}!')
            return redirect('profile')
    else:
        form = SignUpForm()
    return render(request, 'registration/signup.html', {'form': form})


@login_required
def profile(request):
    user = request.user
    my_tasks = Task.objects.filter(assignee=user).select_related('project')
    # annotate: сколько моих задач в каждом статусе
    by_status = {row['status']: row['n'] for row in my_tasks.values('status').annotate(n=Count('id'))}
    status_counts = [(label, by_status.get(value, 0)) for value, label in Task.Status.choices]
    context = {
        'owned_projects': user.owned_projects.annotate(task_count=Count('tasks')),
        'member_projects': user.projects.select_related('owner'),
        'active_tasks': my_tasks.exclude(status=Task.Status.DONE).order_by('deadline'),
        'status_counts': status_counts,
        'created_count': user.created_tasks.count(),
    }
    return render(request, 'projects/profile.html', context)


# ---------- проекты: представления на основе классов ----------

class ProjectListView(LoginRequiredMixin, ListView):
    """Список проектов пользователя с поиском и сортировкой."""

    template_name = 'projects/project_list.html'
    context_object_name = 'projects'

    SORTS = {
        'new': '-created_at',
        'title': 'title',
        'deadline': 'deadline',
    }

    def get_queryset(self):
        qs = (
            user_projects(self.request.user)
            .select_related('owner')
            .annotate(
                task_count=Count('tasks'),
                done_count=Count('tasks', filter=Q(tasks__status=Task.Status.DONE)),
            )
        )
        q = self.request.GET.get('q', '').strip()
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(description__icontains=q))
        role = self.request.GET.get('role')
        if role == 'owner':
            qs = qs.filter(owner=self.request.user)
        elif role == 'member':
            qs = qs.exclude(owner=self.request.user)
        sort = self.request.GET.get('sort', 'new')
        return qs.order_by(self.SORTS.get(sort, '-created_at'))

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context['q'] = self.request.GET.get('q', '')
        context['role'] = self.request.GET.get('role', '')
        context['sort'] = self.request.GET.get('sort', 'new')
        return context


class ProjectCreateView(LoginRequiredMixin, CreateView):
    model = Project
    form_class = ProjectForm
    template_name = 'projects/project_form.html'

    def get_form_kwargs(self):
        kwargs = super().get_form_kwargs()
        kwargs['owner'] = self.request.user
        return kwargs

    def form_valid(self, form):
        # Привязываем проект к пользователю: владелец — тот, кто создал
        form.instance.owner = self.request.user
        messages.success(self.request, 'Проект создан.')
        return super().form_valid(form)


class OwnerProjectMixin(LoginRequiredMixin):
    """Изменять и удалять проект может только владелец.
    get_queryset ищет проект только среди проектов текущего пользователя,
    поэтому на чужой проект будет 404."""

    def get_queryset(self):
        return Project.objects.filter(owner=self.request.user)


class ProjectUpdateView(OwnerProjectMixin, UpdateView):
    model = Project
    form_class = ProjectForm
    template_name = 'projects/project_form.html'

    def get_form_kwargs(self):
        kwargs = super().get_form_kwargs()
        kwargs['owner'] = self.request.user
        return kwargs

    def form_valid(self, form):
        messages.success(self.request, 'Проект сохранён.')
        return super().form_valid(form)


class ProjectDeleteView(OwnerProjectMixin, DeleteView):
    model = Project
    template_name = 'projects/confirm_delete.html'
    success_url = reverse_lazy('project_list')

    def form_valid(self, form):
        messages.success(self.request, f'Проект «{self.object}» удалён вместе с задачами.')
        return super().form_valid(form)


@login_required
def project_detail(request, pk):
    project = get_project_or_404(pk, request.user)
    tasks = project.tasks.select_related('assignee').order_by('status', '-priority', 'deadline')
    total = tasks.count()
    done = tasks.filter(status=Task.Status.DONE).count()
    context = {
        'project': project,
        'tasks': tasks,
        'team': project.team(),
        'total': total,
        'done': done,
        'progress': round(done * 100 / total) if total else 0,
        'is_owner': project.owner == request.user,
    }
    return render(request, 'projects/project_detail.html', context)


# ---------- задачи: представления-функции ----------

TASK_SORTS = {
    'new': '-created_at',
    'deadline': 'deadline',
    '-deadline': '-deadline',
    'priority': '-priority',
    'title': 'title',
}


@login_required
def task_list(request):
    """Все задачи пользователя: поиск + фильтры + сортировка через GET."""
    tasks = user_tasks(request.user).select_related('project', 'assignee')

    q = request.GET.get('q', '').strip()
    status = request.GET.get('status', '')
    priority = request.GET.get('priority', '')
    project_id = request.GET.get('project', '')
    mine = request.GET.get('mine', '')
    sort = request.GET.get('sort', 'new')

    # Поиск по части текста в названии и описании
    if q:
        tasks = tasks.filter(Q(title__icontains=q) | Q(description__icontains=q))
    # Фильтры (работают одновременно с поиском, т.к. фильтруем один и тот же queryset)
    if status in Task.Status.values:
        tasks = tasks.filter(status=status)
    if priority.isdigit():
        tasks = tasks.filter(priority=int(priority))
    if project_id.isdigit():
        tasks = tasks.filter(project_id=int(project_id))
    if mine:
        tasks = tasks.filter(assignee=request.user)
    # Сортировка: берём только разрешённые поля
    tasks = tasks.order_by(TASK_SORTS.get(sort, '-created_at'))

    context = {
        'tasks': tasks,
        'projects': user_projects(request.user).order_by('title'),
        'statuses': Task.Status.choices,
        'priorities': Task.Priority.choices,
        'q': q,
        'status': status,
        'priority': priority,
        'project_id': project_id,
        'mine': mine,
        'sort': sort,
    }
    return render(request, 'projects/task_list.html', context)


@login_required
def task_detail(request, pk):
    task = get_task_or_404(pk, request.user)
    context = {
        'task': task,
        'comments': task.comments.select_related('author'),
        'comment_form': CommentForm(),
        'status_form': StatusForm(instance=task),
        'can_edit': task.can_edit(request.user),
        'can_delete': task.can_delete(request.user),
        'can_change_status': task.can_change_status(request.user),
    }
    return render(request, 'projects/task_detail.html', context)


@login_required
def task_create(request, project_pk):
    project = get_project_or_404(project_pk, request.user)
    if request.method == 'POST':
        form = TaskForm(request.POST, project=project)
        if form.is_valid():
            task = form.save(commit=False)  # объект создан, но ещё не сохранён в БД
            task.project = project
            task.author = request.user
            task.save()
            messages.success(request, 'Задача создана.')
            return redirect(task)
    else:
        form = TaskForm(project=project, initial={'assignee': request.user})
    return render(request, 'projects/task_form.html', {'form': form, 'project': project})


@login_required
def task_update(request, pk):
    task = get_task_or_404(pk, request.user)
    # Проверка прав на сервере: даже если отправить запрос вручную, чужое не изменить
    if not task.can_edit(request.user):
        messages.error(request, 'Редактировать задачу может только её автор или владелец проекта.')
        return redirect(task)
    if request.method == 'POST':
        form = TaskForm(request.POST, instance=task, project=task.project)
        if form.is_valid():
            form.save()
            messages.success(request, 'Задача сохранена.')
            return redirect(task)
    else:
        form = TaskForm(instance=task, project=task.project)
    return render(request, 'projects/task_form.html', {'form': form, 'project': task.project, 'task': task})


@login_required
def task_delete(request, pk):
    task = get_task_or_404(pk, request.user)
    if not task.can_delete(request.user):
        messages.error(request, 'Удалять задачи может только владелец проекта.')
        return redirect(task)
    if request.method == 'POST':
        project = task.project
        task.delete()
        messages.success(request, 'Задача удалена.')
        return redirect(project)
    return render(request, 'projects/confirm_delete.html', {'object': task})


@login_required
@require_POST
def task_change_status(request, pk):
    task = get_task_or_404(pk, request.user)
    if not task.can_change_status(request.user):
        messages.error(request, 'Статус меняет исполнитель или владелец проекта.')
        return redirect(task)
    form = StatusForm(request.POST, instance=task)
    if form.is_valid():
        form.save()
        messages.success(request, f'Статус изменён на «{task.get_status_display()}».')
    else:
        messages.error(request, 'Некорректный статус.')
    return redirect(task)


@login_required
@require_POST
def comment_add(request, pk):
    task = get_task_or_404(pk, request.user)
    form = CommentForm(request.POST)
    if form.is_valid():
        comment = form.save(commit=False)
        comment.task = task
        comment.author = request.user
        comment.save()
        messages.success(request, 'Комментарий добавлен.')
    else:
        messages.error(request, 'Комментарий не может быть пустым.')
    return redirect(task)


# ---------- статистика ----------

@login_required
def stats(request):
    """В расчёт попадают задачи из проектов, где пользователь владелец или участник."""
    tasks = user_tasks(request.user)

    # aggregate() — один итог по всем задачам сразу (возвращает словарь)
    totals = tasks.aggregate(
        count=Count('id'),
        hours=Sum('estimate_hours'),
        avg_hours=Avg('estimate_hours'),
        min_hours=Min('estimate_hours'),
        max_hours=Max('estimate_hours'),
        first_deadline=Min('deadline'),
        last_deadline=Max('deadline'),
    )
    totals['done'] = tasks.filter(status=Task.Status.DONE).count()
    totals['overdue'] = (
        tasks.exclude(status=Task.Status.DONE)
        .filter(deadline__lt=timezone.localdate())
        .count()
    )

    # annotate() — свой показатель для КАЖДОГО проекта
    by_project = (
        user_projects(request.user)
        .annotate(
            task_count=Count('tasks'),
            done_count=Count('tasks', filter=Q(tasks__status=Task.Status.DONE)),
            hours=Sum('tasks__estimate_hours'),
            avg_priority=Avg('tasks__priority'),
        )
        .order_by('-task_count', 'title')
    )
    for p in by_project:
        p.progress = round(p.done_count * 100 / p.task_count) if p.task_count else 0

    # annotate() по группам: values() + annotate() = GROUP BY
    by_assignee = (
        tasks.filter(assignee__isnull=False)
        .values('assignee__username', 'assignee__first_name', 'assignee__last_name')
        .annotate(
            task_count=Count('id'),
            done_count=Count('id', filter=Q(ststatus=Task.Status.DONEatus=Task.Status.DONE)),
            hours=Sum('estimate_hours'),
            max_hours=Max('estimate_hours'),
        )
        .order_by('-task_count')
    )
    # сколько задач и часов в каждом статусе
    status_rows = tasks.values('status').annotate(n=Count('id'), hours=Sum('estimate_hours'))
    found = {row['status']: row for row in status_rows}
    by_status = []
    for value, label in Task.Status.choices:
        row = found.get(value, {})
        by_status.append({'label': label, 'n': row.get('n', 0), 'hours': row.get('hours') or 0})

    context = {
        'totals': totals,
        'by_project': by_project,
        'by_assignee': by_assignee,
        'by_status': by_status,
    }
    return render(request, 'projects/stats.html', context)
