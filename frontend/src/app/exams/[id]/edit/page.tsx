"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { canWriteExams } from "@/lib/permissions";
import ExamStepIndicator from "../../components/ExamStepIndicator";
import ExamBasicInfoForm from "../../components/ExamBasicInfoForm";
import ExamSubjectsForm from "../../components/ExamSubjectsForm";

type Option = { value: string; label: string };
type ExamOptions = { academic_years: Option[]; grade_levels: Option[]; grades_by_year?: Record<string, Option[]> };
type SubjectRow = { subject_code: string; max_score: number | "" };

type ExamDetail = {
  academic_year: string;
  name: string;
  date: string;
  grade_level: string;
  description: string;
  exam_subjects?: { subject_code: string; max_score: number }[];
};

export default function EditExamPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const canExamWrite = canWriteExams(user);
  const params = useParams();
  const examId = params?.id as string;

  const [step, setStep] = useState(1);
  const [options, setOptions] = useState<ExamOptions | null>(null);
  const [allSubjects, setAllSubjects] = useState<Option[]>([]);
  const [pageLoading, setPageLoading] = useState(true);

  const [academicYear, setAcademicYear] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [description, setDescription] = useState("");

  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!loading && !token) router.push("/login");
  }, [loading, token, router]);

  useEffect(() => {
    if (!loading && user && !canExamWrite) {
      router.replace("/exams");
    }
  }, [loading, user, canExamWrite, router]);

  // Load dropdowns + existing exam data in parallel
  useEffect(() => {
    if (!token || !examId) return;
    Promise.all([
      api.get<ExamOptions>('/exams/options/'),
      api.get<ExamDetail>(`/exams/${examId}/`),
    ])
      .then(([opts, exam]) => {
        setOptions(opts);
        setAcademicYear(exam.academic_year || "");
        setName(exam.name || "");
        setDate(exam.date || "");
        setGradeLevel(exam.grade_level || "");
        setDescription(exam.description || "");
        if (exam.exam_subjects && exam.exam_subjects.length > 0) {
          setSubjects(
            exam.exam_subjects.map((s) => ({
              subject_code: s.subject_code, max_score: s.max_score,
            }))
          );
        }
      })
      .catch(console.error)
      .finally(() => setPageLoading(false));
  }, [token, examId]);

  const loadAllSubjects = async (grade: string) => {
    if (!grade) return;
    try {
      const data = await api.get<{ all_subjects: Option[] }>('/exams/default-subjects/', { grade_level: grade });
      setAllSubjects(data.all_subjects || []);
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    if (gradeLevel && token) loadAllSubjects(gradeLevel);
  }, [gradeLevel, token]);

  const validateStep1 = () => {
    const errs: Record<string, string> = {};
    if (!academicYear) errs.academicYear = "请选择学年";
    if (!name.trim()) errs.name = "请填写考试名称";
    if (!date) errs.date = "请选择考试日期";
    if (!gradeLevel) errs.gradeLevel = "请选择适用年级";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNextStep = () => {
    if (!validateStep1()) return;
    setStep(2);
  };

  const handleSubjectChange = (idx: number, field: "subject_code" | "max_score", value: string) => {
    const updated = [...subjects];
    if (field === "subject_code") {
      if (subjects.some((s, i) => i !== idx && s.subject_code === value)) {
        alert(`科目"${value}"已存在，请选择其他科目！`); return;
      }
      updated[idx] = { ...updated[idx], subject_code: value };
    } else {
      updated[idx] = { ...updated[idx], max_score: value === "" ? "" : Number(value) };
    }
    setSubjects(updated);
  };

  const handleAddSubject = () => setSubjects([...subjects, { subject_code: "", max_score: "" }]);
  const handleRemoveSubject = (idx: number) => setSubjects(subjects.filter((_, i) => i !== idx));

  const validateStep2 = () => {
    const validSubjects = subjects.filter((s) => s.subject_code && s.max_score !== "");
    if (validSubjects.length === 0) { alert("至少需要配置一个有效科目！"); return false; }
    const codes = validSubjects.map((s) => s.subject_code);
    if (new Set(codes).size !== codes.length) { alert("存在重复的科目，请检查配置！"); return false; }
    return true;
  };

  const handleSubmit = async () => {
    if (!validateStep2()) return;
    setSubmitting(true);
    try {
      const payload = {
        academic_year: academicYear, name: name.trim(), date,
        grade_level: gradeLevel, description: description.trim(),
        subjects: subjects
          .filter((s) => s.subject_code && s.max_score !== "")
          .map((s) => ({ subject_code: s.subject_code, max_score: Number(s.max_score) })),
      };
      await api.put(`/exams/${examId}/`, payload);
      router.push("/exams");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "保存时发生错误，请重试";
      alert(`保存失败：${msg}`);
    }
    finally { setSubmitting(false); }
  };

  const gradeLevelLabel = options?.grade_levels.find((g) => g.value === gradeLevel)?.label || gradeLevel;

  if (loading || pageLoading) return <div className="p-4">加载中...</div>;
  if (!user) return null;
  if (!canExamWrite) return null;

  return (
    <div className="ui-page">
      <PageHeader
        title="编辑考试"
        description="修改考试基本信息及科目配置"
        icon={Pencil}
        actions={[{ label: "返回列表", href: "/exams", icon: ArrowLeft, variant: "light" }]}
      />

      <div className="ui-page-form">
        <ExamStepIndicator step={step} />

        {step === 1 && (
          <ExamBasicInfoForm
            academicYear={academicYear}
            name={name}
            date={date}
            gradeLevel={gradeLevel}
            description={description}
            options={options}
            errors={errors}
            onAcademicYearChange={setAcademicYear}
            onNameChange={setName}
            onDateChange={setDate}
            onGradeLevelChange={setGradeLevel}
            onDescriptionChange={setDescription}
            onNextStep={handleNextStep}
            onCancel={() => router.push("/exams")}
            editBanner={`正在编辑：<strong>${name}</strong>${gradeLevelLabel ? `（${gradeLevelLabel}）` : ""}`}
          />
        )}

        {step === 2 && (
          <ExamSubjectsForm
            academicYear={academicYear}
            name={name}
            date={date}
            gradeLevelLabel={gradeLevelLabel}
            description={description}
            subjects={subjects}
            allSubjects={allSubjects}
            loadingSubjects={false}
            submitting={submitting}
            onSubjectChange={handleSubjectChange}
            onAddSubject={handleAddSubject}
            onRemoveSubject={handleRemoveSubject}
            onSubmit={handleSubmit}
            onPrevStep={() => setStep(1)}
            onCancel={() => router.push("/exams")}
            submitLabel="保存修改"
          />
        )}
      </div>
    </div>
  );
}
