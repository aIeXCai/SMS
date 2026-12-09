"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CalendarDays, ChevronDown, GraduationCap, Save, SlidersHorizontal } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import PageHeader from "@/components/ui/PageHeader";
import styles from "./settings.module.css";

type Term = { id: number; name: string; start_date: string; end_date: string };
type Year = { id: number; start_year: number; terms: Term[] };
type Grade = { id: number; start_year: number; grade_level: string; cohort: string };
type Classroom = { id: number; cohort: string; class_name: string; active: boolean };
type Subject = { code: string; max_score: number; include_total: boolean; active: boolean };
type Rules = {
  rank_mode: string; absent_mode: string; low: number; pass: number; good: number; excellent: number;
  bands: number[]; rank_alert_grade: number; rank_alert_class: number; decimals: number;
  report_title: string; teacher_name: string;
};
type Settings = { current_term_id: number | null; school_years: Year[] };
type Catalog = {
  grades: Grade[]; classes: Classroom[]; subjects: Subject[]; subject_choices: [string, string][];
  cohort_choices: string[]; grade_choices: string[]; rules: Rules;
};
type Submit = (event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<unknown>, success: string) => void;
const endpoint = "/teaching-settings";
const yearName = (year: number) => `${year}–${year + 1} 学年`;
const text = (data: FormData, name: string) => String(data.get(name) ?? "");

function Section({ title, icon, detail, wide, children }: {
  title: string; icon: ReactNode; detail?: string; wide?: boolean; children: ReactNode;
}) {
  return (
    <section className={`${styles.section} ${wide ? styles.wide : ""}`}>
      <div className={styles.heading}><h2>{icon}{title}</h2>{detail && <span>{detail}</span>}</div>
      {children}
    </section>
  );
}

function Years({ settings, catalog, submit, busy }: { settings: Settings; catalog: Catalog; submit: Submit; busy: boolean }) {
  return (
    <Section title="学年与年级" icon={<CalendarDays size={20} />} detail={`${settings.school_years.length} 个学年`} wide>
      <div className={styles.panes}>
        <div className={styles.pane}>
          <h3>添加学年</h3>
          <form onSubmit={(event) => submit(event, (data) => api.post(endpoint, { start_year: Number(data.get("year")) }), "学年和上下学期已创建。")}>
            <label>学年起始年份<input name="year" type="number" min="1900" max="9998" placeholder="2026" required /></label>
            <button disabled={busy}>创建学年</button>
          </form>
          <p className={styles.note}>创建学年时自动生成上下学期。</p>
          <div className={styles.yearList}>{settings.school_years.map((year) => (
            <details key={year.id} className={styles.manage}>
              <summary>{yearName(year.start_year)}</summary>
              <ul>{year.terms.map((term) => (
                <li key={term.id}>{term.name} · {term.start_date} 至 {term.end_date}{settings.current_term_id === term.id && "（当前）"}</li>
              ))}</ul>
            </details>
          ))}</div>
        </div>
        <div className={styles.pane}>
          <h3>添加年级</h3>
          <form onSubmit={(event) => submit(event, (data) => api.post(`${endpoint}/grades`, {
            school_year: Number(data.get("school_year")), grade_level: data.get("grade_level"), cohort: data.get("cohort"),
          }), "学年年级已保存。")}>
            <label>学年<select name="school_year" required><option value="">请选择</option>
              {settings.school_years.map((year) => <option key={year.id} value={year.id}>{yearName(year.start_year)}</option>)}
            </select></label>
            <label>年级<select name="grade_level" required><option value="">请选择</option>
              {catalog.grade_choices.map((value) => <option key={value}>{value}</option>)}
            </select></label>
            <label>入学届别<select name="cohort" required><option value="">请选择</option>
              {catalog.cohort_choices.map((value) => <option key={value}>{value}</option>)}
            </select></label>
            <button disabled={busy || !settings.school_years.length}>添加年级</button>
          </form>
          <div className={styles.tags}>{catalog.grades.map((grade) => (
            <span key={grade.id}>{yearName(grade.start_year)} · {grade.grade_level} · {grade.cohort}</span>
          ))}</div>
        </div>
      </div>
    </Section>
  );
}

function Classes({ catalog, submit, busy }: { catalog: Catalog; submit: Submit; busy: boolean }) {
  const [gradeId, setGradeId] = useState("");
  const [checked, setChecked] = useState<number[]>([]);
  const grades = catalog.grades.filter((grade, index) => catalog.grades.findIndex((row) => row.cohort === grade.cohort) === index);
  const grade = grades.find((row) => String(row.id) === gradeId) ?? grades[0];
  const classes = catalog.classes.filter((row) => row.cohort === grade?.cohort)
    .sort((a, b) => a.class_name.localeCompare(b.class_name, "zh", { numeric: true }));
  const selected = classes.filter((row) => checked.includes(row.id)).map((row) => row.id);
  const create = (start: number, end: number) => api.post(`${endpoint}/classes`, { grade_id: grade?.id, start, end });
  return (
    <Section title="班级管理" icon={<GraduationCap size={20} />} detail={`${classes.length} 个班级`}>
      <div className={styles.pane}>
        <label>学年 / 年级 / 入学届别<select value={grade?.id ?? ""} onChange={(event) => {
          setGradeId(event.target.value); setChecked([]);
        }}>
          {!grades.length && <option value="">请先添加年级</option>}
          {grades.map((row) => <option key={row.id} value={row.id}>{yearName(row.start_year)} · {row.grade_level} · {row.cohort}</option>)}
        </select></label>
      </div>
      <form onSubmit={(event) => submit(event, (data) => {
        const number = Number(data.get("number"));
        return create(number, number);
      }, "班级已处理。")}>
        <label>班号<input name="number" type="number" min="1" max="20" placeholder="1" required /></label>
        <button disabled={busy || !grade}>添加班级</button>
      </form>
      <form onSubmit={(event) => submit(event, (data) => create(Number(data.get("start")), Number(data.get("end"))), "批量创建已完成。")}>
        <label>起始班号<input name="start" type="number" min="1" max="20" defaultValue="1" required /></label>
        <label>结束班号<input name="end" type="number" min="1" max="20" defaultValue="10" required /></label>
        <button disabled={busy || !grade}>批量创建</button>
      </form>
      {classes.length > 0 && <details className={styles.manage}>
        <summary>管理已有班级</summary>
        <form className={styles.classManageForm} onSubmit={(event) => {
          const action = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          if (busy || !selected.length || !action?.value) {
            event.preventDefault();
            return;
          }
          submit(event, () => api.patch(`${endpoint}/classes`, { grade_id: grade?.id, class_ids: selected, active: action.value === "enable" }), "班级状态已更新。");
        }}>
          <details key={grade?.id} className={styles.classPicker}>
            <summary>{selected.length ? `已选 ${selected.length} 个班级` : "请选择班级"}<ChevronDown size={16} aria-hidden="true" /></summary>
            <div className={styles.classOptions} role="group" aria-label="班级多选">
              <label>
                <input type="checkbox" disabled={busy} checked={selected.length === classes.length}
                  ref={(input) => { if (input) input.indeterminate = selected.length > 0 && selected.length < classes.length; }}
                  onChange={(event) => setChecked(event.target.checked ? classes.map((row) => row.id) : [])} />
                全年级（{classes.length} 个班级）
              </label>
              {classes.map((row) => (
                <label key={row.id}>
                  <input type="checkbox" disabled={busy} checked={selected.includes(row.id)} onChange={(event) => {
                    setChecked(event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id));
                  }} />
                  {row.class_name}{!row.active && "（已停用）"}
                </label>
              ))}
            </div>
          </details>
          <div className={styles.classActions}>
            <button type="submit" value="enable" disabled={busy || !selected.length}>批量启用</button>
            <button type="submit" value="disable" disabled={busy || !selected.length}>批量停用</button>
          </div>
        </form>
      </details>}
    </Section>
  );
}

function Subjects({ catalog, submit, busy }: { catalog: Catalog; submit: Submit; busy: boolean }) {
  const [code, setCode] = useState("");
  const subject = catalog.subjects.find((row) => row.code === code);
  return (
    <Section title="考试科目管理" icon={<BookOpen size={20} />} detail={`${catalog.subjects.length} 门已配置`}>
      <label>考试科目<select value={code} onChange={(event) => setCode(event.target.value)}>
        <option value="">选择科目</option>
        {catalog.subject_choices.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select></label>
      <form key={`${code}-${subject?.max_score}-${subject?.include_total}-${subject?.active}`} onSubmit={(event) => submit(event, (data) => api.post(`${endpoint}/subjects`, {
        code, max_score: Number(data.get("max_score")), include_total: data.has("include_total"), active: data.has("active"),
      }), "科目默认配置已保存。")}>
        <label>默认满分<input type="number" name="max_score" min="1" max="9999" required defaultValue={subject?.max_score ?? 100} /></label>
        <label className={styles.check}><input name="include_total" type="checkbox" defaultChecked={subject?.include_total ?? true} />计入总分</label>
        <label className={styles.check}><input name="active" type="checkbox" defaultChecked={subject?.active ?? true} />启用</label>
        <button disabled={!code || busy}>保存科目</button>
      </form>
      <div className={styles.tags}>{catalog.subjects.map((row) => (
        <button key={row.code} type="button" className={styles.tag} onClick={() => setCode(row.code)}>
          {row.code} · {row.max_score} 分{!row.active ? " · 停用" : !row.include_total ? " · 不计总分" : ""}
        </button>
      ))}</div>
      <p className={styles.note}>默认满分用于新考试，可在创建考试时调整。</p>
    </Section>
  );
}

function RuleSettings({ settings, rules, submit, busy }: { settings: Settings; rules: Rules; submit: Submit; busy: boolean }) {
  const thresholds = [["low", "低分线"], ["pass", "及格线"], ["good", "良好线"], ["excellent", "优秀线"]] as const;
  return (
    <Section title="考试与分析设置" icon={<SlidersHorizontal size={20} />} wide>
      <form key={settings.current_term_id ?? "unset"} onSubmit={(event) => submit(event, (data) => api.patch(endpoint, { current_term_id: Number(data.get("term")) }), "当前学期已保存。")}>
        <label>当前学期<select name="term" defaultValue={settings.current_term_id ?? ""} required>
          <option value="">选择学期</option>
          {settings.school_years.flatMap((year) => year.terms.map((term) => (
            <option key={term.id} value={term.id}>{yearName(year.start_year)} · {term.name}</option>
          )))}
        </select></label>
        <button disabled={busy || !settings.school_years.length}>保存学期</button>
      </form>
      <form className={styles.ruleForm} key={JSON.stringify(rules)} onSubmit={(event) => submit(event, (data) => api.put(`${endpoint}/rules`, {
        rank_mode: data.get("rank_mode"), absent_mode: data.get("absent_mode"),
        ...Object.fromEntries(thresholds.map(([key]) => [key, Number(data.get(key))])),
        bands: text(data, "bands").split(/[,，]/).map((value) => value.trim() === "" ? null : Number(value)),
        rank_alert_grade: Number(data.get("rank_alert_grade")), rank_alert_class: Number(data.get("rank_alert_class")),
        decimals: Number(data.get("decimals")), report_title: data.get("report_title"), teacher_name: data.get("teacher_name"),
      }), "考试与分析默认规则已保存。")}>
        <label>同分排名<select name="rank_mode" defaultValue={rules.rank_mode}><option value="competition">并列占位（1、1、3）</option><option value="dense">密集排名（1、1、2）</option></select></label>
        <label>缺考统计<select name="absent_mode" defaultValue={rules.absent_mode}><option value="exclude">不按零计入</option><option value="zero">按零计入</option></select></label>
        {thresholds.map(([key, label]) => <label key={key}>{label} %<input name={key} type="number" min="0" max="100" step=".01" defaultValue={rules[key]} required /></label>)}
        <label>分数段边界 %<input name="bands" defaultValue={rules.bands.join(",")} required /></label>
        <label>级排名次变化预警<input name="rank_alert_grade" type="number" min="0" max="100000" defaultValue={rules.rank_alert_grade} required /></label>
        <label>班排名次变化预警<input name="rank_alert_class" type="number" min="0" max="100000" defaultValue={rules.rank_alert_class} required /></label>
        <label>显示小数位<select name="decimals" defaultValue={rules.decimals}><option>0</option><option>1</option><option>2</option></select></label>
        <label>报告标题<input name="report_title" maxLength={200} defaultValue={rules.report_title} /></label>
        <label>教师署名<input name="teacher_name" maxLength={100} defaultValue={rules.teacher_name} /></label>
        <div className={styles.wide}><button disabled={busy}><Save size={16} aria-hidden="true" />保存默认规则</button></div>
      </form>
      <p className={styles.note}>缺考、分数线、预警与报告设置将用于后续迁移的成绩分析页面。空白成绩仍视为未录入。</p>
    </Section>
  );
}

export default function TeachingSettingsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === "admin";
  const [settings, setSettings] = useState<Settings | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const reload = useCallback(async () => {
    const [nextSettings, nextCatalog] = await Promise.all([
      api.get<Settings>(endpoint), api.get<Catalog>(`${endpoint}/catalog`),
    ]);
    setSettings(nextSettings); setCatalog(nextCatalog);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!isAdmin) { router.replace(user ? "/" : "/login"); return; }
    void reload().catch(() => setError("无法加载教学设置。"));
  }, [loading, isAdmin, user, router, reload]);

  const submit: Submit = (event, action, success) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(""); setNotice("");
    void action(form).then(async () => {
      await reload(); setNotice(success);
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "保存失败。"))
      .finally(() => setBusy(false));
  };

  if (loading) return <p role="status" className="p-4">加载中…</p>;
  if (!isAdmin) return null;
  return (
    <div className={`ui-page ${styles.page}`}>
      <PageHeader
        title="教学设置"
        description="学年、班级与考试配置"
        icon={SlidersHorizontal}
      />
      <div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && <p role="status" className={styles.notice}>{notice}</p>}
        {settings && catalog ? (
          <div className={styles.grid}>
            <Years settings={settings} catalog={catalog} submit={submit} busy={busy} />
            <Classes catalog={catalog} submit={submit} busy={busy} />
            <Subjects catalog={catalog} submit={submit} busy={busy} />
            <RuleSettings settings={settings} rules={catalog.rules} submit={submit} busy={busy} />
          </div>
        ) : error ? <button type="button" onClick={() => { setError(""); void reload().catch(() => setError("无法加载教学设置。")); }}>重试</button>
          : <p role="status">加载中…</p>}
      </div>
    </div>
  );
}
