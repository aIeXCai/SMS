"use client";

import { BarChart3, FileSpreadsheet, GraduationCap, Inbox, Layers, Plus } from "lucide-react";
import EmptyState from "@/components/ui/EmptyState";
import ActionCard from "@/components/ui/ActionCard";

interface ScoreWorkbenchProps {
  canScoreWrite: boolean;
  isGradeManager: boolean;
  onImportClick: () => void;
}

export default function ScoreWorkbench({
  canScoreWrite,
  isGradeManager,
  onImportClick,
}: ScoreWorkbenchProps) {
  if (!canScoreWrite) {
    return (
      <EmptyState
          icon={Inbox}
          title="当前为只读视图"
          description="当前角色暂无成绩录入与修改权限。如需录入或管理成绩，请联系管理员开通。"
      />
    );
  }

  const thirdCard = isGradeManager
    ? {
        icon: Layers,
        tone: "indigo" as const,
        title: "年级概览",
        desc: "查看本年级整体成绩分布与趋势分析",
        href: "/analysis/class-grade",
      }
    : {
        icon: BarChart3,
        tone: "amber" as const,
        title: "查看进度",
        desc: "查看各班级考试进度与完成情况",
        href: "/analysis/class-grade",
      };

  return (
    <>
      <EmptyState
        icon={Inbox}
        title="暂未找到成绩记录"
        description="当前没有任何成绩数据。选择下面任意一种方式开始录入："
      >
        <div className="ui-action-grid">
          <ActionCard
            icon={Plus}
            tone="emerald"
            title="录入成绩"
            description="手动为单个学生录入考试成绩，适合少量数据录入场景"
            href="/scores/add"
            goLabel="开始录入"
          />
          <ActionCard
            icon={FileSpreadsheet}
            tone="blue"
            title="批量导入"
            description="通过 Excel 模板批量导入成绩数据，适合整班整年级的大批量录入"
            onClick={onImportClick}
            goLabel="选择文件"
          />
          <ActionCard
            icon={thirdCard.icon}
            tone={thirdCard.tone}
            title={thirdCard.title}
            description={thirdCard.desc}
            href={thirdCard.href}
            goLabel="去查看"
          />
        </div>
      </EmptyState>

      <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[var(--ui-ink-3)]">
        <GraduationCap size={14} strokeWidth={1.9} aria-hidden />
        <span>成绩录入后会按考试与班级自动汇总，可在「成绩查询」中核对。</span>
      </div>
    </>
  );
}
