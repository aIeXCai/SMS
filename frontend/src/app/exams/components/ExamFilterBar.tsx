"use client";

import { ChevronDown, RotateCcw, Search, SlidersHorizontal } from "lucide-react";

type Option = {
  value: string;
  label: string;
};

type ExamOptions = {
  academic_years: Option[];
  grade_levels: Option[];
  grades_by_year?: Record<string, Option[]>;
};

interface Props {
  academicYear: string;
  gradeLevel: string;
  academicYearDropdownOpen: boolean;
  gradeLevelDropdownOpen: boolean;
  options: ExamOptions | null;
  onAcademicYearChange: (value: string) => void;
  onGradeLevelChange: (value: string) => void;
  onAcademicYearDropdownToggle: () => void;
  onGradeLevelDropdownToggle: () => void;
  onFilter: () => void;
  onReset: () => void;
}

interface DropdownProps {
  label: string;
  value: string;
  placeholder: string;
  open: boolean;
  options: Option[] | undefined;
  onToggle: () => void;
  onChange: (value: string) => void;
}

function FilterDropdown({ label, value, placeholder, open, options, onToggle, onChange }: DropdownProps) {
  const selected = options?.find((o) => o.value === value)?.label || value;

  return (
    <div className="ui-field ui-col-2">
      <label className="ui-label">{label}</label>
      <div className="custom-dropdown" data-exam-filter-dropdown>
        <button type="button" className={`custom-dropdown-toggle ${open ? "active" : ""}`} aria-expanded={open} onClick={onToggle}>
          <span>{value ? selected : placeholder}</span>
          <ChevronDown size={15} strokeWidth={2.2} aria-hidden className="custom-dropdown-arrow" />
        </button>
        <div className={`custom-dropdown-menu ${open ? "show" : ""}`}>
          <button
            type="button"
            className="custom-dropdown-item"
            onClick={() => {
              onChange("");
              onToggle();
            }}
          >
            {placeholder}
          </button>
          {(options || []).map((option) => (
            <button
              key={option.value}
              type="button"
              className="custom-dropdown-item"
              onClick={() => {
                onChange(option.value);
                onToggle();
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function ExamFilterBar({
  academicYear,
  gradeLevel,
  academicYearDropdownOpen,
  gradeLevelDropdownOpen,
  options,
  onAcademicYearChange,
  onGradeLevelChange,
  onAcademicYearDropdownToggle,
  onGradeLevelDropdownToggle,
  onFilter,
  onReset,
}: Props) {
  return (
    <section className="ui-panel">
      <div className="ui-panel__head">
        <h3 className="ui-panel__title">
          <SlidersHorizontal size={16} strokeWidth={2.2} aria-hidden />
          筛选条件
        </h3>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onReset}>
          <RotateCcw size={14} strokeWidth={2.2} aria-hidden />
          重置
        </button>
      </div>
      <div className="ui-panel__body">
        <div className="ui-filter-grid">
          <FilterDropdown
            label="学年"
            value={academicYear}
            placeholder="全部学年"
            open={academicYearDropdownOpen}
            options={options?.academic_years}
            onToggle={onAcademicYearDropdownToggle}
            onChange={onAcademicYearChange}
          />
          <FilterDropdown
            label="年级"
            value={gradeLevel}
            placeholder="全部年级"
            open={gradeLevelDropdownOpen}
            options={academicYear && options?.grades_by_year ? options.grades_by_year[academicYear] ?? [] : options?.grade_levels}
            onToggle={onGradeLevelDropdownToggle}
            onChange={onGradeLevelChange}
          />
          <div className="ui-filter-actions ui-col-2">
            <button type="button" className="ui-btn ui-btn--primary" onClick={onFilter}>
              <Search size={15} strokeWidth={2.2} aria-hidden />
              筛选
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
