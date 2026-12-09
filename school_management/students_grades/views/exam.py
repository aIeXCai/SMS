from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, permissions, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from school_management.users.permissions import IsAdminOrGradeManagerOrStaff

from ..models.exam import Exam, SUBJECT_DEFAULT_MAX_SCORES
from ..models.exam import SUBJECT_CHOICES as EXAM_SUBJECT_CHOICES
from ..models.teaching import SchoolGrade, TeachingSettings, TeachingSubject, managed_cohort_for
from ..serializers import ExamSerializer
from ..services.teaching_choices import teaching_choices
from ..services.historical_exam import historical_exam_plan


class ExamViewSet(viewsets.ModelViewSet):
    """
    考试管理 ViewSet
    """

    queryset = Exam.objects.all()
    serializer_class = ExamSerializer
    permission_classes = [permissions.IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ["academic_year", "grade_level"]
    search_fields = ["name", "description"]
    ordering_fields = ["date", "name"]
    ordering = ["-date"]

    def get_permissions(self):
        if self.action in ["create", "update", "partial_update", "destroy", "historical_roster"]:
            return [permissions.IsAuthenticated(), IsAdminOrGradeManagerOrStaff()]
        return [permissions.IsAuthenticated()]

    @action(detail=False, methods=["get"], url_path="options")
    def options(self, request):
        """返回学年、年级下拉选项"""
        current = TeachingSettings.objects.filter(pk=1).select_related('current_term__school_year').first()
        current_year = current.current_term.school_year.start_year if current and current.current_term else None
        return Response(
            {
                **teaching_choices(request.user),
                "current_academic_year": f'{current_year}-{current_year + 1}' if current_year else None,
                "managed_cohort": managed_cohort_for(request.user),
            }
        )

    @action(detail=False, methods=["get"], url_path="historical-roster")
    def historical_roster(self, request):
        try:
            exam_date = serializers.DateField().run_validation(request.query_params.get('date'))
        except serializers.ValidationError:
            return Response({'message': '请选择有效的考试日期。'}, status=400)
        cohort = request.query_params.get('cohort', '')
        plan = historical_exam_plan(request.user, cohort, exam_date)
        source = plan['source']
        participants = plan['participants']
        return Response({
            'academic_year': plan['academic_year'], 'grade_level': plan['grade_level'],
            'source_id': source.pk, 'source_year': f'{source.school_year.start_year}-{source.school_year.start_year + 1}',
            'source_grade': source.grade_level, 'count': len(participants),
            'class_count': len({class_id for _, class_id, _ in participants}),
            'creates_school_year': plan['creates_school_year'], 'creates_grade': plan['creates_grade'],
        })

    @action(detail=False, methods=["get"], url_path="default-subjects")
    def default_subjects(self, request):
        """根据年级和学年返回默认科目和满分配置"""
        grade_level = request.query_params.get("grade_level", "")
        academic_year = request.query_params.get("academic_year", "")

        # 创建一个临时 Exam 对象来计算基础年级
        exam = Exam(grade_level=grade_level, academic_year=academic_year)
        base_grade_level = exam.get_grade_level_from_cohort()
        year_start = academic_year.partition('-')[0]
        if year_start.isdecimal() and len(year_start) == 4:
            base_grade_level = SchoolGrade.objects.filter(
                school_year__start_year=int(year_start), cohort=grade_level,
            ).values_list('grade_level', flat=True).first() or base_grade_level
        grade_config = SUBJECT_DEFAULT_MAX_SCORES.get(base_grade_level, {}).copy()
        configured = TeachingSubject.objects.in_bulk(field_name='code')
        for code, item in configured.items():
            if item.active:
                grade_config[code] = item.max_score
            else:
                grade_config.pop(code, None)

        # 按 SUBJECT_CHOICES 顺序返回
        subject_order = [code for code, _ in EXAM_SUBJECT_CHOICES]
        subjects = [
            {"subject_code": code, "max_score": grade_config[code]}
            for code in subject_order
            if code in grade_config
        ]
        all_subjects = [
            {"value": code, "label": label} for code, label in EXAM_SUBJECT_CHOICES
            if code not in configured or configured[code].active
        ]
        return Response({"subjects": subjects, "all_subjects": all_subjects})
