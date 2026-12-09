"use client";

import { useState } from "react";
import { FileSpreadsheet, LoaderCircle, X } from "lucide-react";
import { api } from "@/lib/api";
import type { AnalysisData } from "./types";

type Props = {
  studentId: string;
  studentInfo: AnalysisData["student_info"] | undefined;
} & ({ mode: "history" } | { mode: "current"; examId: number; compareId: string; threshold: number });

function parseFileName(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try { return decodeURIComponent(utf8Match[1]).replace(/^"|"$/g, ""); } catch { return utf8Match[1].replace(/^"|"$/g, ""); }
  }
  const normalMatch = disposition.match(/filename=([^;]+)/i);
  if (normalMatch?.[1]) return normalMatch[1].trim().replace(/^"|"$/g, "");
  return fallback;
}

export default function ExportButton(props: Props) {
  const { studentId, studentInfo, mode } = props;
  const label = mode === "current" ? "本次考试" : "历次考试";
  const [isExporting, setIsExporting] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "danger"; text: string } | null>(null);

  const handleExport = async () => {
    if (!studentId || isExporting) return;
    setIsExporting(true);
    setNotice(null);
    try {
      const resp = await api.downloadBlob('/scores/student-analysis-report-export/', {
        student_id: studentId, mode,
        ...(props.mode === "current" ? {
          selected_exam_id: String(props.examId), compare_exam_id: props.compareId, threshold: String(props.threshold),
        } : {}),
      });
      const blob = await resp.blob();
      if (!blob || blob.size === 0) throw new Error("导出文件为空，请稍后重试。");

      const disposition = resp.headers.get("Content-Disposition") || resp.headers.get("content-disposition");
      const fallback = `${studentInfo?.name || "学生"}-${label}.xlsx`;
      const fileName = parseFileName(disposition, fallback);

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);

      setNotice({ type: "success", text: "导出成功，文件已开始下载。" });
    } catch (error) {
      setNotice({ type: "danger", text: error instanceof Error ? error.message : "导出失败，请稍后重试。" });
    } finally { setIsExporting(false); }
  };

  const alertClass = notice
    ? notice.type === "success"
      ? "bg-green-50 border border-green-200 text-green-800 p-4 rounded mb-3"
      : "bg-red-50 border border-red-200 text-red-800 p-4 rounded mb-3"
    : "";

  return (
    <>
      <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={handleExport} disabled={!studentId || isExporting}>
        {isExporting ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <FileSpreadsheet size={16} aria-hidden />}
        {isExporting ? "导出中..." : `导出${label} Excel`}
      </button>
      {notice && (
        <div className={`fixed top-4 right-4 z-50 shadow-lg ${alertClass}`} role="alert">
          <i className={`fas ${notice.type === "success" ? "fa-check-circle" : "fa-exclamation-circle"} mr-2`}></i>
          {notice.text}
          <button type="button" aria-label="关闭通知" className="ml-3 bg-transparent border-none cursor-pointer opacity-50 hover:opacity-100" onClick={() => setNotice(null)}><X size={14} aria-hidden /></button>
        </div>
      )}
    </>
  );
}
