from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from .models import Project, Task


class BaseTest(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user('owner', password='pass12345!')
        self.member = User.objects.create_user('member', password='pass12345!')
        self.stranger = User.objects.create_user('stranger', password='pass12345!')
        self.project = Project.objects.create(
            title='Проект', owner=self.owner,
            deadline=timezone.localdate() + timedelta(days=10),
        )
        self.project.members.add(self.member)
        self.task = Task.objects.create(
            project=self.project, title='Первая задача', author=self.owner,
            assignee=self.member, estimate_hours=Decimal('2'),
        )
        Task.objects.create(
            project=self.project, title='Вторая', author=self.owner,
            status=Task.Status.DONE, estimate_hours=Decimal('4'),
        )


class PagesTest(BaseTest):
    def test_guest_redirected_to_login(self):
        for name in ['profile', 'project_list', 'task_list', 'stats']:
            response = self.client.get(reverse(name))
            self.assertRedirects(response, f"{reverse('login')}?next={reverse(name)}")

    def test_all_pages_open(self):
        self.client.login(username='owner', password='pass12345!')
        urls = [
            reverse('index'), reverse('profile'), reverse('project_list'), reverse('task_list'),
            reverse('stats'), reverse('project_create'),
            reverse('project_detail', args=[self.project.pk]),
            reverse('project_update', args=[self.project.pk]),
            reverse('project_delete', args=[self.project.pk]),
            reverse('task_create', args=[self.project.pk]),
            reverse('task_detail', args=[self.task.pk]),
            reverse('task_update', args=[self.task.pk]),
            reverse('task_delete', args=[self.task.pk]),
        ]
        for url in urls:
            self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_signup_logs_in(self):
        response = self.client.post(reverse('signup'), {
            'username': 'newbie', 'first_name': 'Новичок', 'email': 'n@example.com',
            'password1': 'Sup3rSecret!', 'password2': 'Sup3rSecret!',
        })
        self.assertRedirects(response, reverse('profile'))
        self.assertTrue(User.objects.filter(username='newbie').exists())


class AccessTest(BaseTest):
    def test_stranger_gets_404(self):
        self.client.login(username='stranger', password='pass12345!')
        self.assertEqual(self.client.get(reverse('project_detail', args=[self.project.pk])).status_code, 404)
        self.assertEqual(self.client.get(reverse('task_detail', args=[self.task.pk])).status_code, 404)

    def test_member_cannot_edit_or_delete_project(self):
        self.client.login(username='member', password='pass12345!')
        self.assertEqual(self.client.get(reverse('project_update', args=[self.project.pk])).status_code, 404)
        self.client.post(reverse('project_delete', args=[self.project.pk]))
        self.assertTrue(Project.objects.filter(pk=self.project.pk).exists())

    def test_member_cannot_delete_task_but_can_change_status(self):
        self.client.login(username='member', password='pass12345!')
        self.client.post(reverse('task_delete', args=[self.task.pk]))
        self.assertTrue(Task.objects.filter(pk=self.task.pk).exists())
        self.client.post(reverse('task_change_status', args=[self.task.pk]), {'status': 'review'})
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, 'review')

    def test_owner_deletes_project_cascade(self):
        self.client.login(username='owner', password='pass12345!')
        self.client.post(reverse('project_delete', args=[self.project.pk]))
        self.assertFalse(Task.objects.exists())


class FormRulesTest(BaseTest):
    def post_task(self, **data):
        self.client.login(username='owner', password='pass12345!')
        base = {'title': 'Новая', 'status': 'new', 'priority': 2, 'estimate_hours': '1'}
        base.update(data)
        return self.client.post(reverse('task_create', args=[self.project.pk]), base)

    def test_task_created_and_linked_to_user(self):
        self.post_task()
        task = Task.objects.get(title='Новая')
        self.assertEqual(task.author, self.owner)
        self.assertEqual(task.project, self.project)

    def test_deadline_after_project_rejected(self):
        late = self.project.deadline + timedelta(days=1)
        response = self.post_task(deadline=late.isoformat())
        self.assertContains(response, 'не может быть позже дедлайна проекта')

    def test_duplicate_title_rejected(self):
        response = self.post_task(title='первая задача')
        self.assertContains(response, 'уже есть задача с таким названием')

    def test_assignee_must_be_in_team(self):
        response = self.post_task(assignee=self.stranger.pk)
        self.assertFalse(Task.objects.filter(title='Новая').exists())
        self.assertEqual(response.status_code, 200)

    def test_negative_hours_rejected(self):
        self.post_task(estimate_hours='-3')
        self.assertFalse(Task.objects.filter(title='Новая').exists())


class SearchAndStatsTest(BaseTest):
    def test_search_and_filter_together(self):
        self.client.login(username='owner', password='pass12345!')
        response = self.client.get(reverse('task_list'), {'q': 'перв', 'status': 'new'})
        self.assertEqual(list(response.context['tasks']), [self.task])
        response = self.client.get(reverse('task_list'), {'q': 'перв', 'status': 'done'})
        self.assertContains(response, 'Ничего не найдено')

    def test_stats_numbers(self):
        self.client.login(username='member', password='pass12345!')
        totals = self.client.get(reverse('stats')).context['totals']
        self.assertEqual(totals['count'], 2)
        self.assertEqual(totals['hours'], Decimal('6'))
        self.assertEqual(totals['done'], 1)
        self.assertEqual(totals['max_hours'], Decimal('4'))
