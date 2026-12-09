"use client";
import { Target, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import Chart from "@/lib/chart";
import styles from "./class-report.module.css";

export type Band = { label: string; ids: number[] };
type MetricChoice = { code: string; name: string; average: number | null; max: number };

export function ScopeField({ label, value, options, onChange, disabled }: {
  label: string; value: string; options: [string, string][]; onChange: (value: string) => void; disabled: boolean;
}) {
  return <label className="ui-field">
    <span className="ui-label">{label}</span>
    <select className="ui-select" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      <option value="">请选择{label}</option>
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>;
}

export function Panel({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return <section className={styles.panel}>
    <h2 className={styles.panelTitle}><Icon size={18} aria-hidden />{title}</h2>
    <div className={styles.panelBody}>{children}</div>
  </section>;
}

export function Radar({ measures, title = "各科目平均分标准化雷达图" }: { measures: MetricChoice[]; title?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current || measures.length < 3 || !measures.some((item) => item.average != null)) return;
    const chart = new Chart(canvas.current, {
      type: "radar",
      data: { labels: measures.map((item) => item.name), datasets: [{
        data: measures.map((item) => item.max && item.average != null ? item.average / item.max * 100 : null),
        borderColor: "#01876c", backgroundColor: "#01876c26", pointBackgroundColor: "#01876c",
      }] },
      options: {
        animation: false, maintainAspectRatio: false,
        scales: { r: { min: 0, max: 100, ticks: { stepSize: 25 } } },
        plugins: { legend: { display: false }, datalabels: { display: false } },
      },
    });
    return () => chart.destroy();
  }, [measures]);
  return <Panel title={title} icon={Target}>
    {measures.length >= 3 && measures.some((item) => item.average != null)
      ? <div className={styles.chart}><canvas ref={canvas} role="img" aria-label="各科均分占满分比例" /></div>
      : <p className={styles.empty}>雷达图需要至少三门科目及有效成绩。</p>}
  </Panel>;
}

export function Histogram({ bands, active, onSelect }: { bands: Band[]; active: Band | null; onSelect: (band: Band) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const onPick = useRef(onSelect);
  useEffect(() => { onPick.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!canvas.current) return;
    const counts = bands.map((band) => band.ids.length);
    const chart = new Chart(canvas.current, {
      type: "bar",
      data: {
        labels: bands.map((band) => band.label),
        datasets: [
          { type: "line", label: "人数曲线", data: counts, borderColor: "#b27920", pointRadius: 0, borderWidth: 2, tension: 0.35 },
          { type: "bar", label: "人数", data: counts, borderRadius: 4,
            backgroundColor: bands.map((band) => band === active ? "#064838" : "#2f9072") },
        ],
      },
      options: {
        animation: false, maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        onClick: (_, entries) => {
          if (entries.length && bands[entries[0].index]?.ids.length) onPick.current(bands[entries[0].index]);
        },
        plugins: {
          legend: { display: false },
          datalabels: { display: false },
          tooltip: { filter: (item) => item.dataset.type === "bar", callbacks: { label: (item) => `${item.parsed.y} 人` } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
          y: { beginAtZero: true, suggestedMax: 4, ticks: { precision: 0 }, title: { display: true, text: "人数" } },
        },
      },
    });
    return () => chart.destroy();
  }, [bands, active]);

  return <div className={styles.chart}>
    <canvas ref={canvas} role="img" aria-label={bands.map((band) => `${band.label}：${band.ids.length} 人`).join("；")} />
  </div>;
}

export function scoreAxis(values: number[], decimals: number) {
  if (!values.length) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const target = Math.max((high - low) / 4, 10 ** -decimals);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = ([1, 2, 5, 10].find((factor) => factor * magnitude >= target) ?? 10) * magnitude;
  const round = (value: number) => Number(value.toFixed(decimals));
  return {
    min: Math.min(low, Math.max(0, round((Math.floor(low / step) - 1) * step))),
    max: Math.max(high, round((Math.ceil(high / step) + 1) * step)),
    stepSize: round(step),
  };
}

export function ClassAverageChart({ rows, height, decimals }: {
  rows: { label: string; value: number | null }[]; height: number; decimals: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const axis = scoreAxis(rows.flatMap(({ value }) => value == null ? [] : [value]), decimals);
  const { min, max, stepSize } = axis ?? {};
  useEffect(() => {
    if (!canvas.current || min == null) return;
    const chart = new Chart(canvas.current, {
      type: "bar",
      data: { labels: rows.map(({ label }) => label), datasets: [{ label: "班均分", data: rows.map(({ value }) => value), base: min,
        backgroundColor: "#2f9072", borderRadius: 4, maxBarThickness: 30 }] },
      options: {
        animation: false, maintainAspectRatio: false,
        layout: { padding: { top: 24 } },
        scales: {
          x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0 } },
          y: { min, max, title: { display: true, text: "平均分（分）" },
            ticks: { stepSize, maxTicksLimit: 7 } },
        },
        plugins: {
          legend: { display: false },
          datalabels: { anchor: "end", align: "top", color: "#27463c", font: { size: 11 },
            rotation: ({ chart }) => chart.chartArea?.width / rows.length < 39 ? -90 : 0,
            formatter: (value: number | null) => value?.toFixed(decimals) ?? "" },
          tooltip: { callbacks: { label: (item) => `${item.parsed.y?.toFixed(decimals)} 分` } },
        },
      },
    });
    return () => chart.destroy();
  }, [rows, min, max, stepSize, decimals]);
  return <div className={styles.chartScroll} tabIndex={axis ? 0 : undefined} aria-label={axis ? "各班平均分图表" : undefined}>
    <div className={styles.chart} style={{ height, minWidth: axis ? rows.length * 26 + 54 : undefined }}>
      {axis ? <canvas ref={canvas} role="img" aria-label={rows.map(({ label, value }) =>
        `${label}：${value == null ? "无有效成绩" : `${value.toFixed(decimals)} 分`}`).join("；")} />
        : <p className={styles.empty}>暂无有效成绩。</p>}
    </div>
  </div>;
}

export function Picker({ label = "统计科目", ariaLabel, value, items, onChange, disabled }: {
  label?: string; ariaLabel?: string; value: string; items: [string, string][]; onChange: (code: string) => void; disabled?: boolean;
}) {
  return <label className={styles.measurePicker}>
    <span>{label}</span>
    <select className="ui-select" aria-label={ariaLabel} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      {items.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>;
}
