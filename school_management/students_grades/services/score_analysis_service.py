import json

from ..models.exam import Exam
from ..models.score import Score, SUBJECT_CHOICES as SCORE_SUBJECT_CHOICES
from ..models.student import Class, Student
from .analysis_service import analyze_multiple_classes, analyze_grade
from .personal_report import personal_exam, personal_exams


class ScoreAnalysisServiceError(Exception):
    """成绩分析服务异常，包含前端可消费的错误信息与状态码。"""

    def __init__(self, message, status_code):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class ScoreAnalysisService:
    """成绩分析编排服务。"""

    @staticmethod
    def _get_subject_order(subject):
        for index, (subject_code, subject_name) in enumerate(SCORE_SUBJECT_CHOICES):
            if subject_code == subject or subject_name == subject:
                return index
        return 999

    @classmethod
    def build_student_analysis_data(cls, student_id, exam_ids, exam_id, allowed_ids=None, *, use_stored_legacy_ranks=False):
        if not student_id or not str(student_id).isascii() or not str(student_id).isdigit() or len(str(student_id)) > 18:
            raise ScoreAnalysisServiceError('请选择有效的学生', 400)
        requested = [item.strip() for item in exam_ids.split(',') if item.strip()] if exam_ids else [exam_id] if exam_id else None
        if requested and any(not str(item).isascii() or not str(item).isdigit() or len(str(item)) > 18 for item in requested):
            raise ScoreAnalysisServiceError('请选择有效的考试', 400)
        try:
            student = Student.objects.select_related('current_class').get(pk=student_id)
        except Student.DoesNotExist as exc:
            raise ScoreAnalysisServiceError('学生不存在', 404) from exc
        if allowed_ids is not None and student.current_class_id not in allowed_ids:
            raise ScoreAnalysisServiceError('无权限访问该学生的分析数据', 403)
        exams = [personal_exam(exam, student, roster, allowed_ids, use_stored_legacy_ranks=use_stored_legacy_ranks)
                 for exam, roster in personal_exams(student, requested, allowed_ids)]
        if not exams:
            raise ScoreAnalysisServiceError('未找到指定的考试', 404)
        subjects = sorted({score['subject_name'] for exam in exams for score in exam['scores']}, key=cls._get_subject_order)
        trend = {}
        for code in ['total', *subjects]:
            items = [(exam, exam['total_metric'] if code == 'total' else
                      next((score for score in exam['scores'] if score['subject_name'] == code), {})) for exam in exams]
            trend[code] = {
                'class_ranks': [x.get('class_rank') for _, x in items],
                'grade_ranks': [x.get('grade_rank') for _, x in items],
                'scores': [x.get('effective_value') for _, x in items],
                'exam_names': [exam['name'] for exam, _ in items],
                'exam_ids': [exam['id'] for exam, _ in items],
            }
        return {
            'student_info': {'id': student.pk, 'student_id': student.student_id, 'name': student.name,
                             'cohort': student.cohort, 'grade_level': student.grade_level,
                             'class_name': student.current_class.class_name if student.current_class else '未分班'},
            'exams': exams, 'subjects': subjects, 'trend_data': trend, 'restricted': allowed_ids is not None,
            'summary': {'total_exams': len(exams), 'subjects_count': len(subjects)},
        }

    @staticmethod
    def build_class_analysis_multi(exam_id, grade_level, academic_year, class_name_param, selected_classes_param, allowed_class_ids=None):
        if not exam_id:
            raise ScoreAnalysisServiceError('缺少考试ID参数', 400)

        class_id_values = [value for value in selected_classes_param if value and value != 'all']
        if not class_id_values and class_name_param:
            class_id_values = [item.strip() for item in class_name_param.split(',') if item.strip() and item.strip() != 'all']

        if len(class_id_values) < 2:
            raise ScoreAnalysisServiceError('多班级分析至少需要选择2个班级', 400)

        try:
            selected_class_ids = [int(value) for value in class_id_values]
        except ValueError as exc:
            raise ScoreAnalysisServiceError('班级参数格式错误', 400) from exc

        try:
            exam = Exam.objects.get(id=exam_id)
        except Exam.DoesNotExist as exc:
            raise ScoreAnalysisServiceError('考试不存在', 404) from exc

        selected_classes = list(Class.objects.filter(id__in=selected_class_ids))
        if allowed_class_ids is not None and set(selected_class_ids) - set(allowed_class_ids):
            raise ScoreAnalysisServiceError('班级不存在或无权查看', 404)
        if len(selected_classes) < 2:
            raise ScoreAnalysisServiceError('有效班级不足，无法进行多班级分析', 400)

        if grade_level:
            invalid_classes = [item for item in selected_classes if item.cohort != grade_level]
            if invalid_classes:
                raise ScoreAnalysisServiceError('存在与年级参数不一致的班级', 400)

        selected_classes = sorted(selected_classes, key=lambda item: selected_class_ids.index(item.id))

        analysis_result = analyze_multiple_classes(selected_classes, exam)
        chart_data = json.loads(analysis_result.get('chart_data_json', '{}') or '{}')

        return {
            'selected_exam': {
                'id': exam.id,
                'name': exam.name,
                'academic_year': exam.academic_year,
                'grade_level': exam.grade_level,
                'grade_level_display': exam.get_grade_level_display(),
            },
            'selected_grade': grade_level or exam.grade_level,
            'academic_year': academic_year or exam.academic_year,
            'selected_classes': [f"{item.grade_level}{item.class_name}" for item in selected_classes],
            'class_statistics': analysis_result.get('class_statistics', []) or [],
            'subjects': analysis_result.get('subjects', []) or [],
            'total_students': int(analysis_result.get('total_students', 0) or 0),
            'subject_count': int(analysis_result.get('subject_count', 0) or 0),
            'highest_avg': float(analysis_result.get('highest_avg', 0) or 0),
            'decimals': exam.rules_snapshot.get('decimals', 1),
            'chart_data': chart_data,
        }

    @staticmethod
    def build_class_analysis_grade(exam_id, grade_level, academic_year, allowed_class_ids=None):
        if not exam_id:
            raise ScoreAnalysisServiceError('缺少考试ID参数', 400)
        if not grade_level:
            raise ScoreAnalysisServiceError('缺少年级参数', 400)

        try:
            exam = Exam.objects.get(id=exam_id)
        except Exam.DoesNotExist as exc:
            raise ScoreAnalysisServiceError('考试不存在', 404) from exc

        analysis_result = analyze_grade(exam, grade_level, allowed_class_ids)
        chart_data = json.loads(analysis_result.get('chart_data_json', '{}') or '{}')

        return {
            'selected_exam': {
                'id': exam.id,
                'name': exam.name,
                'academic_year': exam.academic_year,
                'grade_level': exam.grade_level,
                'grade_level_display': exam.get_grade_level_display(),
            },
            'selected_grade': grade_level,
            'academic_year': academic_year or exam.academic_year,
            'total_students': int(analysis_result.get('total_students', 0) or 0),
            'total_classes': int(analysis_result.get('total_classes', 0) or 0),
            'grade_avg_score': float(analysis_result.get('grade_avg_score', 0) or 0),
            'excellent_rate': float(analysis_result.get('excellent_rate', 0) or 0),
            'low_rate': analysis_result.get('low_rate'),
            'decimals': exam.rules_snapshot.get('decimals', 1),
            'class_statistics': analysis_result.get('class_statistics', []) or [],
            'subjects': analysis_result.get('subjects', []) or [],
            'total_max_score': float(analysis_result.get('total_max_score', 0) or 0),
            'chart_data': chart_data,
        }
