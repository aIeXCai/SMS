"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

interface Props {
  currentPage: number;
  numPages: number;
  onPageChange: (page: number) => void;
}

const btn =
  "inline-flex items-center gap-1.5 h-9 px-3 rounded-[10px] border border-[var(--ui-line-strong)] bg-white text-[0.82rem] font-medium text-[var(--ui-ink-2)] transition-colors hover:border-[var(--ui-brand)] hover:text-[var(--ui-brand)] disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:border-[var(--ui-line-strong)] disabled:hover:text-[var(--ui-ink-2)]";

export default function QueryPagination({ currentPage, numPages, onPageChange }: Props) {
  if (numPages <= 1) return null;

  return (
    <nav aria-label="成绩查询结果分页">
      <div className="mt-4 mb-2 flex flex-wrap items-center justify-center gap-2">
        <button type="button" className={btn} disabled={currentPage === 1} onClick={() => onPageChange(1)}>
          <ChevronsLeft size={15} strokeWidth={2.2} aria-hidden />首页
        </button>
        <button type="button" className={btn} disabled={currentPage === 1} onClick={() => onPageChange(Math.max(1, currentPage - 1))}>
          <ChevronLeft size={15} strokeWidth={2.2} aria-hidden />上一页
        </button>
        <span className="inline-flex h-9 items-center rounded-[10px] bg-[var(--ui-brand-soft)] px-3 text-[0.82rem] font-semibold text-[var(--ui-brand)]">
          第 {currentPage} 页 / 共 {numPages} 页
        </span>
        <button type="button" className={btn} disabled={currentPage >= numPages} onClick={() => onPageChange(Math.min(numPages, currentPage + 1))}>
          下一页<ChevronRight size={15} strokeWidth={2.2} aria-hidden />
        </button>
        <button type="button" className={btn} disabled={currentPage >= numPages} onClick={() => onPageChange(numPages)}>
          末页<ChevronsRight size={15} strokeWidth={2.2} aria-hidden />
        </button>
      </div>
    </nav>
  );
}
