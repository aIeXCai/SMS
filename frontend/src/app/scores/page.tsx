"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, LineChart, Plus, RotateCcw, SearchX } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { canWriteScores } from "@/lib/permissions";
import PageHeader from "@/components/ui/PageHeader";
import { EMPTY_FILTERS } from "./types";
import { useScoresData } from "./hooks/useScoresData";
import ScoreWorkbench from "./components/ScoreWorkbench";
import ScoreSearchBar from "./components/ScoreSearchBar";
import ScoreFilterBar from "./components/ScoreFilterBar";
import ScoreTable from "./components/ScoreTable";
import ScorePagination from "./components/ScorePagination";
import ScoreBatchBar from "./components/ScoreBatchBar";
import WorkbookImport, { WorkbookImportNotice, type ImportCounts } from "@/components/WorkbookImport";
import ScoreConfirmModal from "./components/ScoreConfirmModal";

export default function ScoresPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const canScoreWrite = canWriteScores(user);

  const effectiveToken = useMemo(() => {
    if (token) return token;
    if (typeof window !== "undefined") return localStorage.getItem("accessToken");
    return null;
  }, [token]);

  // Data fetching + state via custom hook
  const managedCohort = user?.role === "grade_manager" ? user?.managed_cohort : undefined;
  const {
    options, optionsError, gradeClasses, rows, allSubjects, totalCount, numPages,
    currentPage, setCurrentPage, pageSize, setPageSize, startIndex, endIndex,
    isLoading, isSelectingAll, filters, setFilters, setAppliedFilters,
    selected, setSelected, selectedKeys, allFilteredSelected, hasAnySelection,
    currentPageIndeterminate, showDataView, resultModal, showResultModal, closeResultModal,
    fetchOptions, fetchRows, fetchAllFilteredRecordKeys,
    deleteSelectedRecords, deleteFilteredRecords,
  } = useScoresData(effectiveToken, managedCohort);

  // UI-only state
  const [examDropdownOpen, setExamDropdownOpen] = useState(false);
  const [gradeDropdownOpen, setGradeDropdownOpen] = useState(false);
  const [classDropdownOpen, setClassDropdownOpen] = useState(false);
  const [filterCollapsed, setFilterCollapsed] = useState(true);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [importCounts, setImportCounts] = useState<ImportCounts | null>(null);
  const isGradeManager = user?.role === "grade_manager";

  // Auth guards
  useEffect(() => { if (!loading && !effectiveToken) router.push("/login"); }, [loading, effectiveToken, router]);
  useEffect(() => { if (!loading && user?.role === "subject_teacher") router.replace("/"); }, [loading, user, router]);

  // Click-outside to close dropdowns
  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".app-custom-dropdown")) {
        setExamDropdownOpen(false); setGradeDropdownOpen(false); setClassDropdownOpen(false);
      }
    };
    document.addEventListener("click", handle);
    return () => document.removeEventListener("click", handle);
  }, []);

  // Filter handlers
  const handleGradeSelect = (gradeValue: string) => {
    setFilters((p) => ({ ...p, grade_filter: gradeValue, exam_filter: "", class_filter: "" }));
    setGradeDropdownOpen(false);
  };
  const handleFilter = () => { setSelected({}); setAppliedFilters({ ...filters }); if (currentPage !== 1) setCurrentPage(1); };
  const handleReset = () => { setFilters(EMPTY_FILTERS); setSelected({}); setAppliedFilters(EMPTY_FILTERS); setCurrentPage(1); };

  // Selection handlers
  const toggleSelectAll = async () => {
    if (!totalCount || isSelectingAll) return;
    if (allFilteredSelected) { setSelected({}); return; }
    try {
      const allKeys = await fetchAllFilteredRecordKeys();
      setSelected(Object.fromEntries(allKeys.map((k) => [k, true])));
    } catch (e) { console.error("全选失败", e); showResultModal("error", "全选失败", "无法完成跨分页全选", "请稍后重试"); }
  };
  const toggleOne = (key: string) => setSelected((prev) => ({ ...prev, [key]: !prev[key] }));

  // Delete handlers
  const handleDeleteSelected = () => {
    if (!selectedKeys.length) { showResultModal("error", "操作提示", "未选择记录", "请先选择要删除的记录"); return; }
    setDeleteConfirmVisible(true);
  };
  const confirmDeleteSelected = async () => { const ok = await deleteSelectedRecords(selectedKeys); if (ok) { setDeleteConfirmVisible(false); fetchRows(); } };
  const handleDeleteFiltered = async () => { const ok = await deleteFilteredRecords(); if (ok) fetchRows(); };

  // Render
  if (loading) return <div className="p-4 text-center py-5">加载中...</div>;
  if (!user) return null;

  return (
    <div className="ui-page">
      <PageHeader
        icon={LineChart}
        title="成绩管理"
        description="管理学生考试成绩，支持手动录入和批量导入"
        actions={canScoreWrite ? [
          { label: "手动新增成绩", href: "/scores/add", icon: Plus },
          { label: "批量导入", onClick: () => setImportModalVisible(true), icon: FileSpreadsheet, variant: "glass" },
        ] : undefined}
      />
      {optionsError && <div role="alert" className="ui-note mb-3 flex flex-wrap items-center gap-2">
        <span>筛选选项加载失败：{optionsError}</span>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm"
          onClick={() => void fetchOptions(filters.grade_filter || undefined)}>重试</button>
      </div>}
      {!showDataView && !isLoading && (
        <ScoreWorkbench canScoreWrite={canScoreWrite} isGradeManager={isGradeManager}
          onImportClick={() => setImportModalVisible(true)} />
      )}

      {showDataView && (
        <>
          <div>
            <ScoreSearchBar studentIdFilter={filters.student_id_filter}
              studentNameFilter={filters.student_name_filter}
              onStudentIdChange={(v) => setFilters((p) => ({ ...p, student_id_filter: v }))}
              onStudentNameChange={(v) => setFilters((p) => ({ ...p, student_name_filter: v }))}
              onSearch={handleFilter} />

            <ScoreFilterBar filters={filters} options={options} gradeClasses={gradeClasses}
              collapsed={filterCollapsed} onToggleCollapse={() => setFilterCollapsed((v) => !v)}
              gradeDropdownOpen={gradeDropdownOpen} examDropdownOpen={examDropdownOpen} classDropdownOpen={classDropdownOpen}
              onGradeDropdownToggle={() => setGradeDropdownOpen((v) => !v)}
              onExamDropdownToggle={() => setExamDropdownOpen((v) => !v)}
              onClassDropdownToggle={() => setClassDropdownOpen((v) => !v)}
              onGradeSelect={handleGradeSelect}
              onExamSelect={(v) => { setFilters((p) => ({ ...p, exam_filter: v })); setExamDropdownOpen(false); }}
              onClassSelect={(v) => { setFilters((p) => ({ ...p, class_filter: v })); setClassDropdownOpen(false); }}
              onFilter={handleFilter} onReset={handleReset} />

            {hasAnySelection && (
              <ScoreBatchBar selectedCount={selectedKeys.length} totalCount={totalCount}
                canScoreWrite={canScoreWrite} onDeleteSelected={handleDeleteSelected}
                onDeleteFiltered={handleDeleteFiltered} />)}

            {isLoading ? (
              <div className="ui-panel flex items-center justify-center gap-3 py-10 text-sm text-[var(--ui-ink-3)]">
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--ui-brand)] border-t-transparent" role="status" />
                正在加载成绩记录…
              </div>
            ) : rows.length > 0 ? (<>
              <ScoreTable rows={rows} allSubjects={allSubjects} selected={selected}
                allFilteredSelected={allFilteredSelected} currentPageIndeterminate={currentPageIndeterminate}
                isSelectingAll={isSelectingAll} totalCount={totalCount} canScoreWrite={canScoreWrite}
                onToggleSelectAll={toggleSelectAll} onToggleOne={toggleOne} />
              <ScorePagination currentPage={currentPage} numPages={numPages} pageSize={pageSize}
                totalCount={totalCount} startIndex={startIndex} endIndex={endIndex}
                pageSizeOptions={options?.per_page_options || [10, 20, 50, 100]}
                onPageChange={setCurrentPage} onPageSizeChange={setPageSize} />
            </>) : (
              <div className="ui-empty">
                <span className="ui-empty__badge">
                  <SearchX size={26} strokeWidth={1.8} aria-hidden />
                </span>
                <h2 className="ui-empty__title">当前筛选条件下没有找到成绩记录</h2>
                <p className="ui-empty__desc">可以调整年级、考试或班级后重新筛选，也可以清除条件查看全部记录。</p>
                <div className="ui-empty__extra flex flex-wrap items-center justify-center gap-2">
                  <button type="button" className="ui-btn ui-btn--ghost" onClick={handleReset}>
                    <RotateCcw size={15} strokeWidth={2.2} aria-hidden />清除筛选条件
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {canScoreWrite && importModalVisible && <WorkbookImport kind="scores"
        onClose={() => setImportModalVisible(false)}
        onSuccess={(counts) => { setImportCounts(counts); void fetchRows(); }} />}
      {importCounts && !importModalVisible && <WorkbookImportNotice counts={importCounts} onDismiss={() => setImportCounts(null)} />}
      <ScoreConfirmModal mode="delete" visible={canScoreWrite && deleteConfirmVisible}
        selectedCount={selectedKeys.length} onConfirmDelete={confirmDeleteSelected}
        onCancelDelete={() => setDeleteConfirmVisible(false)} />
      <ScoreConfirmModal mode="result" visible={resultModal.show}
        result={resultModal} onCloseResult={closeResultModal} />
    </div>
  );
}
