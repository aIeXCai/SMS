from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from school_management.students_grades.models import Class, Exam, Score, Student
from school_management.students_grades.models.teaching import SchoolGrade, SchoolYear, default_exam_rules
from school_management.students_grades.tasks import update_grade_rankings_optimized


class TeachingSettingsTests(TestCase):
    def setUp(self):
        self.url = reverse('teaching-settings')
        self.client = APIClient()
        self.admin = get_user_model().objects.create_user(username='test_teaching_admin', role='admin')
        self.teacher = get_user_model().objects.create_user(username='test_teaching_teacher', role='subject_teacher')
        self.client.force_authenticate(self.admin)

    def test_creates_terms_and_persists_current_term(self):
        response = self.client.post(self.url, {'start_year': 2026}, format='json')
        self.assertEqual(response.status_code, 201)
        terms = response.json()['terms']
        self.assertEqual(
            [(term['name'], term['start_date'], term['end_date']) for term in terms],
            [('上学期', '2026-09-01', '2027-01-31'), ('下学期', '2027-02-01', '2027-08-31')],
        )
        self.assertIsNone(self.client.get(self.url).json()['current_term_id'])
        for term in terms:
            response = self.client.patch(self.url, {'current_term_id': term['id']}, format='json')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(self.client.get(self.url).json()['current_term_id'], term['id'])
        self.assertEqual(self.client.post(self.url, {'start_year': 2026}).status_code, 409)
        self.assertEqual(len(self.client.get(self.url).json()['school_years']), 1)

    def test_invalid_year_and_term_are_rejected(self):
        self.assertEqual(self.client.post(self.url, {'start_year': 9999}).status_code, 400)
        self.assertEqual(self.client.patch(self.url, {'current_term_id': 99999}).status_code, 400)

    def test_teacher_can_read_but_cannot_write(self):
        self.client.force_authenticate(self.teacher)
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.assertEqual(self.client.post(self.url, {'start_year': 2026}).status_code, 403)
        self.assertEqual(self.client.patch(self.url, {'current_term_id': 1}).status_code, 403)

    def test_anonymous_cannot_read(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_historical_exam_borrows_later_roster_without_moving_students(self):
        year = SchoolYear.objects.create(start_year=2026)
        cohort = '初中2024级'
        source = SchoolGrade.objects.create(school_year=year, cohort=cohort, grade_level='初三')
        room = Class.objects.create(cohort=cohort, grade_level='初三', class_name='1班')
        student = Student.objects.create(student_id='0001', name='测试学生', cohort=cohort,
                                         grade_level='初三', current_class=room)
        Student.objects.create(student_id='0002', name='已毕业', cohort=cohort, status='毕业', current_class=room)
        date = '2025-11-10'
        preview_url = '/api/exams/historical-roster'
        self.client.force_authenticate(self.teacher)
        self.assertEqual(self.client.get(preview_url, {'cohort': cohort, 'date': date}).status_code, 403)
        self.client.force_authenticate(self.admin)
        preview = self.client.get(preview_url, {'cohort': cohort, 'date': date})
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(preview.json(), {
            'academic_year': '2025-2026', 'grade_level': '初二', 'source_id': source.pk,
            'source_year': '2026-2027', 'source_grade': '初三', 'count': 1, 'class_count': 1,
            'creates_school_year': True, 'creates_grade': True,
        })
        self.assertFalse(SchoolYear.objects.filter(start_year=2025).exists())
        payload = {'name': '历史期中', 'date': date, 'academic_year': '2025-2026', 'grade_level': cohort,
                   'subjects': [{'subject_code': '语文', 'max_score': 100}]}
        self.assertEqual(self.client.post('/api/exams', payload, format='json').status_code, 400)
        wrong_source = self.client.post('/api/exams', {**payload, 'roster_source_grade_id': source.pk + 100}, format='json')
        self.assertEqual(wrong_source.status_code, 400)
        self.assertFalse(SchoolYear.objects.filter(start_year=2025).exists())
        result = self.client.post('/api/exams', {**payload, 'roster_source_grade_id': source.pk}, format='json')
        self.assertEqual(result.status_code, 201, result.data)
        exam = Exam.objects.get(pk=result.json()['id'])
        self.assertEqual(exam.participant_ids(), [student.pk])
        self.assertEqual(exam.participant_snapshot[0]['roster_source'], {'academic_year': '2026-2027', 'grade_level': '初三'})
        self.assertEqual(SchoolGrade.objects.get(school_year__start_year=2025, cohort=cohort).grade_level, '初二')
        self.assertEqual(SchoolYear.objects.get(start_year=2025).terms.count(), 2)
        student.refresh_from_db()
        self.assertEqual((student.cohort, student.grade_level, student.current_class_id), (cohort, '初三', room.pk))
        self.assertEqual(Class.objects.count(), 1)
        report = self.client.get('/api/scores/class-analysis-single', {'exam': exam.pk, 'selected_classes': room.pk})
        self.assertEqual(report.json()['data']['roster_source']['grade_level'], '初三')
        import_preview = self.client.post('/api/scores/workbook-import', {
            'target': str(exam.pk), 'rows': [{'row': 2, 'number': '0001', 'scores': {'语文': 88}}],
        }, format='json')
        self.assertEqual(import_preview.status_code, 200, import_preview.data)
        self.assertEqual(import_preview.json()['counts']['add'], 1)

    def test_management_filters_read_teaching_settings_without_exam_or_student_data(self):
        year = SchoolYear.objects.create(start_year=2026)
        prior_year = SchoolYear.objects.create(start_year=2025)
        SchoolGrade.objects.create(school_year=year, cohort='初中2024级', grade_level='初三')
        SchoolGrade.objects.create(school_year=prior_year, cohort='初中2024级', grade_level='初二')
        SchoolGrade.objects.create(school_year=year, cohort='初中2026级', grade_level='初一')
        Class.objects.create(cohort='初中2023级', grade_level='初三', class_name='1班')
        room = Class.objects.create(cohort='初中2024级', grade_level='初三', class_name='1班')
        for path in ('/api/exams/options', '/api/scores/options'):
            data = self.client.get(path).json()
            self.assertEqual([row['value'] for row in data['academic_years']], ['2026-2027', '2025-2026'])
            self.assertCountEqual([row['value'] for row in data['grade_levels']], ['初中2024级', '初中2026级'])
            self.assertEqual(data['grades_by_year']['2025-2026'][0]['label'], '初二 · 初中2024级')
        stats = self.client.get('/api/students/stats').json()
        self.assertCountEqual(stats['cohort_choices'], ['初中2024级', '初中2026级'])
        room.subject_teachers.add(self.teacher)
        self.client.force_authenticate(self.teacher)
        options = self.client.get('/api/scores/options').json()
        self.assertEqual([row['value'] for row in options['grade_levels']], ['初中2024级'])

    def test_analysis_options_follow_configured_years_grades_and_exam_classes(self):
        year = SchoolYear.objects.create(start_year=2026)
        old_year = SchoolYear.objects.create(start_year=2025)
        cohort = '初中2024级'
        SchoolGrade.objects.create(school_year=year, cohort=cohort, grade_level='初三')
        SchoolGrade.objects.create(school_year=old_year, cohort=cohort, grade_level='初二')
        rooms = [Class.objects.create(cohort=cohort, grade_level='初三', class_name=f'{i}班', active=i != 3)
                 for i in range(1, 5)]
        unconfigured = Class.objects.create(cohort='初中2023级', grade_level='初三', class_name='1班')
        exam = Exam.objects.create(name='期中', date='2026-11-01', academic_year='2026-2027', grade_level=cohort,
                                   participant_snapshot=[{'class_id': room.pk} for room in rooms[:3]])
        Exam.objects.create(name='未配置考试', date='2027-11-01', academic_year='2027-2028', grade_level=cohort)
        Exam.objects.create(name='未配置年级考试', date='2026-11-02', academic_year='2026-2027', grade_level=unconfigured.cohort)
        url = '/api/scores/class-analysis-options'
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data['academic_years'], ['2026-2027', '2025-2026'])
        self.assertEqual([(row['academic_year'], row['grade_level']) for row in data['grades']],
                         [('2026-2027', '初三'), ('2025-2026', '初二')])
        self.assertCountEqual([row['id'] for row in data['classes']], [rooms[i].pk for i in (0, 1, 3)])
        self.assertEqual([(row['id'], row['class_ids']) for row in data['exams']], [(exam.pk, [rooms[0].pk, rooms[1].pk])])
        report = self.client.get('/api/scores/class-analysis-grade', {
            'academic_year': '2026-2027', 'exam': exam.pk, 'grade_level': cohort, 'class_selection': 'all',
        })
        self.assertEqual(report.status_code, 200)
        self.assertEqual(report.json()['data']['total_classes'], 2)
        rooms[0].subject_teachers.add(self.teacher)
        self.client.force_authenticate(self.teacher)
        data = self.client.get(url).json()
        self.assertEqual([row['id'] for row in data['classes']], [rooms[0].pk])
        self.assertEqual(data['exams'][0]['class_ids'], [rooms[0].pk])
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(url).status_code, 401)

    def test_school_settings_drive_exam_snapshot_and_rankings(self):
        year = self.client.post(self.url, {'start_year': 2026}).json()
        grade = self.client.post(self.url + '/grades', {
            'school_year': year['id'], 'grade_level': '初三', 'cohort': '初中2024级',
        })
        self.assertEqual(grade.status_code, 201, grade.data)
        self.client.patch(self.url, {'current_term_id': year['terms'][0]['id']})
        grade_id = grade.json()['id']
        self.assertEqual(self.client.post(self.url + '/classes', {'grade_id': grade_id, 'start': 1, 'end': 2}).json(), {'created': 2})
        room = Class.objects.get(cohort='初中2024级', class_name='1班')
        disabled = Class.objects.get(cohort='初中2024级', class_name='2班')
        self.assertEqual(self.client.patch(self.url + '/classes', {'grade_id': grade_id, 'class_ids': [disabled.pk], 'active': False}).status_code, 200)
        students = [
            Student.objects.create(student_id=f'S{i}', name=f'学生{i}', current_class=classroom, cohort='初中2024级')
            for i, classroom in enumerate([room, room, room, disabled])
        ]
        rules = {**default_exam_rules(), 'rank_mode': 'dense'}
        self.assertEqual(self.client.put(self.url + '/rules', rules, format='json').status_code, 200)
        for code, include in [('语文', True), ('体育', False)]:
            self.assertEqual(self.client.post(self.url + '/subjects', {
                'code': code, 'include_total': include, 'max_score': 99, 'active': True,
            }, format='json').status_code, 200)
        defaults = self.client.get('/api/exams/default-subjects', {'academic_year': '2026-2027', 'grade_level': '初中2024级'})
        self.assertIn({'subject_code': '语文', 'max_score': 99}, defaults.json()['subjects'])
        response = self.client.post('/api/exams', {
            'name': '期中', 'academic_year': '2026-2027', 'date': '2026-11-01', 'grade_level': '初中2024级',
            'subjects': [{'subject_code': code, 'max_score': 99} for code in ('语文', '体育')],
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        exam = Exam.objects.get(pk=response.json()['id'])
        self.assertCountEqual(exam.participant_ids(), [student.pk for student in students[:3]])
        self.assertFalse(exam.exam_subjects.get(subject_code='体育').include_total)
        self.client.put(self.url + '/rules', default_exam_rules(), format='json')
        exam.refresh_from_db()
        self.assertEqual(exam.rules_snapshot['rank_mode'], 'dense')
        for student, chinese, pe in zip(students, (90, 90, 80, 99), (10, 20, 99, 99)):
            Score.objects.create(student=student, exam=exam, subject='语文', score_value=chinese)
            Score.objects.create(student=student, exam=exam, subject='体育', score_value=pe)
        students[2].current_class = disabled
        students[2].save(update_fields=['current_class'])
        update_grade_rankings_optimized(exam, exam.grade_level)
        scores = Score.objects.filter(exam=exam, subject='语文').order_by('student__student_id')
        self.assertEqual(list(scores.values_list('total_score_rank_in_grade', flat=True)), [1, 1, 2, 999])
        self.assertEqual(list(scores.values_list('total_score_rank_in_class', flat=True)), [1, 1, 2, 999])

    def test_catalog_writes_require_teacher_settings_permissions(self):
        self.client.force_authenticate(self.teacher)
        for resource, method in [('grades', 'post'), ('classes', 'patch'), ('subjects', 'post'), ('rules', 'put')]:
            response = getattr(self.client, method)(f'{self.url}/{resource}', {}, format='json')
            self.assertEqual(response.status_code, 403)
