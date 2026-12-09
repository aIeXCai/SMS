"use client";

import { ArrowLeft, BarChart3, ClipboardList, Filter, Layers, Table2, Users } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import PageHeader from "@/components/ui/PageHeader";
import { ClassAverageChart, Histogram, Panel, Picker, Radar, ScopeField, type Band } from "./report-ui";
import styles from "./class-report.module.css";

type Mode = "multi" | "grade";
type Rate = "excellent" | "good" | "pass" | "low";
type Metric = {
  count: number; average: number | null; highest: number | null; lowest: number | null;
  rates: Record<Rate, number | null>; pass_count: number;
  bands: Band[]; rank_bands: number[][]; legacy_bands?: Band[];
  histogram?: Band[]; buckets?: Record<string, number[]>;
  over_average?: number | null;
};
type Measure = { code: string; name: string; max: number };
type Group = { id: number; name: string; participants: number; metrics: Record<string, Metric>;
  mean_ranks: Record<string, number | null>; complete: number; failure_bands: number[][] };
type Member = { id: number; student_id: string; name: string; class_name: string; scores: Record<string, number>;
  ranks: Record<string, number>; absent: string[]; failures: string[]; incomplete: string[] };
type Report = {
  exam: string; date: string; year: string; cohort: string; decimals: number; historical: boolean;
  restricted: boolean; borrowed: boolean; participants: number; rules: Record<Rate, number>;
  measures: Measure[]; baseline: Record<string, Metric>; groups: Group[]; members: Member[];
};
type Options = { academic_years: string[]; grades: { academic_year: string; cohort: string; grade_level: string }[];
  exams: { id: number; name: string; date: string; academic_year: string; grade_level: string; class_ids: number[] | null }[];
  classes: { id: number; cohort: string; class_name: string }[] };
type Detail = { title: string; ids: number[]; code?: string; failures?: boolean };
type Formatter = (value: number | null | undefined) => string;

const rankLabels = ["前 5%", "前 5%–10%", "前 10%–20%", "中间 20%–80%", "后 80%–90%", "后 90%–100%", "无排名"];
const failLabels = ["1 科不及格", "2 科不及格", "3 科不及格", "4 科不及格", "5 科及以上", "成绩不完整"];
const rateLabels = { excellent: "优秀率", good: "良好率", pass: "及格率", low: "低分率" } as const;
const rateKeys = Object.keys(rateLabels) as Rate[];
const bandColors = ["#c5655c", "#df9950", "#c6a540", "#429788", "#3e8fbe", "#687db2", "#166b55"];
const legacyColors = ["#01876c", "#27a0b5", "#b88317", "#da8055", "#b8615e"];
const rateColors = ["#01876c", "#36a88d", "#5c9bcb", "#d87974"];

export default function ComparisonPage({ mode }: { mode: Mode }) {
  return <Suspense fallback={<p role="status">加载中…</p>}><Comparison mode={mode} /></Suspense>;
}

function Comparison({ mode }: { mode: Mode }) {
  const router = useRouter();
  const { token, loading, user } = useAuth();
  const search = useSearchParams().toString();
  const [options, setOptions] = useState<Options>();
  const [optionsError, setOptionsError] = useState("");
  const [result, setResult] = useState<{ key: string; report?: Report; error?: string }>();
  const query = new URLSearchParams(search);
  const exam = query.get("exam") || "";
  const selected = query.getAll("selected_classes");
  const activeExam = options?.exams.find((item) => String(item.id) === exam);
  const year = query.get("academic_year") || activeExam?.academic_year || "";
  const grade = query.get("grade_level") || activeExam?.grade_level || "";
  const grades = options?.grades.filter((item) => item.academic_year === year) ?? [];
  const exams = options?.exams.filter((item) => item.academic_year === year && item.grade_level === grade) ?? [];
  const rooms = (options?.classes ?? []).filter((room) => activeExam && room.cohort === activeExam.grade_level &&
    (activeExam.class_ids === null || activeExam.class_ids.includes(room.id)))
    .sort((a, b) => a.class_name.localeCompare(b.class_name, "zh-CN", { numeric: true }));
  const chosen = query.get("classes") === "none" ? [] : selected.length ? selected : rooms.map((room) => String(room.id));
  const ids = mode === "multi" ? chosen.join(",") : "";
  const blocked = mode === "grade" && user?.role === "subject_teacher";
  const ready = Boolean(exam && (mode === "grade" || ids));
  const key = `${mode}|${exam}|${ids}`;
  useEffect(() => {
    if (!loading && !token) router.replace("/login");
    else if (!loading && blocked) router.replace("/analysis/class-grade");
  }, [loading, token, blocked, router]);
  useEffect(() => {
    if (!token) return;
    let live = true;
    api.get<Options>("/scores/class-analysis-options").then((data) => { if (live) setOptions(data); })
      .catch((error: Error) => { if (live) setOptionsError(error.message); });
    return () => { live = false; };
  }, [token]);
  useEffect(() => {
    if (!token || !ready || blocked) return;
    let live = true;
    api.get<{ data: Report }>("/scores/class-analysis-comparison", {
      mode, exam, ...(ids ? { selected_classes: ids.split(",") } : {}),
    }).then(({ data }) => { if (live) setResult({ key, report: data }); })
      .catch((error: Error) => { if (live) setResult({ key, error: error.message }); });
    return () => { live = false; };
  }, [token, mode, exam, ids, ready, key, blocked]);

  const update = (nextYear: string, nextGrade = "", nextExam = "", nextRooms?: string[]) => {
    const params = new URLSearchParams();
    if (nextYear) params.set("academic_year", nextYear);
    if (nextGrade) params.set("grade_level", nextGrade);
    if (nextExam) params.set("exam", nextExam);
    if (nextRooms?.length === 0) params.set("classes", "none");
    nextRooms?.forEach((id) => params.append("selected_classes", id));
    router.replace(`/analysis/class-grade/${mode}?${params}`, { scroll: false });
  };
  if (!loading && (!token || blocked)) return null;
  const current = result?.key === key && ready ? result : undefined;
  return <div className="ui-page">
    <PageHeader title={mode === "multi" ? "多班成绩对比" : "年级成绩分析"} icon={mode === "multi" ? Layers : BarChart3}
      actions={[{ label: "返回选择", href: "/analysis/class-grade" }]} />
    <Panel title="选择分析范围" icon={Filter}>
      {optionsError && <p role="alert">{optionsError}</p>}
      <div className={styles.scopeFields}>
        <ScopeField label="学年" value={year} disabled={!options} onChange={(value) => update(value)}
          options={options?.academic_years.map((item) => [item, item]) ?? []} />
        <ScopeField label="年级" value={grade} disabled={!grades.length} onChange={(value) => update(year, value)}
          options={grades.map((item) => [item.cohort, `${item.grade_level} · ${item.cohort}`])} />
        <ScopeField label="考试" value={exam} disabled={!exams.length} onChange={(value) => update(year, grade, value)}
          options={exams.map((item) => [String(item.id), `${item.date} · ${item.name}`])} />
        {mode === "multi" && <div className="ui-field">
          <span className="ui-label">参与比较的班级</span>
          <details className={styles.classPicker}>
            <summary>{chosen.length && chosen.length === rooms.length ? `全部班级（${rooms.length}）` : chosen.length ? `已选 ${chosen.length} 个班级` : "请选择班级"}</summary>
            <div>
              <label><input className="ui-check" type="checkbox" checked={!!rooms.length && chosen.length === rooms.length}
                onChange={(event) => update(year, grade, exam, event.target.checked ? rooms.map((room) => String(room.id)) : [])} />全部班级</label>
              {rooms.map((room) => <label key={room.id}><input className="ui-check" type="checkbox" checked={chosen.includes(String(room.id))}
                onChange={(event) => update(year, grade, exam, event.target.checked ? [...chosen, String(room.id)] :
                  chosen.filter((id) => id !== String(room.id)))} />{room.class_name}</label>)}
            </div>
          </details>
        </div>}
      </div>
    </Panel>
    {current?.report ? <ReportBody key={key} mode={mode} report={current.report} /> :
      current?.error ? <p className={styles.scopeNote} role="alert">{current.error}</p> :
        <p className={styles.scopeNote} role="status">{ready ? "加载中…" : mode === "multi" ? "请选择考试及参与比较的班级。" : "请选择要分析的考试。"}</p>}
  </div>;
}

function DataTable({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  return <div className={styles.tableScroll} tabIndex={0}><table className={styles.table}>
    <thead><tr>{headers.map((item, index) => <th key={index} scope="col">{item}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{row.map((item, column) => <td key={column}>{item}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Note({ children }: { children: ReactNode }) {
  return <p className={styles.chartNote}>{children}</p>;
}

function Metrics({ items }: { items: [string, ReactNode][] }) {
  return <dl className={`${styles.metrics} ${styles.comparisonMetrics}`}>
    {items.map(([label, value]) => <div key={label} className={styles.metric}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function Meter({ label, value, max, text, color }: { label: string; value: number | null; max: number; text: ReactNode; color?: string }) {
  return <div className={styles.averageRow}><span>{label}</span><div className={styles.track} aria-hidden>
    <div style={{ width: `${max && value != null ? Math.min(100, Math.max(0, value / max * 100)) : 0}%`, backgroundColor: color }} />
  </div><span>{text}</span></div>;
}

function Legend({ labels, colors = bandColors }: { labels: string[]; colors?: string[] }) {
  return <ul className={`${styles.legend} ${styles.inlineLegend}`}>
    {labels.map((label, i) => <li key={label}><span style={{ backgroundColor: colors[i % colors.length] }} />{label}</li>)}
  </ul>;
}

function Segments({ label, bands, relative = 100, percentage, onPick, colors = bandColors }: {
  label: string; bands: Band[]; relative?: number; percentage?: boolean; onPick: (band: Band) => void; colors?: string[];
}) {
  const total = bands.reduce((acc, band) => acc + band.ids.length, 0);
  return <div className={styles.averageRow}><span>{label}</span>
    <div className={styles.segmentTrack}><div className={styles.segments} style={{ width: `${relative}%` }}>
      {bands.map((band, index) => {
        if (!band.ids.length) return null;
        const ratio = band.ids.length / total * 100;
        const title = `${label} · ${band.label} · ${band.ids.length} 人`;
        return <button type="button" key={band.label} style={{ width: `${ratio}%`, backgroundColor: colors[index % colors.length] }}
          aria-label={title} title={title} onClick={() => onPick(band)}>
          {ratio >= 14 ? percentage ? `${ratio.toFixed(0)}%` : band.ids.length : ""}
        </button>;
      })}
    </div></div><span>{total} 人</span></div>;
}

function ReportBody({ mode, report }: { mode: Mode; report: Report }) {
  const [filter, setFilter] = useState<Detail | null>(null);
  const [modal, setModal] = useState<Detail | null>(null);
  const details = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const fmt: Formatter = (value) => value == null ? "—" : Number(value).toFixed(report.decimals);
  const open = (detail: Detail) => {
    if (mode === "multi") setModal(detail);
    else { setFilter(detail); details.current?.scrollIntoView?.({ block: "start" }); }
  };
  useEffect(() => { if (modal && dialog.current && !dialog.current.open) dialog.current.showModal?.(); }, [modal]);
  return <div className={styles.report}>
    <p className={styles.scopeNote}><ClipboardList size={17} aria-hidden />
      <span><strong>{report.exam}</strong> · {report.date} · {report.cohort} · {report.borrowed ? "借用名单，班级按借用时记录" :
        report.historical ? "按考试名单统计" : "无历史名单，按当前班级统计"}
        {report.restricted ? " · 仅统计有权查看的班级" : ""}</span></p>
    {!report.groups.length && <p role="status" className={styles.empty}>该范围暂无可统计的班级。</p>}
    {report.groups.length > 0 && (mode === "multi" ? <Multi report={report} fmt={fmt} open={open} /> :
      <Grade report={report} fmt={fmt} open={open} openModal={setModal} />)}
    {mode === "grade" && <div ref={details} className={styles.roster}>
      <Panel title="学生详细数据" icon={Users}>
        {filter && <div className={styles.detailBar}><strong>{filter.title}（{filter.ids.length} 人）</strong>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setFilter(null)}>清除筛选</button></div>}
        <Roster report={report} fmt={fmt} filter={filter} />
      </Panel>
    </div>}
    {modal && <dialog ref={dialog} className={styles.dialog} onClose={() => setModal(null)} aria-label={modal.title}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.detailBar}><h3>{modal.title}（{modal.ids.length} 人）</h3>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setModal(null)}>关闭</button></div>
      <Roster report={report} fmt={fmt} filter={modal} compact />
    </dialog>}
  </div>;
}

function Roster({ report, fmt, filter, compact }: { report: Report; fmt: Formatter; filter: Detail | null; compact?: boolean }) {
  const [sort, setSort] = useState({ code: "rank", desc: false });
  const ids = filter ? new Set(filter.ids) : null;
  const code = filter?.code ?? "total";
  const subjects = report.measures.slice(1);
  const score = (member: Member, key: string) => member.absent.includes(key) ? "缺考" : fmt(member.scores[key]);
  const value = (row: Member) => sort.code === "rank" ? row.ranks[compact ? code : "total"] : row.scores[sort.code];
  const rows = report.members.filter((item) => !ids || ids.has(item.id)).sort((a, b) => {
    const left = value(a), right = value(b);
    return left == null ? right == null ? 0 : 1 : right == null ? -1 : (left - right) * (sort.desc ? -1 : 1);
  });
  if (!rows.length) return <p className={styles.empty}>暂无学生记录。</p>;
  if (compact) return <DataTable headers={["年级排名", "班级", "姓名", filter?.failures ? "总分" : "分数", ...(filter?.failures ? ["不及格／未录入科目"] : [])]}
    rows={rows.map((row) => [row.ranks[code] ?? "—", row.class_name, row.name, score(row, code),
      ...(filter?.failures ? [[...row.failures, ...row.incomplete.map((item) => `${item}（不完整）`)].join("、") || "—"] : [])])} />;
  const columns = [["total", "总分"], ["rank", "总分排名"], ...subjects.map((item) => [item.code, item.name])];
  return <div className={styles.tableScroll} tabIndex={0}><table className={styles.table}>
    <thead><tr>{["序号", "学号", "姓名", "班级"].map((label) => <th key={label} scope="col">{label}</th>)}
      {columns.map(([key, label]) => <th key={key} scope="col" aria-sort={sort.code === key ? sort.desc ? "descending" : "ascending" : undefined}>
        <button className={styles.sort} type="button" onClick={() => setSort({ code: key, desc: sort.code === key ? !sort.desc : key !== "rank" })}>
          {label} {sort.code === key ? sort.desc ? "↓" : "↑" : "↕"}</button></th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={row.id}><td>{i + 1}</td><td>{row.student_id}</td><td>{row.name}</td><td>{row.class_name}</td>
      <td>{score(row, "total")}</td><td>{row.ranks.total ?? "—"}</td>{subjects.map((item) => <td key={item.code}>{score(row, item.code)}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

function lead(value: number | null, digits: number, unit: string) {
  if (value == null) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)} ${unit}`;
}

function Multi({ report, fmt, open }: { report: Report; fmt: Formatter; open: (detail: Detail) => void }) {
  const [mean, setMean] = useState("total");
  const [gapCode, setGapCode] = useState("total");
  const [gapUnit, setGapUnit] = useState("points");
  const [bandCode, setBandCode] = useState("total");
  const [bandMode, setBandMode] = useState("count");
  const [bandView, setBandView] = useState("configured");
  const [rankCode, setRankCode] = useState("total");
  const [cell, setCell] = useState<{ group: Group; measure: Measure } | null>(null);
  const [matrixSort, setMatrixSort] = useState<{ code: string; desc: boolean }>();
  const { baseline, groups, measures } = report;
  const items: [string, string][] = measures.map((item) => [item.code, item.name]);
  const measure = (code: string) => measures.find((item) => item.code === code) ?? measures[0];
  const gap = (group: Group, code: string, pp: boolean) => {
    const mean = group.metrics[code].average, base = baseline[code].average, max = measure(code).max;
    return mean == null || base == null || (pp && !max) ? null : (mean - base) * (pp ? 100 / max : 1);
  };
  const differences = groups.map((group) => gap(group, gapCode, gapUnit === "pp"));
  const scale = Math.max(1, ...differences.map((value) => Math.abs(value ?? 0)));
  const getBands = (group: Group) => bandView === "legacy" ? group.metrics.total.legacy_bands ?? [] : group.metrics[bandCode].bands;
  const maxValid = Math.max(1, ...groups.map((item) => getBands(item).reduce((sum, band) => sum + band.ids.length, 0)));
  const values = groups.flatMap((item) => item.metrics.total.average ?? []);
  const sorted = matrixSort ? [...groups].sort((a, b) => {
    const x = gap(a, matrixSort.code, true), y = gap(b, matrixSort.code, true);
    return x == null ? y == null ? 0 : 1 : y == null ? -1 : (x - y) * (matrixSort.desc ? -1 : 1);
  }) : groups;
  const select = (value: string, fn: (value: string) => void, label?: string) => <Picker label={label} items={items} value={value} onChange={fn} />;
  const drill = (group: Group, title: string, ids: number[], code: string, failures = false) =>
    <button className={styles.textButton} type="button" disabled={!ids.length} onClick={() => open({ title: `${group.name} · ${title}`, ids, code, failures })}>{ids.length}</button>;
  return <>
    <Metrics items={[["比较班级", groups.length], ["参与人数", groups.reduce((acc, row) => acc + row.participants, 0)],
      ["考试科目数", measures.length - 1], ["最高班级均分", fmt(values.length ? Math.max(...values) : null)]]} />
    {groups.length === 1 && <p className={styles.scopeNote}>当前只选择了 1 个班级；可增加班级进行横向比较。</p>}
    <div className={styles.chartGrid}>
      <Panel title="班均分与最高分对比" icon={BarChart3}>
        {select(mean, setMean)}
        <Legend labels={["班级平均分", "班级最高分"]} colors={["#0a6049", "#d4a333"]} />
        <div className={styles.compareList}>{groups.map((group) => <div className={styles.metricGroup} key={group.id}>
          <strong>{group.name} <small>有效 {group.metrics[mean].count} 人</small></strong>
          <Meter label="均分" max={measure(mean).max} value={group.metrics[mean].average} text={fmt(group.metrics[mean].average)} />
          <Meter label="最高" max={measure(mean).max} value={group.metrics[mean].highest} text={fmt(group.metrics[mean].highest)} color="#d4a333" />
        </div>)}</div>
      </Panel>
      <Panel title="班均与年级均分差" icon={BarChart3}>
        <div className={styles.controls}>{select(gapCode, setGapCode)}
          <Picker label="显示单位" items={[["points", "原始分差（分）"], ["pp", "得分率差（百分点）"]]} value={gapUnit} onChange={setGapUnit} /></div>
        <Note>{report.restricted ? "基准仅包含当前账号可查看的班级。" : "年级基准包含本次考试完整名单。"}零轴右侧高于基准，左侧低于基准。</Note>
        <div className={styles.compareList}>{groups.map((group, i) => {
          const diff = differences[i], width = Math.abs(diff ?? 0) / scale * 49;
          return <div className={styles.averageRow} key={group.id}><span>{group.name}</span><div className={styles.axis}>
            <span style={{ left: `${diff != null && diff < 0 ? 50 - width : 50}%`, width: `${width}%`,
              backgroundColor: diff != null && diff < 0 ? "#c5655c" : "#01876c" }} />
          </div><span>{lead(diff, gapUnit === "pp" ? 1 : report.decimals, gapUnit === "pp" ? "pp" : "分")}</span></div>;
        })}</div>
      </Panel>
    </div>
    <Panel title="班级学科差距表" icon={Table2}>
      <Note>按百分点比较班级和年级基准，点击数值查看详情。</Note>
      <Legend labels={["明显高于（≥5pp）", "高于", "接近", "低于", "明显低于（≤-5pp）"]} colors={["#9fd7ba", "#d2eddf", "#eef3f0", "#fae6dc", "#f4c9bf"]} />
      <div className={styles.tableScroll} tabIndex={0}><table className={styles.table}>
        <thead><tr><th>班级</th><th>有效总分/应考</th>{measures.map((item) => <th key={item.code}
          aria-sort={matrixSort?.code === item.code ? matrixSort.desc ? "descending" : "ascending" : undefined}>
          <button className={styles.sort} type="button" onClick={() => setMatrixSort({ code: item.code, desc: matrixSort?.code === item.code ? !matrixSort.desc : false })}>{item.code === "total" ? "总分差" : item.name} ↕</button>
        </th>)}<th>重点关注科目</th></tr></thead>
        <tbody>{sorted.map((group) => {
          const weakest = measures.slice(1).map((item) => ({ ...item, value: gap(group, item.code, true) }))
            .filter((item) => item.value != null && item.value < 0).sort((a, b) => (a.value ?? 0) - (b.value ?? 0))[0];
          return <tr key={group.id}><th scope="row">{group.name}</th><td>{group.metrics.total.count}/{group.participants}</td>
            {measures.map((item) => {
              const diff = gap(group, item.code, true);
              const tone = diff == null || diff === 0 ? "neutral" : diff >= 5 ? "high" : diff > 0 ? "up" : diff <= -5 ? "low" : "down";
              return <td key={item.code}><button className={styles.heat} type="button" data-tone={tone}
                onClick={() => setCell({ group, measure: item })} aria-label={`${group.name} ${item.name} 查看详细数据`}>
                {lead(diff, 1, "pp")}<small>{group.mean_ranks[item.code] ? `第 ${group.mean_ranks[item.code]} 名` : "无名次"}</small></button></td>;
            })}<td>{weakest ? `${weakest.name} ${lead(weakest.value, 1, "pp")}` : "—"}</td></tr>;
        })}<tr><th scope="row">{report.restricted ? "授权范围" : "全年级"}</th><td>{baseline.total.count}/{report.participants}</td>
          {measures.map((item) => <td key={item.code}>{baseline[item.code].count ? "基准" : "—"}</td>)}<td>—</td></tr></tbody>
      </table></div>
      {cell && <div className={styles.cellDetail}>
        <div className={styles.detailBar}><strong>{cell.group.name} · {cell.measure.name}</strong>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setCell(null)}>收起</button></div>
        <DataTable headers={["本班有效人数", "本班均分", "基准均分", "得分率差", "该科班级名次", "总分班级名次", ...Object.values(rateLabels)]}
          rows={[[cell.group.metrics[cell.measure.code].count, fmt(cell.group.metrics[cell.measure.code].average), fmt(baseline[cell.measure.code].average),
            lead(gap(cell.group, cell.measure.code, true), 1, "pp"), cell.group.mean_ranks[cell.measure.code] ?? "—", cell.group.mean_ranks.total ?? "—",
            ...rateKeys.map((key) => percent(fmt, cell.group.metrics[cell.measure.code].rates[key]))]]} />
      </div>}
    </Panel>
    <Panel title="班级分数段与等级分布" icon={Layers}>
      <div className={styles.controls}>
        <Picker label="图表视图" items={[["configured", "考试分数段"], ["legacy", "原等级分布"]]} value={bandView} onChange={setBandView} />
        <Picker items={items} disabled={bandView === "legacy"} value={bandCode} onChange={setBandCode} />
        <Picker label="显示方式" items={[["count", "人数"], ["ratio", "占比"]]} value={bandMode} onChange={setBandMode} />
      </div>
      <Legend labels={getBands(groups[0]).map((band) => band.label)} colors={bandView === "legacy" ? legacyColors : bandColors} />
      <div className={styles.compareList}>{groups.map((group) => {
        const bands = getBands(group), count = bands.reduce((sum, band) => sum + band.ids.length, 0);
        return <Segments key={group.id} label={group.name} bands={bands} percentage={bandMode === "ratio"}
          colors={bandView === "legacy" ? legacyColors : bandColors} relative={bandMode === "ratio" ? 100 : count / maxValid * 100}
          onPick={(band) => open({ title: `${group.name} · ${band.label}`, ids: band.ids, code: bandView === "legacy" ? "total" : bandCode })} />;
      })}</div>
    </Panel>
    <ClassTable groups={groups} fmt={fmt} title="班级统计对比" measures={measures.slice(1)} baseline={baseline}
      participants={report.participants} restricted={report.restricted} />
    <Panel title="班级名次结构对比" icon={Users}>{select(rankCode, setRankCode)}
      <DataTable headers={["班级", "参与人数", "有效人数", ...rankLabels]} rows={groups.map((group) =>
        [<button key={group.id} className={styles.textButton} type="button" onClick={() => open({ title: group.name, code: rankCode,
          ids: group.metrics[rankCode].rank_bands.flat() })}>{group.name}</button>, group.participants, group.metrics[rankCode].count,
          ...group.metrics[rankCode].rank_bands.map((ids, i) => drill(group, rankLabels[i], ids, rankCode))])} />
    </Panel>
    <Panel title="多科不及格人数" icon={Users}>
      <DataTable headers={["班级", "参与人数", "完整成绩", ...failLabels]} rows={groups.map((group) =>
        [<button key={group.id} className={styles.textButton} type="button" onClick={() => open({ title: group.name, failures: true,
          ids: group.metrics.total.rank_bands.flat() })}>{group.name}</button>, group.participants, group.complete,
          ...group.failure_bands.map((ids, i) => drill(group, failLabels[i], ids, "total", true))])} />
    </Panel>
  </>;
}

function percent(fmt: Formatter, value: number | null) { return value == null ? "—" : `${fmt(value)}%`; }

function ClassTable({ groups, fmt, title, measures = [], baseline, participants, restricted }: {
  groups: Group[]; fmt: Formatter; title: string; measures?: Measure[]; baseline?: Report["baseline"]; participants?: number; restricted?: boolean;
}) {
  const [sort, setSort] = useState<{ key: number; desc: boolean }>();
  const stats = (metrics: Group["metrics"], rank?: number | null) => {
    const total = metrics.total;
    return [total.average, total.highest, total.lowest, ...rateKeys.slice(0, baseline ? 4 : 3).map((key) => total.rates[key]),
      ...(baseline ? [total.over_average, rank, ...measures.map((item) => metrics[item.code].average)] : [])];
  };
  const labels = ["平均总分", "最高分", "最低分", ...Object.values(rateLabels).slice(0, baseline ? 4 : 3),
    ...(baseline ? ["超均率", "班级名次", ...measures.map((item) => `${item.name}均分`)] : [])];
  const rows = groups.map((group) => ({ name: group.name, participants: group.participants, metrics: group.metrics,
    cells: stats(group.metrics, group.mean_ranks.total) }));
  if (sort) rows.sort((a, b) => {
    const x = a.cells[sort.key], y = b.cells[sort.key];
    return x == null ? y == null ? 0 : 1 : y == null ? -1 : (x - y) * (sort.desc ? -1 : 1);
  });
  if (baseline) rows.push({ name: restricted ? "授权范围" : "全年级", participants: participants ?? 0, metrics: baseline, cells: stats(baseline) });
  return <Panel title={title} icon={Table2}>
    <div className={styles.tableScroll} tabIndex={0}><table className={styles.table}>
      <thead><tr>{["班级", "参与人数", "有效总分"].map((label) => <th key={label} scope="col">{label}</th>)}
        {labels.map((label, i) => <th key={label} scope="col" aria-sort={sort?.key === i ? sort.desc ? "descending" : "ascending" : undefined}>
          <button className={styles.sort} type="button" onClick={() => setSort({ key: i, desc: sort?.key === i ? !sort.desc : i === 8 ? false : true })}>
            {label} {sort?.key === i ? sort.desc ? "↓" : "↑" : "↕"}</button></th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.name}><th scope="row">{row.name}</th><td>{row.participants}</td><td>{row.metrics.total.count}</td>
        {row.cells.map((value, i) => <td key={labels[i]}>{labels[i].endsWith("率") ? percent(fmt, value ?? null) :
          labels[i] === "班级名次" ? value ?? "—" : fmt(value)}</td>)}</tr>)}</tbody>
    </table></div>
  </Panel>;
}

function Grade({ report, fmt, open, openModal }: {
  report: Report; fmt: Formatter; open: (detail: Detail) => void; openModal: (detail: Detail) => void;
}) {
  const { baseline, measures, groups } = report;
  const subjects = measures.slice(1);
  const [visible, setVisible] = useState(() => subjects.map((item) => item.code));
  const [meanCode, setMeanCode] = useState("total");
  const [rankCode, setRankCode] = useState("total");
  const [histCode, setHistCode] = useState("total");
  const classAverages = useMemo(() => groups.map((group) => ({ label: group.name, value: group.metrics[meanCode].average })), [groups, meanCode]);
  const shown = measures.filter((item) => item.code === "total" || visible.includes(item.code));
  const items: [string, string][] = measures.map((item) => [item.code, item.name]);
  const total = baseline.total;
  const pick = (item: Measure, label: string, ids: number[]) => open({ code: item.code, title: `${item.name} · ${label}`, ids });
  const drill = (item: Measure, key: string, label: string, value: ReactNode) => {
    const ids = baseline[item.code].buckets?.[key] ?? [];
    return ids.length ? <button type="button" className={styles.textButton} aria-label={`${item.name} ${label} 查看学生`}
      onClick={() => pick(item, label, ids)}>{value}</button> : value;
  };
  const all = !!subjects.length && visible.length === subjects.length;
  const rankItems = items.filter(([key]) => key === "total" || visible.includes(key));
  const displayedRank = rankItems.some(([key]) => key === rankCode) ? rankCode : "total";
  const plotHeight = Math.max(300, shown.length * 32);
  return <>
    <Panel title="考试概览" icon={ClipboardList}>
      <Note>低分线：{report.rules.low}%。科目勾选仅改变概览展示，不改变总分和年级排名。</Note>
      <div className={styles.subjectChecks}><strong>展示科目</strong><label>
        <input className="ui-check" type="checkbox" checked={all} onChange={() => setVisible(all ? [] : subjects.map((item) => item.code))} />全部科目
      </label>{subjects.map((item) => <label key={item.code}><input className="ui-check" type="checkbox" checked={visible.includes(item.code)}
        onChange={(event) => setVisible(event.target.checked ? [...visible, item.code] : visible.filter((code) => code !== item.code))} />{item.name}</label>)}</div>
      <DataTable headers={["科目", "满分", "参与", "有效", "平均分", "最高分", "最低分", ...Object.values(rateLabels)]}
        rows={shown.map((item) => {
          const metric = baseline[item.code];
          return [item.name, item.max, report.participants, drill(item, "valid", "有效人数", metric.count), fmt(metric.average),
            drill(item, "highest", "最高分", fmt(metric.highest)), drill(item, "lowest", "最低分", fmt(metric.lowest)),
            ...rateKeys.map((key) => drill(item, key, rateLabels[key], percent(fmt, metric.rates[key])))];
        })} />
    </Panel>
    <Metrics items={[["参与人数", report.participants], ["有效总分", total.count], ["年级平均总分", fmt(total.average)],
      ["最高总分", fmt(total.highest)], ["最低总分", fmt(total.lowest)], ["总分及格人数", total.pass_count]]} />
    <div className={styles.chartGrid}>
      <Panel title="总分与各科分数段分布" icon={BarChart3}>
        <div className={styles.plotControls}><Legend labels={total.bands.map((band) => band.label)} /></div>
        <div className={`${styles.compareList} ${styles.distributionPlot}`}
          style={{ "--plot-height": `${plotHeight}px`, "--plot-rows": shown.length } as CSSProperties}>{shown.map((item) => <Segments key={item.code} label={item.name} bands={baseline[item.code].bands}
          onPick={(band) => pick(item, band.label, band.ids)} />)}</div>
      </Panel>
      <Panel title="各班平均分对比" icon={BarChart3}>
        <div className={styles.plotControls}><Picker items={items} value={meanCode} onChange={setMeanCode} /></div>
        <ClassAverageChart height={plotHeight} decimals={report.decimals} rows={classAverages} />
      </Panel>
      <Radar title="年级科目平均分雷达图" measures={subjects.map((item) => ({ ...item, average: baseline[item.code].average }))} />
      <Panel title="年级学科得分分布" icon={BarChart3}>
        <Picker items={items} value={histCode} onChange={setHistCode} />
        {baseline[histCode].count ? <Histogram bands={baseline[histCode].histogram ?? []} active={null}
          onSelect={(band) => pick(measures.find((item) => item.code === histCode)!, band.label, band.ids)} />
          : <p className={styles.empty}>暂无有效成绩。</p>}
      </Panel>
    </div>
    <div className={`${styles.chartGrid} ${styles.subjectPair}`} style={{ "--subject-rows": shown.length } as CSSProperties}>
      <Panel title="各科三率与低分率" icon={BarChart3}>
        {shown.map((item) => <div className={styles.metricGroup} key={item.code}><strong>{item.name} · 有效 {baseline[item.code].count} 人</strong>
          {rateKeys.map((key, index) => <Meter key={key} label={rateLabels[key]} max={100} value={baseline[item.code].rates[key]}
            text={percent(fmt, baseline[item.code].rates[key])} color={rateColors[index]} />)}</div>)}
      </Panel>
      <Panel title="各科平均／最高／最低对比" icon={BarChart3}>
        {shown.map((item) => <div className={styles.metricGroup} key={item.code}><strong>{item.name}（满分 {item.max}）</strong>
          {(["average", "highest", "lowest"] as const).map((key, index) => <Meter key={key} label={["平均", "最高", "最低"][index]} max={item.max}
            value={baseline[item.code][key]} text={fmt(baseline[item.code][key])} color={["#01876c", "#d4a333", "#598bc1"][index]} />)}</div>)}
      </Panel>
    </div>
    <Panel title="学生年级名次结构" icon={Users}>
      <Picker label="查看科目" items={rankItems} value={displayedRank} onChange={setRankCode} />
      <DataTable headers={["位次段", "人数", "占有效排名", "查看"]} rows={baseline[displayedRank].rank_bands.map((ids, i) =>
        [rankLabels[i], `${ids.length} 人`, i === rankLabels.length - 1 || !baseline[displayedRank].count ? "—" : percent(fmt, ids.length / baseline[displayedRank].count * 100),
          <button key={rankLabels[i]} type="button" className={styles.textButton} disabled={!ids.length}
            onClick={() => openModal({ title: `${rankItems.find(([key]) => key === displayedRank)?.[1]} · ${rankLabels[i]}`, ids, code: displayedRank })}>查看学生</button>])} />
    </Panel>
    <ClassTable title="各班统计" groups={groups} fmt={fmt} />
  </>;
}
