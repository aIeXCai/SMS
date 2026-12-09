"use client";

import { GraduationCap, UserCheck, UserMinus, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Stats } from "./types";

interface Props {
  stats: Stats | null;
}

interface CardDef {
  label: string;
  value: number | undefined;
  icon: LucideIcon;
  tone: string;
}

export default function StudentStatsCards({ stats }: Props) {
  const cards: CardDef[] = [
    { label: "学生总数", value: stats?.total_students, icon: Users, tone: "ui-stat--emerald" },
    { label: "在读学生", value: stats?.active_students, icon: UserCheck, tone: "ui-stat--blue" },
    { label: "已毕业", value: stats?.graduated_students, icon: GraduationCap, tone: "ui-stat--indigo" },
    { label: "休学", value: stats?.suspended_students, icon: UserMinus, tone: "ui-stat--amber" },
  ];

  return (
    <div className="ui-stats-grid">
      {cards.map(({ label, value, icon: Icon, tone }) => (
        <div key={label} className={`ui-stat ${tone}`}>
          <div className="min-w-0">
            <p className="ui-stat__label">{label}</p>
            <p className="ui-stat__value">{value ?? "--"}</p>
          </div>
          <span className="ui-stat__icon">
            <Icon size={20} strokeWidth={2.1} aria-hidden />
          </span>
        </div>
      ))}
    </div>
  );
}
