import Link from "next/link";
import { Pencil, Save, X } from "lucide-react";
import type { EditDetail } from "../types";

interface Props {
  detail: EditDetail;
  scores: Record<string, string>;
  saving: boolean;
  onScoreChange: (subjectCode: string, value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export default function ScoreForm({ detail, scores, saving, onScoreChange, onSubmit }: Props) {
  return (
    <section className="ui-panel">
      <div className="ui-panel__head">
        <h2 className="ui-panel__title">
          <Pencil size={16} strokeWidth={2.2} aria-hidden />
          成绩录入
        </h2>
        <span className="ui-panel__hint">仅显示已录入的科目</span>
      </div>

      <form onSubmit={onSubmit} id="scoreForm">
        <div className="score-grid grid gap-3 px-4 py-4">
          {detail.subjects.filter((s) => detail.existing_scores?.hasOwnProperty(s.value)).map((subject) => (
            <div key={subject.value} className="score-item">
              <label className="score-label" htmlFor={`score_${subject.value}`}>
                {subject.label}
              </label>
              <input
                type="text"
                className="score-input"
                id={`score_${subject.value}`}
                name={`score_${subject.value}`}
                value={scores[subject.value] || ""}
                onChange={(e) => onScoreChange(subject.value, e.target.value)}
                data-subject-name={subject.label}
                placeholder={`0–${detail.subject_max_scores?.[subject.value] ?? 100} 或缺考`}
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--ui-line)] px-4 py-3">
          <Link href="/scores" className="ui-btn ui-btn--ghost">
            <X size={15} strokeWidth={2.4} aria-hidden />取消
          </Link>
          <button type="submit" className="ui-btn ui-btn--primary" disabled={saving}>
            <Save size={15} strokeWidth={2.4} aria-hidden />
            {saving ? "保存中…" : "保存所有成绩"}
          </button>
        </div>
      </form>

      <style jsx global>{`
        .score-grid {
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
        @media (max-width: 1100px) {
          .score-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        @media (max-width: 760px) {
          .score-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        .score-item {
          background: #fbfdfc;
          border: 1px solid var(--ui-line);
          border-radius: 12px;
          padding: 0.7rem 0.85rem 0.85rem;
          transition: border-color 0.18s ease, box-shadow 0.18s ease, background-color 0.18s ease;
        }
        .score-item:focus-within,
        .score-item:hover {
          border-color: #bfe3d8;
          background: #ffffff;
          box-shadow: 0 8px 20px -16px rgba(1, 135, 108, 0.6);
        }
        .score-label {
          display: block;
          margin-bottom: 0.4rem;
          font-size: 0.78rem;
          font-weight: 600;
          color: var(--ui-ink-2);
        }
        .score-input {
          width: 100%;
          height: 40px;
          padding: 0 10px;
          border: 1px solid var(--ui-line-strong);
          border-radius: 9px;
          background: #ffffff;
          color: var(--ui-ink);
          text-align: center;
          font-size: 1.02rem;
          font-weight: 600;
          font-family: inherit;
          transition: border-color 0.16s ease, box-shadow 0.16s ease;
        }
        .score-input:focus {
          outline: none;
          border-color: var(--ui-brand);
          box-shadow: 0 0 0 3px rgba(1, 135, 108, 0.14);
        }
        .score-input::placeholder {
          color: #b8c5bf;
          font-weight: 400;
        }
      `}</style>
    </section>
  );
}
