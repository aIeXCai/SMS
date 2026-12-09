"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { TrendingUp } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import PageHeader from "@/components/ui/PageHeader";
import "../analysis-entry.css";
import { examOptions, type TrendOptions } from "./types";

export default function TrendPage() {
  return <Suspense fallback={<p role="status">加载中…</p>}><TrendFilters /></Suspense>;
}

function TrendFilters() {
  const { token, loading } = useAuth();
  const router = useRouter();
  const query = useSearchParams();
  const [options, setOptions] = useState<TrendOptions>();
  const [error, setError] = useState("");
  const [cohort, setCohort] = useState(() => query.get("cohort") || "");
  const [className, setClassName] = useState(() => query.get("class_name") || "all");
  const [start, setStart] = useState(() => query.get("start") || "");
  const [end, setEnd] = useState(() => query.get("end") || "");
  const [open, setOpen] = useState("");
  const filters = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!loading && !token) router.replace("/login"); }, [loading, token, router]);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!filters.current?.contains(event.target as Node)) setOpen(""); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  useEffect(() => {
    if (!token) return;
    let active = true;
    api.get<TrendOptions>("/scores/trend-analysis-options").then((data) => { if (active) setOptions(data); })
      .catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [token]);
  const grade = options?.grades.find((item) => item.cohort === cohort);
  const exams = grade?.exams ?? [];
  const first = exams.findIndex((exam) => String(exam.id) === start);
  const last = exams.findIndex((exam) => String(exam.id) === end);
  const ready = Boolean(grade && (className === "all" || grade.classes.includes(className)) && first >= 0 && last >= first);
  const fields = [
    { label: "年级", icon: "fa-layer-group text-yellow-600", itemIcon: "fa-graduation-cap", value: cohort,
      options: options?.grades.map((item): [string, string] => [item.cohort, item.label]) ?? [],
      empty: error || (options ? "暂无可分析的考试" : "正在加载年级"),
      change: (value: string) => { setCohort(value); setClassName("all"); setStart(""); setEnd(""); } },
    { label: "历史班级", icon: "fa-users text-blue-600", itemIcon: "fa-users", value: grade ? className : "",
      options: grade ? [["all", "全年级"], ...grade.classes.map((name) => [name, name])] : [], empty: "请先选择年级", change: setClassName },
    { label: "起始考试", icon: "fa-clipboard-list text-green-600", itemIcon: "fa-clipboard-list", value: start,
      options: examOptions(exams), empty: "请先选择年级", change: (value: string) => {
        setStart(value); if (last < exams.findIndex((exam) => String(exam.id) === value)) setEnd("");
      } },
    { label: "结束考试", icon: "fa-calendar-alt text-blue-600", itemIcon: "fa-calendar", value: end,
      options: first < 0 ? [] : examOptions(exams.slice(first)), empty: "请先选择起始考试", change: setEnd },
  ];
  return <div className="ui-page">
    <PageHeader title="趋势分析" description="查看同一届学生历次考试的成绩与排名变化" icon={TrendingUp} />
    {error && <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded mb-4" role="alert">{error}</div>}
    <form className="filter-card card" onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        const query = new URLSearchParams({ cohort, start, end });
        if (className !== "all") query.set("class_name", className);
        router.push(`/analysis/trend/detail?${query}`);
      }}>
        <div className="filter-card-header"><h5 className="mb-0"><i className="fas fa-filter mr-2" aria-hidden />筛选条件</h5></div>
        <div className="p-4" ref={filters}>
          <div className="analysis-entry-fields" onKeyDown={(event) => {
            if (event.key !== "Escape" || !open) return;
            event.currentTarget.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
            setOpen("");
          }}>
            {fields.map(({ label, icon, itemIcon, value, options: choices, empty, change }, index) => {
              const id = `trend-field-${index}`;
              return <div className="form-group" key={label}>
                <label id={`${id}-label`} htmlFor={id} className="block text-sm font-semibold text-gray-700 mb-1"><i className={`fas ${icon} mr-2`} aria-hidden />{label}</label>
                <div className="class-dropdown">
                  <button id={id} type="button" aria-labelledby={`${id}-label ${id}-value`} aria-controls={`${id}-options`} aria-expanded={open === label}
                    className={`class-dropdown-toggle ${open === label ? "active" : ""}`} onClick={() => setOpen(open === label ? "" : label)}>
                    <span id={`${id}-value`}>{choices.find(([key]) => key === value)?.[1] ?? `请选择${label}`}</span><i className="fas fa-chevron-down class-dropdown-arrow" aria-hidden />
                  </button>
                  <div id={`${id}-options`} className={`class-dropdown-menu ${open === label ? "show" : ""}`} hidden={open !== label}>
                    {choices.length ? choices.map(([key, caption]) => <button key={key} type="button" className="class-dropdown-item" aria-pressed={key === value}
                      onClick={() => { change(key); setOpen(""); document.getElementById(id)?.focus(); }}><i className={`fas ${itemIcon} mr-2`} aria-hidden />{caption}</button>) :
                      <div className="class-dropdown-item text-gray-500">{empty}</div>}
                  </div>
                </div>
              </div>;
            })}
          </div>
        </div>
        <div className="tips-alert mt-2"><div className="flex items-center">
          <i className="fas fa-info-circle fa-2x mr-3 text-green-600" aria-hidden /><div>
            <h6 className="mb-1 text-green-600"><i className="fas fa-lightbulb mr-1" aria-hidden />操作指南</h6>
            <p className="mb-0 text-sm text-green-600">请选择：<strong>1. 年级</strong> <strong>2. 历史班级</strong> <strong>3. 起始考试</strong> <strong>4. 结束考试</strong> <strong>5. 开始分析</strong></p>
          </div></div></div>
        <div className="analysis-card class-analysis reveal-card">
          <div className="analysis-card-body">
            <div className="analysis-icon"><i className="fas fa-chart-line" aria-hidden /></div>
            <h5 className="analysis-card-title">历次考试趋势分析</h5>
            <p className="analysis-card-text">对比同一届学生跨学年的考试表现，查看均分、达线率与排名变化</p>
            <div className="mb-3"><small className="text-gray-500">
              <i className="fas fa-check-circle mr-1" aria-hidden />均分与得分率变化<br />
              <i className="fas fa-check-circle mr-1" aria-hidden />两次考试名次进退<br />
              <i className="fas fa-check-circle mr-1" aria-hidden />连续不及格名单
            </small></div>
            <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded-full hover:bg-blue-700 transition-colors disabled:opacity-50" disabled={!ready}>
              <TrendingUp size={16} className="inline mr-2 align-middle" aria-hidden />开始分析
            </button>
          </div>
        </div>
    </form>
  </div>;
}
