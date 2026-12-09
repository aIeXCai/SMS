"use client";

import { CheckSquare, Filter, Trash2 } from "lucide-react";

interface ScoreBatchBarProps {
  selectedCount: number;
  totalCount: number;
  canScoreWrite: boolean;
  onDeleteSelected: () => void;
  onDeleteFiltered: () => void;
}

export default function ScoreBatchBar({
  selectedCount,
  totalCount,
  canScoreWrite,
  onDeleteSelected,
  onDeleteFiltered,
}: ScoreBatchBarProps) {
  if (!canScoreWrite) return null;

  return (
    <section className="ui-panel">
      <div className="ui-panel__head">
        <h2 className="ui-panel__title">
          <CheckSquare size={16} strokeWidth={2.2} aria-hidden />
          批量操作
        </h2>
        <span className="ui-panel__hint">已选择: {selectedCount} / {totalCount} 条记录</span>
      </div>
      <div className="ui-panel__body--flush flex flex-wrap items-center justify-between gap-3">
        <span className="text-[0.82rem] text-[var(--ui-ink-2)]">
          删除操作不可撤销，请确认后再执行。
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="ui-btn ui-btn--ghost ui-btn--sm !border-[#f0c9c9] !text-[#a12f2f] hover:!border-[#a12f2f] hover:!bg-[#fdf4f4]"
            onClick={onDeleteFiltered}
          >
            <Filter size={14} strokeWidth={2.2} aria-hidden />
            删除筛选结果
          </button>
          <button
            type="button"
            className="ui-btn ui-btn--sm !rounded-[9px] !border-transparent !bg-[#c0392b] !text-white hover:!bg-[#a93226]"
            onClick={onDeleteSelected}
          >
            <Trash2 size={14} strokeWidth={2.2} aria-hidden />
            删除选中项
          </button>
        </div>
      </div>
    </section>
  );
}
