from django.db import models
from .student import COHORT_CHOICES, GRADE_LEVEL_CHOICES


def default_exam_rules():
    return {
        'rank_mode': 'competition', 'absent_mode': 'exclude',
        'low': 50, 'pass': 60, 'good': 70, 'excellent': 85,
        'bands': [0, 60, 70, 85, 100], 'rank_alert_grade': 20,
        'rank_alert_class': 5, 'decimals': 2, 'report_title': '学生个人成绩分析', 'teacher_name': '',
    }


class SchoolYear(models.Model):
    start_year = models.PositiveSmallIntegerField(unique=True)

    class Meta:
        ordering = ['-start_year']


class SchoolTerm(models.Model):
    school_year = models.ForeignKey(SchoolYear, on_delete=models.CASCADE, related_name='terms')
    number = models.PositiveSmallIntegerField(choices=[(1, '上学期'), (2, '下学期')])
    start_date = models.DateField()
    end_date = models.DateField()

    class Meta:
        ordering = ['number']
        constraints = [
            models.UniqueConstraint(fields=['school_year', 'number'], name='unique_school_year_term'),
        ]


class TeachingSettings(models.Model):
    current_term = models.ForeignKey(SchoolTerm, on_delete=models.PROTECT, null=True)
    exam_rules = models.JSONField(default=default_exam_rules)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(id=1), name='single_teaching_settings'),
        ]


class SchoolGrade(models.Model):
    school_year = models.ForeignKey(SchoolYear, on_delete=models.PROTECT, related_name='grades')
    cohort = models.CharField(max_length=20, choices=COHORT_CHOICES)
    grade_level = models.CharField(max_length=10, choices=GRADE_LEVEL_CHOICES)

    class Meta:
        ordering = ['-school_year__start_year', 'grade_level', 'cohort']
        constraints = [models.UniqueConstraint(fields=['school_year', 'cohort'], name='unique_year_cohort')]


class TeachingSubject(models.Model):
    code = models.CharField(max_length=50, unique=True)
    max_score = models.PositiveIntegerField()
    include_total = models.BooleanField(default=True)
    active = models.BooleanField(default=True)


def managed_cohort_for(user):
    if getattr(user, 'role', None) != 'grade_manager' or not user.managed_grade:
        return None
    year_id = TeachingSettings.objects.filter(pk=1).values_list('current_term__school_year_id', flat=True).first()
    return SchoolGrade.objects.filter(school_year_id=year_id, grade_level=user.managed_grade).values_list('cohort', flat=True).first()
