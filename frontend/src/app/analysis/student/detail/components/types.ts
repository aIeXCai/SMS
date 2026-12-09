// Types shared by student analysis detail page and its sub-components

export type SubjectScore = {
  subject_name: string;
  score_value: number | null;
  status?: "absent" | "recorded" | "unrecorded";
  label?: string;
  effective_value?: number | null;
  grade_mean?: number | null;
  class_mean?: number | null;
  grade_valid?: number;
  class_valid?: number;
  full_score: number;
  grade_rank: number | null;
  class_rank: number | null;
};

export type ExamData = {
  id: number;
  name: string;
  academic_year: string;
  exam_date: string | null;
  grade_level: string;
  scores: SubjectScore[];
  total_score: number | null;
  average_score: number;
  grade_total_rank: number | null;
  class_total_rank: number | null;
  class_name?: string;
  historical?: boolean;
  total_full_score?: number;
  total_metric?: Omit<SubjectScore, "subject_name" | "score_value">;
  total_signature?: [string, number][];
  grade_participants?: number;
  class_participants?: number;
};

export type TrendItem = {
  class_ranks: Array<number | null>;
  grade_ranks: Array<number | null>;
  scores: Array<number | null>;
  exam_names: string[];
  exam_ids: number[];
};

export type AnalysisData = {
  restricted?: boolean;
  student_info: {
    id: number;
    student_id: string;
    name: string;
    grade_level: string;
    class_name: string;
  };
  exams: ExamData[];
  subjects: string[];
  trend_data: Record<string, TrendItem>;
  summary: {
    total_exams: number;
    subjects_count: number;
  };
};

/** Extract school-year display text from exam data */
export function getExamDisplayText(exam: ExamData): string {
  return exam.name;
}
