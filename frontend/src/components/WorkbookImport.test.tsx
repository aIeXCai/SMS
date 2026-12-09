import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import WorkbookImport from "./WorkbookImport";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get, post } }));
vi.mock("./workbook-import.module.css", () => ({ default: {} }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));
vi.mock("xlsx", () => ({
  read: () => ({
    SheetNames: ["填写说明_勿导入", "学生数据"],
    Sheets: { 学生数据: { "!ref": "A1:C2", "0:0": { v: "学号" }, "0:1": { v: "姓名" }, "0:2": { v: "班级" },
      "1:0": { v: "0001" }, "1:1": { v: "测试学生" }, "1:2": { v: "1班" } } },
  }),
  utils: {
    decode_range: () => ({ s: { c: 0, r: 0 }, e: { c: 2, r: 1 } }),
    encode_cell: ({ r, c }: { r: number; c: number }) => `${r}:${c}`,
  },
}));

it("parses and previews a workbook before allowing a confirmed write", async () => {
  get.mockResolvedValue({
    targets: [{ value: "7", label: "初三", cohort: "初中2024级", grade_level: "初三" }],
    classes: [{ id: 1, cohort: "初中2024级", grade_level: "初三", class_name: "1班" }],
  });
  const counts = { add: 1, update: 0, skip: 0, error: 0 };
  post.mockResolvedValueOnce({
    token: "preview-token", counts, zero_count: 0,
    rows: [{ row: 2, number: "0001", name: "测试学生", add: 1, update: 0, skip: 0, issues: [] }],
  }).mockResolvedValueOnce({ counts });
  const user = userEvent.setup();
  const onSuccess = vi.fn();
  const onClose = vi.fn();
  render(<WorkbookImport kind="students" onSuccess={onSuccess} onClose={onClose} />);
  await screen.findByRole("option", { name: "初三" });
  await user.selectOptions(screen.getByLabelText("导入到"), "7");
  const file = new File(["workbook"], "名册.xlsx");
  await user.upload(screen.getByLabelText("选择 Excel 文件"), file);
  await screen.findByRole("option", { name: "学生数据" });
  expect(screen.queryByRole("option", { name: "填写说明_勿导入" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "预览学生导入" }));
  expect(await screen.findByText("测试学生")).toBeInTheDocument();
  expect(post.mock.calls[0][1]).toMatchObject({ target: "7", rows: [{ row: 2, number: "0001" }] });
  await user.click(screen.getByRole("button", { name: "确认导入学生" }));
  expect(post).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "提交导入" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(post.mock.calls[1][1]).toMatchObject({ token: "preview-token" });
  expect(onSuccess).toHaveBeenCalledWith(counts);
});
