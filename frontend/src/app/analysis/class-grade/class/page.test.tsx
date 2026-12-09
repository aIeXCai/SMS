import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ReportContent } from "./class-report-page";

vi.mock("@/lib/chart", () => ({ default: class { destroy() {} } }));

it("shows the offline overview and combined subject columns, and filters the roster by score band", () => {
  const histogram_bands = [{ label: "0–5%", ids: [1] }, { label: "95–100%", ids: [2] }];
  const rates = { low: 50, pass: 50, good: 50, excellent: 50 };
  const measure = { max: 100, count: 2, average: 50, highest: 100, lowest: 0, levels: [1, 0, 0, 1],
    configured_bands: [{ label: "0–100%", ids: [1, 2] }], histogram_bands, rates, bands: [] };
  render(<ReportContent report={{
    exam: "模拟考试", date: "2026-11-01", year: "2026-2027", cohort: "初中2024级", class_name: "1班",
    historical: true, decimals: 1,
    measures: [{ ...measure, code: "total", name: "总分" }, { ...measure, code: "语文", name: "语文" }],
    members: [
      { id: 1, student_id: "0001", name: "学生甲", total: 0, rank: 2, grade_rank: 2,
        scores: { 语文: 0 }, subject_ranks: { 语文: 2 }, absent_subjects: ["语文"] },
      { id: 2, student_id: "0002", name: "学生乙", total: 100, rank: 1, grade_rank: 1,
        scores: { 语文: 100 }, subject_ranks: { 语文: 1 }, absent_subjects: [] },
    ],
  }} />);
  expect(screen.getByText("最低总分")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "语文 / 级排" })).toBeInTheDocument();
  expect(screen.getByText("缺考")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "按分段查看名单" }), { target: { value: "95–100%" } });
  expect(screen.getByRole("heading", { name: "总分 95–100% 名单" })).toBeInTheDocument();
  expect(screen.queryByText("学生甲")).not.toBeInTheDocument();
  expect(screen.getByText("学生乙")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: "按考试配置分段" }));
  expect(screen.getByText("学生甲")).toBeInTheDocument();
  expect(within(screen.getByRole("combobox", { name: "按分段查看名单" })).getByRole("option", { name: "0–100% · 2 人" })).toBeInTheDocument();
});
