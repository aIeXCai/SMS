import { AlertTriangle, PencilLine } from "lucide-react";
import type { DuplicateInfo } from "../types";

type Props = {
  errorMessage: string | null;
  duplicateInfo: DuplicateInfo | null;
};

export default function ErrorBanner({ errorMessage, duplicateInfo }: Props) {
  if (!errorMessage) return null;

  return (
    <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#f3cfcf] bg-[#fdf4f4] px-4 py-3 text-[0.83rem] text-[#a12f2f]">
      <AlertTriangle size={16} strokeWidth={2.2} className="mt-0.5 shrink-0" aria-hidden />
      <div className="flex-1">
        <div className="font-semibold">保存失败：{errorMessage}</div>
        {duplicateInfo && (
          <>
            <div className="mt-2 text-[0.8rem]">检测到重复录入科目：</div>
            <div className="my-2 flex flex-wrap gap-2">
              {duplicateInfo.duplicate_subjects.map((subject) => (
                <span
                  key={subject}
                  className="rounded-md border border-[#f3cfcf] bg-white px-2 py-0.5 text-[0.75rem] text-[#a12f2f]"
                >
                  {subject}
                </span>
              ))}
            </div>
            <div className="mb-2 text-[0.8rem]">建议：请改为编辑已存在成绩，而不是重复新增。</div>
            <a
              href={`/scores/batch-edit?student=${duplicateInfo.student_id}&exam=${duplicateInfo.exam_id}`}
              className="ui-btn ui-btn--ghost ui-btn--sm !border-[#eab8b8] !text-[#a12f2f] hover:!border-[#a12f2f] hover:!bg-white"
            >
              <PencilLine size={14} strokeWidth={2.2} aria-hidden />
              去编辑该考试成绩
            </a>
          </>
        )}
      </div>
    </div>
  );
}
