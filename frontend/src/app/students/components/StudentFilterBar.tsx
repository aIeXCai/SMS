"use client";

import { ChevronDown, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Stats } from "./types";
import styles from "./student-controls.module.css";

interface Props {
  search: string;
  filterStatus: string;
  filterGrade: string;
  filterClass: string;
  filterGradeDropdownOpen: boolean;
  filterClassDropdownOpen: boolean;
  filterStatusDropdownOpen: boolean;
  stats: Stats | null;
  onSearchChange: (value: string) => void;
  onFilterStatusChange: (value: string) => void;
  onFilterGradeChange: (value: string) => void;
  onFilterClassChange: (value: string) => void;
  onFilterGradeDropdownToggle: () => void;
  onFilterClassDropdownToggle: () => void;
  onFilterStatusDropdownToggle: () => void;
  onReset: () => void;
}

interface DropdownProps {
  label: string;
  value: string;
  open: boolean;
  options: string[];
  onToggle: () => void;
  onSelect: (value: string) => void;
}

function FilterDropdown({ label, value, open, options, onToggle, onSelect }: DropdownProps) {
  return (
    <div className="ui-field">
      <label className="ui-label">{label}</label>
      <div className="custom-dropdown">
        <button type="button" className={`custom-dropdown-toggle ${open ? "active" : ""}`} onClick={onToggle}>
          <span>{value || "全部"}</span>
          <ChevronDown size={15} strokeWidth={2.2} aria-hidden className="custom-dropdown-arrow" />
        </button>
        <div className={`custom-dropdown-menu ${open ? "show" : ""}`}>
          <button
            type="button"
            className="custom-dropdown-item"
            onClick={() => {
              onSelect("");
              onToggle();
            }}
          >
            全部
          </button>
          {options.map((option) => (
            <button
              key={option}
              type="button"
              className="custom-dropdown-item"
              onClick={() => {
                onSelect(option);
                onToggle();
              }}
            >
              {option}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function StudentFilterBar({
  search,
  filterStatus,
  filterGrade,
  filterClass,
  filterGradeDropdownOpen,
  filterClassDropdownOpen,
  filterStatusDropdownOpen,
  stats,
  onSearchChange,
  onFilterStatusChange,
  onFilterGradeChange,
  onFilterClassChange,
  onFilterGradeDropdownToggle,
  onFilterClassDropdownToggle,
  onFilterStatusDropdownToggle,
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
          重置过滤条件
        </button>
      </div>
      <div className="ui-panel__body">
        <div className="ui-filter-grid">
          <div className="ui-field ui-field--span2">
            <label className="ui-label" htmlFor="studentSearch">搜索学号/姓名</label>
            <div className="relative">
              <Search
                size={15}
                strokeWidth={2.2}
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ui-ink-3)]"
              />
              <input
                type="text"
                id="studentSearch"
                className={`ui-input ${styles.searchInput}`}
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="输入关键字后自动更新"
              />
            </div>
          </div>

          <FilterDropdown
            label="入学年份"
            value={filterGrade}
            open={filterGradeDropdownOpen}
            options={stats?.cohort_choices || []}
            onToggle={onFilterGradeDropdownToggle}
            onSelect={onFilterGradeChange}
          />
          <FilterDropdown
            label="班级"
            value={filterClass}
            open={filterClassDropdownOpen}
            options={stats?.class_name_choices || []}
            onToggle={onFilterClassDropdownToggle}
            onSelect={onFilterClassChange}
          />
          <FilterDropdown
            label="状态"
            value={filterStatus}
            open={filterStatusDropdownOpen}
            options={stats?.status_choices || []}
            onToggle={onFilterStatusDropdownToggle}
            onSelect={onFilterStatusChange}
          />
        </div>
      </div>
    </section>
  );
}
