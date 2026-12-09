import hashlib
import json
import re
from collections import Counter
from decimal import Decimal
from datetime import date, datetime, timedelta

from openpyxl import Workbook
from django.core import signing
from django.core.exceptions import ValidationError as ModelValidationError
from django.db import IntegrityError, transaction
from django.http import HttpResponse
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from school_management.users.permissions import IsAdminOrGradeManagerOrStaff, IsAdminOrStaff

from ..models.exam import Exam, SUBJECT_DEFAULT_MAX_SCORES
from ..models.score import Score
from ..models.student import Class, Student
from ..models.teaching import SchoolGrade
from ..services.score_access_service import ScoreAccessService
from ..services.score_mutation_service import ScoreMutationService

STUDENT_COLUMNS = (
    ('number', '学号 (必填)'), ('name', '姓名 (必填)'), ('gender', '性别 (男/女)'),
    ('date_of_birth', '出生日期 (YYYY-MM-DD)'), ('section', '学段 (初中/高中)'),
    ('cohort_year', '届别年份 (纯数字，如2026)'), ('grade_level', '年级 (初一/初二/初三/高一/高二/高三)'),
    ('classroom', '班级名称 (1班-20班)'), ('status', '在校状态 (在读/转学/休学/复学/毕业)'),
    ('id_card_number', '身份证号码'), ('student_enrollment_number', '学籍号'),
    ('home_address', '家庭地址'), ('guardian_name', '监护人姓名'),
    ('guardian_contact_phone', '监护人联系电话'), ('entry_date', '入学日期 (YYYY-MM-DD)'),
    ('graduation_date', '毕业日期 (YYYY-MM-DD)'),
)
STUDENT_CONTEXT = {'number', 'name', 'section', 'cohort_year', 'grade_level', 'classroom'}


class WorkbookImportView(APIView):
    kind = ''

    def get_permissions(self):
        return [(IsAdminOrStaff if self.kind == 'students' else IsAdminOrGradeManagerOrStaff)()]

    def exam(self, request, exam_id, lock=False):
        if not str(exam_id).isdecimal() or len(str(exam_id)) > 18:
            raise ValidationError({'message': '请选择考试。'})
        exams = Exam.objects.select_for_update() if lock else Exam.objects.all()
        exam = ScoreAccessService.scope_exams_for_entry(request.user, exams).filter(pk=exam_id).first()
        if exam is None:
            raise ValidationError({'message': '考试不存在或无权导入。'})
        return exam

    @staticmethod
    def subjects(exam):
        subjects = {item.subject_code: item for item in exam.exam_subjects.all()}
        return subjects, ({key: item.max_score for key, item in subjects.items()} or
                          SUBJECT_DEFAULT_MAX_SCORES.get(exam.get_grade_level_from_cohort(), {}))

    @staticmethod
    def snapshot_roster(exam):
        """返回应考名单；名单整体对不上现有学生时按考试级报错，不逐行刷「学号不在范围」。"""
        roster = exam.participant_ids()
        if roster or not exam.participant_snapshot:
            return roster
        raise ValidationError({'message': '本次考试的应考名单快照已失效：学生数据重建后内部编号已变化，名单与现有学生对不上。'
                                         '请联系管理员用原始名单核对，不要删除已有成绩的考试。'})

    def get(self, request):
        if request.query_params.get('template') == '1':
            return self.template(request)
        if self.kind == 'students':
            grades = list(SchoolGrade.objects.select_related('school_year'))
            configured = {(grade.cohort, grade.grade_level) for grade in grades}
            classrooms = list(Class.objects.filter(active=True).exclude(cohort__isnull=True).exclude(cohort='')
                              .values('id', 'cohort', 'grade_level', 'class_name'))
            return Response({'targets': [
                {'value': str(grade.pk), 'cohort': grade.cohort, 'grade_level': grade.grade_level,
                 'label': f'{grade.cohort} · {grade.grade_level}（{grade.school_year.start_year}–{grade.school_year.start_year + 1} 学年）'}
                for grade in grades
            ], 'classes': [row for row in classrooms if (row['cohort'], row['grade_level']) in configured],
                'student_columns': [{'key': key, 'title': title} for key, title in STUDENT_COLUMNS]})
        if request.query_params.get('target'):
            exam = self.exam(request, request.query_params['target'])
            _, subjects = self.subjects(exam)
            return Response({'subjects': [{'code': code, 'max_score': maximum} for code, maximum in subjects.items()]})
        exams = ScoreAccessService.scope_exams_for_entry(request.user, Exam.objects.all()).order_by('-date', '-id')
        return Response({'targets': [
            {'value': str(exam.pk), 'label': f'{exam.name} · {exam.grade_level} · {exam.date}'}
            for exam in exams
        ]})

    def template(self, request):
        workbook = Workbook()
        guide = workbook.active
        guide.title = '填写说明_勿导入'
        guide.append(['学号请使用文本格式，保留前导零。'])
        if self.kind == 'students':
            sheet = workbook.create_sheet('学生数据')
            guide.append(['学段、届别年份和年级可留空，填写时须与导入目标一致。'])
            guide.append(['更新已有学生时，留空的个人资料列保留原值。'])
            sheet.append([label for _, label in STUDENT_COLUMNS])
            for column in ('J', 'K', 'N'):
                sheet.column_dimensions[column].number_format = '@'
            for column in sheet[1]:
                sheet.column_dimensions[column.column_letter].width = max(18, len(column.value) * 2)
        else:
            exam = self.exam(request, request.query_params.get('target'))
            _, subjects = self.subjects(exam)
            roster = self.snapshot_roster(exam)
            students = ScoreAccessService.scope_students(request.user, Student.objects.all())
            students = students.filter(pk__in=roster) if roster is not None else students.filter(cohort=exam.grade_level)
            class_names = {pk: row.get('class_name') for pk, row in (exam.resolved_participants() or {}).items()}
            guide.append(['空白不会清除原成绩，0 分是有效成绩。'])
            guide.append(['明确缺考请填写「缺考」、AB 或 absent。'])
            sheet = workbook.create_sheet('成绩数据')
            sheet.append(['学号', '姓名', '班级', *subjects])
            for pk, number, name, classroom in students.order_by('student_id').values_list('pk', 'student_id', 'name', 'current_class__class_name'):
                sheet.append([number, name, class_names.get(pk, classroom)])
                for cell in sheet[sheet.max_row][:3]:
                    if cell.value is not None:
                        cell.data_type = 's'
        sheet.column_dimensions['A'].number_format = '@'
        sheet.column_dimensions['A'].width = 18
        workbook.active = 1
        response = HttpResponse(content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        response['Content-Disposition'] = 'attachment; filename="import-template.xlsx"'
        workbook.save(response)
        return response

    @staticmethod
    def student_details(row, student, cohort, grade, unique_values, issues):
        for key, expected in [('section', cohort[:2]), ('cohort_year', cohort[2:-1]), ('grade_level', grade)]:
            value = row.get(key)
            if value is not None and str(value).strip() not in ('', expected):
                issues.append('学段、届别年份或年级与所选导入目标不一致。')
                break
        fields = {}
        for key, label in STUDENT_COLUMNS:
            if key in STUDENT_CONTEXT:
                continue
            value = row.get(key)
            if value is None or (isinstance(value, str) and not value.strip()):
                continue
            field = Student._meta.get_field(key)
            try:
                if key in ('id_card_number', 'student_enrollment_number', 'guardian_contact_phone') and not isinstance(value, str):
                    raise ValueError('请用 Excel 文本格式填写。')
                if key in ('date_of_birth', 'entry_date', 'graduation_date'):
                    if type(value) is int:
                        value = date(1899, 12, 30) + timedelta(days=value)
                    else:
                        value = datetime.strptime(str(value).strip().replace('/', '-').replace('.', '-'), '%Y-%m-%d').date()
                value = field.clean(value, student)
            except (ModelValidationError, ValueError, OverflowError):
                issues.append(f'{label}格式无效。')
                continue
            if field.unique:
                matches = Student.objects.filter(**{key: value})
                if student:
                    matches = matches.exclude(pk=student.pk)
                if unique_values[key][value] > 1 or matches.exists():
                    issues.append(f'{label}重复，请核对。')
                    continue
            fields[key] = value
        return fields

    def post(self, request):
        data = request.data
        rows = data.get('rows')
        if not isinstance(rows, list) or not 0 < len(rows) <= 20000:
            raise ValidationError({'message': '请选择包含 1 至 20000 行数据的工作表。'})
        if any(not isinstance(row, dict) or type(row.get('row')) is not int or not 1 < row['row'] <= 1048576 for row in rows):
            raise ValidationError({'message': '工作表行格式无效。'})
        if len({row['row'] for row in rows}) != len(rows):
            raise ValidationError({'message': '工作表行号重复。'})
        token = data.get('token')
        if token:
            if not isinstance(token, str) or len(token) > 1024:
                raise ValidationError({'message': '导入预览已失效，请重新预览。'})
            try:
                with transaction.atomic():
                    return self.confirm(request, rows, token)
            except IntegrityError:
                return Response({'message': '数据在提交时发生冲突，请重新预览。'}, status=409)
        plan, _ = self.plan(request, rows, lock=False)
        return Response({**plan, 'token': signing.dumps(self.signature(request, plan), salt='workbook-import')})

    def signature(self, request, plan):
        data = json.dumps(plan, ensure_ascii=False, sort_keys=True, default=str).encode()
        return [request.user.pk, self.kind, request.data.get('target'), hashlib.sha256(data).hexdigest()]

    def confirm(self, request, rows, token):
        try:
            expected = signing.loads(token, salt='workbook-import', max_age=1800)
        except signing.BadSignature as exc:
            raise ValidationError({'message': '导入预览已失效，请重新预览。'}) from exc
        plan, changes = self.plan(request, rows, lock=True)
        if expected != self.signature(request, plan):
            return Response({'message': '数据或导入条件已变化，请重新预览。'}, status=409)
        counts = plan['counts']
        if counts['error'] and request.data.get('valid_only') is not True:
            raise ValidationError({'message': '请修正错误，或勾选只导入有效行。'})
        if not changes:
            raise ValidationError({'message': '没有可导入的记录。'})
        if counts['update'] and request.data.get('confirm_updates') is not True:
            raise ValidationError({'message': '请确认要更新已有记录。'})
        if plan['zero_count'] and request.data.get('confirm_zero') is not True:
            raise ValidationError({'message': '请确认表中的零分是有效成绩。'})
        if self.kind == 'students':
            for student, fields in changes:
                if student:
                    Student.objects.filter(pk=student.pk).update(**fields)
                else:
                    Student.objects.create(**fields)
        else:
            for previous, fields in changes:
                if previous:
                    previous.score_value = fields['score_value']
                    previous.save(update_fields=['score_value', 'updated_at'])
                else:
                    Score.objects.create(**fields)
            transaction.on_commit(lambda: ScoreMutationService._trigger_ranking_update(changes[0][1]['exam_id']))
        return Response({'counts': counts, 'committed': len(changes)})

    def plan(self, request, rows, lock):
        target = request.data.get('target')
        update = request.data.get('overwrite') is True
        numbers = Counter(row['number'].strip() for row in rows
                          if isinstance(row.get('number'), str) and 0 < len(row['number'].strip()) <= 20)
        students = Student.objects.filter(student_id__in=numbers)
        if self.kind == 'scores':
            exam = self.exam(request, target, lock)
            students = ScoreAccessService.scope_students(request.user, students)
        students = students.order_by('pk')
        existing = {student.student_id: student for student in (students.select_for_update() if lock else students)}
        if self.kind == 'students':
            target_id = str(target)
            if not re.fullmatch(r'[0-9]{1,18}', target_id):
                raise ValidationError({'message': '请选择教学设置中已创建的年级。'})
            grade_query = SchoolGrade.objects.select_for_update() if lock else SchoolGrade.objects.all()
            configured_grade = grade_query.filter(pk=target_id).first()
            if configured_grade is None:
                raise ValidationError({'message': '请选择教学设置中已创建的年级。'})
            cohort, grade = configured_grade.cohort, configured_grade.grade_level
            classes = Class.objects.filter(cohort=cohort, grade_level=grade, active=True).order_by('pk')
            classes = {row.class_name: row for row in (classes.select_for_update() if lock else classes)}
            if not classes:
                raise ValidationError({'message': '请先选择已配置班级的届别和年级。'})
            unique_values = {
                key: Counter(row[key].strip() for row in rows if isinstance(row.get(key), str))
                for key in ('id_card_number', 'student_enrollment_number')
            }
        else:
            subject_objects, limits = self.subjects(exam)
            roster = self.snapshot_roster(exam)
            roster = set(roster) if roster is not None else None
            scores = Score.objects.filter(exam=exam, student__in=existing.values()).order_by('pk')
            scores = {(row.student_id, row.subject): row for row in (scores.select_for_update() if lock else scores)}

        counts = dict(add=0, update=0, skip=0, error=0)
        details, changes, state = [], [], []
        zero_count = 0
        for row in rows:
            raw = row.get('number')
            number = raw.strip() if isinstance(raw, str) else ''
            student = existing.get(number)
            issues = []
            entries = []
            row_state = []
            totals = dict(add=0, update=0, skip=0)
            if not number or len(number) > 20:
                issues.append('学号必须是非空文本，最多 20 个字符。请核对前导零。')
            elif numbers[number] > 1:
                issues.append('文件内学号重复。')
            if row.get('cell_error') is True:
                issues.append('映射列中含单元格错误或无结果的公式。')

            if self.kind == 'students':
                name = row.get('name')
                name = name.strip() if isinstance(name, str) else ''
                if not name or len(name) > 50:
                    issues.append('姓名不能为空或超过 50 个字符。')
                name_of_class = str(row.get('classroom') or '').strip()
                if name_of_class.isdecimal():
                    name_of_class += '班'
                classroom = classes.get(name_of_class)
                if not classroom:
                    issues.append('班级不在所选年级的启用班级中。')
                if student and student.cohort and student.cohort != cohort:
                    issues.append('学号已属于其他届别，请核对。')
                extra = self.student_details(row, student, cohort, grade, unique_values, issues)
                if classroom and not issues:
                    fields = dict(student_id=number, name=name, cohort=cohort, grade_level=grade, current_class_id=classroom.pk, **extra)
                    row_state = [fields, [student.pk, {key: getattr(student, key) for key in fields}] if student else None]
                    if not student:
                        totals['add'] = 1
                        entries.append((None, fields))
                    elif all(getattr(student, key) == value for key, value in fields.items()):
                        totals['skip'] = 1
                    elif update:
                        totals['update'] = 1
                        entries.append((student, fields))
                    else:
                        issues.append('已有学生姓名或班级不同。请明确勾选更新已有学生。')
            else:
                if not student or (roster is not None and student.pk not in roster) or (
                    roster is None and student.cohort != exam.grade_level
                ):
                    issues.append('学号不在本次考试可导入的学生范围内。')
                values = row.get('scores')
                if not isinstance(values, dict) or not values or not set(values) <= limits.keys():
                    issues.append('请选择本次考试的有效科目列。')
                elif student and not issues:
                    for code, value in values.items():
                        value = '' if value is None else str(value).strip()
                        previous = scores.get((student.pk, code))
                        row_state.append([student.pk, code, value, limits[code], previous.pk if previous else None,
                                          str(previous.score_value) if previous else None,
                                          subject_objects[code].pk if code in subject_objects else None])
                        if not value:
                            totals['skip'] += 1
                            continue
                        if value.lower() in ('缺考', 'ab', 'absent'):
                            score = None
                        elif not re.fullmatch(r'[0-9]{1,4}(?:\.[0-9]{1,2})?', value) or Decimal(value) > min(limits[code], 9999.99):
                            issues.append(f'{code}：请输入不超过满分 {limits[code]} 的数值，最多两位小数。')
                            continue
                        else:
                            score = Decimal(value)
                        if previous and (not update or previous.score_value == score):
                            totals['skip'] += 1
                            continue
                        totals['update' if previous else 'add'] += 1
                        subject = subject_objects.get(code)
                        entries.append((previous, dict(exam_id=exam.pk, student_id=student.pk, subject=code,
                                                       score_value=score, exam_subject_id=subject.pk if subject else None)))

            state.append(row_state)
            if issues:
                counts['error'] += 1
                totals = dict(add=0, update=0, skip=0)
            else:
                counts.update({key: counts[key] + value for key, value in totals.items()})
                changes.extend(entries)
                if self.kind == 'scores':
                    zero_count += sum(fields['score_value'] == 0 for _, fields in entries)
            details.append({'row': row['row'], 'number': number, 'name': row.get('name') if self.kind == 'students' else '',
                            **totals, 'issues': issues})
        digest = hashlib.sha256(json.dumps(state, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()
        return {'rows': details, 'counts': counts, 'zero_count': zero_count, 'revision': digest}, changes
