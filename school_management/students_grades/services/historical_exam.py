from datetime import date

from rest_framework.exceptions import ValidationError

from ..models.student import Class, Student
from ..models.teaching import SchoolGrade, SchoolTerm, SchoolYear
from .score_access_service import ScoreAccessService


def exam_year_start(exam_date):
    return exam_date.year - int(exam_date.month < 9)


def invalid(message):
    return ValidationError({'message': message})


def historical_exam_plan(user, cohort, exam_date):
    start = exam_year_start(exam_date)
    if not 1900 <= start <= 9998:
        raise invalid('考试日期超出可配置的学年范围。')
    grades = SchoolGrade.objects.filter(cohort=cohort).select_related('school_year')
    source = grades.filter(school_year__start_year__gt=start).order_by('-school_year__start_year').first()
    if source is None:
        raise invalid('没有该届后续年级可用于借用名单。')
    stage = next((levels for levels in (('初一', '初二', '初三'), ('高一', '高二', '高三'))
                  if source.grade_level in levels), ())
    target_index = stage.index(source.grade_level) + start - source.school_year.start_year if stage else -1
    if not 0 <= target_index < len(stage):
        raise invalid('考试日期不在该届同一学段的在读学年内。')
    target_grade = stage[target_index]
    target = grades.filter(school_year__start_year=start).first()
    if target:
        if target.grade_level not in stage:
            raise invalid('考试当年的年级配置与名单来源不属于同一学段。')
        target_grade = target.grade_level
    elif SchoolGrade.objects.filter(school_year__start_year=start, grade_level=target_grade).exists():
        raise invalid('该学年已为此年级配置了其他届别，请先核对教学设置。')
    if target is None and user.role != 'admin':
        raise invalid('请先由管理员配置该历史学年和年级，再补录考试。')
    year = SchoolYear.objects.filter(start_year=start).first()
    if year and year.terms.exists() and not year.terms.filter(start_date__lte=exam_date, end_date__gte=exam_date).exists():
        raise invalid('考试日期不在该学年已配置的学期内，请先核对教学设置。')

    classrooms = Class.objects.filter(cohort=cohort, grade_level=source.grade_level, active=True)
    classroom_ids = ScoreAccessService.scope_classes(user, classrooms).values('pk')
    participants = list(Student.objects.filter(
        cohort=cohort, status='在读', current_class_id__in=classroom_ids,
    ).order_by('student_id').values_list('student_id', 'current_class_id', 'current_class__class_name'))
    if not participants:
        raise invalid('该届后续年级没有可借用的在读名单。')
    return {
        'start_year': start, 'academic_year': f'{start}-{start + 1}', 'grade_level': target_grade,
        'source': source, 'participants': participants,
        'creates_school_year': year is None,
        'creates_grade': target is None,
    }


def configure_historical_year(plan, cohort, exam_date):
    start = plan['start_year']
    school_year, _ = SchoolYear.objects.get_or_create(start_year=start)
    school_year = SchoolYear.objects.select_for_update().get(pk=school_year.pk)
    if not school_year.terms.exists():
        SchoolTerm.objects.bulk_create([
            SchoolTerm(school_year=school_year, number=1, start_date=date(start, 9, 1), end_date=date(start + 1, 1, 31)),
            SchoolTerm(school_year=school_year, number=2, start_date=date(start + 1, 2, 1), end_date=date(start + 1, 8, 31)),
        ])
    if not school_year.terms.filter(start_date__lte=exam_date, end_date__gte=exam_date).exists():
        raise invalid('考试日期不在该学年已配置的学期内，请先核对教学设置。')
    target = SchoolGrade.objects.filter(school_year=school_year, cohort=cohort).first()
    if (target and target.grade_level != plan['grade_level']) or (not target and SchoolGrade.objects.filter(
        school_year=school_year, grade_level=plan['grade_level'],
    ).exists()):
        raise invalid('该学年年级配置已变化，请重新预览名单。')
    if target is None:
        SchoolGrade.objects.create(school_year=school_year, cohort=cohort, grade_level=plan['grade_level'])
