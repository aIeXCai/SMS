export type TrendExam = { id: number; name: string; date: string; historical: boolean };
export type TrendOptions = { grades: { cohort: string; label: string; classes: string[]; exams: TrendExam[] }[] };
export type Rate = "pass" | "good" | "excellent" | "low";
export type RankKind = "grade" | "class";
export type TrendPoint = TrendExam & { participants: number; rules: string; metrics: Record<string, {
  max: number; mean: number | null; mean_rate: number | null; valid: number;
  rates: Record<Rate, number | null>; signature: [string, number][];
}> };
export type Failure = { id: number; name: string; class_name: string; code: string; count: number;
  evidence: { exam: string; score: number; pass: number }[] };
export type Report = { points: TrendPoint[]; subjects: [string, string][]; failures: Failure[]; students: Record<string, string>;
  thresholds: Record<RankKind, number>; rank_rows: Record<string, { class_name: string | null } & Record<RankKind, number | null>>[] };

export const examOptions = (exams: TrendExam[]): [string, string][] => exams.map(({ id, date, name }) => [String(id), `${date} · ${name}`]);
