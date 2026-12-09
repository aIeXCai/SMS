from io import BytesIO

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from openpyxl import load_workbook

from ..models import Class, Exam, ExamSubject, Score, Student
from ..models.teaching import SchoolGrade, SchoolYear


class WorkbookImportTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = get_user_model().objects.create_user(username='import-admin', role='admin')
        self.client.force_authenticate(self.admin)
        self.room = Class.objects.create(cohort='初中2024级', grade_level='初三', class_name='1班')
        year = SchoolYear.objects.create(start_year=2026)
        self.grade = SchoolGrade.objects.create(school_year=year, cohort=self.room.cohort, grade_level=self.room.grade_level)
        self.student = Student.objects.create(student_id='0001', name='测试学生', cohort=self.room.cohort,
                                              grade_level=self.room.grade_level, current_class=self.room)
        self.exam = Exam.objects.create(name='测试考试', date='2026-12-01', grade_level=self.room.cohort,
                                       participant_snapshot=[{'student_id': self.student.pk, 'class_id': self.room.pk}])
        ExamSubject.objects.create(exam=self.exam, subject_code='语文', max_score=100)
        self.score = Score.objects.create(exam=self.exam, student=self.student, subject='语文', score_value=90)

    def post(self, kind, payload):
        return self.client.post(f'/api/{kind}/workbook-import', payload, format='json')

    def test_student_preview_valid_only_and_existing_scores(self):
        payload = {'target': str(self.grade.pk), 'overwrite': True, 'rows': [
            {'row': 2, 'number': '0001', 'name': '修改名字', 'classroom': 1},
            {'row': 3, 'number': '0002', 'name': '新增学生', 'classroom': '1班'},
            {'row': 4, 'number': 3, 'name': '数字学号', 'classroom': '1班'},
        ]}
        preview = self.post('students', payload).json()
        self.assertEqual(preview['counts'], dict(add=1, update=1, skip=0, error=1))
        self.student.refresh_from_db()
        self.assertEqual(self.student.name, '测试学生')
        self.assertEqual(self.post('students', {**payload, 'token': preview['token']}).status_code, 400)
        response = self.post('students', {**payload, 'token': preview['token'], 'valid_only': True, 'confirm_updates': True})
        self.assertEqual(response.status_code, 200, response.data)
        self.student.refresh_from_db()
        self.assertEqual(self.student.name, '修改名字')
        self.score.refresh_from_db()
        self.assertEqual(self.score.score_value, 90)
        self.assertTrue(Student.objects.filter(student_id='0002').exists())

    def test_student_targets_only_use_teaching_settings(self):
        old_room = Class.objects.create(cohort='初中2023级', grade_level='初三', class_name='1班')
        data = self.client.get('/api/students/workbook-import').json()
        self.assertEqual([item['value'] for item in data['targets']], [str(self.grade.pk)])
        self.assertEqual([item['id'] for item in data['classes']], [self.room.pk])
        self.assertEqual(self.post('students', {
            'target': f'{old_room.cohort}|{old_room.grade_level}',
            'rows': [{'row': 2, 'number': '0002', 'name': '未配置届别', 'classroom': '1班'}],
        }).status_code, 400)

    def test_full_student_template_and_optional_metadata(self):
        response = self.client.get('/api/students/workbook-import', {'template': 1})
        self.assertEqual(response.status_code, 200)
        book = load_workbook(BytesIO(response.content), read_only=True)
        sheet = book['学生数据']
        headers = next(sheet.values)
        self.assertEqual(len(headers), 16)
        self.assertEqual(headers[0], '学号 (必填)')
        self.assertEqual(headers[-1], '毕业日期 (YYYY-MM-DD)')
        self.assertEqual(sheet.max_row, 1)
        book.close()
        payload = {'target': str(self.grade.pk), 'overwrite': True, 'rows': [{
            'row': 2, 'number': '0001', 'name': '测试学生', 'classroom': '1班',
            'gender': '女', 'entry_date': '2024/9/1', 'student_enrollment_number': '0008',
            'section': '初中', 'cohort_year': 2023, 'grade_level': '初三',
        }]}
        self.assertEqual(self.post('students', payload).json()['counts']['error'], 1)
        payload['rows'][0]['cohort_year'] = 2024
        preview = self.post('students', payload).json()
        response = self.post('students', {**payload, 'token': preview['token'], 'confirm_updates': True})
        self.assertEqual(response.status_code, 200, response.data)
        self.student.refresh_from_db()
        self.assertEqual(self.student.gender, '女')
        self.assertEqual(str(self.student.entry_date), '2024-09-01')
        self.assertEqual(self.student.student_enrollment_number, '0008')

    def test_score_defaults_and_stale_preview(self):
        payload = {'target': str(self.exam.pk), 'rows': [{'row': 2, 'number': '0001', 'scores': {'语文': 0}}]}
        self.assertEqual(self.post('scores', payload).json()['counts']['skip'], 1)
        payload['overwrite'] = True
        preview = self.post('scores', payload).json()
        self.assertEqual(preview['zero_count'], 1)
        confirm = {**payload, 'token': preview['token'], 'confirm_updates': True}
        self.assertEqual(self.post('scores', confirm).status_code, 400)
        Score.objects.filter(pk=self.score.pk).update(score_value=80)
        self.assertEqual(self.post('scores', {**confirm, 'confirm_zero': True}).status_code, 409)
        self.score.refresh_from_db()
        self.assertEqual(self.score.score_value, 80)
        preview = self.post('scores', payload).json()
        response = self.post('scores', {**confirm, 'token': preview['token'], 'confirm_zero': True})
        self.assertEqual(response.status_code, 200, response.data)
        self.score.refresh_from_db()
        self.assertEqual(self.score.score_value, 0)
        payload['rows'][0]['scores']['语文'] = ''
        self.assertEqual(self.post('scores', payload).json()['counts']['skip'], 1)

    def test_scores_outside_teacher_scope_are_not_importable(self):
        manager = get_user_model().objects.create_user(username='manager', role='grade_manager', managed_grade='初一')
        self.client.force_authenticate(manager)
        self.assertEqual(self.client.get('/api/scores/workbook-import').json()['targets'], [])
        response = self.post('scores', {'target': str(self.exam.pk), 'rows': [{'row': 2, 'number': '0001', 'scores': {'语文': 99}}]})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.post('students', {}).status_code, 403)

    def test_recreated_student_can_import_absence_without_rewriting_blanks(self):
        self.exam.participant_snapshot = [{'student_number': '0001', 'class_id': self.room.pk}]
        self.exam.save(update_fields=['participant_snapshot'])
        old_pk = self.student.pk
        self.student.delete()
        student = Student.objects.create(student_id='0001', name='重建学生', cohort=self.room.cohort,
                                         current_class=self.room)
        self.assertNotEqual(student.pk, old_pk)
        ExamSubject.objects.create(exam=self.exam, subject_code='数学', max_score=100)
        for index, marker in enumerate(('AB', 'absent', '缺考')):
            if index:
                Score.objects.filter(exam=self.exam, student=student).update(score_value=88)
            payload = {'target': str(self.exam.pk), 'overwrite': True, 'rows': [
                {'row': 2, 'number': '0001', 'scores': {'语文': marker, '数学': ''}},
            ]}
            preview = self.post('scores', payload).json()
            self.assertEqual(preview['zero_count'], 0)
            with self.settings(SCORE_RANKING_INLINE=True), self.captureOnCommitCallbacks(execute=True):
                response = self.post('scores', {**payload, 'token': preview['token'], 'confirm_updates': True})
            self.assertEqual(response.status_code, 200, response.data)
        scores = Score.objects.filter(exam=self.exam, student=student)
        self.assertEqual(list(scores.values_list('subject', 'score_value')), [('语文', None)])
        self.assertIsNone(scores.get().grade_rank_in_subject)

    def test_stale_snapshot_reports_exam_level_error(self):
        Score.objects.filter(exam=self.exam).delete()
        self.exam.participant_snapshot = [{'student_id': 999999, 'class_id': self.room.pk, 'class_name': '1班'}]
        self.exam.save()
        response = self.post('scores', {'target': str(self.exam.pk), 'rows': [
            {'row': 2, 'number': '0001', 'scores': {'语文': 88}},
        ]})
        self.assertEqual(response.status_code, 400)
        message = response.json()['message']
        self.assertIn('应考名单快照已失效', message)
        template = self.client.get('/api/scores/workbook-import', {'template': 1, 'target': str(self.exam.pk)})
        self.assertEqual(template.status_code, 400)
        self.assertIn('应考名单快照已失效', template.json()['message'])
