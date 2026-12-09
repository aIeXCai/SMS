from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from io import BytesIO
from openpyxl import Workbook, load_workbook

from ..models import Class, Exam, ExamSubject, Score, Student
from ..tasks import update_grade_rankings_optimized
from ..services.analysis_service import analyze_grade, analyze_multiple_classes
from ..services.score_analysis_service import ScoreAnalysisService
from ..services.score_query_service import ScoreQueryService
from ..services.score_workbook_service import ScoreWorkbookService
from ..services.student_analysis_export import StudentAnalysisExportService


class ClassSnapshotTests(TestCase):
    def setUp(self):
        self.cohort = '初中2024级'
        self.room = Class.objects.create(cohort=self.cohort, grade_level='初三', class_name='1班')
        self.other = Class.objects.create(cohort=self.cohort, grade_level='初三', class_name='2班')
        self.students = [
            Student.objects.create(student_id=f'000{i}', name=f'虚构学生{i}', cohort=self.cohort, current_class=room)
            for i, room in enumerate([self.room, self.room, self.room, self.other])
        ]
        self.exam = Exam.objects.create(
            name='虚构期中', date='2026-11-01', grade_level=self.cohort,
            participant_snapshot=[
                {'student_id': student.pk, 'class_id': student.current_class_id, 'class_name': student.current_class.class_name}
                for student in self.students
            ],
            rules_snapshot={'rank_mode': 'dense', 'bands': [0, 60, 100]},
        )
        for code in ('语文', '数学'):
            ExamSubject.objects.create(exam=self.exam, subject_code=code, subject_name=code, max_score=100)
        for student, scores in zip(self.students, [(0, 100), (75, 25), (75, None), (90, 90)]):
            for code, score in zip(('语文', '数学'), scores):
                if score is not None:
                    Score.objects.create(exam=self.exam, student=student, subject=code, score_value=score)
        self.teacher = get_user_model().objects.create_user(username='teacher', role='subject_teacher')
        self.room.subject_teachers.add(self.teacher)
        self.client = APIClient()
        self.client.force_authenticate(self.teacher)

    def test_trend_uses_historical_classes_and_exam_rules(self):
        previous = Exam.objects.create(name='虚构历史考试', date='2025-10-01', academic_year='2025-2026',
                                       grade_level=self.cohort, participant_snapshot=self.exam.participant_snapshot,
                                       rules_snapshot={'absent_mode': 'zero', 'pass': 70})
        for code in ('语文', '数学'):
            ExamSubject.objects.create(exam=previous, subject_code=code, subject_name=code, max_score=120)
            for student in self.students:
                Score.objects.create(exam=previous, student=student, subject=code,
                                     score_value=None if student == self.students[0] and code == '语文' else 40)
        Student.objects.filter(pk=self.students[1].pk).update(current_class=self.other)
        Class.objects.filter(pk=self.room.pk).update(class_name='9班')
        endpoint = '/api/scores/trend-analysis'
        options = self.client.get(f'{endpoint}-options').json()['grades'][0]
        self.assertEqual(options['classes'], ['1班'])
        query = {'cohort': self.cohort, 'class_name': '1班', 'start': previous.pk, 'end': self.exam.pk}
        response = self.client.get(endpoint, query)
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        self.assertEqual([p['participants'] for p in data['points']], [3, 3])
        self.assertEqual([p['metrics']['total']['max'] for p in data['points']], [240, 200])
        self.assertEqual(data['points'][0]['metrics']['total']['valid'], 3)
        self.assertNotIn(str(self.students[3].pk), data['students'])
        total_failures = [row for row in data['failures'] if row['code'] == 'total']
        self.assertEqual([row['id'] for row in total_failures], [self.students[1].pk])
        self.assertEqual([item['pass'] for item in total_failures[0]['evidence']], [168, 120])
        self.assertEqual(self.client.get(endpoint, {**query, 'class_name': '2班'}).status_code, 404)
        self.assertEqual(self.client.get(endpoint, {**query, 'start': self.exam.pk, 'end': previous.pk}).status_code, 400)

    def test_personal_report_and_excel_share_snapshot_permissions(self):
        student = self.students[0]
        other_exam = Exam.objects.create(name='无成绩但参加', date='2026-11-29', grade_level=self.cohort,
                                        participant_snapshot=self.exam.participant_snapshot)
        ExamSubject.objects.create(exam=other_exam, subject_code='语文', subject_name='语文', max_score=120)
        endpoint = '/api/scores/student-analysis-data'
        query = {'student_id': student.pk}
        response = self.client.get(endpoint, query)
        self.assertEqual(response.status_code, 200, response.content)
        first, last = response.json()['data']['exams']
        self.assertEqual(first['grade_participants'], 3)
        self.assertEqual(first['class_name'], '1班')
        self.assertEqual(first['total_metric']['grade_mean'], 100)
        self.assertEqual(last['scores'][0]['status'], 'unrecorded')
        self.assertIsNone(last['total_score'])
        self.assertEqual(self.client.get(endpoint, {'student_id': self.students[-1].pk}).status_code, 403)
        for mode in ('current', 'history'):
            params = {'mode': mode, 'selected_exam_id': self.exam.pk}
            response = self.client.get('/api/scores/student-analysis-report-export',
                                       {**params, 'student_id': self.students[-1].pk})
            self.assertEqual(response.status_code, 403)
            response = self.client.get('/api/scores/student-analysis-report-export', {**params, **query})
            self.assertEqual(response.status_code, 200, response.content[:200])
            scoped_book = load_workbook(BytesIO(response.content), read_only=True)
            self.assertIn('仅统计当前账号授权范围', scoped_book.worksheets[0]['B3'].value)
            scoped_book.close()
        exported = self.client.get('/api/scores/student-analysis-report-export', query)
        self.assertEqual(exported.status_code, 200)
        workbook = load_workbook(BytesIO(exported.content), read_only=True)
        self.assertEqual(workbook.sheetnames, ['总览', '总分趋势', '科目明细', '科目趋势'])
        self.assertEqual(workbook['总分趋势']['C2'].value, first['total_score'])
        self.assertEqual(workbook['总分趋势']['E2'].value, first['grade_total_rank'])
        self.assertEqual(workbook['总分趋势']['F3'].value, '-')
        workbook.close()

    def report(self, classroom):
        return self.client.get('/api/scores/class-analysis-single', {
            'exam': self.exam.pk, 'selected_classes': classroom.pk,
        })

    def test_comparison_baseline_and_roster_permissions(self):
        admin = get_user_model().objects.create_user(username='comparison-admin', role='admin')
        endpoint = '/api/scores/class-analysis-comparison'
        self.client.force_authenticate(admin)
        grade = self.client.get(endpoint, {'mode': 'grade', 'exam': self.exam.pk}).json()['data']
        self.assertEqual(grade['participants'], 4)
        self.assertEqual(grade['baseline']['total']['count'], 3)
        self.assertEqual(len(grade['baseline']['total']['rank_bands']), 7)
        self.assertEqual(sum(len(band['ids']) for band in grade['baseline']['total']['histogram']), 3)
        multi = self.client.get(endpoint, {'mode': 'multi', 'exam': self.exam.pk, 'selected_classes': self.room.pk}).json()['data']
        self.assertEqual(multi['baseline']['total']['average'], grade['baseline']['total']['average'])
        self.assertEqual([group['id'] for group in multi['groups']], [self.room.pk])
        self.assertNotIn('buckets', multi['baseline']['total'])
        self.assertNotIn(self.students[-1].pk, [row['id'] for row in multi['members']])
        self.assertEqual(multi['groups'][0]['failure_bands'][-1], [self.students[2].pk])
        self.client.force_authenticate(self.teacher)
        allowed = self.client.get(endpoint, {'mode': 'grade', 'exam': self.exam.pk}).json()['data']
        self.assertEqual(allowed['participants'], 3)
        self.assertNotIn(self.students[-1].pk, [row['id'] for row in allowed['members']])
        self.assertEqual(self.client.get(endpoint, {'mode': 'multi', 'exam': self.exam.pk, 'selected_classes': self.other.pk}).status_code, 404)

    def test_snapshot_zero_missing_ties_and_permissions(self):
        Student.objects.filter(pk=self.students[0].pk).update(current_class=self.other)
        response = self.report(self.room)
        self.assertEqual(response.status_code, 200)
        data = response.json()['data']
        self.assertEqual(len(data['members']), 3)
        total, chinese, math = data['measures']
        self.assertEqual((total['count'], total['average']), (2, 100))
        self.assertEqual((chinese['count'], chinese['lowest'], math['count']), (3, 0, 2))
        self.assertEqual(len(math['histogram_bands']), 20)
        self.assertEqual(math['histogram_bands'][-1]['ids'], [self.students[0].pk])
        self.assertIn(self.students[0].pk, chinese['histogram_bands'][0]['ids'])
        self.assertEqual(sum(len(item['ids']) for item in math['histogram_bands']), math['count'])
        self.assertCountEqual(total['bands'][5]['ids'], [student.pk for student in self.students[:2]])
        self.assertEqual(total['levels'], [0, 0, 0, 2])
        self.assertEqual(data['members'][0]['subject_ranks']['数学'], 1)
        self.assertEqual([item['rank'] for item in data['members']], [1, 1, None])
        self.assertEqual([item['grade_rank'] for item in data['members']], [2, 2, None])
        self.assertEqual(self.report(self.other).status_code, 404)
        update_grade_rankings_optimized(self.exam, self.cohort)
        self.assertIsNone(Score.objects.get(student=self.students[2], exam=self.exam).total_score_rank_in_grade)

    def test_legacy_report_marks_the_current_class_basis(self):
        self.exam.participant_snapshot = None
        self.exam.save(update_fields=['participant_snapshot'])
        result = self.report(self.room).json()['data']
        self.assertFalse(result['historical'])
        self.assertTrue(all(member['grade_rank'] is None for member in result['members']))

    def test_absence_rules_and_workbook_preserve_three_states(self):
        Score.objects.filter(exam=self.exam, student=self.students[1], subject='数学').update(score_value=None)
        for mode, total_count, has_rank in [('exclude', 1, False), ('zero', 2, True)]:
            with self.subTest(mode=mode):
                self.exam.rules_snapshot.update(absent_mode=mode, decimals=2, report_title='=学业报告', teacher_name='测试老师')
                self.exam.save(update_fields=['rules_snapshot'])
                data = self.report(self.room).json()['data']
                self.assertEqual(data['measures'][0]['count'], total_count)
                members = {item['id']: item for item in data['members']}
                self.assertEqual(members[self.students[0].pk]['scores']['语文'], 0)
                self.assertEqual(members[self.students[1].pk]['absent_subjects'], ['数学'])
                self.assertNotIn('数学', members[self.students[2].pk]['scores'])
                update_grade_rankings_optimized(self.exam, self.cohort)
                mark = Score.objects.get(exam=self.exam, student=self.students[1], subject='数学')
                self.assertEqual(mark.grade_rank_in_subject is not None, has_rank)
                self.assertEqual(mark.total_score_rank_in_grade is not None, has_rank)
                self.assertEqual(analyze_multiple_classes([self.room, self.other], self.exam)['class_statistics'][0]['avg_total'],
                                 87.5 if has_rank else 100)
                self.assertEqual(analyze_grade(self.exam, self.cohort)['class_statistics'][0]['student_count'], total_count)
                analysis = ScoreAnalysisService.build_student_analysis_data(self.students[1].pk, None, self.exam.pk)
                self.assertEqual(next(item['status'] for item in analysis['exams'][0]['scores'] if item['subject_name'] == '数学'), 'absent')
                workbook = Workbook()
                payload = StudentAnalysisExportService.build_payload(analysis, [('数学', '数学')])
                StudentAnalysisExportService.build_overview_sheet(workbook, payload)
                self.assertTrue(workbook.active['A1'].value.startswith('=学业报告'))
                self.assertEqual(workbook.active['A1'].data_type, 's')
                self.assertTrue(any('测试老师' in row for row in workbook.active.values))
                rows = ScoreQueryService.aggregate_rows(Score.objects.filter(exam=self.exam))
                exported = list(ScoreWorkbookService.build_query_export_workbook(rows, ['语文', '数学']).active.values)
                values = {row[0]: row[8:10] for row in exported[1:]}
                self.assertEqual(values['0000'], (0, 100))
                self.assertEqual(values['0001'], (75, '缺考'))
                self.assertEqual(values['0002'], (75, '-'))
