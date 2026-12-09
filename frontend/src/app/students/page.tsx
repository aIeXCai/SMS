"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { FileUp, UserPlus, Users } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import WorkbookImport, { WorkbookImportNotice, type ImportCounts } from "@/components/WorkbookImport";
import { canWriteStudents } from "@/lib/permissions";
import StudentStatsCards from "./components/StudentStatsCards";
import StudentFilterBar from "./components/StudentFilterBar";
import StudentBatchBar from "./components/StudentBatchBar";
import StudentTable from "./components/StudentTable";
import { useStudentList } from "./hooks/useStudentList";

export default function StudentsPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const canStudentWrite = canWriteStudents(user);

  const {
    students, stats, isLoading, error,
    search, setSearch,
    filterStatus, setFilterStatus,
    filterGrade, setFilterGrade,
    filterClass, setFilterClass,
    filterGradeDropdownOpen, setFilterGradeDropdownOpen,
    filterClassDropdownOpen, setFilterClassDropdownOpen,
    filterStatusDropdownOpen, setFilterStatusDropdownOpen,
    selected, selectedCount, allSelected,
    batchStatus, setBatchStatus, selectAllRef,
    fetchStats, fetchStudents,
    handleSelectAll, handleSelectOne, handleDelete, handleStatusChange,
    handleBatchDelete, handleBatchUpdateStatus, handleBatchGraduate,
  } = useStudentList(token ?? undefined);

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importCounts, setImportCounts] = useState<ImportCounts | null>(null);

  // Role-aware title & subtitle
  const { pageTitle, pageSubtitle } = useMemo(() => {
    if (user?.role === 'subject_teacher') {
      return { pageTitle: '任教学生', pageSubtitle: '查看您任教班级的学生信息' };
    }
    if (user?.role === 'grade_manager') {
      return { pageTitle: '年级学生', pageSubtitle: '管理您负责年级的学生信息' };
    }
    return { pageTitle: '学生管理', pageSubtitle: '管理学校所有学生信息，支持批量操作和数据导入' };
  }, [user?.role]);

  // Pre-fill filters for subject_teacher / grade_manager based on teaching_classes
  const prefilled = useRef(false);

  useEffect(() => {
    if (!user || !token || prefilled.current) return;
    if (
      (user.role === 'subject_teacher' || user.role === 'grade_manager') &&
      user.teaching_classes?.length
    ) {
      const cohorts = [...new Set(user.teaching_classes.map(tc => tc.cohort).filter(Boolean))];
      if (cohorts.length === 1 && cohorts[0]) {
        setFilterGrade(cohorts[0]);
      }
      if (user.teaching_classes.length === 1) {
        setFilterClass(user.teaching_classes[0].class_name);
      }
      prefilled.current = true;
    }
  }, [user, token, setFilterGrade, setFilterClass]);

  const handleBatchPromote = () => {
    if (!selectedCount) return alert("请先选择要升年级的学生");
    const selectedIds = Object.entries(selected).filter(([, v]) => v).map(([k]) => Number(k));
    localStorage.setItem("selectedStudentIdsForPromote", JSON.stringify(selectedIds));
    router.push("/students/batch-promote");
  };

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex justify-center items-center" style={{ height: "100vh", backgroundColor: "#f8f9fa" }}>
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-2 border-blue-600 border-t-transparent rounded-full mx-auto" role="status"></div>
          <p className="mt-2">加载中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page">
      <PageHeader
        title={pageTitle}
        description={pageSubtitle}
        icon={Users}
        actions={
          canStudentWrite
            ? [
                { label: "新增学生", href: "/students/add", icon: UserPlus },
                { label: "批量导入", onClick: () => setIsImportModalOpen(true), icon: FileUp, variant: "glass" },
              ]
            : undefined
        }
      />

      <div className="w-full">
        <StudentStatsCards stats={stats} />

        <StudentFilterBar
          search={search} filterStatus={filterStatus}
          filterGrade={filterGrade} filterClass={filterClass}
          filterGradeDropdownOpen={filterGradeDropdownOpen}
          filterClassDropdownOpen={filterClassDropdownOpen}
          filterStatusDropdownOpen={filterStatusDropdownOpen}
          stats={stats}
          onSearchChange={setSearch}
          onFilterStatusChange={setFilterStatus}
          onFilterGradeChange={setFilterGrade}
          onFilterClassChange={setFilterClass}
          onFilterGradeDropdownToggle={() => setFilterGradeDropdownOpen(v => !v)}
          onFilterClassDropdownToggle={() => setFilterClassDropdownOpen(v => !v)}
          onFilterStatusDropdownToggle={() => setFilterStatusDropdownOpen(v => !v)}
          onReset={() => { setSearch(""); setFilterStatus(""); setFilterGrade(""); setFilterClass(""); }}
        />

        <StudentBatchBar
          selectedCount={selectedCount} allSelected={allSelected}
          batchStatus={batchStatus} stats={stats}
          canStudentWrite={canStudentWrite} error={error}
          selectAllRef={selectAllRef}
          onSelectAll={handleSelectAll}
          onBatchStatusChange={setBatchStatus}
          onBatchUpdateStatus={handleBatchUpdateStatus}
          onBatchDelete={handleBatchDelete}
          onBatchPromote={handleBatchPromote}
          onBatchGraduate={handleBatchGraduate}
        />

        <StudentTable
          students={students} stats={stats}
          selected={selected} allSelected={allSelected}
          canStudentWrite={canStudentWrite} isLoading={isLoading}
          onSelectAll={handleSelectAll}
          onSelectOne={handleSelectOne}
          onDelete={handleDelete}
          onStatusChange={handleStatusChange}
        />
      </div>

      {canStudentWrite && isImportModalOpen && (
        <WorkbookImport
          kind="students"
          onClose={() => setIsImportModalOpen(false)}
          onSuccess={(counts) => { setImportCounts(counts); fetchStudents(); fetchStats(); }}
        />
      )}
      {importCounts && !isImportModalOpen && <WorkbookImportNotice counts={importCounts} onDismiss={() => setImportCounts(null)} />}

    </div>
  );
}
