"use client";

import Link from "next/link";
import { Check, Pencil, Plus, Trash2, Users } from "lucide-react";
import EmptyState from "@/components/ui/EmptyState";
import { Student, Stats } from "./types";

interface Props {
  students: Student[];
  stats: Stats | null;
  selected: Record<number, boolean>;
  allSelected: boolean;
  canStudentWrite: boolean;
  isLoading: boolean;
  onSelectAll: () => void;
  onSelectOne: (id: number) => void;
  onDelete: (student: Student) => void;
  onStatusChange: (studentId: number, newStatus: string, currentStatus?: string) => void;
}

const statusTone: Record<string, string> = {
  在读: "ui-chip ui-chip--emerald",
  休学: "ui-chip ui-chip--amber",
  退学: "ui-chip ui-chip--rose",
  毕业: "ui-chip ui-chip--sky",
};

function StudentRow({
  student,
  stats,
  selected,
  canStudentWrite,
  onSelectOne,
  onDelete,
  onStatusChange,
}: {
  student: Student;
  stats: Stats | null;
  selected: Record<number, boolean>;
  canStudentWrite: boolean;
  onSelectOne: (id: number) => void;
  onDelete: (student: Student) => void;
  onStatusChange: (studentId: number, newStatus: string, currentStatus?: string) => void;
}) {
  const statusClass = statusTone[student.status] || "ui-chip ui-chip--slate";

  return (
    <tr>
      <td>
        {canStudentWrite && (
          <input
            className="ui-check"
            type="checkbox"
            checked={Boolean(selected[student.id])}
            onChange={() => onSelectOne(student.id)}
            aria-label={`选择 ${student.name}`}
          />
        )}
      </td>
      <td>
        <span className="text-[0.88rem] font-bold tabular-nums text-[var(--ui-ink)]">{student.student_id}</span>
      </td>
      <td>
        <span className="text-[0.88rem] font-semibold text-[var(--ui-ink)]">{student.name}</span>
      </td>
      <td>
        <span className={student.gender === "男" ? "ui-chip ui-chip--blue" : "ui-chip ui-chip--rose"}>
          {student.gender || "-"}
        </span>
      </td>
      <td>
        {student.current_class ? (
          <span className="ui-chip ui-chip--slate">{student.current_class.cohort}</span>
        ) : (
          <span className="text-[var(--ui-ink-3)]">-</span>
        )}
      </td>
      <td>
        {student.current_class ? (
          <span className="ui-chip ui-chip--sky">{student.current_class.grade_level}</span>
        ) : (
          <span className="text-[var(--ui-ink-3)]">-</span>
        )}
      </td>
      <td>
        {student.current_class ? (
          <span className="ui-chip ui-chip--amber">{student.current_class.class_name}</span>
        ) : (
          <span className="text-[var(--ui-ink-3)]">未分配</span>
        )}
      </td>
      <td>
        <span className={statusClass}>{student.status}</span>
      </td>
      <td>
        {canStudentWrite ? (
          <div className="flex items-center justify-center gap-1.5">
            <a href={`/students/${student.id}/edit/`} className="ui-icon-btn" title="编辑学生信息">
              <Pencil size={14} strokeWidth={2.2} aria-hidden />
            </a>
            <button type="button" className="ui-icon-btn ui-icon-btn--danger" title="删除学生" onClick={() => onDelete(student)}>
              <Trash2 size={14} strokeWidth={2.2} aria-hidden />
            </button>
          </div>
        ) : (
          <span className="text-[var(--ui-ink-3)]">只读</span>
        )}
      </td>
      {canStudentWrite && (
        <td>
          <div className="flex items-center gap-1.5">
            <select
              className="ui-select h-8 w-[104px] px-2 text-[0.8rem]"
              value={student.status}
              onChange={(e) => onStatusChange(student.id, e.target.value, student.status)}
              aria-label={`调整 ${student.name} 的状态`}
            >
              {stats?.status_choices.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ui-icon-btn"
              title="更新状态"
              onClick={() => onStatusChange(student.id, student.status, student.status)}
            >
              <Check size={14} strokeWidth={2.4} aria-hidden />
            </button>
          </div>
        </td>
      )}
    </tr>
  );
}

export default function StudentTable({
  students,
  stats,
  selected,
  allSelected,
  canStudentWrite,
  isLoading,
  onSelectAll,
  onSelectOne,
  onDelete,
  onStatusChange,
}: Props) {
  return (
    <div className="app-table-wrapper">
      {isLoading ? (
        <div className="text-center py-10">
          <div className="animate-spin h-8 w-8 border-2 border-[var(--ui-brand)] border-t-transparent rounded-full mx-auto" role="status"></div>
        </div>
      ) : students.length ? (
        <div className="app-table-scroll">
          <table className="app-table">
            <thead>
              <tr>
                <th style={{ width: 50 }}>
                  <input
                    className="ui-check"
                    type="checkbox"
                    checked={allSelected}
                    onChange={onSelectAll}
                    aria-label="全选学生"
                  />
                </th>
                <th>学号</th>
                <th>姓名</th>
                <th>性别</th>
                <th>入学年份</th>
                <th>年级</th>
                <th>班级</th>
                <th>状态</th>
                <th style={{ width: canStudentWrite ? 80 : 88 }}>操作</th>
                {canStudentWrite && <th style={{ width: 150 }}>状态切换</th>}
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <StudentRow
                  key={student.id}
                  student={student}
                  stats={stats}
                  selected={selected}
                  canStudentWrite={canStudentWrite}
                  onSelectOne={onSelectOne}
                  onDelete={onDelete}
                  onStatusChange={onStatusChange}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={Users}
          title="暂无学生数据"
          description="还没有添加任何学生，点击下方按钮开始添加"
        >
          {canStudentWrite ? (
            <div className="ui-empty__extra">
              <Link href="/students/add" className="ui-btn ui-btn--primary">
                <Plus size={15} strokeWidth={2.4} aria-hidden />
                添加第一个学生
              </Link>
            </div>
          ) : null}
        </EmptyState>
      )}
    </div>
  );
}
