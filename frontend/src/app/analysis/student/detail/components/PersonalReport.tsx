"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Award, BarChart3, ClipboardList, ListChecks, Target, TrendingUp } from "lucide-react";
import Chart from "@/lib/chart";
import { Panel, Picker } from "../../../class-grade/report-ui";
import styles from "../../../class-grade/class-report.module.css";
import StudentTrendChart from "./StudentTrendChart";
import ExportButton from "./ExportButton";
import type { AnalysisData, ExamData, SubjectScore } from "./types";

const fmt = (value?: number | null, digits = 2) => value == null ? "—" : value.toFixed(digits);
const rank = (value?: number | null) => value ?? "—";
const rate = (value?: number | null) => value == null ? "—" : `${fmt(value, 1)}%`;
const delta = (a?: number | null, b?: number | null) => a == null || b == null ? null : a - b;
const ratio = (score?: number | null, max?: number) => score == null || !max ? null : score / max * 100;
const movement = (value: number | null, unit = "") => value == null ? "—" : `${value > 0 ? "↑" : value < 0 ? "↓" : "→"} ${fmt(Math.abs(value), unit ? 1 : 0)}${unit}`;
const effective = (score?: SubjectScore) => score?.effective_value === undefined ? score?.score_value : score.effective_value;
const statusScore = (score: SubjectScore) => score.status === "unrecorded" ? "未录入" : score.status === "absent" ? "缺考" : fmt(score.score_value);
const examItems = (exams: ExamData[]): [string, string][] => [...exams].reverse().map((exam) => [String(exam.id), `${exam.exam_date ?? ""} · ${exam.name}`]);

function total(exam: ExamData): SubjectScore {
  return { subject_name: "total", label: "总分", score_value: exam.total_score, full_score: exam.total_full_score ?? 0,
    grade_rank: exam.grade_total_rank, class_rank: exam.class_total_rank, ...exam.total_metric };
}

function Table({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  return <div className={styles.tableScroll} tabIndex={0}><table className={styles.table}>
    <thead><tr>{headers.map((header, i) => <th scope="col" key={i}>{header}</th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Metrics({ values }: { values: [string, ReactNode][] }) {
  return <dl className={`${styles.metrics} ${styles.comparisonMetrics}`}>
    {values.map(([label, value]) => <div key={label} className={styles.metric}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

type Scope = "grade" | "class";

function ExamChart({ exam, scope, kind }: { exam: ExamData; scope: Scope; kind: "rank" | "radar" }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pool = scope === "class" ? exam.class_participants : exam.grade_participants;
  const baseline = scope === "class" ? exam.class_total_rank : exam.grade_total_rank;
  const valid = exam.scores.some((s) => kind === "rank" ? s[`${scope}_rank`] != null : s.score_value != null);
  useEffect(() => {
    if (!canvas.current || !valid) return;
    const labels = exam.scores.map((score) => score.label || score.subject_name);
    const chart = kind === "rank" ? new Chart(canvas.current, {
      type: "line",
      data: { labels, datasets: [
        { label: "科目排名", data: exam.scores.map((s) => s[`${scope}_rank`]), borderColor: "#0a6049", tension: .35,
          pointBackgroundColor: "#fff", pointBorderWidth: 2, pointRadius: 5, spanGaps: false },
        { label: "总分排名基准", data: labels.map(() => baseline), borderColor: "#b5684e", borderDash: [6, 5], pointRadius: 0,
          datalabels: { display: ({ dataIndex }) => baseline != null && dataIndex === labels.length - 1,
            color: "#924b38", align: "right", anchor: "center", offset: 6, font: { weight: "bold" } } },
      ] },
      options: { animation: false, maintainAspectRatio: false, layout: { padding: { top: 14, right: baseline == null ? 0 : Math.max(25, String(baseline).length * 8 + 8) } },
        scales: { y: { reverse: true, min: 1, suggestedMax: Math.max(2, pool ?? 0), ticks: { precision: 0, maxTicksLimit: 5 } },
          x: { offset: true, ticks: { maxRotation: 0 } } },
        plugins: { datalabels: { display: ({ datasetIndex }) => datasetIndex === 0, color: "#0a6049", align: "top" } },
      },
    }) : new Chart(canvas.current, {
      type: "radar",
      data: { labels, datasets: [
        { label: "学生得分率", data: exam.scores.map((s) => ratio(s.score_value, s.full_score)), borderColor: "#01876c", backgroundColor: "#01876c26" },
        { label: scope === "class" ? "考试时班级均分得分率" : "年级均分得分率", data: exam.scores.map((s) => ratio(s[`${scope}_mean`], s.full_score)),
          borderColor: "#b27920", backgroundColor: "#b2792018", borderDash: [5, 4] },
      ] },
      options: { animation: false, maintainAspectRatio: false, scales: { r: { min: 0, max: 100, ticks: { stepSize: 25 } } },
        plugins: { datalabels: { display: false }, tooltip: { callbacks: { label: (item) => `${item.dataset.label}：${rate(item.parsed.r)}` } } } },
    });
    return () => chart.destroy();
  }, [exam, kind, scope, baseline, pool, valid]);
  return valid && (kind === "rank" || exam.scores.length >= 3) ? <div className={styles.chart}><canvas ref={canvas} role="img"
    aria-label={kind === "rank" ? `各科排名；总分排名基准 ${rank(baseline)}` : "学生得分率与考试均分得分率对照"} /></div> :
    <p className={styles.empty}>{kind === "rank" ? "本次考试没有有效的科目排名。" : "雷达图需要至少三门科目及有效成绩。"}</p>;
}

function position(exam: ExamData, score: SubjectScore) {
  const t = total(exam);
  const subject = ratio(score.grade_rank, score.grade_valid), overall = ratio(t.grade_rank, t.grade_valid);
  const change = delta(overall, subject);
  const enough = (score.grade_valid ?? 0) >= 10 && (t.grade_valid ?? 0) >= 10;
  return { subject, overall, change, eligible: enough && change !== null,
    reason: !enough ? "有效排名人数不足 10" : change === null ? "缺少有效排名" : Math.abs(change) < 10 ? "相差不足 10 个百分点" : `相差 ${fmt(Math.abs(change), 1)} 个百分点` };
}

function CurrentExam({ exam, earlier, student, selector }: {
  exam: ExamData; earlier: ExamData[]; student: AnalysisData["student_info"]; selector: ReactNode;
}) {
  const [rankScope, setRankScope] = useState<Scope>("grade");
  const [radarScope, setRadarScope] = useState<Scope>("class");
  const [compare, setCompare] = useState("");
  const [threshold, setThreshold] = useState(10);
  const prior = earlier.find((e) => String(e.id) === compare);
  const positions = exam.scores.map((score) => ({ score, ...position(exam, score) }));
  return <>
    <div className={styles.personalModuleTitle}>
      <h2>本次考试分析</h2>
      <div className={styles.personalModuleActions}>
        {selector}
        <ExportButton mode="current" studentId={String(student.id)} studentInfo={student}
          examId={exam.id} compareId={compare} threshold={threshold} />
      </div>
    </div>
    <Metrics values={[["考试", exam.name], ["总分", fmt(exam.total_score)], ["总分班排", rank(exam.class_total_rank)], ["总分级排", rank(exam.grade_total_rank)]]} />
    <div className={styles.chartGrid}>
      <Panel title="单科排名贡献分析" icon={TrendingUp}>
        <Picker label="排名范围" items={[["grade", "年级排名"], ["class", "班级排名"]]} value={rankScope} onChange={(s) => setRankScope(s as Scope)} />
        <ExamChart exam={exam} scope={rankScope} kind="rank" />
        <p className={styles.chartNote}>虚线为本次总分排名；排名池 {rankScope === "class" ? exam.class_participants ?? "—" : exam.grade_participants ?? "—"} 人。</p>
      </Panel>
      <Panel title="学科得分率对照" icon={Target}>
        <Picker label="对照均分" items={[["class", "考试时班级均分"], ["grade", "本次考试年级均分"]]} value={radarScope} onChange={(s) => setRadarScope(s as Scope)} />
        <ExamChart exam={exam} scope={radarScope} kind="radar" />
      </Panel>
      <Panel title="优势与薄弱科目" icon={Target}>
        <label className={styles.personalThreshold}>筛选阈值（百分点）<input className="ui-input" type="number" min={1} max={100} value={threshold}
          onChange={(e) => setThreshold(Math.max(1, Math.min(100, Math.trunc(Number(e.target.value)) || 1)))} /></label>
        <p className={styles.chartNote}>比较科目与总分的年级排名百分位；有效排名人数均至少 10 人。</p>
        <div className={styles.personalStrengths}>{([1, -1] as const).map((direction) => {
          const items = positions.filter((item) => item.eligible && (item.change ?? 0) * direction >= threshold)
            .sort((a, b) => ((b.change ?? 0) - (a.change ?? 0)) * direction);
          const positive = direction > 0;
          const title = positive ? "相对优势" : "重点关注";
          const Icon = positive ? Award : Target;
          return <div key={direction} className={styles.personalStrength} data-tone={direction > 0 ? "up" : "down"}>
            <div className={styles.strengthHead}>
              <span className={styles.strengthIcon}><Icon size={16} aria-hidden /></span>
              <div><h4>{title}</h4><small>{positive ? "该科名次位置优于总分" : "该科名次位置落后于总分"}</small></div>
              <span className={styles.strengthCount}>{items.length} 科</span>
            </div>
            <ul className={styles.strengthList}>{items.length ? items.map((item) => <li className={styles.strengthRow} key={item.score.subject_name}>
              <div><strong>{item.score.label || item.score.subject_name}</strong>
                <small>该科年级第 {rank(item.score.grade_rank)} / {item.score.grade_valid} 名</small>
                <small>科目前 {rate(item.subject)} · 总分前 {rate(item.overall)}</small>
              </div>
              <div className={styles.strengthDelta}><strong>{positive ? "+" : "−"}{fmt(Math.abs(item.change!), 1)}</strong><small>百分点</small></div>
            </li>) : <li className={styles.strengthEmpty}>当前阈值 {threshold} 个百分点下暂无{title}科目</li>}</ul>
          </div>;
        })}</div>
        {positions.some((item) => !item.eligible) && <p className={styles.chartNote}>
          {positions.filter((item) => !item.eligible).length} 科因缺少有效排名或样本不足 10 人，未参与判断。
        </p>}
      </Panel>
      <Panel title="各科成绩与名次明细" icon={ClipboardList}>
        <Picker label="对比考试" items={[["", "不对比"], ...examItems(earlier)]} value={compare} onChange={setCompare} />
        <p className={styles.chartNote}>名次按各次考试的排名计算；不同满分以当次得分率比较。</p>
        <Table headers={["科目", "本次分数", "班排", "班排变化", "级排", "级排变化", "班均差", "年均差", "得分率变化"]}
          rows={[total(exam), ...exam.scores].map((s) => {
            const old = prior && (s.subject_name === "total" ? total(prior) : prior.scores.find((item) => item.subject_name === s.subject_name));
            const value = effective(s);
            return [s.label || s.subject_name, statusScore(s), rank(s.class_rank), movement(delta(old?.class_rank, s.class_rank)),
              rank(s.grade_rank), movement(delta(old?.grade_rank, s.grade_rank)), fmt(delta(value, s.class_mean), 1),
              fmt(delta(value, s.grade_mean), 1), movement(delta(ratio(value, s.full_score), ratio(effective(old), old?.full_score)), "pp")];
          })} />
      </Panel>
    </div>
    <Panel title="本次科目相对位置" icon={BarChart3}>
      <p className={styles.chartNote}>名次百分位＝名次 ÷ 有效排名人数，越小越靠前。差值为总分前百分位减去科目前百分位。</p>
      <Table headers={["科目", "分数 / 满分", "级排", "有效人数", "科目前百分位", "总分前百分位", "相对差值", "标签", "判断依据"]}
        rows={positions.map(({ score: s, subject, overall, change, eligible, reason }) => [s.label || s.subject_name,
          `${statusScore(s)} / ${fmt(s.full_score)}`, rank(s.grade_rank), s.grade_valid ?? "—", rate(subject), rate(overall),
          change == null ? "—" : `${change > 0 ? "+" : ""}${fmt(change, 1)}pp`, eligible && change! >= 10 ? "优势" : eligible && change! <= -10 ? "关注" : "—", reason])} />
    </Panel>
  </>;
}

function Spark({ name, values }: { name: string; values: (number | null)[] }) {
  const points = values.map((v, i) => v == null ? null : [8 + i * 94 / Math.max(1, values.length - 1), 25 - v * .21]);
  const d = points.map((p, i) => p ? `${points[i - 1] ? "L" : "M"}${p.join(" ")}` : "").join(" ");
  return <svg width="110" height="28" viewBox="0 0 110 28" role="img" aria-label={`${name}得分率：${values.map(rate).join("、")}`}>
    <path d={d} fill="none" stroke="#0a6049" strokeWidth="2" />
    {points.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r="2.4" fill="#fff" stroke="#0a6049" />)}
  </svg>;
}

export function trendEvaluation(values: (number | null)[]) {
  const valid = values.filter((v): v is number => v !== null);
  if (valid.length < 2) return "数据不足";
  const diff = valid[valid.length - 1] - valid[0];
  return diff >= 5 ? "上升" : diff <= -5 ? "下降" : Math.max(...valid) - Math.min(...valid) >= 15 ? "波动" : "基本持平";
}

function HistorySummary({ exams, restricted }: { exams: ExamData[]; restricted?: boolean }) {
  const latest = exams[exams.length - 1], previous = exams[exams.length - 2];
  const rankChange = delta(previous?.grade_total_rank, latest.grade_total_rank);
  const totalChange = delta(latest.total_score, previous?.total_score);
  const comparable = totalChange !== null && !!previous?.total_signature?.length &&
    JSON.stringify(previous.total_signature) === JSON.stringify(latest.total_signature);
  const scoreChange = comparable ? totalChange : null;
  const tone = (value: number | null) => value === null || value === 0 ? "muted" : value > 0 ? "up" : "down";
  const tiles = [
    { label: "最近总分", value: fmt(latest.total_score), detail: latest.total_score === null ? "本次暂无有效总分" :
      `满分 ${fmt(latest.total_full_score)} · 得分率 ${rate(ratio(latest.total_score, latest.total_full_score))}` },
    { label: "年级名次变化", value: rankChange === 0 ? "→ 持平" : rankChange === null ? "—" : `${movement(rankChange)} 名`,
      tone: tone(rankChange), detail: rankChange !== null ? `上次第 ${previous.grade_total_rank} 名 → 本次第 ${latest.grade_total_rank} 名` :
        latest.grade_total_rank == null ? "本次暂无有效名次" : `本次第 ${latest.grade_total_rank} 名 · 暂无可比名次` },
    { label: "最近两次总分变化", value: scoreChange === null ? "—" : `${scoreChange > 0 ? "+" : ""}${fmt(scoreChange)} 分`,
      tone: tone(scoreChange), detail: scoreChange !== null ? `${fmt(previous.total_score)} → ${fmt(latest.total_score)}，计总分科目与满分一致` :
        totalChange !== null ? "计总分科目或满分变化，原始分不直接比较" : "缺少两次有效总分" },
  ];
  return <Panel title="历次变化摘要" icon={ListChecks}>
    <div className={styles.historySummaryHead}>
      <div><small>最近一次考试</small><strong>{latest.name}{latest.exam_date && ` · ${latest.exam_date}`}</strong></div>
      <span>{exams.length} 次考试 · {exams.filter((exam) => exam.total_score != null).length} 次有效总分</span>
    </div>
    <dl className={styles.historySummaryGrid}>{tiles.map(({ label, value, detail, tone }) =>
      <div key={label} data-tone={tone}><dt>{label}</dt><dd>{value}</dd><dd>{detail}</dd></div>)}</dl>
    <p className={styles.historySummaryFoot}>{exams.some((exam) => exam.historical === false) ? "有历史名单的考试按当时名单计算名次；无历史名单的考试按已有成绩统计。" :
      "名次按各次考试的固定名单计算。"}{restricted && "仅统计授权范围。"}跨考变化只表示数值变化，不作原因判断。</p>
  </Panel>;
}

export default function PersonalReport({ data }: { data: AnalysisData }) {
  const exams = data.exams;
  const latest = exams[exams.length - 1];
  const [selected, setSelected] = useState(String(latest.id));
  const index = exams.findIndex((e) => String(e.id) === selected);
  const current = exams[index] ?? latest;
  const recent = exams.slice(-5);
  const names = useMemo(() => new Map(exams.flatMap((exam) => exam.scores.map((s) => [s.subject_name, s.label || s.subject_name]))), [exams]);
  return <div className={styles.report}>
    <p className={styles.scopeNote}>{data.student_info.name} · {data.student_info.student_id} · {exams.length} 次考试。
      {data.restricted ? "排名及均分仅统计授权范围。" : "有历史名单的考试按考试时名单统计。"}
      {exams.some((exam) => exam.historical === false) && " 无历史名单的考试按已有成绩与当前班级统计。"}</p>
    <CurrentExam key={current.id} exam={current} earlier={exams.slice(0, index)} student={data.student_info}
      selector={<Picker label="选择考试" items={examItems(exams)} value={selected} onChange={setSelected} />} />
    <div className={styles.personalModuleTitle}>
      <h2>历次考试分析</h2>
      <ExportButton mode="history" studentId={String(data.student_info.id)} studentInfo={data.student_info} />
    </div>
    <HistorySummary exams={exams} restricted={data.restricted} />
    <StudentTrendChart data={data} />
    <Panel title="历次成绩汇总与评价趋势" icon={TrendingUp}>
      <p className={styles.chartNote}>仅展示最近 5 次。得分率首尾相差至少 5 个百分点评为上升或下降；首尾不足 5 但波幅达到 15 个百分点评为波动。不同科目组合的总分仅作参考。</p>
      <Table headers={["科目", ...recent.map((exam) => exam.name), "得分率走势", "数值评价"]} rows={
        ["total", ...new Set(recent.flatMap((exam) => exam.scores.map((s) => s.subject_name)))].map((code) => {
          const items = recent.map((exam) => code === "total" ? total(exam) : exam.scores.find((s) => s.subject_name === code));
          const rates = items.map((s) => ratio(effective(s), s?.full_score));
          const name = code === "total" ? "总分" : names.get(code) || code;
          return [name, ...items.map((s) => s ? statusScore(s) : "—"), <Spark key={code} name={name} values={rates} />, trendEvaluation(rates)];
        })} />
    </Panel>
    <Panel title="学生详细成绩数据" icon={ClipboardList}>
      <Table headers={["考试名称", "总分", "班排", "级排", "各科详情"]} rows={exams.map((exam) => [
        <Fragment key="exam"><strong>{exam.name}</strong><br /><small>{exam.exam_date} · {exam.class_name}</small></Fragment>, fmt(exam.total_score), rank(exam.class_total_rank),
        rank(exam.grade_total_rank), <div key="scores" className={styles.personalChips}>{exam.scores.map((s) => <span key={s.subject_name}>
          {s.label || s.subject_name}：{statusScore(s)}{s.grade_rank != null && ` · 级排 ${s.grade_rank}`}{s.class_rank != null && ` · 班排 ${s.class_rank}`}
        </span>)}</div>,
      ])} />
    </Panel>
  </div>;
}
