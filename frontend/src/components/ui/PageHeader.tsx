"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type PageHeaderActionVariant = "light" | "glass" | "primary" | "ghost";

export interface PageHeaderAction {
  /** 按钮文字，必须与原有文案一致，测试与用户可见文本都依赖它 */
  label: string;
  /** 内部跳转路径，与 onClick 二选一 */
  href?: string;
  onClick?: () => void;
  icon?: LucideIcon;
  variant?: PageHeaderActionVariant;
}

export interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  breadcrumb?: { label: string; href?: string }[];
  actions?: PageHeaderAction[];
  /** 需要放自定义组件（如导出按钮）时用这个，优先级高于 actions */
  actionsSlot?: ReactNode;
}

function renderAction(action: PageHeaderAction, index: number) {
  const { label, href, onClick, icon: Icon, variant = "light" } = action;
  const className = `ui-btn ui-btn--${variant}`;
  const content = (
    <>
      {Icon ? <Icon size={16} strokeWidth={2.2} aria-hidden /> : null}
      {label}
    </>
  );

  if (href) {
    return (
      <Link key={`${label}-${index}`} href={href} className={className}>
        {content}
      </Link>
    );
  }

  return (
    <button key={`${label}-${index}`} type="button" className={className} onClick={onClick}>
      {content}
    </button>
  );
}

/**
 * 统一页头：品牌渐变底 + 图标徽章 + 标题/说明/面包屑 + 右侧操作区。
 * 页面不要再自行定义 .page-header 样式，一律用这个组件。
 */
export default function PageHeader({
  title,
  description,
  icon: Icon,
  breadcrumb,
  actions,
  actionsSlot,
}: PageHeaderProps) {
  const controls = actionsSlot ?? actions?.map(renderAction);
  return (
    <header className="ui-page-header">
      <div className="ui-page-header__main">
        {Icon ? (
          <span className="ui-page-header__icon">
            <Icon size={22} strokeWidth={2.1} aria-hidden />
          </span>
        ) : null}
        <div className="min-w-0">
          <h1 className="ui-page-header__title">{title}</h1>
          {breadcrumb && breadcrumb.length > 0 ? (
            <nav aria-label="breadcrumb">
              <ol className="ui-page-header__crumbs">
                {breadcrumb.map((item, index) => (
                  <li key={`${item.label}-${index}`} className="flex items-center gap-1.5">
                    {item.href ? <Link href={item.href}>{item.label}</Link> : <span>{item.label}</span>}
                    {index < breadcrumb.length - 1 ? <span aria-hidden>/</span> : null}
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}
          {description ? <p className="ui-page-header__desc">{description}</p> : null}
        </div>
      </div>
      {(actionsSlot != null || !!actions?.length) && <div className="ui-page-header__actions">{controls}</div>}
    </header>
  );
}
