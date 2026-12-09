"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, PlusCircle } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { canWriteExams } from "@/lib/permissions";
import ExamStepIndicator from "../components/ExamStepIndicator";
import ExamBasicInfoForm from "../components/ExamBasicInfoForm";
import ExamSubjectsForm from "../components/ExamSubjectsForm";

type Option = { value: string; label: string };
type ExamOptions = { academic_years: Option[]; grade_levels: Option[]; grades_by_year?: Record<string, Option[]>; current_academic_year?: string | null; managed_cohort?: string | null };
type SubjectRow = { subject_code: string; max_score: number | "" };
type HistoricalPlan = {
  academic_year: string; grade_level: string; source_id: number; source_year: string; source_grade: string;
  count: number; class_count: number; creates_school_year: boolean; creates_grade: boolean;
};

export default function CreateExamPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const canExamWrite = canWriteExams(user);

  const [step, setStep] = useState(1);
  const [options, setOptions] = useState<ExamOptions | null>(null);
  const [allSubjects, setAllSubjects] = useState<Option[]>([]);

  // Step 1 fields
  const [academicYear, setAcademicYear] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [description, setDescription] = useState("");
  const [historical, setHistorical] = useState(false);
  const [historicalCohort, setHistoricalCohort] = useState("");
  const [preview, setPreview] = useState<{ key: string; plan?: HistoricalPlan; error?: string } | null>(null);
  const [confirmedKey, setConfirmedKey] = useState("");
  const previewKey = historical && historicalCohort && date ? `${historicalCohort}|${date}` : "";
  const plan = previewKey && preview?.key === previewKey ? preview.plan : undefined;

  // Step 2 fields
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [loadingSubjects, setLoadingSubjects] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!loading && !token) router.push("/login");
  }, [loading, token, router]);

  useEffect(() => {
    if (!token) return;
    api.get<ExamOptions>('/exams/options/')
      .then((data) => {
        setOptions(data);
        if (data.current_academic_year) setAcademicYear((previous) => previous || data.current_academic_year || "");
        if (data.managed_cohort) setGradeLevel((previous) => previous || data.managed_cohort || "");
      })
      .catch(console.error);
  }, [token]);

  useEffect(() => {
    if (!token || !previewKey) return;
    let cancelled = false;
    api.get<HistoricalPlan>("/exams/historical-roster", { cohort: historicalCohort, date })
      .then((data) => { if (!cancelled) setPreview({ key: previewKey, plan: data }); })
      .catch((error: Error) => { if (!cancelled) setPreview({ key: previewKey, error: error.message }); });
    return () => { cancelled = true; };
  }, [token, date, historicalCohort, previewKey]);

  useEffect(() => {
    if (!loading && user) {
      if (user.role === "subject_teacher") {
        router.replace("/");
      } else if (!canExamWrite) {
        router.replace("/exams");
      }
    }
  }, [loading, user, canExamWrite, router]);

  const loadDefaultSubjects = async (grade: string, year: string) => {
    if (!grade || !year) return;
    setLoadingSubjects(true);
    try {
      const data = await api.get<{ all_subjects: Option[]; subjects: { subject_code: string; max_score: number }[] }>(
        '/exams/default-subjects/',
        { grade_level: grade, academic_year: year }
      );
      setAllSubjects(data.all_subjects || []);
      setSubjects(
        (data.subjects || []).map((s) => ({
          subject_code: s.subject_code, max_score: s.max_score,
        }))
      );
    } catch (e) { console.error(e); }
    finally { setLoadingSubjects(false); }
  };

  const handleGradeLevelChange = (grade: string) => setGradeLevel(grade);

  const validateStep1 = () => {
    const errs: Record<string, string> = {};
    if (!academicYear) errs.academicYear = "请选择学年";
    if (!name.trim()) errs.name = "请填写考试名称";
    if (!date) errs.date = "请选择考试日期";
    if (!gradeLevel) errs.gradeLevel = "请选择适用年级";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNextStep = async () => {
    if (historical) {
      if (!plan || confirmedKey !== previewKey || !name.trim()) {
        setErrors({ name: name.trim() ? "" : "请填写考试名称" });
        return;
      }
      setErrors({});
      await loadDefaultSubjects(historicalCohort, plan.academic_year);
      setStep(2);
      return;
    }
    if (!validateStep1()) return;
    await loadDefaultSubjects(gradeLevel, academicYear);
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
    if (historical && (!plan || confirmedKey !== previewKey)) return;
    if (!validateStep2()) return;
    setSubmitting(true);
    try {
      const payload = {
        academic_year: plan?.academic_year ?? academicYear, name: name.trim(), date,
        grade_level: historical ? historicalCohort : gradeLevel, description: description.trim(),
        ...(plan ? { roster_source_grade_id: plan.source_id } : {}),
        subjects: subjects
          .filter((s) => s.subject_code && s.max_score !== "")
          .map((s) => ({ subject_code: s.subject_code, max_score: Number(s.max_score) })),
      };
      await api.post('/exams/', payload);
      router.push("/exams");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "创建时发生错误，请重试";
      alert(`创建失败：${msg}`);
    }
    finally { setSubmitting(false); }
  };

  const gradeLevelLabel = options?.grade_levels.find((g) => g.value === gradeLevel)?.label || gradeLevel;

  if (loading) return <div className="p-4">加载中...</div>;
  if (!user) return null;
  if (!canExamWrite) return null;

  return (
    <div className="ui-page">
      <PageHeader
        title="创建考试"
        description="创建新的考试并配置科目信息"
        icon={PlusCircle}
        actions={[{ label: "返回列表", href: "/exams", icon: ArrowLeft, variant: "light" }]}
      />

      <div className="ui-page-form">
        <ExamStepIndicator step={step} />

        {step === 1 && (<>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="创建考试方式">
            <button type="button" aria-pressed={!historical} className={`ui-btn ${!historical ? "ui-btn--primary" : "ui-btn--ghost"}`}
              onClick={() => { setHistorical(false); setErrors({}); }}>常规考试</button>
            <button type="button" aria-pressed={historical} className={`ui-btn ${historical ? "ui-btn--primary" : "ui-btn--ghost"}`}
              onClick={() => { setHistorical(true); setErrors({}); }}>补录历史考试</button>
          </div>
          <ExamBasicInfoForm
            academicYear={academicYear}
            name={name}
            date={date}
            gradeLevel={gradeLevel}
            description={description}
            options={options}
            errors={errors}
            onAcademicYearChange={(year) => {
              setAcademicYear(year);
              if (!options?.grades_by_year?.[year]?.some((option) => option.value === gradeLevel)) setGradeLevel("");
            }}
            onNameChange={setName}
            onDateChange={(value) => { setDate(value); setConfirmedKey(""); }}
            onGradeLevelChange={handleGradeLevelChange}
            onDescriptionChange={setDescription}
            onNextStep={handleNextStep}
            onCancel={() => router.push("/exams")}
            nextDisabled={historical && (!plan || confirmedKey !== previewKey)}
            historicalScope={historical ? (
              <div className="mb-4 grid gap-3">
                <label className="ui-field">
                  <span className="ui-label">入学届别</span>
                  <select className="ui-select" value={historicalCohort} onChange={(event) => {
                    setHistoricalCohort(event.target.value); setConfirmedKey("");
                  }}>
                    <option value="">请选择届别</option>
                    {options?.grade_levels.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                </label>
                {previewKey && preview?.key !== previewKey && <p role="status" className="m-0 text-sm">正在核对历史学年与名单…</p>}
                {previewKey && preview?.key === previewKey && preview.error &&
                  <p role="alert" className="m-0 text-sm text-red-700">{preview.error}</p>}
                {plan && <div className="grid gap-2 rounded-lg border border-[var(--ui-line)] bg-[#f4faf7] p-3 text-sm">
                  <strong>{plan.academic_year} 学年 · {plan.grade_level} · {historicalCohort}</strong>
                  <span>名单来源：{plan.source_year} 学年 {plan.source_grade}，共 {plan.class_count} 个班、{plan.count} 人。</span>
                  {(plan.creates_school_year || plan.creates_grade) && <span>保存时将补建{plan.creates_school_year ? "学年和上下学期" : ""}{plan.creates_school_year && plan.creates_grade ? "、" : ""}{plan.creates_grade ? "历史年级" : ""}。</span>}
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="ui-check mt-0.5" checked={confirmedKey === previewKey}
                      onChange={(event) => setConfirmedKey(event.target.checked ? previewKey : "")} />
                    <span>确认借用这份名单。班级按借用时记录，可能与实际历史分班不同。</span>
                  </label>
                </div>}
              </div>
            ) : undefined}
          />
        </>)}

        {step === 2 && (
          <ExamSubjectsForm
            academicYear={plan?.academic_year ?? academicYear}
            name={name}
            date={date}
            gradeLevelLabel={plan ? `${plan.grade_level} · ${historicalCohort}` : gradeLevelLabel}
            description={description}
            subjects={subjects}
            allSubjects={allSubjects}
            loadingSubjects={loadingSubjects}
            submitting={submitting}
            onSubjectChange={handleSubjectChange}
            onAddSubject={handleAddSubject}
            onRemoveSubject={handleRemoveSubject}
            onSubmit={handleSubmit}
            onPrevStep={() => setStep(1)}
            onCancel={() => router.push("/exams")}
            submitLabel="创建考试"
          />
        )}
      </div>
    </div>
  );
}
