"""Student route-contract tests after frontend/API migration."""

import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone

from school_management.students_grades.models import Class, Exam, ExamSubject, Score, Student


class StudentApiContractSmokeTests(TestCase):
    """Smoke tests for /api/students/* endpoints used by migrated frontend."""

    def setUp(self):
        self.client = Client()
        User = get_user_model()
        self.user = User.objects.create_user(
            username='student_api_admin',
            password='test-pass-123',
            role='admin',
        )
        self.client.force_login(self.user)

        self.cls = Class.objects.create(grade_level='初一', class_name='1班')
        self.stu1 = Student.objects.create(
            student_id='API001',
            name='张三',
            grade_level='初一',
            current_class=self.cls,
            status='在读',
        )
        self.stu2 = Student.objects.create(
            student_id='API002',
            name='李四',
            grade_level='初一',
            current_class=self.cls,
            status='在读',
        )

    def test_students_list_api_returns_collection_shape(self):
        resp = self.client.get('/api/students')
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        if isinstance(data, list):
            self.assertTrue(any(item['student_id'] == 'API001' for item in data))
        else:
            self.assertIn('results', data)
            self.assertTrue(any(item['student_id'] == 'API001' for item in data['results']))

    def test_create_student_api_with_nested_current_class(self):
        payload = {
            'student_id': 'API003',
            'name': '王五',
            'gender': '男',
            'status': '在读',
            'current_class': {
                'grade_level': '初二',
                'class_name': '3班',
            },
        }

        resp = self.client.post(
            '/api/students',
            data=json.dumps(payload),
            content_type='application/json',
        )

        self.assertEqual(resp.status_code, 201)
        created = Student.objects.get(student_id='API003')
        self.assertEqual(created.current_class.grade_level, '初二')
        self.assertEqual(created.current_class.class_name, '3班')

    def test_batch_delete_api_deletes_students(self):
        payload = {'student_ids': [self.stu1.pk, self.stu2.pk]}
        resp = self.client.post(
            '/api/students/batch-delete',
            data=json.dumps(payload),
            content_type='application/json',
        )

        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data.get('success'))
        self.assertFalse(Student.objects.filter(pk=self.stu1.pk).exists())
        self.assertFalse(Student.objects.filter(pk=self.stu2.pk).exists())

    def test_batch_update_status_api_sets_graduation_date(self):
        payload = {'student_ids': [self.stu1.pk], 'status': '毕业'}
        resp = self.client.post(
            '/api/students/batch-update-status',
            data=json.dumps(payload),
            content_type='application/json',
        )

        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data.get('success'))

        self.stu1.refresh_from_db()
        self.assertEqual(self.stu1.status, '毕业')
        self.assertIsNotNone(self.stu1.graduation_date)

    def test_batch_promote_api_updates_grade_and_class(self):
        self.cls.cohort = '初中2024级'
        self.cls.save(update_fields=['cohort'])
        Student.objects.filter(pk__in=[self.stu1.pk, self.stu2.pk]).update(cohort=self.cls.cohort)
        other_class = Class.objects.create(grade_level='初二', cohort='初中2023级', class_name='1班')
        payload = {
            'student_ids': [self.stu1.pk, self.stu2.pk],
            'current_grade_level': '初一',
            'target_grade_level': '初二',
            'auto_create_classes': True,
        }
        resp = self.client.post(
            '/api/students/batch-promote',
            data=json.dumps(payload),
            content_type='application/json',
        )

        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(data.get('success'))
        self.assertEqual(data.get('updated_count'), 2)

        self.stu1.refresh_from_db()
        self.assertEqual(self.stu1.grade_level, '初二')
        self.assertEqual(self.stu1.cohort, '初中2024级')
        self.assertEqual(self.stu1.current_class_id, self.cls.pk)
        self.assertEqual(self.stu1.current_class.grade_level, '初二')
        self.assertEqual(other_class.cohort, '初中2023级')

    def test_batch_promote_skips_partially_selected_class(self):
        response = self.client.post(
            '/api/students/batch-promote',
            data=json.dumps({'student_ids': [self.stu1.pk], 'target_grade_level': '初二'}),
            content_type='application/json',
        )
        self.assertEqual(response.json()['updated_count'], 0)
        self.assertIn('整班选择', response.json()['errors'][0])
        self.cls.refresh_from_db()
        self.assertEqual(self.cls.grade_level, '初一')

    def test_delete_student_api_triggers_async_ranking_update(self):
        exam = Exam.objects.create(
            name='期中',
            academic_year='2025-2026',
            date=timezone.now().date(),
            grade_level='初一',
        )
        exam_subject = ExamSubject.objects.create(
            exam=exam,
            subject_code='语文',
            subject_name='语文',
            max_score=120,
        )
        student = Student.objects.create(
            student_id='APIDEL1',
            name='删除触发任务',
            grade_level='初一',
            current_class=self.cls,
            status='在读',
        )
        Score.objects.create(student=student, exam=exam, exam_subject=exam_subject, subject='语文', score_value=95)

        with patch('school_management.students_grades.tasks.update_all_rankings_async.delay') as mocked_delay:
            resp = self.client.delete(f'/api/students/{student.pk}')
            self.assertEqual(resp.status_code, 204)
            mocked_delay.assert_called()


class StudentWritePermissionMatrixTests(TestCase):
    """Permission matrix checks for student write endpoints."""

    def setUp(self):
        self.client = Client()
        self.User = get_user_model()
        self.cls = Class.objects.create(grade_level='初一', class_name='2班')
        self.student = Student.objects.create(
            student_id='PERM-STU-001',
            name='权限学生',
            grade_level='初一',
            current_class=self.cls,
            status='在读',
        )
        self.url = '/api/students/batch-update-status'
        self.payload = {'student_ids': [self.student.pk], 'status': '休学'}

    def _login_as(self, role):
        self.client.logout()
        user = self.User.objects.create_user(
            username=f'student_perm_{role}',
            password='test-pass-123',
            role=role,
        )
        self.client.force_login(user)

    def test_student_write_matrix(self):
        role_expected = {
            'admin': 200,
            'staff': 200,
            'grade_manager': 403,
            'subject_teacher': 403,
        }

        for role, expected_status in role_expected.items():
            with self.subTest(role=role):
                self._login_as(role)
                resp = self.client.post(
                    self.url,
                    data=json.dumps(self.payload),
                    content_type='application/json',
                )
                self.assertEqual(resp.status_code, expected_status)

    def test_student_write_requires_authentication(self):
        self.client.logout()
        resp = self.client.post(
            self.url,
            data=json.dumps(self.payload),
            content_type='application/json',
        )
        self.assertIn(resp.status_code, (401, 403))
