import { it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeleteExamModal from "./DeleteExamModal";

it("requires two confirmations and lists every exam in the batch", async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  render(<DeleteExamModal examNames={["期中", "期末"]} onCancel={vi.fn()} onConfirm={onConfirm} />);
  expect(screen.getByRole("dialog", { name: "确认删除考试" })).toBeInTheDocument();
  expect(screen.getByText("期中")).toBeInTheDocument();
  expect(screen.getByText("期末")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "继续" }));
  expect(onConfirm).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog", { name: "再次确认删除考试" })).toBeInTheDocument();
  expect(screen.getByText(/所有成绩将无法恢复/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "永久删除考试及成绩" }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

it("can cancel at the final confirmation without deleting", async () => {
  const user = userEvent.setup();
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(<DeleteExamModal examNames={["期中"]} onCancel={onCancel} onConfirm={onConfirm} />);
  await user.click(screen.getByRole("button", { name: "继续" }));
  await user.click(screen.getByRole("button", { name: "取消" }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onConfirm).not.toHaveBeenCalled();
});
