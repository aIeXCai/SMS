"use client";

import { ArrowUpRight, GraduationCap, Info, Pencil, Settings2, Trash2 } from "lucide-react";
import { Stats } from "./types";
import styles from "./student-controls.module.css";

interface Props {
  selectedCount: number;
  allSelected: boolean;
  batchStatus: string;
  stats: Stats | null;
  canStudentWrite: boolean;
  error: string | null;
  selectAllRef: React.RefObject<HTMLInputElement | null>;
  onSelectAll: () => void;
  onBatchStatusChange: (status: string) => void;
  onBatchUpdateStatus: () => void;
  onBatchDelete: () => void;
  onBatchPromote: () => void;
  onBatchGraduate: () => void;
}

export default function StudentBatchBar({
  selectedCount,
  allSelected,
  batchStatus,
  stats,
  canStudentWrite,
  error,
  selectAllRef,
  onSelectAll,
  onBatchStatusChange,
  onBatchUpdateStatus,
  onBatchDelete,
  onBatchPromote,
  onBatchGraduate,
}: Props) {
  if (!canStudentWrite) {
    return (
      <div className="ui-note" role="alert">
        <Info size={15} strokeWidth={2.2} aria-hidden className="mt-0.5 shrink-0" />
        <span>当前角色仅可查看学生信息，写操作入口已隐藏。</span>
      </div>
    );
  }

  return (
    <div className="mb-3">
      <div className={`ui-toolbar ${styles.toolbar}`}>
        <div className={`ui-toolbar__group ${styles.heading}`}>
          <Settings2 size={16} strokeWidth={2.2} aria-hidden className="text-[var(--ui-brand)]" />
          <span className="ui-toolbar__label">批量操作</span>
        </div>

        <div className={`ui-toolbar__group ${styles.selection}`}>
          <input
            className="ui-check"
            type="checkbox"
            id="selectAll"
            checked={allSelected}
            onChange={onSelectAll}
            ref={selectAllRef}
          />
          <label className="ui-toolbar__label cursor-pointer" htmlFor="selectAll">
            全选
          </label>
          <span className={selectedCount > 0 ? "ui-chip ui-chip--emerald" : "ui-chip ui-chip--slate"}>
            已选 {selectedCount} 人
          </span>
        </div>

        <div className={`ui-toolbar__group ${styles.status}`}>
          <label className="ui-toolbar__label" htmlFor="batchStatus">
            状态改为
          </label>
          <select
            id="batchStatus"
            className="ui-select"
            value={batchStatus}
            onChange={(e) => onBatchStatusChange(e.target.value)}
          >
            <option value="">请选择</option>
            {stats?.status_choices.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="ui-toolbar__group">
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onBatchUpdateStatus}>
            <Pencil size={14} strokeWidth={2.2} aria-hidden />
            应用状态修改
          </button>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onBatchDelete}>
            <Trash2 size={14} strokeWidth={2.2} aria-hidden />
            批量删除
          </button>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onBatchPromote}>
            <ArrowUpRight size={14} strokeWidth={2.2} aria-hidden />
            批量升年级
          </button>
          <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={onBatchGraduate}>
            <GraduationCap size={14} strokeWidth={2.2} aria-hidden />
            批量毕业
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-[0.84rem] text-red-800" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
