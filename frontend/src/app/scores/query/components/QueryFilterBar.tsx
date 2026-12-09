"use client";

import { ChevronDown, Filter, RotateCcw, Search } from "lucide-react";
import type { Option, Filters, ScoreOptions } from "../types";

interface DropdownProps {
  label: string;
  value: string;
  options: Option[];
  open: boolean;
  placeholder: string;
  span2?: boolean;
  onToggle: () => void;
  onSelect: (value: string) => void;
}

function FilterDropdown({ label, value, options, open, placeholder, span2, onToggle, onSelect }: DropdownProps) {
  const current = value ? options.find((o) => o.value === value)?.label || value : placeholder;
  return (
    <div className={span2 ? "ui-field ui-field--span2" : "ui-field"}>
      <label className="ui-label">{label}</label>
      <div className="app-custom-dropdown">
        <button type="button" className={`app-custom-dropdown-toggle ${open ? "active" : ""}`} onClick={onToggle}>
          <span className="truncate">{current}</span>
          <ChevronDown size={15} strokeWidth={2.2} className="app-custom-dropdown-arrow" aria-hidden />
        </button>
        <div className={`app-custom-dropdown-menu ${open ? "show" : ""}`}>
          <button type="button" className="app-custom-dropdown-item" onClick={() => onSelect("")}>{placeholder}</button>
          {options.map((item) => (
            <button key={item.value} type="button" className="app-custom-dropdown-item" onClick={() => onSelect(item.value)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface Props {
  filters: Filters;
  options: ScoreOptions | null;
  academicYearDropdownOpen: boolean;
  gradeDropdownOpen: boolean;
  examDropdownOpen: boolean;
  classDropdownOpen: boolean;
  sortByDropdownOpen: boolean;
  subjectMenuOpen: boolean;
  selectedSubjectText: string;
  allSubjectsSelected: boolean;
  onToggleAcademicYear: () => void;
  onToggleGrade: () => void;
  onToggleExam: () => void;
  onToggleClass: () => void;
  onToggleSortBy: () => void;
  onToggleSubjectMenu: () => void;
  onAcademicYearChange: (value: string) => void;
  onGradeChange: (value: string) => void;
  onExamChange: (value: string) => void;
  onClassChange: (value: string) => void;
  onSortByChange: (value: string) => void;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onNameChange: (value: string) => void;
  onToggleSubject: (value: string) => void;
  onToggleAllSubjects: () => void;
  onQuery: () => void;
  onReset: () => void;
}

export default function QueryFilterBar({
  filters, options,
  academicYearDropdownOpen, gradeDropdownOpen, examDropdownOpen,
  classDropdownOpen, sortByDropdownOpen, subjectMenuOpen,
  selectedSubjectText, allSubjectsSelected,
  onToggleAcademicYear, onToggleGrade, onToggleExam,
  onToggleClass, onToggleSortBy, onToggleSubjectMenu,
  onAcademicYearChange, onGradeChange, onExamChange,
  onClassChange, onSortByChange,
  onDateFromChange, onDateToChange, onNameChange,
  onToggleSubject, onToggleAllSubjects,
  onQuery, onReset,
}: Props) {
  return (
    <section className="ui-panel">
      <div className="ui-panel__head">
        <h2 className="ui-panel__title">
          <Filter size={16} strokeWidth={2.2} aria-hidden />
          快速筛选与操作
        </h2>
        <span className="ui-panel__hint">至少设置一个条件后查询</span>
      </div>

      <div className="ui-panel__body">
        <div className="ui-filter-grid">
          <FilterDropdown label="学年" placeholder="--- 所有学年 ---"
            value={filters.academic_year_filter || ""} options={options?.academic_years || []}
            open={academicYearDropdownOpen} onToggle={onToggleAcademicYear} onSelect={onAcademicYearChange} />

          <FilterDropdown label="年级" placeholder="--- 所有年级 ---"
            value={filters.grade_filter || ""} options={filters.academic_year_filter && options?.grades_by_year
              ? options.grades_by_year[filters.academic_year_filter] ?? [] : options?.grade_levels ?? []}
            open={gradeDropdownOpen} onToggle={onToggleGrade} onSelect={onGradeChange} />

          <div className="ui-field">
            <label className="ui-label">开始日期</label>
            <input type="date" className="ui-input" value={filters.date_from_filter}
              onChange={(e) => onDateFromChange(e.target.value)} />
          </div>

          <div className="ui-field">
            <label className="ui-label">结束日期</label>
            <input type="date" className="ui-input" value={filters.date_to_filter}
              onChange={(e) => onDateToChange(e.target.value)} />
          </div>

          <FilterDropdown label="考试" placeholder="--- 所有考试 ---"
            value={filters.exam_filter || ""} options={options?.exams || []}
            open={examDropdownOpen} onToggle={onToggleExam} onSelect={onExamChange} />

          <FilterDropdown label="排序方式" placeholder="--- 默认排序 ---"
            value={filters.sort_by || ""} options={(options?.sort_by_options || []).filter((x) => x.value)}
            open={sortByDropdownOpen} onToggle={onToggleSortBy} onSelect={onSortByChange} />

          <FilterDropdown label="班级" placeholder="--- 所有班级 ---"
            value={filters.class_filter || ""} options={options?.class_name_choices || []}
            open={classDropdownOpen} onToggle={onToggleClass} onSelect={onClassChange} />

          <div className="ui-field">
            <label className="ui-label">姓名</label>
            <input className="ui-input" placeholder="支持模糊搜索" value={filters.student_name_filter}
              onChange={(e) => onNameChange(e.target.value)} />
          </div>

          <div className="ui-field ui-field--span2">
            <label className="ui-label">科目</label>
            <div className={`app-custom-dropdown ${subjectMenuOpen ? "show" : ""}`}>
              <button type="button" className={`app-custom-dropdown-toggle ${subjectMenuOpen ? "active" : ""}`}
                onClick={onToggleSubjectMenu}>
                <span className="truncate">{selectedSubjectText}</span>
                <ChevronDown size={15} strokeWidth={2.2} className="app-custom-dropdown-arrow" aria-hidden />
              </button>
              <div className={`app-custom-dropdown-menu ${subjectMenuOpen ? "show" : ""}`} style={{ padding: "10px 12px" }}>
                <label className="flex cursor-pointer items-center gap-2 border-b border-[var(--ui-line)] pb-2 text-sm text-[var(--ui-ink-2)]">
                  <input type="checkbox" className="accent-[var(--ui-brand)]" checked={allSubjectsSelected} onChange={onToggleAllSubjects} />
                  <span className="font-semibold">全选 / 取消全选</span>
                </label>
                <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
                  {(options?.subjects || []).map((subject) => (
                    <label key={subject.value} className="flex cursor-pointer items-center gap-2 py-1 text-sm text-[var(--ui-ink-2)]">
                      <input
                        type="checkbox"
                        className="accent-[var(--ui-brand)]"
                        checked={filters.subject_filters.includes(subject.value)}
                        onChange={() => onToggleSubject(subject.value)}
                      />
                      <span>{subject.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="ui-filter-actions ui-field--span2">
            <button type="button" className="ui-btn ui-btn--ghost" onClick={onReset}>
              <RotateCcw size={15} strokeWidth={2.2} aria-hidden />
              重置条件
            </button>
            <button type="button" className="ui-btn ui-btn--primary" onClick={onQuery}>
              <Search size={15} strokeWidth={2.4} aria-hidden />
              查询
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
