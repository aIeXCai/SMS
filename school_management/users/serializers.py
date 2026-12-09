from rest_framework import serializers
import re
from .models import CustomUser
from school_management.students_grades.models.teaching import managed_cohort_for


class CurrentUserSerializer(serializers.ModelSerializer):
    managed_grade = serializers.CharField(read_only=True, required=False)
    teaching_classes = serializers.SerializerMethodField()
    managed_cohort = serializers.SerializerMethodField()

    class Meta:
        model = CustomUser
        fields = [
            'id', 'username', 'email', 'name',
            'role', 'managed_grade', 'managed_cohort', 'teaching_classes',
        ]
        extra_kwargs = {
            'managed_grade': {'read_only': True},
        }

    def get_managed_cohort(self, obj):
        return managed_cohort_for(obj)

    def get_teaching_classes(self, obj):
        classes = getattr(obj, "teaching_classes", None)
        if classes is None:
            return []

        rows = classes.all().order_by("grade_level", "class_name")
        sorted_rows = sorted(rows, key=lambda r: int(re.sub(r'\D', '', r.class_name or '0')))
        return [
            {
                "id": row.id,
                "grade_level": row.grade_level,
                "cohort": row.cohort,
                "class_name": row.class_name,
                "display_name": f"{row.grade_level}{row.class_name}",
            }
            for row in sorted_rows
        ]
