"use client";

import { ChevronDown, Filter, RotateCcw, Search } from "lucide-react";
import type { Option, ScoreOptions, Filters } from "../types";

interface ScoreFilterBarProps {
  filters: Filters; options: ScoreOptions | null; gradeClasses: Option[];
  collapsed: boolean; onToggleCollapse: () => void;
  gradeDropdownOpen: boolean; examDropdownOpen: boolean; classDropdownOpen: boolean;
  onGradeDropdownToggle: () => void; onExamDropdownToggle: () => void; onClassDropdownToggle: () => void;
  onGradeSelect: (value: string) => void; onExamSelect: (value: string) => void;
  onClassSelect: (value: string) => void; onFilter: () => void; onReset: () => void;
}

function Dropdown(props: {
  label: string; value: string; options: Option[]; isOpen: boolean;
  disabled?: boolean; placeholder?: string;
  onToggle: () => void; onSelect: (v: string) => void;
}) {
  const { label, value, options, isOpen, disabled, placeholder, onToggle, onSelect } = props;
  const selectedLabel = value ? options.find((o) => o.value === value)?.label || value : placeholder || `全部${label}`;
  const actualDisabled = disabled && !value;
  const displayText = actualDisabled ? `请先选择年级` : selectedLabel;
  return (
    <div className="ui-field">
      <label className="ui-label">{label}</label>
      <div className="app-custom-dropdown">
        <button type="button" className={`app-custom-dropdown-toggle${isOpen ? " active" : ""}`}
          onClick={(e) => { e.stopPropagation(); onToggle(); }} disabled={!!actualDisabled}>
          <span>{displayText}</span>
          <ChevronDown size={15} strokeWidth={2.2} className="app-custom-dropdown-arrow" aria-hidden />
        </button>
        <div className={`app-custom-dropdown-menu${isOpen ? " show" : ""}`}>
          <button type="button" className="app-custom-dropdown-item"
            onClick={(e) => { e.stopPropagation(); onSelect(""); }}>{`全部${label}`}</button>
          {options.map((x) => (
            <button key={x.value} type="button" className="app-custom-dropdown-item"
              onClick={(e) => { e.stopPropagation(); onSelect(x.value); }}>{x.label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function ScoreFilterBar({
  filters, options, gradeClasses, collapsed, onToggleCollapse,
  gradeDropdownOpen, examDropdownOpen, classDropdownOpen,
  onGradeDropdownToggle, onExamDropdownToggle, onClassDropdownToggle,
  onGradeSelect, onExamSelect, onClassSelect, onFilter, onReset,
}: ScoreFilterBarProps) {
  const activeCount = [filters.grade_filter, filters.exam_filter, filters.class_filter].filter(Boolean).length;

  return (
    <div className="ui-panel">
      <div className={`ui-panel__head ui-panel__head--clickable ${collapsed ? "" : "rounded-b-none"}`}
        onClick={onToggleCollapse} role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggleCollapse(); } }}
        aria-expanded={!collapsed}>
        <h2 className="ui-panel__title">
          <Filter size={16} strokeWidth={2.2} aria-hidden />
          高级筛选
          {activeCount > 0 ? (
            <span className="rounded-full bg-[var(--ui-brand-soft)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--ui-brand)]">
              已选 {activeCount} 项
            </span>
          ) : null}
        </h2>
        <span className="flex items-center gap-2">
          <span className="ui-panel__hint hidden sm:inline">{collapsed ? "按年级、考试、班级筛选" : "收起筛选条件"}</span>
          <ChevronDown size={16} strokeWidth={2.2} aria-hidden
            className="app-filter-chevron text-[var(--ui-brand)] transition-transform duration-200"
            style={{ transform: collapsed ? "none" : "rotate(180deg)" }} />
        </span>
      </div>

      {!collapsed && (
        <div className="ui-panel__body">
          <div className="ui-filter-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            <Dropdown label="年级" value={filters.grade_filter} options={options?.grade_levels || []}
              isOpen={gradeDropdownOpen} onToggle={onGradeDropdownToggle} onSelect={onGradeSelect} />
            <Dropdown label="考试" value={filters.exam_filter} options={options?.exams || []}
              isOpen={examDropdownOpen} disabled={!filters.grade_filter}
              onToggle={onExamDropdownToggle} onSelect={onExamSelect} />
            <Dropdown label="班级" value={filters.class_filter} options={gradeClasses}
              isOpen={classDropdownOpen} disabled={!filters.grade_filter}
              onToggle={onClassDropdownToggle} onSelect={onClassSelect} />

            <div className="ui-filter-actions" style={{ gridColumn: "1 / -1" }}>
              <button type="button" className="ui-btn ui-btn--ghost" onClick={onReset}>
                <RotateCcw size={15} strokeWidth={2.2} aria-hidden />
                重置筛选
              </button>
              <button type="button" className="ui-btn ui-btn--primary" onClick={onFilter}>
                <Search size={15} strokeWidth={2.4} aria-hidden />
                筛选
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
