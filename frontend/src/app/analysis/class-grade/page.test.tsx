import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Page from "./page";

const { get, push } = vi.hoisted(() => ({ get: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { role: "admin" }, token: "test", loading: false }),
}));
vi.mock("@/lib/api", () => ({ api: { get } }));

it("uses configured choices and clears dependent selections when the year changes", async () => {
  get.mockResolvedValue({
    academic_years: ["2026-2027", "2025-2026"],
    grades: [
      { academic_year: "2026-2027", cohort: "初中2024级", grade_level: "初三" },
      { academic_year: "2025-2026", cohort: "初中2024级", grade_level: "初二" },
    ],
    exams: [{ id: 10, name: "期中", academic_year: "2026-2027", grade_level: "初中2024级", class_ids: [1] }],
    classes: [{ id: 1, cohort: "初中2024级", class_name: "1班" }, { id: 2, cohort: "初中2024级", class_name: "2班" }],
  });
  render(<Page />);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("请选择学年");
  fireEvent.click(await screen.findByRole("button", { name: "2026-2027" }));
  click("请选择年级");
  expect(screen.queryByRole("button", { name: "初二 · 初中2024级" })).not.toBeInTheDocument();
  click("初三 · 初中2024级");
  click("请选择考试");
  click("期中");
  click("请选择班级");
  expect(screen.queryByRole("checkbox", { name: "2班" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: "1班" }));
  expect(screen.getByRole("button", { name: "进入班级/年级分析" })).toBeEnabled();
  click("2026-2027");
  click("2025-2026");
  expect(screen.getByRole("button", { name: "请选择考试" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "请选择班级" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "进入班级/年级分析" })).toBeDisabled();
  click("请选择年级");
  expect(screen.getByRole("button", { name: "初二 · 初中2024级" })).toBeInTheDocument();
});
