from collections import defaultdict

from django.db.models import Q

from ..models import Exam, Score
from ..models.teaching import default_exam_rules
from .class_snapshot import effective_score, exam_subjects, ranks


def personal_exams(student, requested, allowed_ids):
    scored = Score.objects.filter(student=student).values_list('exam_id', flat=True)
    exams = Exam.objects.filter(Q(pk__in=scored) | Q(grade_level=student.cohort, participant_snapshot__isnull=False))
    if requested is not None:
        exams = exams.filter(pk__in=requested)
    for exam in exams.order_by('date', 'pk'):
        if exam.participant_snapshot is None:
            if allowed_ids is None or student.current_class_id in allowed_ids:
                yield exam, None
            continue
        if not any((row['student_number'] == student.student_id if 'student_number' in row else row.get('student_id') == student.pk)
                   for row in exam.participant_snapshot):
            continue
        roster = exam.resolved_participants(allowed_ids)
        if student.pk in roster:
            yield exam, roster


def personal_exam(exam, student, roster, allowed_ids, *, use_stored_legacy_ranks=False):
    query = Score.objects.filter(exam=exam)
    if roster is not None:
        query = query.filter(student_id__in=roster)
        room = roster[student.pk]['class_id']
        room_name = roster[student.pk].get('class_name')
    else:
        if allowed_ids is not None:
            query = query.filter(student__current_class_id__in=allowed_ids)
        room = student.current_class_id
        room_name = None
    room_name = room_name or (student.current_class.class_name if student.current_class else '未分班')
    rules = {**default_exam_rules(), **exam.rules_snapshot}
    marks, classrooms = defaultdict(dict), {}
    for pk, current_room, code, raw in query.order_by().values_list('student_id', 'student__current_class_id', 'subject', 'score_value'):
        marks[pk][code] = raw
        classrooms[pk] = roster[pk]['class_id'] if roster is not None else current_room
    class_members = {pk for pk, class_id in classrooms.items() if class_id == room} if room else set()
    subjects = exam_subjects(exam)
    if not subjects and roster is None:
        defaults = exam.get_default_subjects_config()
        subjects = [{'code': code, 'name': code, 'max': defaults.get(code, 100), 'included': True}
                    for code in sorted({code for scores in marks.values() for code in scores})]
    included = [s for s in subjects if s['included']]
    values = defaultdict(dict)
    for pk, scores in marks.items():
        for code, raw in scores.items():
            value = effective_score(exam, raw)
            if value is not None:
                values[code][pk] = value
        if included and all(pk in values[s['code']] for s in included):
            values['total'][pk] = sum(values[s['code']][pk] for s in included)

    def stats(code, maximum):
        grade = values[code]
        classroom = {pk: score for pk, score in grade.items() if pk in class_members}
        dense = rules['rank_mode'] == 'dense'
        value = grade.get(student.pk)
        return {'effective_value': float(value) if value is not None else None, 'full_score': float(maximum),
                'grade_rank': ranks(grade, dense).get(student.pk), 'class_rank': ranks(classroom, dense).get(student.pk),
                'grade_valid': len(grade), 'class_valid': len(classroom),
                'grade_mean': float(sum(grade.values()) / len(grade)) if grade else None,
                'class_mean': float(sum(classroom.values()) / len(classroom)) if classroom else None,
                'percentage': float(value) / float(maximum) * 100 if value is not None and maximum else None}

    total = stats('total', sum(s['max'] for s in included))
    stored_ranks = {}
    if use_stored_legacy_ranks and roster is None and allowed_ids is None:
        legacy_scores = list(query.filter(student=student).order_by('pk'))
        stored_ranks = {score.subject: score for score in legacy_scores}
        if legacy_scores:
            first = legacy_scores[0]
            total['grade_rank'] = first.total_score_rank_in_grade
            total['class_rank'] = first.total_score_rank_in_class
    scores = []
    own = marks.get(student.pk, {})
    for subject in subjects:
        code = subject['code']
        raw = own.get(code)
        metric = stats(code, subject['max'])
        stored = stored_ranks.get(code)
        if stored is not None:
            metric['grade_rank'] = stored.grade_rank_in_subject
            metric['class_rank'] = stored.class_rank_in_subject
        scores.append({'subject_name': code, 'label': subject['name'], 'score_value': float(raw) if raw is not None else None,
                       'status': 'unrecorded' if code not in own else 'absent' if raw is None else 'recorded',
                       **metric})
    return {'id': exam.pk, 'rules': rules, 'name': exam.name, 'academic_year': exam.academic_year,
            'exam_date': exam.date.isoformat(), 'grade_level': exam.get_grade_level_display(), 'scores': scores,
            'class_name': room_name, 'historical': roster is not None,
            'total_score': total['effective_value'], 'total_full_score': total['full_score'], 'total_metric': total,
            'total_signature': sorted((s['code'], float(s['max'])) for s in included),
            'average_score': total['effective_value'] / len(included) if total['effective_value'] is not None else None,
            'grade_total_rank': total['grade_rank'], 'class_total_rank': total['class_rank'],
            'grade_participants': len(roster) if roster is not None else len(classrooms),
            'class_participants': sum(row['class_id'] == room for row in roster.values()) if roster is not None else len(class_members)}
