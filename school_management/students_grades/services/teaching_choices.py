from ..models.student import Class
from ..models.teaching import SchoolGrade, SchoolYear
from .score_access_service import ScoreAccessService


def teaching_choices(user):
    years = [f'{start}-{start + 1}' for start in SchoolYear.objects.values_list('start_year', flat=True)]
    grades = SchoolGrade.objects.all()
    if not ScoreAccessService._is_unrestricted(user):
        cohorts = ScoreAccessService.scope_classes(user, Class.objects.all()).order_by().values('cohort')
        grades = grades.filter(cohort__in=cohorts)

    by_year = {year: [] for year in years}
    by_cohort = {}
    for start, cohort, grade in grades.values_list('school_year__start_year', 'cohort', 'grade_level'):
        option = {'value': cohort, 'label': f'{grade} · {cohort}', 'grade_level': grade}
        by_year[f'{start}-{start + 1}'].append(option)
        by_cohort.setdefault(cohort, {'value': cohort, 'label': cohort})

    return {
        'academic_years': [{'value': year, 'label': year} for year in years],
        'grade_levels': list(by_cohort.values()),
        'grades_by_year': by_year,
    }
