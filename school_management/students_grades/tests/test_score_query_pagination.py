from datetime import date
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from ..models import Class, Exam, ExamSubject, Score, Student
from ..services.score_query_service import ScoreQueryService


class ScoreQueryPaginationTests(TestCase):
    def test_default_list_aggregates_only_the_requested_page(self):
        client = APIClient()
        client.force_authenticate(get_user_model().objects.create_user(username='tester', role='admin'))
        cohort = '初中2024级'
        room = Class.objects.create(cohort=cohort, grade_level='初三', class_name='1班')
        exam = Exam.objects.create(name='期中', grade_level=cohort, date=date(2026, 11, 1), rules_snapshot={'decimals': 1})
        for subject in ('语文', '数学'):
            ExamSubject.objects.create(exam=exam, subject_code=subject, max_score=100)
        for i in range(12):
            student = Student.objects.create(student_id=f'{i:02}', name=f'学生{i}', cohort=cohort, current_class=room)
            Score.objects.create(student=student, exam=exam, subject='语文', score_value=i)
            if i == 0:
                Score.objects.create(student=student, exam=exam, subject='数学', score_value=90)
        original = ScoreQueryService.aggregate_rows

        def aggregate(scores):
            scores = list(scores)
            self.assertEqual(len(scores), 2)
            return original(scores)

        with patch.object(ScoreQueryService, 'aggregate_rows', side_effect=aggregate):
            response = client.get('/api/scores', {'page_size': 10, 'page': 2, 'dynamic_subjects': '1'})
        self.assertEqual(response.status_code, 200, response.data)
        data = response.json()
        self.assertEqual((data['count'], data['start_index'], data['end_index']), (12, 11, 12))
        self.assertEqual(data['all_subjects'], ['语文', '数学'])
        self.assertEqual([row['student']['student_id'] for row in data['results']], ['10', '11'])
        self.assertIsNone(data['results'][0]['total_score'])

        sorted_data = client.get('/api/scores', {'page_size': 10, 'subject_sort': '语文'}).json()
        self.assertEqual(sorted_data['results'][0]['student']['student_id'], '11')
        filtered = client.get('/api/scores', {'subject_filter': '语文'}).json()
        self.assertEqual(filtered['results'][0]['total_score'], 90)
