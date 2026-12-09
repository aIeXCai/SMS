"use client";

import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, BarChart3, ClipboardList, Filter, PieChart, Table2, Users } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import styles from "../class-report.module.css";
import { Histogram, Panel, Picker, Radar, ScopeField, type Band } from "../report-ui";

type Measure = {
  code: string; name: string; max: number; count: number; average: number | null;
  highest: number | null; lowest: number | null; bands: Band[];
  levels: number[];
  configured_bands: Band[];
  histogram_bands: Band[];
  rates: Record<"low" | "pass" | "good" | "excellent", number | null>;
};
type Member = {
  id: number; student_id: string; name: string; total: number | null; rank: number | null;
  grade_rank: number | null; scores: Record<string, number | null>;
  subject_ranks: Record<string, number>;
  absent_subjects: string[];
};
type Report = {
  exam: string; date: string; year: string | null; cohort: string; class_name: string; historical: boolean;
  members: Member[]; measures: Measure[]; decimals: number;
  roster_source?: { academic_year: string; grade_level: string } | null;
};
type ScopeOptions = {
  academic_years: string[];
  grades: { academic_year: string; cohort: string; grade_level: string }[];
  exams: { id: number; name: string; date?: string; academic_year: string; grade_level: string; class_ids: number[] | null }[];
  classes: { id: number; cohort: string; class_name: string }[];
};

export default function ClassAnalysisPage() {
  return <Suspense fallback={<p role="status">加载中…</p>}><ClassAnalysis /></Suspense>;
}

function ClassAnalysis() {
  const { token, loading } = useAuth();
  const router = useRouter();
  const search = useSearchParams().toString();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [options, setOptions] = useState<ScopeOptions | null>(null);
  const [optionsError, setOptionsError] = useState(false);

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api.get<ScopeOptions>("/scores/class-analysis-options")
      .then((data) => { if (active) setOptions(data); })
      .catch(() => { if (active) setOptionsError(true); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    const query = new URLSearchParams(search);
    const exam = query.get("exam");
    const selected = query.getAll("selected_classes");
    const classroom = selected[0] || query.get("class_name");
    setReport(null);
    setError("");
    if (!exam || !classroom || selected.length > 1) {
      if (selected.length > 1) setError("单班分析只能选择一个班级。");
      return;
    }
    let active = true;
    api.get<{ data: Report }>("/scores/class-analysis-single", { exam, selected_classes: classroom })
      .then(({ data }) => { if (active) setReport(data); })
      .catch((reason: Error) => { if (active) setError(reason.message || "无法加载班级成绩分析。"); });
    return () => { active = false; };
  }, [token, search]);

  const query = new URLSearchParams(search);
  const exam = query.get("exam") || "";
  const selectedExam = options?.exams.find((item) => String(item.id) === exam);
  const year = query.get("academic_year") || selectedExam?.academic_year || report?.year || "";
  const cohort = query.get("grade_level") || selectedExam?.grade_level || report?.cohort || "";
  const classroom = query.get("selected_classes") || query.get("class_name") || "";
  const grades = options?.grades.filter((item) => item.academic_year === year) ?? [];
  const exams = options?.exams.filter((item) => item.academic_year === year && item.grade_level === cohort) ?? [];
  function classesFor(item: ScopeOptions["exams"][number] | undefined) {
    return options?.classes.filter((room) => item && room.cohort === item.grade_level &&
      (item.class_ids == null || item.class_ids.includes(room.id)))
      .sort((a, b) => a.class_name.localeCompare(b.class_name, "zh-CN", { numeric: true })) ?? [];
  }
  const classes = classesFor(selectedExam);
  const switchScope = (nextYear: string, nextGrade: string, nextExam = "", nextClass = "") => {
    const params = new URLSearchParams();
    if (nextYear) params.set("academic_year", nextYear);
    if (nextGrade) params.set("grade_level", nextGrade);
    if (nextExam) params.set("exam", nextExam);
    if (nextClass) params.set("selected_classes", nextClass);
    router.replace(`/analysis/class-grade/class?${params}`, { scroll: false });
  };

  return <div className="ui-page">
    <PageHeader title="班级成绩分析" icon={BarChart3}
      actions={[{ label: "返回选择", href: "/analysis/class-grade", icon: ArrowLeft }]} />
    <Panel title="选择分析范围" icon={Filter}>
      {optionsError ? <p role="alert" className="m-0 text-sm text-red-800">无法加载分析范围，请刷新后重试。</p> :
        <div className={styles.scopeFields}>
          <ScopeField label="学年" value={year} disabled={!options} onChange={(value) => switchScope(value, "")}
            options={options?.academic_years.map((item) => [item, item]) ?? []} />
          <ScopeField label="年级" value={cohort} disabled={!grades.length} onChange={(value) => switchScope(year, value)}
            options={grades.map((item) => [item.cohort, `${item.grade_level} · ${item.cohort}`])} />
          <ScopeField label="考试" value={exam} disabled={!exams.length} onChange={(value) => {
            const rooms = classesFor(exams.find((item) => String(item.id) === value));
            switchScope(year, cohort, value, rooms.length === 1 ? String(rooms[0].id) : "");
          }} options={exams.map((item) => [String(item.id), [item.date, item.name].filter(Boolean).join(" · ")])} />
          <ScopeField label="班级" value={classroom} disabled={!classes.length} onChange={(value) => switchScope(year, cohort, exam, value)}
            options={classes.map((item) => [String(item.id), item.class_name])} />
        </div>}
    </Panel>
    {error ? <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">{error}</p>
      : report ? <ReportContent key={search} report={report} />
      : <p role="status" className={styles.scopeNote}>{exam && classroom ? "加载中…" : "请选择考试和班级。"}</p>}
  </div>;
}

const levels = ["优秀", "良好", "及格", "未及格"];
const colors = ["#01876c", "#20c997", "#f7c447", "#d87974"];

function LevelChart({ measure }: { measure: Measure }) {
  if (!measure.count) return <p className={styles.empty}>暂无有效成绩。</p>;
  let end = 0;
  const stops = measure.levels.map((count, index) => {
    const start = end;
    end += count / measure.count * 100;
    return `${colors[index]} ${start}% ${end}%`;
  });
  return <div className={styles.pie}>
    <div aria-hidden="true" className={styles.pieRing} style={{ background: `conic-gradient(${stops.join(",")})` }}>
      <span>{measure.count}</span>
    </div>
    <ul className={styles.legend}>
      {levels.map((level, index) => <li key={level}>
        <span aria-hidden="true" style={{ background: colors[index] }} />{level} {measure.levels[index]} 人
      </li>)}
    </ul>
  </div>;
}

export function ReportContent({ report }: { report: Report }) {
  const [code, setCode] = useState("total");
  const [levelCode, setLevelCode] = useState("total");
  const [configuredBands, setConfiguredBands] = useState(false);
  const [sort, setSort] = useState({ key: "class", descending: false });
  const [band, setBand] = useState<Band | null>(null);
  const roster = useRef<HTMLElement>(null);
  const [total, ...subjects] = report.measures;
  const choices = report.measures.map((item): [string, string] => [item.code, item.name]);
  const measure = report.measures.find((item) => item.code === code) ?? total;
  const bands = configuredBands ? measure.configured_bands : measure.histogram_bands;
  const columns: { key: string; title: string; value: (item: Member) => number | null | undefined; score: boolean; subject?: boolean }[] = [
    { key: "total", title: "总分", value: (item: Member) => item.total, score: true },
    { key: "class", title: "班排", value: (item: Member) => item.rank, score: false },
    { key: "grade", title: "级排", value: (item: Member) => item.grade_rank, score: false },
    ...subjects.map(({ code, name }) => (
      { key: code, title: `${name} / 级排`, value: (item: Member) => item.scores[code], score: true, subject: true }
    )),
  ];
  const valueOf = (columns.find((item) => item.key === sort.key) ?? columns[1]).value;
  const memberIds = band ? new Set(band.ids) : null;
  const members = report.members.filter((item) => !memberIds || memberIds.has(item.id)).sort((a, b) => {
    const left = valueOf(a), right = valueOf(b);
    if (left == null) return right == null ? 0 : 1;
    if (right == null) return -1;
    return (sort.descending ? -1 : 1) * (left - right);
  });
  const number = (value: number | null | undefined) => value == null ? "—" : value.toFixed(report.decimals);
  const rate = (value: number | null) => value == null ? "—" : `${number(value)}%`;
  const pickBand = (item: Band | null) => {
    setBand(item);
    if (item) roster.current?.scrollIntoView?.({ block: "nearest" });
  };
  const metrics = [
    [report.historical ? "应考人数" : "有成绩记录人数", report.members.length],
    ["有效总分", total.count],
    ["平均总分", number(total.average)],
    ["最高总分", number(total.highest)],
    ["最低总分", number(total.lowest)],
  ];
  return <div className={styles.report}>
    <p className={styles.scopeNote}>
      <ClipboardList size={17} aria-hidden />
      <span><strong>{report.exam}</strong> · {[report.date, report.cohort, report.class_name].filter(Boolean).join(" · ")}
        {report.roster_source ? ` · 借用 ${report.roster_source.academic_year} 学年 ${report.roster_source.grade_level}名单，班级按借用时记录`
          : report.historical ? " · 按考试时应考名单统计" : " · 无历史名单，按当前班级与已有成绩统计"}</span>
    </p>
    <dl className={styles.metrics}>
      {metrics.map(([label, value]) => <div key={label} className={styles.metric}>
        <dt>{label}</dt><dd>{value}</dd>
      </div>)}
    </dl>
    <div className={styles.chartGrid}>
      <Radar measures={subjects} />
      <Panel title="科目平均分对比图" icon={BarChart3}>
        {subjects.some((item) => item.average != null) ? <div className={styles.averageList}>
          {subjects.map((item) => <div className={styles.averageRow} key={item.code}>
            <span>{item.name}</span>
            <div className={styles.track} aria-hidden="true">
              <div style={{ width: `${item.max ? Math.min(100, (item.average ?? 0) / item.max * 100) : 0}%` }} />
            </div>
            <span>{number(item.average)} / {item.max}</span>
          </div>)}
        </div> : <p className={styles.empty}>暂无有效成绩。</p>}
      </Panel>
      <Panel title="等级分布饼图" icon={PieChart}>
        <Picker ariaLabel="等级统计科目" value={levelCode} items={choices} onChange={setLevelCode} />
        <LevelChart measure={report.measures.find((item) => item.code === levelCode) ?? total} />
      </Panel>
      <Panel title="分数段分布" icon={BarChart3}>
        <Picker ariaLabel="分布科目" value={code} items={choices} onChange={(value) => { setCode(value); setBand(null); }} />
        <div className={styles.bandTools}>
          <label><input className="ui-check" type="checkbox" checked={configuredBands} onChange={(event) => {
            setConfiguredBands(event.target.checked); setBand(null);
          }} />按考试配置分段</label>
          {!!measure.count && <select className="ui-select" aria-label="按分段查看名单" value={band?.label ?? ""} onChange={(event) =>
            pickBand(bands.find((item) => item.label === event.target.value) ?? null)}>
            <option value="">全部分段</option>
            {bands.filter((item) => item.ids.length > 0).map((item) => <option key={item.label} value={item.label}>{item.label} · {item.ids.length} 人</option>)}
          </select>}
        </div>
        {measure.count ? <Histogram bands={bands} active={band} onSelect={(item) => pickBand(band === item ? null : item)} />
          : <p className={styles.empty}>暂无有效成绩。</p>}
      </Panel>
    </div>
    <Panel title="各科目统计" icon={Table2}>
      <div className={styles.tableScroll}><table className={styles.table}>
        <thead><tr>{["科目", "有效人数", "平均分", "最高分", "最低分", "优秀率", "良好率", "及格率", "低分率"].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{subjects.map((item) => <tr key={item.code}><th scope="row">{item.name}</th>
          {[item.count, number(item.average), number(item.highest), number(item.lowest), rate(item.rates.excellent), rate(item.rates.good), rate(item.rates.pass), rate(item.rates.low)].map((value, index) => <td key={index}>{value}</td>)}</tr>)}</tbody>
      </table></div>
      {!subjects.length && <p className={styles.empty}>暂无考试科目。</p>}
    </Panel>
    <section ref={roster} className={styles.roster}>
      <Panel title={band ? `${measure.name} ${band.label} 名单` : "学生详细成绩"} icon={Users}>
        {band && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm mb-3" onClick={() => setBand(null)}>查看全部</button>}
        {members.length ? <div className={`${styles.tableScroll} ${styles.rosterTable}`}><table className={styles.table}>
          <thead><tr><th scope="col">学号</th><th scope="col">姓名</th>{columns.map((column) => {
            const active = sort.key === column.key;
            const Icon = !active ? ArrowUpDown : sort.descending ? ArrowDown : ArrowUp;
            return <th scope="col" key={column.key} aria-sort={active ? sort.descending ? "descending" : "ascending" : undefined}>
              <button type="button" className={styles.sort} onClick={() => {
                setSort({ key: column.key, descending: active ? !sort.descending : column.score });
              }}>{column.title}<Icon size={13} aria-hidden="true" /></button>
            </th>;
          })}</tr></thead>
          <tbody>{members.map((item) => <tr key={item.id}><td>{item.student_id}</td><td>{item.name}</td>
            {columns.map((column) => <td key={column.key}>{column.subject ? <>
              {item.absent_subjects.includes(column.key) ? <span className={styles.absent}>缺考</span> : number(column.value(item))}
              <span className={styles.rank}> / {item.subject_ranks[column.key] ?? "—"}</span>
            </> : column.score ? number(column.value(item)) : column.value(item) ?? "—"}</td>)}</tr>)}</tbody>
        </table></div> : <p className={styles.empty}>暂无学生记录。</p>}
      </Panel>
    </section>
  </div>;
}
