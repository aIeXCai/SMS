import math
from datetime import date

from openpyxl import Workbook
from openpyxl.chart import LineChart, Reference
from openpyxl.chart.data_source import AxDataSource, NumData, NumVal, StrData, StrRef, StrVal
from openpyxl.drawing.spreadsheet_drawing import AnchorMarker, TwoCellAnchor
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


PERCENT = '0.0%'
TEXT_FONT = '宋体'
NUMBER_FONT = 'Times New Roman'
EDGE = Side(style='thin', color='CFDDD5')
GRID = Border(left=EDGE, right=EDGE, top=EDGE, bottom=EDGE)


def _put(sheet, row, col, value):
    cell = sheet.cell(row, col, value)
    if isinstance(value, str):
        cell.data_type = 's'
    return cell


def _band(sheet, row, start, end, value, fill=None):
    if start != end:
        sheet.merge_cells(start_row=row, start_column=start, end_row=row, end_column=end)
    cell = _put(sheet, row, start, value)
    cell.font = Font(name=TEXT_FONT, bold=bool(fill), size=14 if row == 2 else 11,
                     color='FFFFFF' if row == 2 else '174F3D')
    cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    if fill:
        for col in range(start, end + 1):
            cell = sheet.cell(row, col)
            cell.fill = PatternFill('solid', fgColor=fill)
            cell.border = GRID
    sheet.row_dimensions[row].height = 30 if row == 2 else 25


def _sheet(sheet, name, student, last_col, widths):
    sheet.title = name
    sheet.sheet_view.showGridLines = False
    _band(sheet, 2, 2, last_col, f'{name}｜{student.get("name") or "学生"}', '126A51')
    sheet.column_dimensions['A'].width = 3
    for col in range(2, last_col + 1):
        sheet.column_dimensions[get_column_letter(col)].width = widths.get(col, 15)
    return sheet


def _table(sheet, row, headers, rows, *, start=2, percentages=()):
    for i, values in enumerate((headers, *rows)):
        sheet.row_dimensions[row + i].height = 24 if i else 29
        for j, value in enumerate(values):
            cell = _put(sheet, row + i, start + j, value)
            numeric = i and isinstance(value, (int, float, date))
            cell.font = Font(name=NUMBER_FONT if numeric or (i and j in percentages) else TEXT_FONT,
                             size=11, bold=not i, color='174F3D' if not i else '233C33')
            cell.fill = PatternFill('solid', fgColor='DCEEE3' if not i else 'FBFDFC' if i % 2 else 'F0F6F3')
            cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
            cell.border = GRID
            if i and j in percentages:
                cell.number_format = PERCENT
            elif isinstance(value, date):
                cell.number_format = 'yyyy-mm-dd'
            elif isinstance(value, float):
                cell.number_format = '0' if value.is_integer() else '0.00'


def _date(exam):
    return date.fromisoformat(exam['exam_date']) if exam.get('exam_date') else None


def _subjects(exam):
    return {score['subject_name']: score for score in exam.get('scores', ())}


def _total(exam):
    return {**(exam.get('total_metric') or {}), 'label': '总分', 'score_value': exam.get('total_score'),
            'full_score': exam.get('total_full_score'), 'grade_rank': exam.get('grade_total_rank'),
            'class_rank': exam.get('class_total_rank')}


def _label(score):
    return score.get('label') or score['subject_name']


def _display(score):
    if not score:
        return None
    return {'absent': '缺考', 'unrecorded': '未录入'}.get(score.get('status'), score.get('score_value'))


def _difference(a, b):
    return round(a - b, 10) if a is not None and b is not None else None


def _ratio(numerator, denominator):
    return numerator / denominator if numerator is not None and denominator else None


def _rate(score):
    return _ratio(score.get('effective_value', score.get('score_value')), score.get('full_score'))


def _evaluation(values):
    valid = [v for v in values if v is not None]
    if len(valid) < 2:
        return '数据不足'
    diff = _difference(valid[-1], valid[0])
    if diff >= .05:
        return '上升'
    if diff <= -.05:
        return '下降'
    return '波动' if _difference(max(valid), min(valid)) >= .15 else '基本持平'


def _current(workbook, student, exam, prior, threshold):
    total = _total(exam)
    scores = list(_subjects(exam).values())
    overview = _sheet(workbook.active, '本次考试', student, 10, {4: 17, 6: 12})
    context = f'{exam.get("exam_date") or ""} · {exam["name"]} · {exam.get("class_name") or ""}'
    _band(overview, 4, 2, 10, context + (f'｜对比：{prior["name"]}' if prior else ''))
    _table(overview, 6, ['总分', '满分', '得分率', '班级排名', '年级排名'],
           [[total['score_value'], total['full_score'], _rate(total), total['class_rank'], total['grade_rank']]],
           percentages=(2,))
    _band(overview, 9, 2, 5, '单科排名贡献分析')
    _band(overview, 9, 7, 10, '各科得分率对照')
    baseline = total['grade_rank']
    _table(overview, 10, ['科目', '科目年级排名', '总分基准', '名次差'],
           [[_label(s), s.get('grade_rank'), baseline, _difference(baseline, s.get('grade_rank'))] for s in scores])
    _table(overview, 10, ['科目', '学生得分率', '班均得分率', '年均得分率'],
           [[_label(s), _rate(s), _ratio(s.get('class_mean'), s.get('full_score')),
             _ratio(s.get('grade_mean'), s.get('full_score'))] for s in scores], start=7, percentages=(1, 2, 3))

    detail = _sheet(workbook.create_sheet(), '科目明细', student, 12, {2: 16})
    _band(detail, 4, 2, 12, '名次变化为对比考试减本次，正数表示进步。未选择对比考试时，变化列留空。')
    prior_scores = {**_subjects(prior), 'total': _total(prior)} if prior else {}
    rows = []
    for code, score in [('total', total), *[(s['subject_name'], s) for s in scores]]:
        old = prior_scores.get(code, {})
        value = score.get('effective_value', score.get('score_value'))
        rows.append([_label(score), _display(score), score.get('full_score'), score.get('class_rank'),
                     _difference(old.get('class_rank'), score.get('class_rank')), score.get('grade_rank'),
                     _difference(old.get('grade_rank'), score.get('grade_rank')),
                     _difference(value, score.get('class_mean')), _difference(value, score.get('grade_mean')),
                     _difference(_rate(score), _rate(old))])
    _table(detail, 6, ['科目', '成绩', '满分', '班排', '班排变化', '级排', '级排变化', '班均差', '年均差', '得分率变化'],
           rows, percentages=(9,))
    start = 9 + len(rows)
    _band(detail, start - 1, 2, 11, f'本次科目相对位置｜阈值 {threshold} 个百分点，两个排名池均至少 10 人')
    overall = _ratio(baseline, total.get('grade_valid'))
    positions = []
    for score in scores:
        valid = score.get('grade_valid') or 0
        subject = _ratio(score.get('grade_rank'), valid)
        change = _difference(overall, subject)
        tag = '样本不足' if min(valid, total.get('grade_valid') or 0) < 10 else '缺少排名' if change is None else (
            '相对优势' if change >= threshold / 100 else '重点关注' if change <= -threshold / 100 else '—')
        positions.append([_label(score), _display(score), score.get('full_score'), score.get('grade_rank'),
                          valid, subject, overall, change * 100 if change is not None else None, tag])
    _table(detail, start, ['科目', '成绩', '满分', '级排', '有效人数', '科目前百分位', '总分前百分位', '相差百分点', '标签'],
           positions, percentages=(5, 6))


def _rank_chart(sheet, exam_names, columns, header):
    end = header + len(exam_names)
    chart = LineChart()
    chart.title = '年级排名变化趋势'
    chart.y_axis.title = '年级排名'
    chart.legend.position = 't'
    chart.display_blanks = 'gap'
    chart.y_axis.scaling.orientation = 'maxMin'
    chart.y_axis.crosses = 'max'
    chart.x_axis.tickLblPos = 'low'
    chart.y_axis.numFmt = '0'
    chart.add_data(Reference(sheet, min_col=4, max_col=3 + len(columns), min_row=header, max_row=end),
                   titles_from_data=True)
    categories = str(Reference(sheet, min_col=2, min_row=header + 1, max_row=end))
    colors = ['126A51', '2868AA', 'A55245', '7C58A4', '9B6A15', '267F86', 'CC5581', '585F70', '4D711D']
    symbols = ['circle', 'square', 'diamond', 'triangle', 'x', 'plus']
    ranks = [value for column in columns for value in column if value is not None]
    if ranks:
        low, high = min(ranks), max(ranks)
        unit = max(1, math.ceil((high - low + 1) / 5))
        chart.y_axis.scaling.min = max(1, math.floor((low - unit) / unit) * unit)
        chart.y_axis.scaling.max = math.ceil((high + unit) / unit) * unit
        chart.y_axis.majorUnit = unit
    for i, (series, values) in enumerate(zip(chart.series, columns)):
        series.title.strRef.strCache = StrData(ptCount=1, pt=[StrVal(idx=0, v=sheet.cell(header, 4 + i).value)])
        series.cat = AxDataSource(strRef=StrRef(f=categories, strCache=StrData(
            ptCount=len(exam_names), pt=[StrVal(idx=j, v=name) for j, name in enumerate(exam_names)])))
        series.val.numRef.numCache = NumData(formatCode='0', ptCount=len(values),
                                            pt=[NumVal(idx=j, v=v) for j, v in enumerate(values) if v is not None])
        color = colors[i % len(colors)]
        series.graphicalProperties.line.solidFill = color
        series.graphicalProperties.line.width = 29000 if i == 0 else 20000
        if i == 0:
            series.graphicalProperties.line.prstDash = 'dash'
        series.marker.symbol = symbols[i % len(symbols)]
        series.marker.size = 5
        series.marker.graphicalProperties.solidFill = color
        series.marker.graphicalProperties.line.solidFill = color
    start_row = 14
    chart.anchor = TwoCellAnchor(editAs='oneCell', _from=AnchorMarker(col=1, row=start_row - 1),
                                 to=AnchorMarker(col=max(9, 3 + len(columns)), row=start_row + 17))
    sheet.add_chart(chart)


def _history(workbook, student, exams):
    labels = {}
    subject_rows = [_subjects(exam) for exam in exams]
    for subjects in subject_rows:
        labels.update({code: _label(score) for code, score in subjects.items()})
    codes = list(labels)
    names = [exam['name'] for exam in exams]
    totals = [_total(exam) for exam in exams]
    trend_end = 4 + len(codes)
    trend = _sheet(workbook.active, '年级排名趋势', student, trend_end, {2: 24, 3: 14})
    table_row = 7 if len(exams) <= 5 else 34
    note = '名次越小越靠前；缺少有效排名时留空。'
    _band(trend, 4, 2, trend_end, note + ('完整排名数据位于图表下方。' if table_row > 7 else ''))
    rows = [[exam['name'], _date(exam), total['grade_rank'], *[scores.get(code, {}).get('grade_rank') for code in codes]]
            for exam, total, scores in zip(exams, totals, subject_rows)]
    _table(trend, table_row, ['考试', '日期', '总分', *labels.values()], rows)
    trend.auto_filter.ref = f'B{table_row}:{get_column_letter(trend_end)}{table_row + len(rows)}'
    _rank_chart(trend, names, list(zip(*(row[2:] for row in rows))), table_row)

    end = max(7, 7 + len(codes) * 3)
    summary = _sheet(workbook.create_sheet(), '历次变化摘要', student, end,
                     {2: 24, 3: 14, **{col: 12 for col in range(4, end + 1)}})
    latest = totals[-1]
    previous = totals[-2] if len(totals) > 1 else {}
    comparable = bool(len(exams) > 1 and exams[-1].get('total_signature')
                      and exams[-1]['total_signature'] == exams[-2].get('total_signature'))
    _band(summary, 4, 2, end, f'最近一次：{names[-1]} · {exams[-1].get("exam_date") or ""}｜'
                              f'{len(exams)} 次考试 · {sum(t["score_value"] is not None for t in totals)} 次有效总分')
    _table(summary, 6, ['最近总分', '满分', '得分率', '最近级排', '名次进步', '总分变化'],
           [[latest['score_value'], latest['full_score'], _rate(latest), latest['grade_rank'],
             _difference(previous.get('grade_rank'), latest['grade_rank']),
             _difference(latest['score_value'], previous.get('score_value')) if comparable else None]], percentages=(2,))
    _band(summary, 9, 2, end, '学生详细成绩数据')
    _band(summary, 10, 2, 7, '考试概况', 'C8E3D7')
    for i, name in enumerate(labels.values()):
        _band(summary, 10, 8 + i * 3, 10 + i * 3, name, 'C8E3D7')
    rows = []
    for exam, total, scores in zip(exams, totals, subject_rows):
        row = [exam['name'], _date(exam), exam.get('class_name'), total['score_value'], total['class_rank'], total['grade_rank']]
        for code in codes:
            score = scores.get(code, {})
            row.extend([_display(score), score.get('grade_rank'), score.get('class_rank')])
        rows.append(row)
    _table(summary, 11, ['考试名称', '日期', '班级', '总分', '班排', '级排'] + ['成绩', '级排', '班排'] * len(codes), rows)
    summary.freeze_panes = 'E12'

    recent_names = names[-5:]
    rate = _sheet(workbook.create_sheet(), '得分率评价', student, len(recent_names) + 3,
                  {col: 23 for col in range(3, len(recent_names) + 3)})
    _band(rate, 4, 2, len(recent_names) + 3, '最近五次考试｜按首末有效得分率比较，缺少有效成绩时留空。')
    recent_codes = [code for code in codes if any(code in row for row in subject_rows[-5:])]
    rows = []
    for name, items in [('总分', totals[-5:]), *[(labels[code], [s.get(code, {}) for s in subject_rows[-5:]]) for code in recent_codes]]:
        values = [_rate(item) for item in items]
        rows.append([name, *values, _evaluation(values)])
    _table(rate, 6, ['科目', *recent_names, '数值评价'], rows, percentages=range(1, len(recent_names) + 1))


def build_personal_workbook(payload, mode, exam_id=None, compare_id=None, threshold=10):
    student, exams = payload['student_info'], payload['exams']
    workbook = Workbook()
    if mode == 'current':
        selected = next((i for i, exam in enumerate(exams) if str(exam['id']) == exam_id), None)
        if selected is None:
            raise ValueError('所选考试不在该学生可导出的考试记录中。')
        prior = next((exam for exam in exams[:selected] if str(exam['id']) == compare_id), None)
        if compare_id and prior is None:
            raise ValueError('对比考试必须是所选考试之前的可见考试。')
        _current(workbook, student, exams[selected], prior, threshold)
    else:
        _history(workbook, student, exams)
    if payload.get('restricted'):
        for sheet in workbook:
            _put(sheet, 3, 2, '排名与均分仅统计当前账号授权范围。').font = Font(name=TEXT_FONT, size=11)
    return workbook
