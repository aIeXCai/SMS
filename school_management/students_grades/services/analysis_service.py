import json
import re
import statistics
from decimal import Decimal

from django.db.models import Avg, Count, F, Max, Min, Sum, Value
from django.db.models.functions import Coalesce

from ..models.exam import ExamSubject, SUBJECT_DEFAULT_MAX_SCORES
from ..models.score import SUBJECT_CHOICES
from ..models.student import Class
from ..models.score import Score
from ..models.teaching import default_exam_rules
from .class_snapshot import band_contains, band_ranges, total_values


def _configured_distribution(values, maximum, bands):
    return [sum(band_contains(value, maximum, low, high) for value in values) if maximum else 0
            for low, high, _ in bands]


def _low_rate(values, maximum, rules):
    return (sum(value * 100 < maximum * rules['low'] for value in values) * 100 / len(values)
            if values and maximum else None)


def _decimal_to_float(value):
    if value is None:
        return 0.0
    if isinstance(value, Decimal):
        return float(value)
    return value


def _build_exam_subject_max_score_map(exam):
    return {
        item.subject_code: item.max_score
        for item in exam.exam_subjects.all()
    }


def _compute_total_max_score(exam, extra_subject_codes=None):
    if exam.rules_snapshot:
        return sum(exam.exam_subjects.filter(include_total=True).values_list('max_score', flat=True))
    subject_max_score_map = _build_exam_subject_max_score_map(exam)
    total_max_score = sum(subject_max_score_map.values())

    if extra_subject_codes:
        # exam.grade_level 是 cohort 格式（如"初中2024级"），需要转换为旧格式（如"初三"）
        base_grade_level = exam.get_grade_level_from_cohort()
        grade_config = SUBJECT_DEFAULT_MAX_SCORES.get(base_grade_level, {})
        for subject_code in extra_subject_codes:
            if subject_code not in subject_max_score_map:
                total_max_score += grade_config.get(subject_code, 100)

    return total_max_score


def _total_scores(scores, exam):
    if not exam.rules_snapshot:
        return scores
    return scores.filter(subject__in=exam.exam_subjects.filter(include_total=True).values('subject_code'))


def _exam_class_scores(exam, class_ids):
    scores = Score.objects.filter(exam=exam).select_related('student')
    members = exam.participant_ids(class_ids)
    scores = (scores.filter(student_id__in=members) if members is not None
              else scores.filter(student__current_class_id__in=class_ids).exclude(student__status='毕业'))
    if exam.rules_snapshot.get('absent_mode') == 'zero':
        return scores.annotate(effective_mark=Coalesce('score_value', Value(Decimal(0)), output_field=Score._meta.get_field('score_value')))
    return scores.exclude(score_value__isnull=True).annotate(effective_mark=F('score_value'))


def analyze_single_class(scores, target_class, exam):
    total_students = scores.values("student").distinct().count()

    subject_stats = {}
    score_distribution = {}
    exam_subject_max_score_map = _build_exam_subject_max_score_map(exam)

    for subject_code, subject_name in SUBJECT_CHOICES:
        subject_scores = scores.filter(subject=subject_code)
        if subject_scores.exists():
            stats = subject_scores.aggregate(
                avg_score=Avg("score_value"),
                max_score=Max("score_value"),
                min_score=Min("score_value"),
                count=Count("score_value"),
            )
            subject_stats[subject_code] = {
                "name": subject_name,
                "avg_score": round(float(stats["avg_score"] or 0), 2),
                "actual_max_score": float(stats["max_score"] or 0),
                "actual_min_score": float(stats["min_score"] or 0),
                "count": stats["count"],
            }

            subject_max_score = exam_subject_max_score_map.get(subject_code)
            if not subject_max_score:
                base_grade_level = exam.get_grade_level_from_cohort()
                grade_config = SUBJECT_DEFAULT_MAX_SCORES.get(base_grade_level, {})
                subject_max_score = grade_config.get(subject_code, 100)

            subject_stats[subject_code]["exam_max_score"] = subject_max_score

            score_distribution[subject_code] = {
                "特优(95%+)": subject_scores.filter(score_value__gte=subject_max_score * 0.95).count(),
                "优秀(85%-95%)": subject_scores.filter(
                    score_value__gte=subject_max_score * 0.85,
                    score_value__lt=subject_max_score * 0.95,
                ).count(),
                "良好(70%-85%)": subject_scores.filter(
                    score_value__gte=subject_max_score * 0.70,
                    score_value__lt=subject_max_score * 0.85,
                ).count(),
                "及格(60%-70%)": subject_scores.filter(
                    score_value__gte=subject_max_score * 0.60,
                    score_value__lt=subject_max_score * 0.70,
                ).count(),
                "不及格(<60%)": subject_scores.filter(score_value__lt=subject_max_score * 0.60).count(),
            }

    student_total_scores = []
    student_scores = _total_scores(scores, exam).values("student__id", "student__name").annotate(
        total_score=Sum("score_value"),
        subject_count=Count("subject"),
    ).order_by("-total_score")

    for index, student_data in enumerate(student_scores):
        student_id = student_data["student__id"]
        grade_rank = None
        sample_score = scores.filter(student_id=student_id).first()
        if sample_score:
            grade_rank = sample_score.total_score_rank_in_grade

        student_total_scores.append(
            {
                "student_id": student_id,
                "student_name": student_data["student__name"],
                "total_score": float(student_data["total_score"]),
                "subject_count": student_data["subject_count"],
                "rank": index + 1,
                "grade_rank": grade_rank,
            }
        )

    if student_total_scores:
        class_avg_total = sum(item["total_score"] for item in student_total_scores) / len(student_total_scores)
        class_max_total = max(item["total_score"] for item in student_total_scores)
        class_min_total = min(item["total_score"] for item in student_total_scores)
    else:
        class_avg_total = class_max_total = class_min_total = 0

    observed_subject_codes = list(scores.values_list("subject", flat=True).distinct())
    total_max_score = _compute_total_max_score(exam, observed_subject_codes)

    grade_distribution = {
        "特优(95%+)": 0,
        "优秀(85%-95%)": 0,
        "良好(70%-85%)": 0,
        "及格(60%-70%)": 0,
        "不及格(<60%)": 0,
    }

    for student_data in student_total_scores:
        if total_max_score > 0:
            percentage = student_data["total_score"] / total_max_score
            if percentage >= 0.95:
                grade_distribution["特优(95%+)"] += 1
            elif percentage >= 0.85:
                grade_distribution["优秀(85%-95%)"] += 1
            elif percentage >= 0.70:
                grade_distribution["良好(70%-85%)"] += 1
            elif percentage >= 0.60:
                grade_distribution["及格(60%-70%)"] += 1
            else:
                grade_distribution["不及格(<60%)"] += 1

    chart_data = {
        "subject_avg_scores": {
            "labels": [subject_stats[code]["name"] for code in subject_stats.keys()],
            "data": [float(subject_stats[code]["avg_score"]) for code in subject_stats.keys()],
        },
        "subject_max_scores": [subject_stats[code]["actual_max_score"] for code in subject_stats.keys()],
        "score_distribution": score_distribution,
        "student_total_scores": [
            {
                "student_id": item["student_id"],
                "student_name": item["student_name"],
                "total_score": float(item["total_score"]),
                "subject_count": item["subject_count"],
                "rank": item["rank"],
                "grade_rank": item["grade_rank"],
            }
            for item in student_total_scores[:10]
        ],
        "total_max_score": total_max_score,
        "grade_distribution": grade_distribution,
    }

    return {
        "total_students": total_students,
        "subject_stats": subject_stats,
        "score_distribution": score_distribution,
        "student_rankings": student_total_scores,
        "class_avg_total": round(class_avg_total, 2),
        "class_max_total": float(class_max_total) if class_max_total else 0,
        "class_min_total": float(class_min_total) if class_min_total else 0,
        "chart_data_json": json.dumps(chart_data, ensure_ascii=False),
        "target_class": target_class,
    }


def analyze_multiple_classes(selected_classes, exam):
    rules = {**default_exam_rules(), **exam.rules_snapshot}
    bands = band_ranges(rules['bands'])

    exam_subjects = list(ExamSubject.objects.filter(exam=exam))
    exam_subject_map = {item.subject_code: item for item in exam_subjects}
    subject_name_map = dict(SUBJECT_CHOICES)

    # 按 SUBJECT_CHOICES 固定顺序输出，避免多班级图表与表格科目顺序漂移
    subjects = [code for code, _ in SUBJECT_CHOICES if code in exam_subject_map]
    # 兜底追加未在 SUBJECT_CHOICES 中定义但实际存在于考试中的科目
    subjects.extend(sorted(code for code in exam_subject_map.keys() if code not in subjects))

    class_statistics = []
    class_subject_averages = {}
    score_distributions = {}
    total_students = 0
    highest_avg = 0

    def extract_class_number(class_obj):
        class_name = class_obj.class_name
        match = re.search(r"(\d+)", class_name)
        return int(match.group(1)) if match else 0

    sorted_classes = sorted(selected_classes, key=extract_class_number)

    for class_obj in sorted_classes:
        class_scores = _exam_class_scores(exam, {class_obj.pk})

        student_count = class_scores.values("student").distinct().count()
        total_students += student_count

        subject_averages = []
        class_name = class_obj.class_name
        class_subject_averages[class_name] = []

        for subject in subjects:
            subject_scores = class_scores.filter(subject=subject)
            scores_list = [_decimal_to_float(item.effective_mark) for item in subject_scores]
            if scores_list:
                avg_score = statistics.mean(scores_list)
                subject_averages.append(round(avg_score, rules['decimals']))
                class_subject_averages[class_name].append(round(avg_score, rules['decimals']))
            else:
                subject_averages.append(0)
                class_subject_averages[class_name].append(0)

        total_scores_list = total_values(class_scores, exam)
        avg_total = statistics.mean(total_scores_list) if total_scores_list else 0
        max_total = max(total_scores_list) if total_scores_list else 0
        min_total = min(total_scores_list) if total_scores_list else 0

        avg_total = round(float(avg_total), rules['decimals'])
        max_total = float(max_total)
        min_total = float(min_total)

        if avg_total > highest_avg:
            highest_avg = avg_total

        observed_subject_codes = list(class_scores.values_list("subject", flat=True).distinct())
        total_max_score = _compute_total_max_score(exam, observed_subject_codes)
        score_distributions[class_name] = _configured_distribution(total_scores_list, total_max_score, bands)

        class_statistics.append(
            {
                "class_name": class_name,
                "student_count": student_count,
                "avg_total": _decimal_to_float(avg_total),
                "max_total": _decimal_to_float(max_total),
                "min_total": _decimal_to_float(min_total),
                "low_rate": _low_rate(total_scores_list, total_max_score, rules),
                "subject_averages": subject_averages,
            }
        )

    sorted_class_names = [item.class_name for item in sorted_classes]
    chart_data = {
        "subjects": subjects,
        "classes": sorted_class_names,
        "class_subject_averages": class_subject_averages,
        "score_distributions": score_distributions,
        "score_ranges": [label for _, _, label in bands],
    }

    subject_names = [
        exam_subject_map[subject_code].subject_name or subject_name_map.get(subject_code, subject_code)
        for subject_code in subjects
    ]

    return {
        "class_statistics": class_statistics,
        "subjects": [{"code": code, "name": name} for code, name in zip(subjects, subject_names)],
        "total_students": total_students,
        "subject_count": len(subjects),
        "highest_avg": float(highest_avg),
        "chart_data_json": json.dumps(chart_data),
        "academic_year": exam.academic_year,
    }


def analyze_grade(exam, grade_level, allowed_class_ids=None):
    """
    分析年级成绩。

    grade_level 参数是 cohort 格式（如"初中2023级"）。
    Class 用 cohort 字段存储，Score 用 student__current_class__cohort 过滤。
    """
    rules = {**default_exam_rules(), **exam.rules_snapshot}
    excellent, good, passed = (rules[key] / 100 for key in ('excellent', 'good', 'pass'))
    top = max(.95, excellent)
    classes = Class.objects.filter(cohort=grade_level)
    if allowed_class_ids is not None:
        classes = classes.filter(pk__in=allowed_class_ids)
    classes = sorted(classes, key=lambda item: int("".join(filter(str.isdigit, item.class_name))) if any(char.isdigit() for char in item.class_name) else 999)

    all_scores = _exam_class_scores(exam, {item.pk for item in classes})

    exam_subjects = list(ExamSubject.objects.filter(exam=exam))
    exam_subject_map = {item.subject_code: item for item in exam_subjects}
    subject_name_map = dict(SUBJECT_CHOICES)

    # 按 SUBJECT_CHOICES 的固定顺序输出科目，避免数据库返回顺序导致前后端图表/表格列顺序漂移
    ordered_subject_codes = [code for code, _ in SUBJECT_CHOICES if code in exam_subject_map]
    # 兜底保留未在 SUBJECT_CHOICES 中定义的科目，保证历史/扩展科目不丢失
    ordered_subject_codes.extend(sorted(code for code in exam_subject_map.keys() if code not in ordered_subject_codes))

    subjects = [
        {
            "code": code,
            "name": subject_name_map.get(code, code),
            "max_score": exam_subject_map[code].max_score,
        }
        for code in ordered_subject_codes
    ]

    total_students = all_scores.values("student").distinct().count()
    total_classes = len(classes)

    class_statistics = []
    class_names = []
    class_averages = []
    class_grade_distribution = {}

    subject_stats = {}
    for subject in subjects:
        subject_code = subject["code"]
        subject_scores = all_scores.filter(subject=subject_code)
        if subject_scores.exists():
            avg_score = subject_scores.aggregate(avg=Avg("effective_mark"))["avg"]
            subject_stats[subject_code] = {
                "name": subject["name"],
                "avg_score": _decimal_to_float(avg_score),
                "max_score": subject["max_score"],
            }

    total_scores_list = total_values(all_scores, exam)
    grade_avg_score = statistics.mean(total_scores_list) if total_scores_list else 0

    observed_subject_codes = list(all_scores.values_list("subject", flat=True).distinct())
    total_max_score = _compute_total_max_score(exam, observed_subject_codes)

    if total_max_score > 0:
        excellent_count = sum(1 for score in total_scores_list if score >= total_max_score * excellent)
        excellent_rate = (excellent_count / len(total_scores_list) * 100) if total_scores_list else 0
    else:
        excellent_count = 0
        excellent_rate = 0

    for class_obj in classes:
        class_scores = _exam_class_scores(exam, {class_obj.pk})
        if not class_scores.exists():
            continue

        class_name = class_obj.class_name
        class_names.append(class_name)

        class_total_scores = total_values(class_scores, exam)
        avg_total = statistics.mean(class_total_scores) if class_total_scores else 0
        max_total = max(class_total_scores) if class_total_scores else 0
        min_total = min(class_total_scores) if class_total_scores else 0

        class_averages.append(_decimal_to_float(avg_total))

        student_count = len(class_total_scores)
        if total_max_score > 0:
            class_excellent_plus_count = sum(1 for score in class_total_scores if score >= total_max_score * top)
            class_excellent_count = sum(1 for score in class_total_scores if total_max_score * excellent <= score < total_max_score * top)
            class_good_count = sum(1 for score in class_total_scores if total_max_score * good <= score < total_max_score * excellent)
            class_pass_count = sum(1 for score in class_total_scores if total_max_score * passed <= score < total_max_score * good)
            class_fail_count = sum(1 for score in class_total_scores if score < total_max_score * passed)

            class_excellent_rate = ((class_excellent_plus_count + class_excellent_count) / student_count * 100) if student_count > 0 else 0
            class_good_rate = ((class_good_count + class_excellent_count + class_excellent_plus_count) / student_count * 100) if student_count > 0 else 0
            class_pass_rate = ((class_pass_count + class_good_count + class_excellent_count + class_excellent_plus_count) / student_count * 100) if student_count > 0 else 0
        else:
            class_excellent_plus_count = class_excellent_count = class_good_count = class_pass_count = class_fail_count = 0
            class_excellent_rate = class_good_rate = class_pass_rate = 0

        subject_averages = []
        for subject in subjects:
            subject_code = subject["code"]
            class_subject_scores = class_scores.filter(subject=subject_code)
            if class_subject_scores.exists():
                avg = class_subject_scores.aggregate(avg=Avg("effective_mark"))["avg"]
                subject_averages.append(_decimal_to_float(avg))
            else:
                subject_averages.append(0)

        class_statistics.append(
            {
                "class_name": class_name,
                "student_count": student_count,
                "avg_total": _decimal_to_float(avg_total),
                "max_total": _decimal_to_float(max_total),
                "min_total": _decimal_to_float(min_total),
                "excellent_rate": class_excellent_rate,
                "good_rate": class_good_rate,
                "pass_rate": class_pass_rate,
                "low_rate": _low_rate(class_total_scores, total_max_score, rules),
                "subject_averages": subject_averages,
            }
        )

        class_grade_distribution[class_name] = [
            class_fail_count,
            class_pass_count,
            class_good_count,
            class_excellent_count,
            class_excellent_plus_count,
        ]

    bands = band_ranges(rules['bands'])
    score_ranges = [label for _, _, label in bands]
    score_distribution = _configured_distribution(total_scores_list, total_max_score, bands)

    difficulty_coefficients = []
    subject_names = []
    subject_averages = []
    subject_max_scores = []

    for subject in subjects:
        subject_code = subject["code"]
        if subject_code in subject_stats:
            subject_names.append(subject_stats[subject_code]["name"])
            subject_averages.append(subject_stats[subject_code]["avg_score"])
            subject_max_scores.append(subject["max_score"])
            subject_max_score = subject["max_score"]
            difficulty_coefficient = (subject_stats[subject_code]["avg_score"] / subject_max_score) if subject_max_score else 0
            difficulty_coefficients.append(difficulty_coefficient)

    chart_data = {
        "class_names": class_names,
        "class_averages": class_averages,
        "subject_names": subject_names,
        "subject_averages": subject_averages,
        "subject_max_scores": subject_max_scores,
        "score_ranges": score_ranges,
        "score_distribution": score_distribution,
        "class_grade_distribution": class_grade_distribution,
        "difficulty_coefficients": difficulty_coefficients,
        "total_max_score": total_max_score,
        "total_scores": total_scores_list,
    }

    return {
        "total_students": total_students,
        "total_classes": total_classes,
        "grade_avg_score": _decimal_to_float(grade_avg_score),
        "excellent_rate": excellent_rate,
        "low_rate": _low_rate(total_scores_list, total_max_score, rules),
        "class_statistics": class_statistics,
        "subjects": subjects,
        "total_max_score": total_max_score,
        "chart_data_json": json.dumps(chart_data, ensure_ascii=False),
    }
