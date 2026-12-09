from collections import defaultdict
from decimal import Decimal
import re

from ..models import Class, Score, Student
from ..models.teaching import default_exam_rules
from .class_snapshot import band_contains, band_ranges, effective_score, exam_subjects, ranks


def comparison_report(exam, allowed_ids, selected_ids=None):
    historical = exam.participant_snapshot is not None
    rooms = Class.objects.filter(cohort=exam.grade_level)
    if allowed_ids is not None:
        rooms = rooms.filter(pk__in=allowed_ids)
    names = dict(rooms.values_list('pk', 'class_name'))
    score_rows = Score.objects.filter(exam=exam)
    if historical:
        roster = exam.resolved_participants(set(names))
        assignments = {pk: row['class_id'] for pk, row in roster.items()}
        for row in roster.values():
            if row.get('class_name'):
                names[row['class_id']] = row['class_name']
    else:
        assignments = dict(score_rows.filter(student__current_class_id__in=names).order_by().values_list(
            'student_id', 'student__current_class_id',
        ).distinct())
    score_rows = list(score_rows.filter(student_id__in=assignments).order_by().values_list('student_id', 'subject', 'score_value'))
    subjects = exam_subjects(exam)
    if not subjects and not historical:
        defaults = exam.get_default_subjects_config()
        subjects = [{'code': code, 'name': code, 'max': defaults.get(code, 100), 'included': True}
                    for code in sorted({code for _, code, _ in score_rows})]
    included = [item['code'] for item in subjects if item['included']]
    measures = [{'code': 'total', 'name': '总分', 'max': sum(item['max'] for item in subjects if item['included'])}, *subjects]
    rules = {**default_exam_rules(), **exam.rules_snapshot}
    dense = rules['rank_mode'] == 'dense'
    values = defaultdict(dict)
    missing = defaultdict(list)
    for pk, code, raw in score_rows:
        value = effective_score(exam, raw)
        if raw is None:
            missing[pk].append(code)
        if value is not None:
            values[code][pk] = value
    for pk in assignments:
        if included and all(pk in values[code] for code in included):
            values['total'][pk] = sum(values[code][pk] for code in included)

    ranking = {item['code']: ranks(values[item['code']], dense) for item in measures}
    by_room = defaultdict(set)
    for pk, room in assignments.items():
        by_room[room].add(pk)
    def room_order(room):
        number = re.search(r'\d+', names[room])
        return (int(number[0]) if number else float('inf'), names[room], room)

    visible = sorted(by_room, key=room_order)
    shown = visible if selected_ids is None else [room for room in visible if room in selected_ids]

    baseline_mean = sum(values['total'].values()) / len(values['total']) if values['total'] else None

    def metrics(ids, detail=False):
        result = {}
        for item in measures:
            code, maximum = item['code'], item['max']
            marks = {pk: values[code][pk] for pk in ids if pk in values[code]}
            count = len(marks)
            high, low = max(marks.values(), default=None), min(marks.values(), default=None)
            buckets = {
                'valid': sorted(marks), 'highest': sorted(pk for pk, mark in marks.items() if mark == high),
                'lowest': sorted(pk for pk, mark in marks.items() if mark == low),
            }
            rates = {}
            for key in ('excellent', 'good', 'pass', 'low'):
                threshold = Decimal(str(rules[key])) * maximum
                buckets[key] = sorted(pk for pk, mark in marks.items() if (mark * 100 < threshold if key == 'low' else mark * 100 >= threshold))
                rates[key] = len(buckets[key]) * 100 / count if count else None

            def bands(boundaries):
                return [{'label': label, 'ids': sorted(pk for pk, mark in marks.items() if band_contains(mark, maximum, lower, upper))}
                        for lower, upper, label in band_ranges(boundaries)]

            rank_bands = [[] for _ in range(7)]
            rank_map = ranking[code]
            for pk in sorted(ids):
                rank = rank_map.get(pk)
                slot = 6 if rank is None else sum(rank * 100 >= len(rank_map) * boundary for boundary in (5, 10, 20, 80, 90))
                rank_bands[slot].append(pk)
            result[code] = {'count': count, 'average': float(sum(marks.values()) / count) if count else None,
                            'highest': high, 'lowest': low, 'rates': rates, 'pass_count': len(buckets['pass']),
                            'bands': bands(rules['bands']), 'rank_bands': rank_bands}
            if detail:
                result[code].update(buckets=buckets, histogram=bands(range(0, 101, 5)))
            if code == 'total':
                result[code]['legacy_bands'] = list(reversed(bands([0, 60, 70, 85, 95, 100])))
                result[code]['over_average'] = sum(mark > baseline_mean for mark in marks.values()) * 100 / count if count else None
        return result

    failures = defaultdict(list)
    incomplete = defaultdict(list)
    for pk in assignments:
        failed = []
        for item in subjects:
            code = item['code']
            if pk in values[code] and values[code][pk] * 100 < Decimal(str(rules['pass'])) * item['max']:
                failed.append(item['name'])
        failures[pk] = failed
        incomplete[pk] = [item['name'] for item in subjects if pk not in values[item['code']]]
    class_metrics = {room: metrics(by_room[room]) for room in visible}
    mean_ranks = {item['code']: ranks({room: row[item['code']]['average'] for room, row in class_metrics.items()
                                      if row[item['code']]['average'] is not None}, dense) for item in measures}
    groups = []
    for room in shown:
        ids = by_room[room]
        failure_bands = [[] for _ in range(6)]
        for pk in sorted(ids):
            if incomplete[pk]:
                failure_bands[5].append(pk)
            elif failures[pk]:
                failure_bands[min(5, len(failures[pk])) - 1].append(pk)
        groups.append({'id': room, 'name': names[room], 'participants': len(ids), 'metrics': class_metrics[room],
                       'mean_ranks': {code: mapping.get(room) for code, mapping in mean_ranks.items()},
                       'complete': sum(not incomplete[pk] for pk in ids), 'failure_bands': failure_bands})
    visible_students = {pk for room in shown for pk in by_room[room]}
    members = list(Student.objects.filter(pk__in=visible_students).order_by('student_id').values('id', 'student_id', 'name'))
    for member in members:
        pk = member['id']
        member.update(class_name=names[assignments[pk]], scores={code: marks[pk] for code, marks in values.items() if pk in marks},
                      ranks={code: marks[pk] for code, marks in ranking.items() if pk in marks},
                      absent=missing[pk], failures=failures[pk], incomplete=incomplete[pk])
    baseline = metrics(set(assignments), detail=selected_ids is None)
    if selected_ids is not None:
        for row in baseline.values():
            for field in ('bands', 'histogram', 'legacy_bands', 'buckets', 'rank_bands'):
                row.pop(field, None)
    return {'exam': exam.name, 'date': exam.date, 'year': exam.academic_year, 'cohort': exam.grade_level,
            'decimals': rules['decimals'], 'rules': {key: rules[key] for key in ('excellent', 'good', 'pass', 'low')},
            'historical': historical, 'restricted': allowed_ids is not None,
            'borrowed': any('roster_source' in row for row in exam.participant_snapshot or []),
            'participants': len(assignments), 'measures': measures, 'baseline': baseline, 'groups': groups, 'members': members}
