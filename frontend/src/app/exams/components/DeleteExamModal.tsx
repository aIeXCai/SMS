"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";

interface Props {
  examNames: string[];
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export default function DeleteExamModal({ examNames, onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [isFinal, setIsFinal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    cancel.current?.focus();
  }, [isFinal]);

  async function confirm() {
    if (pending) return;
    if (!isFinal) {
      setIsFinal(true);
      return;
    }
    setPending(true);
    setError("");
    try {
      await onConfirm();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "删除失败，请重试。");
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="delete-exam-title" aria-describedby="delete-exam-description"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-auto rounded-lg bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/55"
      onCancel={(event) => { event.preventDefault(); if (!pending) onCancel(); }}>
      <div className="flex items-start justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-4 text-red-900">
        <h2 id="delete-exam-title" className="flex items-center gap-2 text-base font-semibold">
          <AlertTriangle size={18} aria-hidden="true" />
          {isFinal ? "再次确认删除考试" : "确认删除考试"}
        </h2>
        <button type="button" aria-label="关闭" onClick={onCancel} disabled={pending}><X size={20} aria-hidden="true" /></button>
      </div>
      <div className="space-y-3 px-5 py-4">
        <p id="delete-exam-description" className="text-sm">
          {isFinal ? "删除后，以下考试及其所有成绩将无法恢复。" : `你选中了 ${examNames.length} 场考试。删除考试会同时删除关联成绩。`}
        </p>
        <ul className="max-h-40 list-disc space-y-1 overflow-auto rounded-md bg-gray-50 py-2 pl-7 pr-3 text-sm">
          {examNames.map((name, index) => <li className="break-words" key={index}>{name}</li>)}
        </ul>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 p-4">
        <button ref={cancel} type="button" onClick={onCancel} disabled={pending}
          className="rounded-md border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">取消</button>
        <button type="button" onClick={() => void confirm()} disabled={pending}
          className="inline-flex items-center gap-2 rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50">
          {isFinal && <Trash2 size={15} aria-hidden="true" />}
          {pending ? "正在删除…" : isFinal ? "永久删除考试及成绩" : "继续"}
        </button>
      </div>
    </dialog>
  );
}
