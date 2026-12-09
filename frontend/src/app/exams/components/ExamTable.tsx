"use client";

import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, List, Pencil, Plus, Trash2 } from "lucide-react";
import EmptyState from "@/components/ui/EmptyState";

type Option = { value: string; label: string };
type ExamOptions = { academic_years: Option[]; grade_levels: Option[] };

type Exam = {
  id: number;
  name: string;
  academic_year: string;
  grade_level: string;
  date: string;
  description: string;
};

interface Props {
  exams: Exam[];
  options: ExamOptions | null;
  totalCount: number;
  currentPage: number;
  pageSize: number;
  isLoading: boolean;
  canExamWrite: boolean;
  selectedIds: Set<number>;
  onSelectAll: () => void;
  onSelectOne: (id: number) => void;
  onBatchDelete: () => void;
  onSetCurrentPage: (page: number) => void;
  onDeleteRequest: (data: { id: number; name: string }) => void;
}

export default function ExamTable({
  exams,
  options,
  totalCount,
  currentPage,
  pageSize,
  isLoading,
  canExamWrite,
  selectedIds,
  onSelectAll,
  onSelectOne,
  onBatchDelete,
  onSetCurrentPage,
  onDeleteRequest,
}: Props) {
  const selectedCount = selectedIds.size;

  return (
    <section className="ui-panel">
      <div className="ui-panel__head">
        <h3 className="ui-panel__title">
          <List size={16} strokeWidth={2.2} aria-hidden />
          考试列表
        </h3>
        {canExamWrite && selectedCount > 0 && (
          <div className="flex items-center gap-3">
            <span className="ui-chip ui-chip--emerald">{selectedCount} 个考试已选择</span>
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onBatchDelete}>
              <Trash2 size={14} strokeWidth={2.2} aria-hidden />
              删除所选
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="py-10 text-center">
          <div className="animate-spin h-8 w-8 border-2 border-[var(--ui-brand)] border-t-transparent rounded-full mx-auto" role="status">
            <span className="sr-only">加载中...</span>
          </div>
        </div>
      ) : exams.length > 0 ? (
        <div className="app-table-wrapper">
          <div className="app-table-scroll">
            <table className="app-table">
              <thead>
                <tr>
                  <th style={{ width: 44 }}>
                    <input
                      type="checkbox"
                      aria-label="选中本页所有考试"
                      className="ui-check"
                      checked={selectedCount === exams.length}
                      onChange={onSelectAll}
                    />
                  </th>
                  <th>学年</th>
                  <th>考试名称</th>
                  <th>适用年级</th>
                  <th>考试日期</th>
                  <th>考试描述</th>
                  <th style={{ width: 88 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {exams.map((exam) => (
                  <tr key={exam.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`选中 ${exam.name}`}
                        className="ui-check"
                        checked={selectedIds.has(exam.id)}
                        onChange={() => onSelectOne(exam.id)}
                      />
                    </td>
                    <td>
                      <span className="ui-chip ui-chip--emerald">{exam.academic_year}</span>
                    </td>
                    <td>
                      <span className="font-semibold text-[var(--ui-ink)]">{exam.name}</span>
                    </td>
                    <td>
                      <span className="ui-chip ui-chip--sky">
                        {options?.grade_levels.find((g) => g.value === exam.grade_level)?.label || exam.grade_level}
                      </span>
                    </td>
                    <td>
                      <span className="inline-flex items-center gap-1.5 text-[0.85rem] text-[var(--ui-ink-2)]">
                        <CalendarDays size={14} strokeWidth={2} aria-hidden className="text-[var(--ui-ink-3)]" />
                        {exam.date ? exam.date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1年$2月$3日") : ""}
                      </span>
                    </td>
                    <td>
                      <span className="block max-w-[220px] truncate text-[0.85rem] text-[var(--ui-ink-2)]">
                        {exam.description || "暂无描述"}
                      </span>
                    </td>
                    <td>
                      {canExamWrite ? (
                        <div className="flex items-center justify-center gap-1.5">
                          <Link href={`/exams/${exam.id}/edit`} className="ui-icon-btn" title="编辑考试">
                            <Pencil size={14} strokeWidth={2.2} aria-hidden />
                          </Link>
                          <button
                            type="button"
                            className="ui-icon-btn ui-icon-btn--danger"
                            title="删除考试"
                            onClick={() => onDeleteRequest({ id: exam.id, name: exam.name })}
                          >
                            <Trash2 size={14} strokeWidth={2.2} aria-hidden />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[var(--ui-ink-3)]">只读</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-[var(--ui-line)] bg-[var(--ui-brand-tint)] px-4 py-3">
            <span className="text-[0.82rem] text-[var(--ui-ink-3)]">共 {totalCount} 条记录</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="ui-btn ui-btn--ghost ui-btn--sm"
                disabled={currentPage === 1}
                onClick={() => onSetCurrentPage(currentPage - 1)}
              >
                <ChevronLeft size={14} strokeWidth={2.2} aria-hidden />
                上一页
              </button>
              <span className="text-[0.82rem] text-[var(--ui-ink-2)]">第 {currentPage} 页</span>
              <button
                type="button"
                className="ui-btn ui-btn--ghost ui-btn--sm"
                disabled={currentPage * pageSize >= totalCount}
                onClick={() => onSetCurrentPage(currentPage + 1)}
              >
                下一页
                <ChevronRight size={14} strokeWidth={2.2} aria-hidden />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={ClipboardList}
          title="暂无考试记录"
          description="还没有创建任何考试，点击上方按钮开始创建第一个考试吧！"
        >
          {canExamWrite ? (
            <div className="ui-empty__extra">
              <Link href="/exams/create" className="ui-btn ui-btn--primary">
                <Plus size={15} strokeWidth={2.4} aria-hidden />
                创建第一个考试
              </Link>
            </div>
          ) : null}
        </EmptyState>
      )}
    </section>
  );
}
