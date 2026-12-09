from datetime import date
from math import isfinite

from django.db import transaction
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from school_management.users.permissions import IsAdmin

from ..models.teaching import SchoolTerm, SchoolYear, TeachingSettings
from ..models.teaching import SchoolGrade, TeachingSubject, default_exam_rules
from ..models.exam import SUBJECT_CHOICES
from ..models.student import Class, COHORT_CHOICES, GRADE_LEVEL_CHOICES


class SchoolTermSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source='get_number_display')

    class Meta:
        model = SchoolTerm
        fields = ['id', 'name', 'start_date', 'end_date']


class SchoolYearSerializer(serializers.ModelSerializer):
    terms = SchoolTermSerializer(many=True, read_only=True)
    start_year = serializers.IntegerField(min_value=1900, max_value=9998)

    class Meta:
        model = SchoolYear
        fields = ['id', 'start_year', 'terms']


class CurrentTermSerializer(serializers.Serializer):
    current_term_id = serializers.PrimaryKeyRelatedField(queryset=SchoolTerm.objects.all())


class TeachingSettingsView(APIView):
    def get_permissions(self):
        permission = permissions.IsAuthenticated if self.request.method in permissions.SAFE_METHODS else IsAdmin
        return [permission()]

    def get(self, request):
        settings = TeachingSettings.objects.filter(pk=1).first()
        years = SchoolYear.objects.prefetch_related('terms')
        return Response({
            'current_term_id': settings.current_term_id if settings else None,
            'school_years': SchoolYearSerializer(years, many=True).data,
        })

    def post(self, request):
        serializer = SchoolYearSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        start = serializer.validated_data['start_year']
        end = start + 1
        with transaction.atomic():
            year, created = SchoolYear.objects.get_or_create(start_year=start)
            if not created:
                return Response({'message': '该学年已存在。'}, status=status.HTTP_409_CONFLICT)
            SchoolTerm.objects.bulk_create([
                SchoolTerm(school_year=year, number=1, start_date=date(start, 9, 1), end_date=date(end, 1, 31)),
                SchoolTerm(school_year=year, number=2, start_date=date(end, 2, 1), end_date=date(end, 8, 31)),
            ])
        return Response(SchoolYearSerializer(year).data, status=status.HTTP_201_CREATED)

    def patch(self, request):
        serializer = CurrentTermSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        term = serializer.validated_data['current_term_id']
        TeachingSettings.objects.update_or_create(pk=1, defaults={'current_term': term})
        return Response({'current_term_id': term.pk})


class SchoolGradeSerializer(serializers.ModelSerializer):
    start_year = serializers.IntegerField(source='school_year.start_year', read_only=True)

    class Meta:
        model = SchoolGrade
        fields = ['id', 'school_year', 'start_year', 'grade_level', 'cohort']

    def validate(self, data):
        grade, cohort = data['grade_level'], data['cohort']
        if grade[0] != cohort[0]:
            raise serializers.ValidationError({'message': '年级与届别的学段须一致。'})
        if SchoolGrade.objects.filter(school_year=data['school_year'], grade_level=grade).exclude(cohort=cohort).exists():
            raise serializers.ValidationError({'message': '该学年已为此年级设置其他届别。'})
        return data


class ClassChangeSerializer(serializers.Serializer):
    grade_id = serializers.PrimaryKeyRelatedField(queryset=SchoolGrade.objects.select_related('school_year'))
    start = serializers.IntegerField(min_value=1, max_value=20)
    end = serializers.IntegerField(min_value=1, max_value=20)

    def validate(self, data):
        if data['start'] > data['end']:
            raise serializers.ValidationError({'message': '起始班号不能大于结束班号。'})
        return data


class ClassStatusSerializer(serializers.Serializer):
    grade_id = serializers.PrimaryKeyRelatedField(queryset=SchoolGrade.objects.select_related('school_year'))
    class_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), allow_empty=False, max_length=20)
    active = serializers.BooleanField()


class TeachingSubjectSerializer(serializers.ModelSerializer):
    code = serializers.ChoiceField(choices=SUBJECT_CHOICES)
    max_score = serializers.IntegerField(min_value=1, max_value=9999)

    class Meta:
        model = TeachingSubject
        fields = ['code', 'max_score', 'include_total', 'active']


class ExamRulesSerializer(serializers.Serializer):
    rank_mode = serializers.ChoiceField(choices=['competition', 'dense'])
    absent_mode = serializers.ChoiceField(choices=['exclude', 'zero'])
    low = serializers.FloatField(min_value=0, max_value=100)
    good = serializers.FloatField(min_value=0, max_value=100)
    excellent = serializers.FloatField(min_value=0, max_value=100)
    bands = serializers.ListField(child=serializers.FloatField(min_value=0, max_value=100), min_length=2, max_length=30)
    rank_alert_grade = serializers.IntegerField(min_value=0, max_value=100000)
    rank_alert_class = serializers.IntegerField(min_value=0, max_value=100000)
    decimals = serializers.ChoiceField(choices=[0, 1, 2])
    report_title = serializers.CharField(max_length=200, allow_blank=True)
    teacher_name = serializers.CharField(max_length=100, allow_blank=True)

    def get_fields(self):
        fields = super().get_fields()
        fields['pass'] = serializers.FloatField(min_value=0, max_value=100)
        return fields

    def validate(self, data):
        thresholds = [data[key] for key in ('low', 'pass', 'good', 'excellent')]
        if not all(isfinite(value) for value in thresholds) or thresholds != sorted(thresholds):
            raise serializers.ValidationError({'message': '分数线须按低分、及格、良好、优秀递增。'})
        bands = data['bands']
        if not all(isfinite(value) for value in bands) or bands != sorted(set(bands)) or bands[0] != 0 or bands[-1] != 100:
            raise serializers.ValidationError({'message': '分数段须从 0 到 100 严格递增。'})
        return data


class TeachingCatalogView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response({
            'grades': SchoolGradeSerializer(SchoolGrade.objects.select_related('school_year'), many=True).data,
            'classes': list(Class.objects.exclude(cohort__isnull=True).exclude(cohort='').order_by('class_name')
                            .values('id', 'cohort', 'class_name', 'grade_level', 'active')),
            'subjects': TeachingSubjectSerializer(TeachingSubject.objects.order_by('id'), many=True).data,
            'subject_choices': SUBJECT_CHOICES,
            'cohort_choices': [value for value, _ in COHORT_CHOICES],
            'grade_choices': [value for value, _ in GRADE_LEVEL_CHOICES],
            'rules': TeachingSettings.objects.filter(pk=1).values_list('exam_rules', flat=True).first() or default_exam_rules(),
        })


class TeachingGradeView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request):
        serializer = SchoolGradeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data.copy()
        grade_level = values.pop('grade_level')
        grade, created = SchoolGrade.objects.get_or_create(**values, defaults={'grade_level': grade_level})
        if not created:
            return Response({'message': '这个学年已配置该届别。'}, status=409)
        return Response(SchoolGradeSerializer(grade).data, status=201)


class TeachingClassView(APIView):
    permission_classes = [IsAdmin]

    @staticmethod
    def validate_current_year(grade):
        latest = SchoolGrade.objects.filter(cohort=grade.cohort).order_by('-school_year__start_year').first()
        return latest.pk == grade.pk

    def post(self, request):
        serializer = ClassChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        grade = serializer.validated_data['grade_id']
        if not self.validate_current_year(grade):
            return Response({'message': '请在该届别最新配置的学年管理班级。'}, status=400)
        created = 0
        with transaction.atomic():
            for number in range(serializer.validated_data['start'], serializer.validated_data['end'] + 1):
                _, added = Class.objects.get_or_create(
                    cohort=grade.cohort, class_name=f'{number}班', defaults={'grade_level': grade.grade_level},
                )
                created += added
        return Response({'created': created}, status=201)

    def patch(self, request):
        serializer = ClassStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        grade = serializer.validated_data['grade_id']
        if not self.validate_current_year(grade):
            return Response({'message': '请在该届别最新配置的学年管理班级。'}, status=400)
        ids = set(serializer.validated_data['class_ids'])
        classrooms = Class.objects.filter(cohort=grade.cohort, pk__in=ids)
        if classrooms.count() != len(ids):
            return Response({'message': '所选班级必须属于当前届别。'}, status=400)
        return Response({'updated': classrooms.update(active=serializer.validated_data['active'])})


class TeachingSubjectView(APIView):
    permission_classes = [IsAdmin]

    def post(self, request):
        serializer = TeachingSubjectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        fields = serializer.validated_data.copy()
        code = fields.pop('code')
        subject, _ = TeachingSubject.objects.update_or_create(code=code, defaults=fields)
        return Response(TeachingSubjectSerializer(subject).data)


class TeachingRulesView(APIView):
    permission_classes = [IsAdmin]

    def put(self, request):
        serializer = ExamRulesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        saved, _ = TeachingSettings.objects.update_or_create(pk=1, defaults={'exam_rules': serializer.validated_data})
        return Response(saved.exam_rules)
