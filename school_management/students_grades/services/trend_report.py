from collections import defaultdict
from decimal import Decimal, ROUND_CEILING
import re

from django.db.models import Prefetch

from ..models import Class, Exam, ExamSubject, Score, Student
from ..models.teaching import SchoolGrade, default_exam_rules
from .class_snapshot import effective_score, ranks


def trend_catalog(allowed_ids, cohort=None):
    classrooms = Class.objects.all()
    if allowed_ids is not None:
        classrooms = classrooms.filter(pk__in=allowed_ids)
    if cohort:
        classrooms = classrooms.filter(cohort=cohort)
    rooms = {pk: (code, name) for pk, code, name in classrooms.values_list('pk', 'cohort', 'class_name')}
    exams = Exam.objects.filter(grade_level__in={code for code, _ in rooms.values()}).order_by('date', 'pk')
    exams = list(exams.prefetch_related(Prefetch('exam_subjects', queryset=ExamSubject.objects.order_by('pk'))))
    legacy = defaultdict(set)
    for exam_id, room_id in Score.objects.filter(
        exam_id__in=[exam.pk for exam in exams if exam.participant_snapshot is None],
        student__current_class_id__in=rooms,
    ).order_by().values_list('exam_id', 'student__current_class_id').distinct():
        legacy[exam_id].add(room_id)
    catalog = defaultdict(list)
    for exam in exams:
        historical = exam.participant_snapshot is not None
        rows = exam.participant_snapshot if historical else [{'class_id': pk} for pk in legacy[exam.pk]]
        names = {row.get('class_name') or rooms[row['class_id']][1] for row in rows
                 if row['class_id'] in rooms and rooms[row['class_id']][0] == exam.grade_level}
        if names:
            catalog[exam.grade_level].append((exam, names))
    return catalog, rooms


def trend_options(allowed_ids):
    catalog, _ = trend_catalog(allowed_ids)
    labels = {}
    for cohort, level in SchoolGrade.objects.filter(cohort__in=catalog).order_by('-school_year__start_year').values_list('cohort', 'grade_level'):
        labels.setdefault(cohort, level)
    def room_order(name):
        number = re.search(r'\d+', name)
        return (int(number[0]) if number else float('inf'), name)
    return {'grades': [
        {'cohort': cohort, 'label': f'{labels[cohort]}（{cohort}）' if cohort in labels else cohort,
         'classes': sorted(set().union(*(names for _, names in entries)), key=room_order),
         'exams': [exam_label(exam) for exam, _ in entries]}
        for cohort, entries in sorted(catalog.items(), reverse=True)
    ]}


def exam_label(exam):
    return {'id': exam.pk, 'name': exam.name, 'date': exam.date, 'historical': exam.participant_snapshot is not None}


def trend_report(exams, rooms, class_name):
    legacy_rooms = dict(Student.objects.filter(current_class_id__in=rooms).values_list('pk', 'current_class_id'))
    rosters = {exam.pk: exam.resolved_participants({pk for pk, (cohort, _) in rooms.items() if cohort == exam.grade_level})
               for exam in exams}
    allowed_students = set(legacy_rooms).union(*(roster for roster in rosters.values() if roster is not None))
    raw_marks = defaultdict(lambda: defaultdict(dict))
    for eid, sid, code, value in Score.objects.filter(exam__in=exams, student_id__in=allowed_students).order_by().values_list(
        'exam_id', 'student_id', 'subject', 'score_value',
    ):
        raw_marks[eid][sid][code] = value
    points, rank_rows = [], []
    subjects = {'total': '总分'}
    streaks = {}
    visible_ids = set()
    for exam in exams:
        marks = raw_marks[exam.pk]
        roster = rosters[exam.pk]
        if roster is None:
            roster = {pk: {'class_id': legacy_rooms[pk]} for pk in marks
                      if pk in legacy_rooms and rooms[legacy_rooms[pk]][0] == exam.grade_level}
        names = {pk: row.get('class_name') or rooms[row['class_id']][1] for pk, row in roster.items()}
        selected = {pk for pk, name in names.items() if not class_name or name == class_name}
        visible_ids.update(selected)
        rules = {**default_exam_rules(), **exam.rules_snapshot}
        specs = [(s.subject_code, s.subject_name, s.max_score, s.include_total) for s in exam.exam_subjects.all()]
        if not specs and exam.participant_snapshot is None:
            defaults = exam.get_default_subjects_config()
            specs = [(code, code, Decimal(defaults.get(code, 100)), True)
                     for code in sorted({code for pk in roster for code in marks.get(pk, {})})]
        included = [code for code, _, _, use in specs if use]
        maxima = {code: maximum for code, _, maximum, _ in specs}
        definitions = [('total', '总分', sum(maxima[code] for code in included)), *((code, name, maximum) for code, name, maximum, _ in specs)]
        subjects.update((code, name) for code, name, _ in definitions)
        values, recorded = defaultdict(dict), defaultdict(dict)
        for pk in roster:
            for code, raw in marks.get(pk, {}).items():
                value = effective_score(exam, raw)
                if value is not None:
                    values[code][pk] = value
                if raw is not None:
                    recorded[code][pk] = raw
            for pool in (values, recorded):
                if included and all(pk in pool[code] for code in included):
                    pool['total'][pk] = sum(pool[code][pk] for code in included)

        metrics, next_streaks = {}, {}
        for code, _, maximum in definitions:
            scores = [values[code][pk] for pk in selected if pk in values[code]]
            mean = sum(scores) / len(scores) if scores else None
            thresholds = {key: Decimal(str(rules[key])) * maximum / 100 for key in ('pass', 'good', 'excellent', 'low')}
            rates = {key: 100 * sum(score < limit if key == 'low' else score >= limit for score in scores) / len(scores)
                     if scores else None for key, limit in thresholds.items()}
            signature = tuple((part, float(maxima[part])) for part in sorted(included)) if code == 'total' else ((code, float(maximum)),)
            metrics[code] = {'max': float(maximum), 'mean': float(mean) if mean is not None else None,
                             'mean_rate': float(mean * 100 / maximum) if mean is not None and maximum else None,
                             'valid': len(scores), 'rates': rates, 'signature': signature}
            if maximum:
                for pk in selected.intersection(recorded[code]):
                    score = recorded[code][pk]
                    if score < thresholds['pass']:
                        key = (pk, code)
                        evidence = streaks.get(key, [])
                        evidence.append({'exam': exam.name, 'score': float(score),
                                         'pass': float(thresholds['pass'].quantize(Decimal('.01'), rounding=ROUND_CEILING))})
                        next_streaks[key] = evidence
        streaks = next_streaks

        dense = rules['rank_mode'] == 'dense'
        totals = values['total']
        grade_ranks = ranks(totals, dense)
        by_room = defaultdict(dict)
        for pk, value in totals.items():
            by_room[roster[pk]['class_id']][pk] = value
        class_ranks = {pk: rank for pool in by_room.values() for pk, rank in ranks(pool, dense).items()}
        rank_rows.append({pk: {'class_name': names[pk] if pk in selected else None,
                               'grade': grade_ranks.get(pk), 'class': class_ranks.get(pk)} for pk in roster})
        rule_note = f"优秀≥{rules['excellent']}%，良好≥{rules['good']}%，及格≥{rules['pass']}%，低分<{rules['low']}%；"
        rule_note += '缺考计零' if rules['absent_mode'] == 'zero' else '缺考不计零'
        points.append({**exam_label(exam), 'participants': len(selected), 'metrics': metrics, 'rules': rule_note})

    # Return ranks only for students seen within the selected historical scope.
    students = dict(Student.objects.filter(pk__in=visible_ids).values_list('pk', 'name'))
    failures = [{'id': pk, 'name': students[pk], 'class_name': rank_rows[-1][pk]['class_name'],
                 'code': code, 'count': len(evidence), 'evidence': evidence}
                for (pk, code), evidence in streaks.items() if len(evidence) >= 2 and pk in students]
    latest = {**default_exam_rules(), **exams[-1].rules_snapshot}
    return {'points': points, 'subjects': list(subjects.items()), 'students': students, 'failures': failures,
            'thresholds': {key: latest[f'rank_alert_{key}'] for key in ('grade', 'class')},
            'rank_rows': [{pk: row for pk, row in entry.items() if pk in students} for entry in rank_rows]}
