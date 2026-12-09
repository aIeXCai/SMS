from collections import defaultdict
from functools import reduce
from operator import or_

from django.db.models import Q

from ..models.score import Score, SUBJECT_CHOICES as SCORE_SUBJECT_CHOICES
from ..models.student import GRADE_LEVEL_CHOICES
from .score_access_service import ScoreAccessService
from .class_snapshot import exam_subjects, exam_values


class ScoreQueryService:
    """成绩查询聚合服务。"""

    @staticmethod
    def filter_scores(request):
        scores = Score.objects.select_related('student', 'student__current_class', 'exam').defer(
            'exam__participant_snapshot',
        ).exclude(
            student__status='毕业'
        ).order_by(
            'student__student_id', 'exam__date', 'subject'
        )
        scores = ScoreAccessService.scope_scores(request.user, scores)

        student_id_filter = request.query_params.get('student_id_filter')
        student_name_filter = request.query_params.get('student_name_filter')
        exam_filter = request.query_params.get('exam_filter')
        subject_filter = request.query_params.get('subject_filter')
        subject_filters = request.query_params.getlist('subject_filters')
        subject_multi = request.query_params.getlist('subject')
        grade_filter = request.query_params.get('grade_filter')
        class_filter = request.query_params.get('class_filter')
        academic_year_filter = request.query_params.get('academic_year_filter')
        date_from_filter = request.query_params.get('date_from_filter')
        date_to_filter = request.query_params.get('date_to_filter')

        if subject_filter and isinstance(subject_filter, str) and ',' in subject_filter:
            subject_filters.extend([x.strip() for x in subject_filter.split(',') if x.strip()])
        if subject_multi:
            subject_filters.extend([x for x in subject_multi if x])

        if student_id_filter:
            scores = scores.filter(student__student_id__icontains=student_id_filter)
        if student_name_filter:
            scores = scores.filter(student__name__icontains=student_name_filter)
        if exam_filter:
            scores = scores.filter(exam__pk=exam_filter)
        if subject_filters:
            scores = scores.filter(subject__in=list(set(subject_filters)))
        elif subject_filter:
            scores = scores.filter(subject=subject_filter)
        if grade_filter:
            scores = scores.filter(student__cohort=grade_filter)
        if class_filter:
            scores = scores.filter(student__current_class__class_name=class_filter)
        if academic_year_filter:
            scores = scores.filter(exam__academic_year=academic_year_filter)
        if date_from_filter:
            scores = scores.filter(exam__date__gte=date_from_filter)
        if date_to_filter:
            scores = scores.filter(exam__date__lte=date_to_filter)

        return scores

    @staticmethod
    def page_groups(scores, request):
        sort_by = request.query_params.get('sort_by')
        subject_sort = request.query_params.get('subject_sort')
        if subject_sort or sort_by in {'total_score_desc', 'total_score_asc', 'student_name', 'exam_date', 'grade_rank'}:
            return None
        return scores.order_by('student__student_id', 'exam__date', 'exam_id').values_list(
            'student_id', 'exam_id',
        ).distinct()

    @staticmethod
    def aggregate_page(scores, pairs):
        by_exam = defaultdict(list)
        for student_id, exam_id in pairs:
            by_exam[exam_id].append(student_id)
        if not by_exam:
            return []
        page_filter = reduce(or_, (Q(exam_id=exam_id, student_id__in=ids) for exam_id, ids in by_exam.items()))
        rows = ScoreQueryService.aggregate_rows(scores.filter(page_filter))
        indexed = {(row['student_id'], row['exam_id']): row for row in rows}
        return [indexed[pair] for pair in pairs if pair in indexed]

    @staticmethod
    def aggregate_rows(scores):
        grade_label_map = {value: label for value, label in GRADE_LEVEL_CHOICES}
        aggregated_data = defaultdict(lambda: {
            'student_obj': None,
            'class_obj': None,
            'exam_obj': None,
            'scores': {},
            'legacy_total': None,
            'grade_rank': None,
        })

        snapshot_exams = {}
        snapshot_students = defaultdict(set)
        for score in scores:
            key = (score.student.pk, score.exam.pk)
            if aggregated_data[key]['student_obj'] is None:
                aggregated_data[key]['student_obj'] = score.student
                aggregated_data[key]['class_obj'] = score.student.current_class
                aggregated_data[key]['exam_obj'] = score.exam
                aggregated_data[key]['grade_rank'] = score.total_score_rank_in_grade
            aggregated_data[key]['scores'][score.subject] = '缺考' if score.score_value is None else float(score.score_value)
            if score.exam.rules_snapshot:
                snapshot_exams[score.exam_id] = score.exam
                snapshot_students[score.exam_id].add(score.student_id)
            if score.score_value is not None:
                entry = aggregated_data[key]
                entry['legacy_total'] = (entry['legacy_total'] or 0) + score.score_value

        snapshot_totals = {
            exam_id: exam_values(exam, snapshot_students[exam_id], exam_subjects(exam))[1]
            for exam_id, exam in snapshot_exams.items()
        }

        rows = []
        for _, data in aggregated_data.items():
            student = data['student_obj']
            class_obj = data['class_obj']
            exam = data['exam_obj']
            total = snapshot_totals[exam.pk].get(student.pk) if exam.pk in snapshot_totals else data['legacy_total']
            rows.append({
                'record_key': f"{student.pk}_{exam.pk}",
                'student_id': student.pk,
                'exam_id': exam.pk,
                'student': {
                    'student_id': student.student_id,
                    'name': student.name,
                    'cohort': student.cohort or '',
                    'grade_level': student.grade_level,
                    'grade_level_display': grade_label_map.get(student.grade_level, student.grade_level),
                },
                'class': {
                    'class_name': class_obj.class_name if class_obj else None,
                },
                'exam': {
                    'id': exam.pk,
                    'name': exam.name,
                    'academic_year': exam.academic_year,
                    'date': exam.date.strftime('%Y-%m-%d') if exam.date else '',
                },
                'scores': data['scores'],
                'total_score': round(float(total), exam.rules_snapshot.get('decimals', 2)) if total is not None else None,
                'grade_rank': data['grade_rank'],
            })
        return rows

    @staticmethod
    def sort_rows(rows, request):
        sort_by = request.query_params.get('sort_by')
        subject_sort = request.query_params.get('subject_sort')
        sort_order = request.query_params.get('sort_order', 'desc')
        reverse = sort_order == 'desc'

        def sort_marks(get_value, descending):
            def sort_key(row):
                value = get_value(row)
                if not isinstance(value, (float, int)):
                    return (1, 0)
                return (0, -value if descending else value)
            rows.sort(key=sort_key)

        if subject_sort:
            if subject_sort == 'total_score':
                sort_marks(lambda row: row.get('total_score'), reverse)
            elif subject_sort == 'grade_rank':
                rows.sort(
                    key=lambda x: (x.get('grade_rank') is None, x.get('grade_rank') if x.get('grade_rank') is not None else 999999),
                    reverse=reverse,
                )
            else:
                sort_marks(lambda row: row['scores'].get(subject_sort), reverse)
            return rows

        if sort_by == 'total_score_desc':
            sort_marks(lambda row: row.get('total_score'), True)
        elif sort_by == 'total_score_asc':
            sort_marks(lambda row: row.get('total_score'), False)
        elif sort_by == 'student_name':
            rows.sort(key=lambda x: x.get('student', {}).get('name') or '')
        elif sort_by == 'exam_date':
            rows.sort(key=lambda x: x.get('exam', {}).get('date') or '', reverse=True)
        elif sort_by == 'grade_rank':
            rows.sort(key=lambda x: x.get('grade_rank') if x.get('grade_rank') is not None else 999999)

        return rows

    @staticmethod
    def resolve_subjects(rows, dynamic_subjects):
        subject_order = [value for value, _ in SCORE_SUBJECT_CHOICES]
        if dynamic_subjects in ['1', 'true', 'True']:
            subject_set = set()
            for row in rows:
                subject_set.update(row.get('scores', {}).keys())
            return [subject for subject in subject_order if subject in subject_set]
        return subject_order

    @staticmethod
    def resolve_query_subjects(scores, dynamic_subjects):
        if dynamic_subjects not in {'1', 'true', 'True'}:
            return ScoreQueryService.resolve_subjects([], dynamic_subjects)
        codes = set(scores.order_by().values_list('subject', flat=True).distinct())
        return [code for code, _ in SCORE_SUBJECT_CHOICES if code in codes]
