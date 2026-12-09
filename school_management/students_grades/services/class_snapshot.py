from decimal import Decimal

from ..models.score import Score
from ..models.student import Student
from ..models.teaching import default_exam_rules


def ranks(values, dense=False):
    result = {}
    previous = None
    rank = 0
    for index, (pk, value) in enumerate(sorted(values.items(), key=lambda item: (-item[1], item[0])), 1):
        if value != previous:
            rank = rank + 1 if dense else index
        result[pk] = rank
        previous = value
    return result


def exam_values(exam, ids, subjects):
    marks = {}
    for pk, subject, score in Score.objects.filter(exam=exam, student_id__in=ids).values_list('student_id', 'subject', 'score_value'):
        marks.setdefault(pk, {})[subject] = effective_score(exam, score)
    codes = [subject['code'] for subject in subjects if subject['included']]
    totals = {}
    for pk, scores in marks.items():
        if codes and all(scores.get(code) is not None for code in codes):
            totals[pk] = sum(scores[code] for code in codes)
    return marks, totals


def effective_score(exam, value):
    return Decimal(0) if value is None and exam.rules_snapshot.get('absent_mode') == 'zero' else value


def band_ranges(boundaries):
    return [(lower, upper, f'{lower:g}–{upper:g}%') for lower, upper in zip(boundaries, boundaries[1:])]


def band_contains(value, maximum, lower, upper):
    value = Decimal(str(value)) * 100
    return (Decimal(str(lower)) * maximum <= value
            and (value < Decimal(str(upper)) * maximum or upper == 100 and value == maximum * 100))


def total_values(scores, exam):
    required = set(exam.exam_subjects.filter(include_total=True).values_list('subject_code', flat=True)) if exam.rules_snapshot else None
    grouped = {}
    for pk, code, raw in scores.values_list('student_id', 'subject', 'score_value'):
        value = effective_score(exam, raw)
        if value is not None and (required is None or code in required):
            grouped.setdefault(pk, {})[code] = value
    return [float(sum(marks.values())) for marks in grouped.values() if required is None or required <= marks.keys()]


def exam_subjects(exam):
    return [
        {'code': item.subject_code, 'name': item.subject_name, 'max': item.max_score, 'included': item.include_total}
        for item in exam.exam_subjects.order_by('pk')
    ]


def class_report(exam, classroom):
    rules = {**default_exam_rules(), **exam.rules_snapshot}
    historical = exam.participant_snapshot is not None
    selected = exam.participant_ids({classroom.pk})
    scores = Score.objects.filter(exam=exam)
    if not historical:
        selected = list(scores.filter(student__current_class=classroom).values_list('student_id', flat=True).distinct())
    subjects = exam_subjects(exam)
    if not subjects and not historical:
        observed = sorted(set(scores.filter(student_id__in=selected).values_list('subject', flat=True)))
        defaults = exam.get_default_subjects_config()
        subjects = [
            {'code': code, 'name': code, 'max': defaults.get(code, 100), 'included': True}
            for code in observed
        ]
    members = list(Student.objects.filter(pk__in=selected).order_by('student_id').values('id', 'student_id', 'name'))
    pool = exam.participant_ids() if historical else selected
    marks, totals = exam_values(exam, pool, subjects)
    absences = {}
    for pk, code in scores.filter(student_id__in=selected, score_value__isnull=True).values_list('student_id', 'subject'):
        absences.setdefault(pk, []).append(code)
    dense = rules['rank_mode'] == 'dense'
    class_ranks = ranks({pk: totals[pk] for pk in selected if pk in totals}, dense)
    grade_ranks = ranks(totals, dense) if historical else {}
    subject_ranks = {
        subject['code']: ranks({
            pk: values[subject['code']] for pk, values in marks.items() if values.get(subject['code']) is not None
        }, dense)
        for subject in subjects
    } if historical else {}
    for item in members:
        pk = item['id']
        item.update(scores=marks.get(pk, {}), total=totals.get(pk),
                    rank=class_ranks.get(pk), grade_rank=grade_ranks.get(pk),
                    subject_ranks={code: values[pk] for code, values in subject_ranks.items() if pk in values},
                    absent_subjects=absences.get(pk, []))
    members.sort(key=lambda row: (row['rank'] is None, row['rank'] or 0))

    def measure(code, name, maximum, values):
        values = {pk: score for pk, score in values.items() if score is not None}
        def distribution(boundaries):
            return [
                {'label': label, 'ids': [
                    pk for pk, value in values.items()
                    if band_contains(value, maximum, lower, upper)
                ]}
                for lower, upper, label in band_ranges(boundaries)
            ]
        reached, rates = {}, {}
        for key in ('low', 'pass', 'good', 'excellent'):
            threshold = Decimal(str(rules[key])) * maximum
            reached[key] = sum((value * 100 < threshold if key == 'low' else value * 100 >= threshold) for value in values.values())
            rates[key] = reached[key] * 100 / len(values) if values and maximum else None
        levels = [reached['excellent'], reached['good'] - reached['excellent'],
                  reached['pass'] - reached['good'], len(values) - reached['pass']]
        return {'code': code, 'name': name, 'max': maximum, 'count': len(values), 'rates': rates,
                'bands': distribution(range(0, 101, 10)), 'histogram_bands': distribution(range(0, 101, 5)),
                'configured_bands': distribution(rules['bands']),
                'levels': levels,
                'average': sum(values.values()) / len(values) if values else None,
                'highest': max(values.values(), default=None), 'lowest': min(values.values(), default=None)}

    measures = [measure('total', '总分', sum(item['max'] for item in subjects if item['included']),
                        {pk: totals.get(pk) for pk in selected})]
    measures.extend(measure(item['code'], item['name'], item['max'],
                            {pk: marks.get(pk, {}).get(item['code']) for pk in selected}) for item in subjects)
    class_name = next((row.get('class_name') for row in exam.participant_snapshot or []
                       if row['class_id'] == classroom.pk and row.get('class_name')), classroom.class_name)
    roster_source = next((row['roster_source'] for row in exam.participant_snapshot or [] if 'roster_source' in row), None)
    return {'exam': exam.name, 'date': exam.date, 'year': exam.academic_year, 'cohort': exam.grade_level, 'class_name': class_name,
            'roster_source': roster_source,
            'historical': historical, 'members': members, 'measures': measures, 'decimals': rules['decimals']}
