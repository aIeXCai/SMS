"use client";

import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ClipboardList, Percent, TrendingUp, TriangleAlert, Users, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import Chart from "@/lib/chart";
import PageHeader from "@/components/ui/PageHeader";
import { Panel, Picker } from "../../class-grade/report-ui";
import styles from "../../class-grade/class-report.module.css";
import { examOptions, type Failure, type RankKind, type Rate, type Report, type TrendPoint } from "../types";

const rateNames: Record<Rate, string> = { pass: "及格率", good: "良好率", excellent: "优秀率", low: "低分率" };
const rateColors: Record<Rate, string> = { pass: "#2779b6", good: "#258b70", excellent: "#b27717", low: "#cb4f55" };
const fmt = (value: number | null | undefined, percent = false) => value == null ? "—" : `${value.toFixed(percent ? 1 : 2)}${percent ? "%" : ""}`;

export default function TrendDetail() {
  return <Suspense fallback={<p role="status">加载中…</p>}><Detail /></Suspense>;
}

function Detail() {
  const search = useSearchParams().toString();
  const { token, loading } = useAuth();
  const router = useRouter();
  const [result, setResult] = useState<{ key: string; report?: Report; error?: string }>();
  const query = new URLSearchParams(search);
  const cohort = query.get("cohort");
  const room = query.get("class_name") || "全年级";
  const valid = !!(cohort && query.get("start") && query.get("end"));
  useEffect(() => { if (!loading && !token) router.replace("/login"); }, [loading, token, router]);
  useEffect(() => {
    if (!token || !valid) return;
    let alive = true;
    const params = new URLSearchParams(search);
    api.get<Report>("/scores/trend-analysis", Object.fromEntries(params)).then((report) => {
      if (alive) setResult({ key: search, report });
    }).catch((err: Error) => { if (alive) setResult({ key: search, error: err.message }); });
    return () => { alive = false; };
  }, [search, token, valid]);
  const current = result?.key === search ? result : undefined;
  return <div className="ui-page">
    <PageHeader title="历次趋势" icon={TrendingUp} actions={[{ label: "返回筛选", icon: ArrowLeft, href: `/analysis/trend${valid ? `?${search}` : ""}` }]} />
    {!valid ? <p className={styles.empty} role="alert">请先选择年级和起止考试。</p> : current?.report ?
      <Results key={search} report={current.report} scope={`${cohort} · ${room}`} /> : current?.error ?
      <p className={styles.empty} role="alert">{current.error}</p> : <p className={styles.empty} role="status">加载中…</p>}
  </div>;
}

function Table({ headers, rows, sortable }: { headers: string[]; rows: ReactNode[][]; sortable?: { index: number; asc: boolean; toggle: () => void } }) {
  return <div className={styles.tableScroll} tabIndex={0}><table className={styles.table}>
    <thead><tr>{headers.map((label, i) => <th key={label} scope="col" aria-sort={sortable?.index === i ? (sortable.asc ? "ascending" : "descending") : undefined}>
      {sortable?.index === i ? <button className={styles.sort} type="button" onClick={sortable.toggle}>{label} {sortable.asc ? "▲" : "▼"}</button> : label}
    </th>)}</tr></thead>
    <tbody>{rows.length ? rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>) :
      <tr><td colSpan={headers.length}>暂无数据</td></tr>}</tbody>
  </table></div>;
}

function TrendLine({ points, code, field }: { points: TrendPoint[]; code: string; field: "mean" | "mean_rate" | Rate }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = useMemo(() => points.map((p) => {
    const metric = p.metrics[code];
    return (field === "mean" || field === "mean_rate" ? metric?.[field] : metric?.rates[field]) ?? null;
  }), [points, code, field]);
  const raw = field === "mean", mean = raw || field === "mean_rate";
  const title = raw ? "平均分" : field === "mean_rate" ? "平均得分率" : rateNames[field];
  const color = mean ? "#0a6049" : rateColors[field];
  useEffect(() => {
    if (!ref.current) return;
    const values = data.filter((x): x is number => x !== null);
    if (!values.length) return;
    const lo = Math.min(...values), hi = Math.max(...values);
    const padding = Math.max(raw ? 5 : 3, (hi - lo) * .2);
    const min = field === "mean_rate" ? 0 : Math.max(0, Math.floor((lo - padding) / 10) * 10);
    const upper = Math.max(min + 10, Math.ceil((hi + padding) / 10) * 10);
    const max = field === "mean_rate" ? 100 : raw ? upper : Math.min(100, upper);
    const chart = new Chart(ref.current, {
      type: "line",
      data: { labels: points.map((p) => [p.name.slice(0, 9), p.date.slice(5)]), datasets: [{
        label: title, data, borderColor: color, pointBackgroundColor: color, pointRadius: 4, tension: .35,
        backgroundColor: "#e3f2e9", fill: mean && "start", spanGaps: false,
      }] },
      options: { responsive: true, maintainAspectRatio: false, animation: false,
        layout: { padding: { top: 14, left: 16, right: 20 } },
        scales: { x: { grid: { display: false }, offset: true, ticks: { autoSkip: false, maxRotation: 0 } },
          y: { min, max, ticks: { maxTicksLimit: 5, callback: (value) => `${value}${raw ? "" : "%"}` } } },
        plugins: { legend: { display: false }, datalabels: { color, anchor: "end", align: "top", formatter: (v: number | null) => v === null ? "" : fmt(v, !raw) },
          tooltip: { callbacks: { title: ([entry]) => `${points[entry.dataIndex].date} · ${points[entry.dataIndex].name}`,
            label: (entry) => `${title}：${fmt(entry.parsed.y, !raw)}`,
            afterLabel: ({ dataIndex }) => { const p = points[dataIndex], m = p.metrics[code];
              return [`参与 ${p.participants} 人，有效 ${m.valid} 人`, `满分 ${fmt(m.max)}${field === "mean_rate" ? `；原始均分 ${fmt(m.mean)}` : ""}`, p.rules]; } } } },
      },
    });
    return () => chart.destroy();
  }, [points, code, field, data, color, raw, mean, title]);
  if (data.every((value) => value === null)) return <p className={styles.empty}>所选范围暂无有效成绩。</p>;
  return <div className={styles.chartScroll}><div className={styles.chart} style={{ minWidth: points.length * 108 + 50 }}>
    <canvas ref={ref} role="img" aria-label={`${title}：${points.map((p, i) => `${p.name} ${fmt(data[i], !raw)}`).join("；")}`} />
  </div></div>;
}

function Results({ report, scope }: { report: Report; scope: string }) {
  const { points, subjects } = report;
  const [meanSubject, setMeanSubject] = useState("total");
  const [rateSubject, setRateSubject] = useState("total");
  const [mode, setMode] = useState("mean");
  const [rate, setRate] = useState<Rate>("pass");
  const latest = points[points.length - 1];
  const valid = points.map((p) => p.metrics[meanSubject]).filter((m) => m && m.mean !== null);
  const mixed = new Set(valid.map((m) => JSON.stringify(m.signature))).size > 1;
  const maxima = [...new Set(valid.map((m) => m.max))];
  const kpis: [string, ReactNode][] = [["考试次数", points.length], ["最近参与人数", latest.participants],
    ["最近有效人数", latest.metrics.total.valid], ["最近平均得分率", fmt(latest.metrics.total.mean_rate, true)]];
  return <div className={styles.report}>
    <p className={styles.scopeNote}>{scope} · {points.length} 次考试。历史班级按考试时名称筛选，名次按当次授权范围计算。
      {points.some((p) => !p.historical) && " 无历史名单的考试按当前班级及已有成绩统计。"}</p>
    <dl className={`${styles.metrics} ${styles.comparisonMetrics}`}>{kpis.map(([label, value]) => <div key={label} className={styles.metric}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <Panel title="考试口径与样本" icon={ClipboardList}>
      <Table headers={["考试", "日期", "参与人数", "有效人数", "满分", "平均分", "平均得分率", "当次规则"]}
        rows={points.map((p) => [p.name, p.date, p.participants, p.metrics.total.valid, fmt(p.metrics.total.max),
          fmt(p.metrics.total.mean), fmt(p.metrics.total.mean_rate, true), p.rules])} />
    </Panel>
    <div className={`${styles.chartGrid} ${styles.trendCharts}`}>
      <Panel title="平均分变化趋势" icon={TrendingUp}>
        <div className={styles.controls}>
          <Picker label="查看科目" ariaLabel="均分查看科目" items={subjects} value={meanSubject} onChange={setMeanSubject} />
          <Picker label="查看方式" items={[["mean", "原始均分"], ["mean_rate", "平均得分率"]]} value={mode} onChange={setMode} />
        </div>
        <p className={styles.chartNote}>{maxima.length > 1 && `所选考试满分：${maxima.join("、")} 分。`}{mode === "mean_rate" ?
          `平均得分率＝均分 ÷ 当次满分。缺少有效成绩时断线。${mixed && meanSubject === "total" ? "计分科目或满分不同，得分率仅供参考。" : ""}` :
          mixed ? "计分科目或满分有变化，可切换到平均得分率查看。" : "各点为当次有效成绩的平均分，缺少有效成绩时断线。"}</p>
        <TrendLine points={points} code={meanSubject} field={mode === "mean" ? "mean" : "mean_rate"} />
      </Panel>
      <Panel title="三率与低分率变化趋势" icon={Percent}>
        <div className={styles.controls}>
          <Picker label="查看科目" ariaLabel="达线率查看科目" items={subjects} value={rateSubject} onChange={setRateSubject} />
          <Picker label="查看指标" items={Object.entries(rateNames)} value={rate} onChange={(value) => setRate(value as Rate)} />
        </div>
        <p className={styles.chartNote}>按当次有效人数及考试阈值计算；纵轴随所选指标调整。</p>
        <TrendLine points={points} code={rateSubject} field={rate} />
      </Panel>
    </div>
    {points.length > 1 ? <Lists report={report} /> : <p className={styles.empty}>选择至少两次考试，可查看名次进退和连续不及格名单。</p>}
  </div>;
}

function Lists({ report }: { report: Report }) {
  const { points, subjects, rank_rows: ranks, students, thresholds } = report;
  const options = examOptions(points);
  const [before, setBefore] = useState(options[0][0]);
  const [after, setAfter] = useState(options[options.length - 1][0]);
  const [kind, setKind] = useState<RankKind>("grade");
  const [threshold, setThreshold] = useState(thresholds.grade);
  const [rankAsc, setRankAsc] = useState(false);
  const [failureAsc, setFailureAsc] = useState(false);
  const [subject, setSubject] = useState("total");
  const [evidence, setEvidence] = useState<Failure>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (evidence && !dialog.current?.open) dialog.current?.showModal(); }, [evidence]);
  const first = options.findIndex(([id]) => id === before), last = options.findIndex(([id]) => id === after);
  const movements = first >= last ? [] : Object.entries(ranks[last]).flatMap(([id, row]) => {
    const old = ranks[first][id];
    if (!old || row.class_name === null) return [];
    const start = old[kind], end = row[kind];
    return [{ id, name: students[id], room: row.class_name, start, end, change: start === null || end === null ? null : start - end }];
  }).sort((a, b) => Number(a.change === null) - Number(b.change === null) || ((a.change ?? 0) - (b.change ?? 0)) * (rankAsc ? 1 : -1) || a.name.localeCompare(b.name, "zh-CN"));
  const label = subjects.find(([code]) => code === subject)?.[1];
  const failures = report.failures.filter((row) => row.code === subject).sort((a, b) => (a.count - b.count) * (failureAsc ? 1 : -1) || a.name.localeCompare(b.name, "zh-CN"));
  return <div className={`${styles.chartGrid} ${styles.trendLists}`}>
    <Panel title="两次考试名次进退" icon={Users}>
      <div className={styles.trendListControls}>
        <Picker label="基准考试" items={options} value={before} onChange={setBefore} />
        <Picker label="当前考试" items={options} value={after} onChange={setAfter} />
        <Picker label="排名口径" items={[["grade", "年级排名"], ["class", "班级排名"]]} value={kind} onChange={(value) => {
          const next = value as RankKind; setKind(next); setThreshold(thresholds[next]);
        }} />
        <label className="ui-field"><span className="ui-label">进退预警阈值（名，0 关闭）</span>
          <input className="ui-input" type="number" min={0} max={100000} step={1} value={threshold}
            onChange={(e) => setThreshold(Math.min(100000, Math.max(0, Math.trunc(Number(e.target.value) || 0))))} />
        </label>
      </div>
      {first >= last ? <p className={styles.empty}>当前考试须晚于基准考试。</p> :
        <Table headers={["学生", "班级", "基准名次", "当前名次", "进退", "预警"]} sortable={{ index: 4, asc: rankAsc, toggle: () => setRankAsc(!rankAsc) }}
          rows={movements.map(({ name, room, start, end, change }) => [name, room, start ?? "—", end ?? "—",
            change == null ? "—" : change > 0 ? `+${change}` : change,
            threshold && change !== null && Math.abs(change) >= threshold ? (change > 0 ? "显著进步" : "显著退步") : "—"])} />}
    </Panel>
    <Panel title="连续不及格名单" icon={TriangleAlert}>
      <div className={styles.trendListControls}>
        <p className={styles.chartNote}>从区间最后一次考试向前统计。缺考、未录入、总分科目不完整或未设此科会中断记录。</p>
        <Picker label="查看科目" ariaLabel="连续不及格查看科目" items={subjects} value={subject} onChange={setSubject} />
      </div>
      <Table headers={["学生", "班级", "科目", "连续次数", "逐次成绩"]} sortable={{ index: 3, asc: failureAsc, toggle: () => setFailureAsc(!failureAsc) }}
        rows={failures.map((row) => [row.name, row.class_name, label, row.count,
          <button key="evidence" type="button" className={styles.textButton} aria-label={`查看${row.name}${label}连续不及格成绩`} onClick={() => setEvidence(row)}>查看详情</button>])} />
    </Panel>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="trend-evidence-title" onClose={() => setEvidence(undefined)}>
      {evidence && <><div className={styles.detailBar}><h3 id="trend-evidence-title">{evidence.name} · {label} · 连续 {evidence.count} 次不及格</h3>
        <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" aria-label="关闭" onClick={() => dialog.current?.close()}><X size={17} /></button></div>
        <Table headers={["考试", "实际成绩", "当次及格线"]} rows={evidence.evidence.map((e) => [e.exam, fmt(e.score), fmt(e.pass)])} /></>}
    </dialog>
  </div>;
}
