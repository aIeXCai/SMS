"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type ActionCardTone = "emerald" | "blue" | "amber" | "indigo";

export interface ActionCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  /** 内部跳转，与 onClick 二选一 */
  href?: string;
  onClick?: () => void;
  tone?: ActionCardTone;
  goLabel?: string;
}

/** 统一操作卡片：图标磁贴 + 标题 + 说明 + 悬浮显现的引导文案。 */
export default function ActionCard({
  icon: Icon,
  title,
  description,
  href,
  onClick,
  tone = "emerald",
  goLabel = "前往",
}: ActionCardProps) {
  const inner = (
    <>
      <span className={`ui-action-card__icon ui-tone-${tone}`}>
        <Icon size={20} strokeWidth={2} aria-hidden />
      </span>
      <span className="ui-action-card__title">{title}</span>
      <span className="ui-action-card__desc">{description}</span>
      <span className="ui-action-card__go">
        {goLabel}
        <ArrowRight size={14} strokeWidth={2.4} aria-hidden />
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className="ui-action-card">
        {inner}
      </Link>
    );
  }

  return (
    <button type="button" className="ui-action-card" onClick={onClick}>
      {inner}
    </button>
  );
}
