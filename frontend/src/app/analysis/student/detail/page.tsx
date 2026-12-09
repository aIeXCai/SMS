"use client";

import Link from "next/link";
import { ArrowLeft, UserRound } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import "@/app/analysis/analysis-shared.css";
import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

import PersonalReport from "./components/PersonalReport";
import { useStudentAnalysisData, useStudentAuth } from "./hooks";

export default function StudentAnalysisDetailPage() {
  return (
    <Suspense fallback={<div className="p-4">加载中...</div>}>
      <StudentAnalysisDetailContent />
    </Suspense>
  );
}

function StudentAnalysisDetailContent() {
  const { token, loading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const studentId = searchParams.get("student_id") || "";

  const { effectiveToken } = useStudentAuth(token, loading);
  const { analysisData, isLoading, hasNoData, errorMessage } =
    useStudentAnalysisData(effectiveToken, studentId);

  useEffect(() => {
    if (!loading && !effectiveToken) router.push("/login");
  }, [loading, effectiveToken, router]);

  if (loading) return <div className="p-4">加载中...</div>;

  return (
    <>
      <div className="ui-page fade-in">
        <PageHeader
          title={`${analysisData?.student_info.name || "学生"} - 个人成绩分析`}
          icon={UserRound}
          breadcrumb={[
            { label: "成绩分析", href: "/analysis/class-grade" },
            { label: "个人分析", href: "/analysis/student" },
            { label: analysisData?.student_info.name || "-" },
          ]}
          actionsSlot={
            <>
              <Link href="/analysis/student" className="ui-btn ui-btn--light">
                <ArrowLeft size={15} strokeWidth={2.3} aria-hidden />
                返回选择
              </Link>
            </>
          }
        />

        {isLoading && (
          <div className="text-center py-5">
            <div className="loading-spinner mx-auto mb-3"></div>
            <h5>正在加载分析数据...</h5>
            <p className="text-gray-500">请稍候，正在为您准备详细的成绩分析报告</p>
          </div>
        )}

        {!isLoading && hasNoData && (
          <div className="no-data-message">
            <i className="fas fa-chart-line"></i>
            <p role="status">{errorMessage || "暂无可分析的考试记录。"}</p>
            <Link href="/analysis/student" className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 transition-colors"><i className="fas fa-arrow-left mr-2"></i>返回学生选择</Link>
          </div>
        )}

        {!isLoading && !hasNoData && analysisData && (
          <PersonalReport key={analysisData.student_info.id} data={analysisData} />
        )}
      </div>

      <style jsx global>{`
        .chart-filters { padding: 1rem; background-color: #f8f9fa; border-radius: 0.5rem; margin-bottom: 1rem; border: 1px solid #dee2e6; }
        .filter-group { margin-bottom: 1rem; }
        .filter-group:last-child { margin-bottom: 0; }
        .filter-group label { font-weight: 600; margin-bottom: 0.5rem; display: block; color: #495057; }
        .filter-dropdown { position: relative; width: 100%; color: #495057; }
        .filter-dropdown-toggle { width: 100%; padding: 0.75rem 1rem; border: 1px solid #ced4da; border-radius: 0.5rem; background-color: #fff; cursor: pointer; display: flex; justify-content: space-between; align-items: center; transition: all 0.3s ease; font-size: 0.875rem; }
        .filter-dropdown-toggle:hover, .filter-dropdown-toggle.active { border-color: #007bff; box-shadow: 0 0 0 0.2rem rgba(0,123,255,.25); }
        .filter-dropdown-arrow { transition: transform .3s ease; color: #6c757d; }
        .filter-dropdown-toggle.active .filter-dropdown-arrow { transform: rotate(180deg); color: #007bff; }
        .filter-dropdown-menu { position: absolute; top: 100%; left: 0; right: 0; background: white; border: 1px solid #ced4da; border-radius: .5rem; box-shadow: 0 .5rem 1rem rgba(0,0,0,.15); z-index: 1000; max-height: 200px; overflow-y: auto; display: none; margin-top: .25rem; }
        .filter-dropdown-menu.show { display: block; }
        .filter-dropdown-header { padding: .75rem 1rem; border-bottom: 1px solid #e9ecef; background-color: #f8f9fa; font-weight: 500; }
        .filter-dropdown-item { width: 100%; text-align: start; padding: .75rem 1rem; cursor: pointer; transition: background-color .15s ease-in-out; border-bottom: 1px solid #f8f9fa; font-size: .875rem; display:flex; align-items:center; gap:.5rem; }
        .filter-dropdown-item:hover { background-color: #f8f9fa; }
        .filter-dropdown-item.selected { background-color: #e4f3ed; color: #126a51; font-weight: 600; }
        .filter-dropdown-item:focus-visible { outline: 2px solid #126a51; outline-offset: -2px; }
          white-space: nowrap; overflow-x: auto; overflow-y: hidden;
          scrollbar-width: thin; scrollbar-color: #dee2e6 transparent; padding-bottom: 2px;
        }
      `}</style>
    </>
  );
}
