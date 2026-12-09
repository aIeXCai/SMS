import { User } from "lucide-react";
import type { StudentItem } from "../types";

type Props = {
  studentQuery: string;
  searchLoading: boolean;
  searchResults: StudentItem[];
  onQueryChange: (value: string) => void;
  onSelect: (student: StudentItem) => void;
};

export default function StudentSelector({
  studentQuery,
  searchLoading,
  searchResults,
  onQueryChange,
  onSelect,
}: Props) {
  return (
    <>
      <label className="ui-label mb-1.5 flex items-center gap-1.5">
        <User size={14} strokeWidth={2.2} className="text-[var(--ui-brand)]" aria-hidden />
        选择学生 <span className="text-[#c0392b]">*</span>
      </label>
      <div className="student-search-container">
        <input
          className="ui-input"
          placeholder="输入学生姓名、学号或班级进行搜索…"
          value={studentQuery}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        {(searchLoading || searchResults.length > 0) && (
          <div className="student-search-dropdown">
            {searchLoading ? (
              <div className="student-search-loading">搜索中…</div>
            ) : (
              searchResults.map((item) => (
                <div key={item.id} className="student-search-item" onClick={() => onSelect(item)}>
                  <span className="font-semibold text-[var(--ui-ink)]">{item.name}</span>
                  <span className="ml-1.5 text-[0.78rem] text-[var(--ui-ink-3)]">{item.student_id}</span>
                  <div className="mt-0.5 text-[0.75rem] text-[var(--ui-ink-3)]">
                    {item.grade_level_display}
                    {item.class_name}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
      <style jsx>{`
        .student-search-container {
          position: relative;
          z-index: 1200;
        }
        .student-search-dropdown {
          position: absolute;
          top: calc(100% + 4px);
          left: 0;
          right: 0;
          background: #ffffff;
          border: 1px solid var(--ui-line);
          border-radius: 12px;
          max-height: 220px;
          overflow-y: auto;
          z-index: 2000;
          box-shadow: 0 12px 28px -14px rgba(17, 42, 35, 0.4);
        }
        .student-search-item {
          padding: 0.6rem 0.85rem;
          cursor: pointer;
          border-bottom: 1px solid #f2f6f4;
          transition: background-color 0.15s ease;
        }
        .student-search-item:last-child {
          border-bottom: none;
        }
        .student-search-item:hover {
          background-color: var(--ui-brand-soft);
        }
        .student-search-loading {
          padding: 0.75rem;
          text-align: center;
          color: var(--ui-ink-3);
          font-size: 0.82rem;
        }
      `}</style>
    </>
  );
}
