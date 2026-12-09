"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardList, Plus } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { canWriteExams } from "@/lib/permissions";
import ExamFilterBar from "./components/ExamFilterBar";
import ExamTable from "./components/ExamTable";
import DeleteExamModal from "./components/DeleteExamModal";

type Exam = {
  id: number;
  name: string;
  academic_year: string;
  grade_level: string;
  date: string;
  description: string;
};

type Option = { value: string; label: string };

type ExamOptions = {
  academic_years: Option[];
  grade_levels: Option[];
  grades_by_year?: Record<string, Option[]>;
};

export default function ExamsList() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const canExamWrite = canWriteExams(user);

  const [exams, setExams] = useState<Exam[]>([]);
  const [options, setOptions] = useState<ExamOptions | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  // Filters
  const [academicYear, setAcademicYear] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [academicYearDropdownOpen, setAcademicYearDropdownOpen] = useState(false);
  const [gradeLevelDropdownOpen, setGradeLevelDropdownOpen] = useState(false);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const selectedExams = exams.filter((exam) => selectedIds.has(exam.id));

  // Modals
  const [deleteData, setDeleteData] = useState<Pick<Exam, "id" | "name">[]>([]);

  const fetchOptions = async () => {
    try {
      const data = await api.get<ExamOptions>('/exams/options/');
      setOptions(data);
    } catch (e) {
      console.error("Fetch options failed", e);
    }
  };

  const fetchExams = async (page = 1) => {
    setIsLoading(true);
    try {
      const params: Record<string, string> = {
        page: page.toString(),
        page_size: pageSize.toString(),
      };
      if (academicYear) params.academic_year = academicYear;
      if (gradeLevel) params.grade_level = gradeLevel;

      const data = await api.get<Exam[] | { results: Exam[]; count: number }>('/exams/', params);
      if ('results' in data) {
        setExams(data.results);
        setTotalCount(data.count);
      } else {
        setExams(data);
        setTotalCount(data.length);
      }
    } catch (e) {
      console.error("Fetch exams failed", e);
    } finally {
      setIsLoading(false);
    }
  };

  // Block subject_teacher from accessing exam management
  useEffect(() => {
    if (!loading && user && user.role === "subject_teacher") {
      router.replace("/");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!token) return;
    fetchOptions();
  }, [token]);

  // Pre-fill the grade manager's cohort from the current school year.
  const gradePreFilled = useRef(false);
  useEffect(() => {
    if (gradePreFilled.current || !user || !token) return;
    if (user.role === 'grade_manager' && user.managed_grade) {
      gradePreFilled.current = true;
      const cohort = user.managed_cohort;
      if (cohort) setGradeLevel(cohort);
    }
  }, [user, token]);

  useEffect(() => {
    if (!token) return;
    fetchExams(currentPage);
  }, [token, currentPage, academicYear, gradeLevel]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-exam-filter-dropdown]")) {
        setAcademicYearDropdownOpen(false);
        setGradeLevelDropdownOpen(false);
      }
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  const handleFilter = () => {
    if (currentPage === 1) {
      fetchExams(1);
    } else {
      setCurrentPage(1);
    }
  };

  const resetFilters = () => {
    setAcademicYear("");
    setGradeLevel("");
    setCurrentPage(1);
  };

  const handleDeleteConfirm = async () => {
    if (!canExamWrite || !deleteData.length) return;
    const deleted = new Set<number>();
    try {
      for (const exam of deleteData) {
        await api.delete(`/exams/${exam.id}/`);
        deleted.add(exam.id);
      }
      setDeleteData([]);
    } catch {
      setDeleteData((previous) => previous.filter((exam) => !deleted.has(exam.id)));
      throw new Error(deleted.size
        ? `已删除 ${deleted.size} 场考试，其余考试的删除未完成。请核对后重试。`
        : "未能确认删除。请核对考试列表后重试。");
    } finally {
      setSelectedIds((previous) => new Set([...previous].filter((id) => !deleted.has(id))));
      void fetchExams(currentPage);
    }
  };

  const handleSelectAll = () => {
    if (selectedExams.length === exams.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(exams.map((e) => e.id)));
    }
  };

  const handleSelectOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleBatchDelete = () => {
    setDeleteData(selectedExams);
  };

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) return <div className="p-4">加载中...</div>;
  if (!user) return null;

  return (
    <div className="ui-page">
      <PageHeader
        title="考试管理"
        description="管理学校的各类考试信息"
        icon={ClipboardList}
        actions={canExamWrite ? [{ label: "创建考试", href: "/exams/create", icon: Plus }] : undefined}
      />

      <div className="w-full">
      {/* Filter module */}
      <ExamFilterBar
        academicYear={academicYear}
        gradeLevel={gradeLevel}
        academicYearDropdownOpen={academicYearDropdownOpen}
        gradeLevelDropdownOpen={gradeLevelDropdownOpen}
        options={options}
        onAcademicYearChange={(value) => {
          setAcademicYear(value); setCurrentPage(1);
          if (value && !options?.grades_by_year?.[value]?.some((option) => option.value === gradeLevel)) setGradeLevel("");
        }}
        onGradeLevelChange={(value) => { setGradeLevel(value); setCurrentPage(1); }}
        onAcademicYearDropdownToggle={() => { setAcademicYearDropdownOpen(v => !v); setGradeLevelDropdownOpen(false); }}
        onGradeLevelDropdownToggle={() => { setGradeLevelDropdownOpen(v => !v); setAcademicYearDropdownOpen(false); }}
        onFilter={handleFilter}
        onReset={resetFilters}
      />

      {/* Exam table */}
      <ExamTable
        exams={exams}
        options={options}
        totalCount={totalCount}
        currentPage={currentPage}
        pageSize={pageSize}
        isLoading={isLoading}
        canExamWrite={canExamWrite}
        selectedIds={new Set(selectedExams.map((exam) => exam.id))}
        onSelectAll={handleSelectAll}
        onSelectOne={handleSelectOne}
        onBatchDelete={handleBatchDelete}
        onSetCurrentPage={setCurrentPage}
        onDeleteRequest={(exam) => setDeleteData([exam])}
      />

      {/* Delete confirmation modal */}
      {canExamWrite && deleteData.length > 0 && (
        <DeleteExamModal
          examNames={deleteData.map((exam) => exam.name)}
          onCancel={() => setDeleteData([])}
          onConfirm={handleDeleteConfirm}
        />
      )}
      </div>
    </div>
  );
}
