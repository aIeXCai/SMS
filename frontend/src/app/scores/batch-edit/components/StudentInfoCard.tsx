import { CalendarDays, ClipboardList, GraduationCap, Hash, User } from "lucide-react";
import type { EditDetail } from "../types";

interface Props {
  detail: EditDetail;
}

const rowClass =
  "flex items-center gap-2.5 rounded-[10px] border border-[var(--ui-line)] bg-[#fbfdfc] px-3 py-2";

function InfoIcon({ icon: Icon }: { icon: typeof User }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[var(--ui-brand-soft)] text-[var(--ui-brand)]">
      <Icon size={15} strokeWidth={2.1} aria-hidden />
    </span>
  );
}

export default function StudentInfoCard({ detail }: Props) {
  return (
    <section className="ui-panel">
      <div className="ui-panel__head">
        <h2 className="ui-panel__title">
          <User size={16} strokeWidth={2.2} aria-hidden />
          学生信息
        </h2>
      </div>
      <div className="ui-panel__body">
        <div className="grid gap-2.5 md:grid-cols-2">
          <div className={rowClass}>
            <InfoIcon icon={User} />
            <div className="text-[0.83rem] text-[var(--ui-ink-2)]">
              <strong className="font-semibold text-[var(--ui-ink)]">学生姓名：</strong>
              {detail.student.name}
            </div>
          </div>
          <div className={rowClass}>
            <InfoIcon icon={Hash} />
            <div className="text-[0.83rem] text-[var(--ui-ink-2)]">
              <strong className="font-semibold text-[var(--ui-ink)]">学号：</strong>
              {detail.student.student_id}
            </div>
          </div>
          <div className={rowClass}>
            <InfoIcon icon={GraduationCap} />
            <div className="text-[0.83rem] text-[var(--ui-ink-2)]">
              <strong className="font-semibold text-[var(--ui-ink)]">年级班级：</strong>
              {detail.student.grade_level_display || "未设置"} {detail.student.class_name || "未分班"}
            </div>
          </div>
          <div className={rowClass}>
            <InfoIcon icon={ClipboardList} />
            <div className="text-[0.83rem] text-[var(--ui-ink-2)]">
              <strong className="font-semibold text-[var(--ui-ink)]">考试：</strong>
              {detail.exam.name}（{detail.exam.academic_year}）
            </div>
          </div>
          <div className={`${rowClass} md:col-span-2`}>
            <InfoIcon icon={CalendarDays} />
            <div className="text-[0.83rem] text-[var(--ui-ink-2)]">
              <strong className="font-semibold text-[var(--ui-ink)]">考试日期：</strong>
              {detail.exam.date?.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$1年$2月$3日")}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
