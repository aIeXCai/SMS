"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Download, FileSpreadsheet, X } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import styles from "./workbook-import.module.css";

type Option = { value: string; label: string; cohort?: string; grade_level?: string };
type Target = { targets: Option[]; student_columns?: { key: string; title: string }[]; classes?: { id: number; cohort: string; grade_level: string; class_name: string }[] };
type Subject = { code: string; max_score: number };
type Cell = string | number | null | { error: true };
type Sheet = { name: string; headers: string[]; rows: { row: number; cells: Cell[] }[] };
export type ImportCounts = { add: number; update: number; skip: number; error: number };
type Counts = ImportCounts;
type Preview = {
  token: string; counts: Counts; zero_count: number;
  rows: ({ row: number; number: string; name: string; issues: string[] } & Omit<Counts, "error">)[];
};
type Payload = { target: string; overwrite: boolean; rows: object[] };

const field = "min-h-10 w-full min-w-0 rounded-md border border-[#bdd8d1] bg-white px-3 py-2 text-sm text-[#244d48] focus-visible:outline-2 focus-visible:outline-emerald-700";
const primary = "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[#01876c] px-3 py-2 text-sm font-semibold text-white hover:bg-[#006b56] disabled:opacity-45";
const secondary = "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-[#bdd8d1] bg-white px-3 py-2 text-sm font-semibold text-[#087665] hover:bg-[#edf7f3] disabled:opacity-45";
const shortHeader = (value: string) => value.replace(/\s*[（(][^()（）]*[）)]\s*$/, "").trim();
const normalize = (value: string) => shortHeader(value).toLowerCase().replace(/[\s_-]/g, "");

async function readSheets(file: File): Promise<Sheet[]> {
  if (file.size > 30 * 1024 * 1024) throw new Error("Excel 超过 30 MB。");
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellFormula: true, sheetStubs: true });
  return workbook.SheetNames.filter((name) => name !== "填写说明_勿导入").flatMap((name) => {
    const sheet = workbook.Sheets[name];
    if (!sheet["!ref"]) return [];
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    const width = range.e.c - range.s.c + 1;
    if (width > 200 || range.e.r - range.s.r > 20000) throw new Error("工作表超过 200 列或 20000 行。");
    const cell = (r: number, c: number): Cell => {
      const value = sheet[XLSX.utils.encode_cell({ r, c: range.s.c + c })];
      if (value?.t === "e" || (value?.f && (value.t === "z" || value.v == null))) return { error: true };
      if (!value || value.v == null || value.v === "") return null;
      return typeof value.v === "number" ? value.v : String(value.v);
    };
    const headers = Array.from({ length: width }, (_, i) => {
      const value = cell(range.s.r, i);
      return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
    });
    const rows: Sheet["rows"] = [];
    for (let r = range.s.r + 1; r <= range.e.r; r++) {
      const cells = Array.from({ length: width }, (_, i) => cell(r, i));
      if (cells.some((value) => value !== null)) rows.push({ row: r + 1, cells });
    }
    return [{ name, headers, rows }];
  });
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function WorkbookImportNotice({ counts, onDismiss }: { counts: ImportCounts; onDismiss: () => void }) {
  return (
    <div role="status" className="fixed right-4 bottom-6 left-4 z-50 flex max-w-sm items-start gap-3 rounded-lg border border-[#bdd8d1] bg-white p-3 text-sm text-[#173f40] shadow-lg sm:left-auto">
      <Check size={18} className="mt-0.5 shrink-0 text-[#01876c]" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <strong>{counts.error ? "有效行已导入" : "导入完成"}</strong>
        <p className="m-0 mt-1">新增 {counts.add} · 更新 {counts.update} · 跳过 {counts.skip} · 错误行 {counts.error}</p>
      </div>
      <button type="button" aria-label="关闭导入通知" onClick={onDismiss}><X size={16} aria-hidden="true" /></button>
    </div>
  );
}

export default function WorkbookImport({ kind, onClose, onSuccess, embedded = false }: {
  kind: "students" | "scores"; onClose: () => void; onSuccess: (counts: ImportCounts) => void; embedded?: boolean;
}) {
  const isStudent = kind === "students";
  const { user } = useAuth();
  const label = isStudent ? "学生" : "成绩";
  const endpoint = `/${kind}/workbook-import`;
  const dialog = useRef<HTMLDialogElement>(null);
  const confirmationDialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [choices, setChoices] = useState<Target | null>(null);
  const [target, setTarget] = useState("");
  const [subjectData, setSubjectData] = useState<{ target: string; list: Subject[] } | null>(null);
  const subjects = subjectData?.target === target ? subjectData.list : [];
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetName, setSheetName] = useState("");
  const sheet = sheets.find((item) => item.name === sheetName);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [defaultClass, setDefaultClass] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [validOnly, setValidOnly] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Counts | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const element = confirmationDialog.current;
    if (confirming) element?.showModal();
    return () => element?.close();
  }, [confirming]);

  useEffect(() => {
    let active = true;
    api.get<Target>(endpoint).then((data) => { if (active) setChoices(data); })
      .catch(() => { if (active) setError("无法加载导入选项。"); });
    return () => { active = false; };
  }, [endpoint]);

  useEffect(() => {
    if (isStudent || !target) return;
    let active = true;
    api.get<{ subjects: Subject[] }>(endpoint, { target })
      .then((data) => { if (active) setSubjectData({ target, list: data.subjects }); })
      .catch(() => { if (active) setError("无法加载考试科目。"); });
    return () => { active = false; };
  }, [endpoint, isStudent, target]);

  const selectedGrade = choices?.targets.find((option) => option.value === target);
  const classes = (choices?.classes ?? []).filter((item) => item.cohort === selectedGrade?.cohort && item.grade_level === selectedGrade?.grade_level);
  const fields = [
    { key: "number", title: "学号", aliases: ["学号", "学生编号", "studentid", "id"] },
    ...(isStudent ? [
      { key: "name", title: "姓名", aliases: ["姓名", "学生姓名", "name"] },
      { key: "classroom", title: "班级", aliases: ["班级", "班级名称", "class"] },
      ...(choices?.student_columns ?? []).filter(({ key }) => !["number", "name", "classroom"].includes(key))
        .map(({ key, title }) => ({ key, title: shortHeader(title), aliases: [normalize(title)] })),
    ] : subjects.map(({ code }) => ({ key: code, title: code, aliases: [normalize(code)] }))),
  ];
  const column = (key: string) => {
    const found = sheet?.headers.findIndex((header) => fields.find((item) => item.key === key)?.aliases.includes(normalize(header))) ?? -1;
    return Number(mapping[key] ?? found);
  };
  const mappedSubjects = subjects.filter(({ code }) => column(code) >= 0);
  const mappedColumns = fields.map(({ key }) => column(key)).filter((index) => index >= 0);
  const columns = new Set(mappedColumns);
  const validMapping = columns.size === mappedColumns.length && column("number") >= 0 &&
    (isStudent ? column("name") >= 0 && (column("classroom") >= 0 || !!defaultClass) : mappedSubjects.length > 0);
  const counts = result ?? preview?.counts;
  const targetWarning = isStudent && choices && !choices.targets.length
    ? "暂无可选年级，请先创建学年和年级。"
    : isStudent && target && !classes.length ? "该年级暂无启用班级，请先添加或启用班级。" : "";
  const resetPreview = () => { setPreview(null); setResult(null); setError(""); setConfirming(false); setPage(0); };

  function payload(): Payload {
    const rows = (sheet?.rows ?? []).map(({ row, cells }) => {
      const read = (key: string) => cells[column(key)] ?? null;
      const number = read("number");
      const cellError = mappedColumns.some((index) => typeof cells[index] === "object" && cells[index] !== null);
      return isStudent
        ? { row, ...Object.fromEntries(fields.map(({ key }) => [key, read(key)])), number,
          classroom: column("classroom") < 0 ? defaultClass : read("classroom"), cell_error: cellError }
        : { row, number, scores: Object.fromEntries(mappedSubjects.map(({ code }) => [code, read(code)])), cell_error: cellError };
    });
    return { target, rows, overwrite };
  }

  async function action(run: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await run(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "导入操作失败。"); }
    finally { setBusy(false); }
  }

  async function commit() {
    if (!preview) return;
    setConfirming(false);
    await action(async () => {
      const saved = await api.post<{ counts: Counts }>(endpoint, {
        ...payload(), token: preview.token, valid_only: validOnly, confirm_updates: true, confirm_zero: true,
      });
      if (embedded) setResult(saved.counts);
      onSuccess(saved.counts);
      if (!embedded) onClose();
    });
  }

  const content = <>
    {!embedded && <header className="flex items-center justify-between gap-3 border-b border-[#d6e8e2] bg-white px-4 py-3 sm:px-5">
      <h2 id={title} className="m-0 flex items-center gap-2 text-base leading-6 font-semibold text-[#173f40]"><FileSpreadsheet size={18} className="text-[#01876c]" aria-hidden="true" />批量导入{label}</h2>
      <button type="button" aria-label="关闭" disabled={busy} onClick={onClose} className="inline-flex size-8 items-center justify-center rounded-md text-[#456466] hover:bg-[#eef7f4]"><X size={18} aria-hidden="true" /></button>
    </header>}
    <div className="space-y-3 p-4 sm:p-5">
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <div className="grid gap-3 rounded-lg border border-[#d6e8e2] bg-[#f5faf8] p-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="grid gap-1 text-sm font-medium">{isStudent ? "导入到" : "选择考试"}
            <select className={field} value={target} onChange={(event) => {
              setTarget(event.target.value); setDefaultClass(""); setMapping({}); resetPreview();
            }}><option value="">请选择</option>
              {choices?.targets.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">选择 Excel 文件
            <input type="file" className={field} accept=".xlsx,.xls" onChange={(event) => {
              const file = event.target.files?.[0];
              setSheets([]); setSheetName(""); setMapping({}); resetPreview();
              if (file) void action(async () => {
                const next = await readSheets(file);
                const first = next.find((item) => item.rows.length) ?? next[0];
                if (!first) throw new Error("没有可导入的工作表。");
                setSheets(next); setSheetName(first.name);
              });
            }} />
          </label>
          <label className="grid gap-1 text-sm font-medium">工作表
            <select value={sheetName} className={field} disabled={!sheets.length} onChange={(event) => {
              setSheetName(event.target.value); setMapping({}); resetPreview();
            }}><option value="">请选择</option>
              {sheets.map((item) => <option key={item.name}>{item.name}</option>)}
            </select>
          </label>
        </div>
        {targetWarning && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{targetWarning}</p>}
        {sheet && <details key={sheet.name} open={!validMapping || undefined} className="group rounded-lg border border-[#d6e8e2] bg-white">
          <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
            <span className="font-semibold text-[#173f40]">列映射</span>
            <span className={`inline-flex items-center gap-1 ${validMapping ? "text-[#087665]" : "text-amber-800"}`}>
              {validMapping && <Check size={15} aria-hidden="true" />}
              {validMapping ? `已匹配 ${mappedColumns.length} 列` : "请检查列匹配"}
            </span>
            <span className="ml-auto inline-flex items-center gap-1 whitespace-nowrap text-[#456466]">
              调整映射<ChevronDown size={15} className="group-open:rotate-180" aria-hidden="true" />
            </span>
          </summary>
          <div className="grid gap-x-3 gap-y-2 border-t border-[#e0ebe7] p-3 sm:grid-cols-2 lg:grid-cols-4">
            {fields.map(({ key, title: name }) => (
              <label key={key} className="grid min-w-0 gap-1 text-sm">{name}
                <select className={field} value={column(key)} title={sheet.headers[column(key)]} onChange={(event) => {
                  setMapping((previous) => ({ ...previous, [key]: event.target.value })); resetPreview();
                }}><option value="-1">不映射</option>
                  {sheet.headers.map((header, index) => <option key={index} value={index} title={header}>{index + 1} · {shortHeader(header) || "空标题"}</option>)}
                </select>
              </label>
            ))}
            {isStudent && column("classroom") < 0 && <label className="grid gap-1 text-sm">无班级列时默认班级
              <select value={defaultClass} className={field} onChange={(event) => { setDefaultClass(event.target.value); resetPreview(); }}>
                <option value="">请选择</option>
                {classes.map((room) => <option key={room.id}>{room.class_name}</option>)}
              </select>
            </label>}
          </div>
          {!validMapping && <p className="m-0 px-3 pb-3 text-sm text-amber-800">请映射必填列，同一列只能使用一次。</p>}
        </details>}
      </fieldset>
      <fieldset disabled={busy} aria-label="导入选项与操作" className="min-w-0 rounded-lg border border-[#d6e8e2] bg-[#f5faf8] p-3">
        <div className={styles.toolbarRow}>
        <div className={styles.toolbarGroup}>
          <button type="button" className={`${secondary} ${styles.control}`} disabled={!isStudent && !target} onClick={() => void action(async () => {
            const response = await api.downloadBlob(endpoint, { template: 1, ...(target ? { target } : {}) });
            download(await response.blob(), `${label}导入模板.xlsx`);
          })}><Download size={15} aria-hidden="true" />下载{isStudent ? "学生" : "本次考试"}模板</button>
          {isStudent && user?.role === "admin" && <a href="/teaching-settings" aria-label="前往教学设置"
            className={`${styles.control} font-medium underline-offset-4 hover:underline`}>教学设置</a>}
          <label className={styles.control} title={isStudent ? "按学号更新已有学生的资料和班级" : "覆盖已有成绩，空白单元格保留原分数"}>
            <input type="checkbox" checked={overwrite} onChange={(event) => {
              setOverwrite(event.target.checked); resetPreview();
          }} />{isStudent ? "更新已有学生" : "覆盖已有成绩"}
          </label>
          <label className={styles.control}>
            <input type="checkbox" checked={validOnly} onChange={(event) => {
              setValidOnly(event.target.checked); setConfirming(false);
            }} />只导入有效行
          </label>
        </div>
        <div className={`${styles.toolbarGroup} ml-auto justify-end`}>
        <button type="button" aria-label={`预览${label}导入`} className={`${secondary} ${styles.control}`} disabled={busy || !sheet?.rows.length || !target || !validMapping || (isStudent && !classes.length)} onClick={() => void action(async () => {
          resetPreview(); setPreview(await api.post<Preview>(endpoint, payload()));
        })}>预览</button>
        <button type="button" aria-label={`确认导入${label}`} className={`${primary} ${styles.control}`} disabled={busy || confirming || !!result || !preview ||
          !((preview?.counts.add ?? 0) + (preview?.counts.update ?? 0)) || (!!preview?.counts.error && !validOnly)}
          onClick={() => setConfirming(true)}>确认导入</button>
        {!!preview?.counts.error && <button type="button" className={`${secondary} ${styles.control}`} disabled={busy} onClick={() => void action(async () => {
          const XLSX = await import("xlsx");
          const errors = preview.rows.filter((row) => row.issues.length).map((row) => [row.row, row.number, row.issues.join("；")]);
          const workbook = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Excel 行号", "学号", "问题"], ...errors]), "错误清单");
          XLSX.writeFile(workbook, `${label}导入错误清单.xlsx`);
        })}><Download size={15} aria-hidden="true" />导出错误清单</button>}
        </div>
        </div>
      </fieldset>
      {busy && <p role="status" className="text-sm">处理中…</p>}
      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {counts && <div role="status" className="rounded-lg border border-[#d6e8e2] bg-[#eef7f4] p-3 text-sm">
        <strong>{result ? "导入结果" : "导入预览"}</strong>
        <span className="ml-2">新增 {counts.add} · 更新 {counts.update} · 跳过 {counts.skip} · 错误行 {counts.error}</span>
        {!isStudent && <span className="ml-2 text-[#456466]">新增、更新和跳过按科目成绩计数</span>}
      </div>}
      {preview && <div className="overflow-x-auto rounded-lg border border-[#d6e8e2]">
        <table className="w-full min-w-[460px] text-left text-sm">
          <thead className="bg-[#eef7f4] text-[#173f40]"><tr>
            {["行号", "学号", ...(isStudent ? ["姓名", "处理"] : ["新增", "更新", "跳过"]), "问题"].map((heading) =>
              <th key={heading} scope="col" className="px-3 py-2">{heading}</th>)}
          </tr></thead>
          <tbody>{preview.rows.slice(page * 30, (page + 1) * 30).map((row) => <tr className="border-t border-gray-100" key={row.row}>
            <td className="px-3 py-2">{row.row}</td><td className="px-3 py-2">{row.number || "—"}</td>
            {isStudent ? <><td className="px-3 py-2">{row.name}</td><td className="px-3 py-2">{row.issues.length ? "错误" : row.add ? "新增" : row.update ? "更新" : "跳过"}</td></>
              : <><td className="px-3 py-2">{row.add}</td><td className="px-3 py-2">{row.update}</td><td className="px-3 py-2">{row.skip}</td></>}
          <td className="px-3 py-2 text-red-800">{row.issues.join("；") || "—"}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {preview && preview.rows.length > 30 && <div className="flex items-center gap-3 text-sm">
        <button type="button" className={secondary} disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
        <span>{page + 1} / {Math.ceil(preview.rows.length / 30)}</span>
        <button type="button" className={secondary} disabled={(page + 1) * 30 >= preview.rows.length} onClick={() => setPage(page + 1)}>下一页</button>
      </div>}
    </div>
  </>;
  if (embedded && result) return <WorkbookImportNotice counts={result} onDismiss={onClose} />;
  return <>
    {embedded ? <section aria-label={`导入${label}表单`} className="overflow-hidden rounded-lg border border-[#d6e8e2] bg-white">{content}</section>
      : <dialog ref={dialog} aria-labelledby={title}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-4xl overflow-auto rounded-lg bg-white p-0 shadow-xl backdrop:bg-black/55"
        onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>{content}</dialog>}
    {confirming && <dialog ref={confirmationDialog} aria-labelledby={`${title}-confirm`}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-sm overflow-auto rounded-lg border border-[#d6e8e2] bg-white p-4 text-[#173f40] shadow-xl backdrop:bg-black/35"
      onCancel={(event) => { event.preventDefault(); setConfirming(false); }}>
      <h2 id={`${title}-confirm`} className="m-0 text-base leading-6 font-semibold">确认导入{label}</h2>
      <p className="m-0 mt-2 text-sm">将新增 {counts?.add}、更新 {counts?.update} {isStudent ? "条学生记录" : "条科目成绩"}。</p>
      {!!preview?.zero_count && <p className="m-0 mt-2 text-sm text-amber-900">其中 {preview.zero_count} 条为 0 分，请确认是有效成绩。</p>}
      {!!preview?.counts.error && <p className="m-0 mt-2 text-sm text-amber-900">{preview.counts.error} 行有错误，将跳过。</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button className={secondary} type="button" autoFocus onClick={() => setConfirming(false)}>返回预览</button>
        <button className={primary} type="button" onClick={() => void commit()}>提交导入</button>
      </div>
    </dialog>}
  </>;
}
