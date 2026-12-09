import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import TeachingSettingsPage from "./page";

const { patch, get, replace } = vi.hoisted(() => ({
  patch: vi.fn(),
  get: vi.fn(),
  replace: vi.fn(),
}));
const auth = { user: { role: "admin" }, loading: false };
const router = { replace };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/api", () => ({ api: { get, patch } }));
vi.mock("./settings.module.css", () => ({ default: {} }));

it("selects individual or all classes and submits only selected IDs", async () => {
  get.mockImplementation((url: string) => Promise.resolve(url.endsWith("/catalog") ? {
    grades: [{ id: 1, start_year: 2026, grade_level: "初三", cohort: "初中2024级" }],
    classes: [
      { id: 11, cohort: "初中2024级", class_name: "1班", active: true },
      { id: 12, cohort: "初中2024级", class_name: "2班", active: false },
    ],
    subjects: [], subject_choices: [], cohort_choices: [], grade_choices: [],
    rules: { bands: [0, 100] },
  } : { current_term_id: null, school_years: [] }));
  patch.mockResolvedValue({ updated: 1 });
  const user = userEvent.setup();
  render(<TeachingSettingsPage />);

  await user.click(await screen.findByText("管理已有班级"));
  await user.click(screen.getByText("请选择班级"));
  const group = within(screen.getByRole("group", { name: "班级多选" }));
  const all = group.getByRole("checkbox", { name: "全年级（2 个班级）" });
  const first = group.getByRole("checkbox", { name: "1班" });
  const second = group.getByRole("checkbox", { name: "2班（已停用）" });
  expect(screen.getByRole("button", { name: "批量停用" })).toBeDisabled();
  await user.click(first);
  expect(all).toBePartiallyChecked();
  expect(screen.getByText("已选 1 个班级")).toBeInTheDocument();
  await user.click(all);
  expect(first).toBeChecked();
  expect(second).toBeChecked();
  expect(screen.getByText("已选 2 个班级")).toBeInTheDocument();
  await user.click(second);
  await user.click(screen.getByRole("button", { name: "批量停用" }));
  expect(patch).toHaveBeenCalledWith("/teaching-settings/classes", {
    grade_id: 1, class_ids: [11], active: false,
  });
});
