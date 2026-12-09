"use client";

import { Info } from "lucide-react";

interface Message {
  id: number;
  type: "success" | "danger" | "info";
  text: string;
}

interface Props {
  messages: Message[];
  onDismiss: (id: number) => void;
}

const alertClass: Record<string, string> = {
  success: "border-[#cdeadd] bg-[#f2fbf6] text-[#186a44]",
  danger: "border-[#f3cfcf] bg-[#fdf3f3] text-[#a12f2f]",
  info: "border-[#cfe7f9] bg-[#f3f9ff] text-[#1e5f96]",
};

export default function QueryMessages({ messages, onDismiss }: Props) {
  if (messages.length === 0) return null;

  return (
    <div className="mb-3">
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={`mb-2 flex items-start gap-2 rounded-xl border px-4 py-2.5 text-[0.83rem] leading-relaxed ${alertClass[msg.type] || alertClass.info}`}
          role="alert"
        >
          <Info size={15} strokeWidth={2.2} className="mt-0.5 shrink-0" aria-hidden />
          <span className="flex-1">{msg.text}</span>
          <button
            type="button"
            aria-label="关闭提示"
            className="shrink-0 cursor-pointer border-none bg-transparent text-lg leading-none text-current opacity-50 transition-opacity hover:opacity-100"
            onClick={() => onDismiss(msg.id)}
          >
            &times;
          </button>
        </div>
      ))}
    </div>
  );
}
