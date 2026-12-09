"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { TrendingUp } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import "../analysis-entry.css";

type ChoiceOption = { value: string; label: string };

type ExamItem = {
  id: number;
  name: string;
  academic_year: string;
  grade_level: string;
  class_ids: number[] | null;
};

type ClassItem = {
  id: number;
  cohort: string;
  class_name: string;
};

type AnalysisOptions = {
  academic_years: string[];
  grades: { academic_year: string; cohort: string; grade_level: string }[];
  exams: ExamItem[];
  classes: ClassItem[];
};

export default function ClassGradeAnalysisEntryPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();

  const [options, setOptions] = useState<AnalysisOptions | null>(null);

  const [selectedAcademicYear, setSelectedAcademicYear] = useState("");
  const [selectedAcademicYearLabel, setSelectedAcademicYearLabel] = useState("请选择学年");
  const [selectedExam, setSelectedExam] = useState("");
  const [selectedExamLabel, setSelectedExamLabel] = useState("请选择考试");
  const [selectedGrade, setSelectedGrade] = useState("");
  const [selectedGradeLabel, setSelectedGradeLabel] = useState("请选择年级");
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);

  const [showAcademicYearDropdown, setShowAcademicYearDropdown] = useState(false);
  const [showExamDropdown, setShowExamDropdown] = useState(false);
  const [showGradeDropdown, setShowGradeDropdown] = useState(false);
  const [showClassDropdown, setShowClassDropdown] = useState(false);
  const [loadError, setLoadError] = useState("");

  const rootRef = useRef<HTMLDivElement | null>(null);

  const gradeLevels: ChoiceOption[] = (options?.grades ?? [])
    .filter((grade) => grade.academic_year === selectedAcademicYear)
    .map((grade) => ({ value: grade.cohort, label: `${grade.grade_level} · ${grade.cohort}` }));

  const visibleExams = useMemo(() => {
    if (!selectedAcademicYear || !selectedGrade) return [];
    return (options?.exams ?? []).filter(
      (exam) => exam.academic_year === selectedAcademicYear && exam.grade_level === selectedGrade
    );
  }, [options, selectedAcademicYear, selectedGrade]);

  const visibleClasses = useMemo(() => {
    const exam = visibleExams.find((item) => String(item.id) === selectedExam);
    if (!exam) return [];
    const classIds = exam.class_ids === null ? null : new Set(exam.class_ids);
    return (options?.classes ?? [])
      .filter((room) => room.cohort === selectedGrade && (classIds === null || classIds.has(room.id)))
      .sort((a, b) => a.class_name.localeCompare(b.class_name, "zh-CN", { numeric: true }));
  }, [options, visibleExams, selectedExam, selectedGrade]);

  useEffect(() => {
    if (!loading && !token) router.push("/login");
  }, [loading, token, router]);

  useEffect(() => {
    if (!token) return;

    let cancelled = false;
    setLoadError("");
    api.get<AnalysisOptions>('/scores/class-analysis-options').then((data) => {
      if (!cancelled) setOptions(data);
    }).catch(() => {
      if (!cancelled) setLoadError("筛选选项加载失败，请刷新后重试。");
    });
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      if (!rootRef.current) return;
      const target = event.target as Node;
      if (!rootRef.current.contains(target)) {
        closeAllDropdowns();
      }
    };

    document.addEventListener("click", onDocumentClick);
    return () => document.removeEventListener("click", onDocumentClick);
  }, []);

  const closeAllDropdowns = () => {
    setShowAcademicYearDropdown(false);
    setShowExamDropdown(false);
    setShowGradeDropdown(false);
    setShowClassDropdown(false);
  };

  const toggleAcademicYearDropdown = () => { const shouldOpen = !showAcademicYearDropdown; closeAllDropdowns(); setShowAcademicYearDropdown(shouldOpen); };
  const toggleExamDropdown = () => { const shouldOpen = !showExamDropdown; closeAllDropdowns(); setShowExamDropdown(shouldOpen); };
  const toggleGradeDropdown = () => { const shouldOpen = !showGradeDropdown; closeAllDropdowns(); setShowGradeDropdown(shouldOpen); };
  const toggleClassDropdown = () => { const shouldOpen = !showClassDropdown; closeAllDropdowns(); setShowClassDropdown(shouldOpen); };

  const handleSelectAcademicYear = (value: string, label: string) => {
    setSelectedAcademicYear(value); setSelectedAcademicYearLabel(label);
    if (value !== selectedAcademicYear) {
      setSelectedGrade(""); setSelectedGradeLabel("请选择年级");
      setSelectedExam(""); setSelectedExamLabel("请选择考试");
      setSelectedClasses([]);
    }
    closeAllDropdowns();
  };

  const handleSelectExam = (exam: ExamItem) => {
    setSelectedExam(String(exam.id)); setSelectedExamLabel(exam.name);
    if (String(exam.id) !== selectedExam) setSelectedClasses([]);
    closeAllDropdowns();
  };

  const handleSelectGrade = (value: string, label: string) => {
    setSelectedGrade(value); setSelectedGradeLabel(label);
    if (value !== selectedGrade) {
      setSelectedExam(""); setSelectedExamLabel("请选择考试");
      setSelectedClasses([]);
    }
    closeAllDropdowns();
  };

  const handleToggleAllClasses = (checked: boolean) => {
    if (checked) { setSelectedClasses(["all"]); } else { setSelectedClasses([]); }
  };

  const handleToggleClass = (classId: string, cohort: string, checked: boolean) => {
    if (selectedGrade && cohort !== selectedGrade) return;
    setSelectedClasses((prev) => {
      let next = prev.includes("all") ? [] : [...prev];
      if (checked) { if (!next.includes(classId)) next.push(classId); }
      else { next = next.filter((id) => id !== classId); }
      return next;
    });
  };

  const selectedClassCount = selectedClasses.includes("all") ? visibleClasses.length : selectedClasses.length;

  const classDropdownText = (() => {
    if (selectedClasses.includes("all")) return "所有班级";
    if (selectedClasses.length === 0) return "请选择班级";
    return `已选择 ${selectedClasses.length} 个班级`;
  })();

  const buttonEnabled = Boolean(selectedAcademicYear && selectedExam && selectedGrade && selectedClassCount);

  const validateForm = () => {
    if (!selectedAcademicYear || !selectedExam || !selectedGrade) {
      window.alert("请先选择学年、考试和年级！"); return false;
    }
    return true;
  };

  const goToClassAnalysis = () => {
    if (!validateForm()) return;
    if (selectedClasses.length === 0) { window.alert("请先选择要分析的班级！"); return; }

    const params = new URLSearchParams();
    params.set("academic_year", selectedAcademicYear);
    params.set("exam", selectedExam);
    params.set("grade_level", selectedGrade);

    if (selectedClasses.includes("all")) {
      params.set("class_name", "all");
      params.append("class_selection", "all");
      router.push(`/analysis/class-grade/grade?${params.toString()}`);
      return;
    }

    params.set("class_name", selectedClasses.join(","));
    selectedClasses.forEach((classId) => params.append("selected_classes", classId));
    if (selectedClasses.length === 1) {
      router.push(`/analysis/class-grade/class?${params.toString()}`);
      return;
    }
    router.push(`/analysis/class-grade/multi?${params.toString()}`);
  };

  if (loading) return <div className="p-4">加载中...</div>;
  if (!user && !token) return null;

  return (
    <div className="ui-page" ref={rootRef}>
      <PageHeader title="成绩分析" description="针对单班级、多班级以及年级的成绩分析" icon={TrendingUp} />

      <div className="w-full">
        {loadError && (
          <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded mb-4" role="alert">
            <i className="fas fa-exclamation-circle mr-2"></i>{loadError}
          </div>
        )}
        <div className="filter-card card">
          <div className="filter-card-header">
            <h5 className="mb-0"><i className="fas fa-filter mr-2"></i>筛选条件</h5>
          </div>
          <div className="p-4">
            <form id="analysisForm" onSubmit={(event) => event.preventDefault()}>
              <div className="flex flex-wrap gap-3">
                <div className="flex-1 min-w-0">
                  <div className="form-group">
                    <label className="block text-sm font-semibold text-gray-700 mb-1"><i className="fas fa-calendar-alt mr-2 text-blue-600"></i>学年</label>
                    <div className="class-dropdown">
                      <button type="button" className={`class-dropdown-toggle ${showAcademicYearDropdown ? "active" : ""}`} onClick={toggleAcademicYearDropdown}>
                        <span>{selectedAcademicYearLabel}</span>
                        <i className="fas fa-chevron-down class-dropdown-arrow"></i>
                      </button>
                      <div className={`class-dropdown-menu ${showAcademicYearDropdown ? "show" : ""}`} hidden={!showAcademicYearDropdown}>
                        {options?.academic_years.length === 0 && <div className="class-dropdown-item text-gray-500">教学设置中尚未创建学年</div>}
                        {options?.academic_years.map((year) => (
                          <button key={year} type="button" className="class-dropdown-item" onClick={() => handleSelectAcademicYear(year, year)}>
                            <i className="fas fa-calendar mr-2"></i>{year}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="form-group">
                    <label className="block text-sm font-semibold text-gray-700 mb-1"><i className="fas fa-layer-group mr-2 text-yellow-600"></i>年级</label>
                    <div className="class-dropdown">
                      <button type="button" className={`class-dropdown-toggle ${showGradeDropdown ? "active" : ""}`} onClick={toggleGradeDropdown}>
                        <span>{selectedGradeLabel}</span>
                        <i className="fas fa-chevron-down class-dropdown-arrow"></i>
                      </button>
                      <div className={`class-dropdown-menu ${showGradeDropdown ? "show" : ""}`} hidden={!showGradeDropdown}>
                        {!gradeLevels.length && <div className="class-dropdown-item text-gray-500">{selectedAcademicYear ? "该学年暂无可选年级" : "请先选择学年"}</div>}
                        {gradeLevels.map((grade) => (
                          <button key={grade.value} type="button" className="class-dropdown-item" onClick={() => handleSelectGrade(grade.value, grade.label)}>
                            <i className="fas fa-graduation-cap mr-2"></i>{grade.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="form-group">
                    <label className="block text-sm font-semibold text-gray-700 mb-1"><i className="fas fa-clipboard-list mr-2 text-green-600"></i>考试</label>
                    <div className="class-dropdown">
                      <button type="button" className={`class-dropdown-toggle ${showExamDropdown ? "active" : ""}`} onClick={toggleExamDropdown}>
                        <span>{selectedExamLabel}</span>
                        <i className="fas fa-chevron-down class-dropdown-arrow"></i>
                      </button>
                      <div className={`class-dropdown-menu ${showExamDropdown ? "show" : ""}`} hidden={!showExamDropdown}>
                        {!selectedAcademicYear || !selectedGrade ? (
                          <div className="class-dropdown-item text-gray-500">请先选择学年和年级</div>
                        ) : visibleExams.length === 0 ? (
                          <div className="class-dropdown-item text-gray-500">该学年和年级下暂无考试</div>
                        ) : (
                          visibleExams.map((exam) => (
                            <button key={exam.id} type="button" className="class-dropdown-item" onClick={() => handleSelectExam(exam)}>
                              <i className="fas fa-file-alt mr-2"></i>{exam.name}
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="form-group">
                    <label className="block text-sm font-semibold text-gray-700 mb-1"><i className="fas fa-users mr-2 text-blue-600"></i>班级</label>
                    <div className="class-selection-container">
                      <div className="class-dropdown">
                        <button type="button" className={`class-dropdown-toggle ${showClassDropdown ? "active" : ""}`} onClick={toggleClassDropdown}>
                          <span>{classDropdownText}</span>
                          <i className="fas fa-chevron-down class-dropdown-arrow"></i>
                        </button>
                        <div className={`class-dropdown-menu ${showClassDropdown ? "show" : ""}`} hidden={!showClassDropdown}>
                          <div className="class-dropdown-header">
                            <small className="text-gray-500"> (<span>{selectedClassCount}</span> 个已选择)</small>
                          </div>
                          {!visibleClasses.length && <div className="class-dropdown-item text-gray-500">{selectedExam ? "该考试暂无可选班级" : "请先选择考试"}</div>}
                          {visibleClasses.length > 0 && user?.role !== "subject_teacher" && (
                            <label className="class-dropdown-item">
                              <input type="checkbox" className="rounded border-gray-300 mr-2" checked={selectedClasses.includes("all")} onChange={(event) => handleToggleAllClasses(event.target.checked)} />
                              <span className="text-sm text-gray-700">所有班级</span>
                            </label>
                          )}
                          {visibleClasses.map((cls) => {
                            const classId = String(cls.id);
                            const classText = cls.class_name;
                            return (
                              <label key={cls.id} className="class-dropdown-item">
                                <input type="checkbox" className="rounded border-gray-300 mr-2" checked={!selectedClasses.includes("all") && selectedClasses.includes(classId)} onChange={(event) => handleToggleClass(classId, cls.cohort, event.target.checked)} />
                                <span className="text-sm text-gray-700">{classText}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </form>
          </div>

          <div className="flex flex-wrap mt-2">
            <div className="w-full">
              {/* kept because: gradient background */}
              <div className="tips-alert">
                <div className="flex items-center">
                  <i className="fas fa-info-circle fa-2x mr-3 text-green-600"></i>
                  <div>
                    <h6 className="mb-1 text-green-600"><i className="fas fa-lightbulb mr-1"></i>操作指南</h6>
                    <p className="mb-0 text-sm text-green-600">请按照以下步骤进行操作：<strong>1. 选择学年</strong> <strong>2. 选择年级</strong> <strong>3. 选择考试</strong> <strong>4. 选择班级</strong> <strong>5. 开始分析</strong></p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-center">
            <div className="w-full lg:w-full">
              <div className="analysis-card class-analysis reveal-card">
                <div className="analysis-card-body">
                  <div className="analysis-icon">
                    <i className="fas fa-users"></i>
                  </div>
                  <h5 className="analysis-card-title">班级/年级成绩分析</h5>
                  <p className="analysis-card-text">深入分析班级/年级整体成绩趋势、各科目对比、成绩分布情况，帮助了解班级整体学习状况</p>
                  <div className="mb-3">
                    <small className="text-gray-500">
                      <i className="fas fa-check-circle mr-1"></i>成绩趋势分析<br />
                      <i className="fas fa-check-circle mr-1"></i>科目对比图表<br />
                      <i className="fas fa-check-circle mr-1"></i>分数段分布
                    </small>
                  </div>
                  <button type="button" className={`bg-blue-600 text-white px-4 py-2 rounded-full hover:bg-blue-700 transition-colors disabled:opacity-50`} disabled={!buttonEnabled} onClick={goToClassAnalysis}>
                    <i className="fas fa-chart-line mr-2"></i>进入班级/年级分析
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
