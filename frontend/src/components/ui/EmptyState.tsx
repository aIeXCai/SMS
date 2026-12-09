import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  /** 标题下方的操作区（按钮或操作卡片网格） */
  children?: ReactNode;
  className?: string;
}

/** 统一空状态：柔和图标徽章 + 标题 + 说明 + 可选操作区。 */
export default function EmptyState({
  icon: Icon,
  title,
  description,
  children,
  className,
}: EmptyStateProps) {
  return (
    <div className={className ? `ui-empty ${className}` : "ui-empty"}>
      <span className="ui-empty__badge">
        <Icon size={26} strokeWidth={1.8} aria-hidden />
      </span>
      <h2 className="ui-empty__title">{title}</h2>
      {description ? <p className="ui-empty__desc">{description}</p> : null}
      {children}
    </div>
  );
}
