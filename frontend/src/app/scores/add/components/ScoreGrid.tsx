import { LineChart } from "lucide-react";
import type { Option } from "../types";

type Props = {
  subjects: Option[];
  scores: Record<string, string>;
  onUpdateScore: (subject: string, value: string) => void;
};

export default function ScoreGrid({ subjects, scores, onUpdateScore }: Props) {
  return (
    <>
      <div className="mb-4">
        <h6 className="mb-3 flex items-center gap-2 text-[0.9rem] font-bold text-[var(--ui-ink)]">
          <LineChart size={16} strokeWidth={2.2} className="text-[var(--ui-brand)]" aria-hidden />
          各科成绩录入
          <span className="text-[0.75rem] font-normal text-[var(--ui-ink-3)]">支持小数，留空表示不录入</span>
        </h6>
        <div className="score-grid">
          {subjects.map((subject) => (
            <div className="score-item" key={subject.value}>
              <label>{subject.label}</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="150"
                placeholder="—"
                value={scores[subject.value] || ""}
                onChange={(e) => onUpdateScore(subject.value, e.target.value)}
              />
            </div>
          ))}
        </div>
      </div>
      <style jsx>{`
        .score-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 0.85rem;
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
          padding: 0.75rem 0.85rem 0.85rem;
          transition: border-color 0.18s ease, box-shadow 0.18s ease, background-color 0.18s ease;
        }
        .score-item:focus-within,
        .score-item:hover {
          border-color: #bfe3d8;
          background: #ffffff;
          box-shadow: 0 8px 20px -16px rgba(1, 135, 108, 0.6);
        }
        .score-item label {
          display: block;
          margin-bottom: 0.4rem;
          font-size: 0.78rem;
          font-weight: 600;
          color: var(--ui-ink-2);
        }
        .score-item input {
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
        .score-item input:focus {
          outline: none;
          border-color: var(--ui-brand);
          box-shadow: 0 0 0 3px rgba(1, 135, 108, 0.14);
        }
        .score-item input::placeholder {
          color: #b8c5bf;
          font-weight: 400;
        }
      `}</style>
    </>
  );
}
