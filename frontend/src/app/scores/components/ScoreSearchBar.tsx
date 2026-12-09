"use client";

import { Search } from "lucide-react";

interface ScoreSearchBarProps {
  studentIdFilter: string;
  studentNameFilter: string;
  onStudentIdChange: (value: string) => void;
  onStudentNameChange: (value: string) => void;
  onSearch: () => void;
}

export default function ScoreSearchBar({
  studentIdFilter,
  studentNameFilter,
  onStudentIdChange,
  onStudentNameChange,
  onSearch,
}: ScoreSearchBarProps) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      onSearch();
    }
  };

  return (
    <div className="ui-panel">
      <div className="ui-panel__body--flush flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--ui-ink-2)]">
          <Search size={16} strokeWidth={2.2} className="text-[var(--ui-brand)]" aria-hidden />
          快速搜索
        </span>
        <input
          type="text"
          className="ui-input ui-input--compact"
          placeholder="学号"
          value={studentIdFilter}
          onChange={(e) => onStudentIdChange(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <input
          type="text"
          className="ui-input ui-input--compact"
          placeholder="学生姓名"
          value={studentNameFilter}
          onChange={(e) => onStudentNameChange(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={onSearch}>
          <Search size={14} strokeWidth={2.4} aria-hidden />
          搜索
        </button>
        <span className="ml-auto hidden text-xs text-[var(--ui-ink-3)] md:inline">
          输入后按回车可直接搜索
        </span>
      </div>
    </div>
  );
}
