import { vi, describe, it, expect, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockGet, mockDelete } = vi.hoisted(() => ({ mockGet: vi.fn(), mockDelete: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: mockGet, delete: mockDelete } }));

beforeEach(() => {
  mockGet.mockImplementation(async (path: string) => path === "/exams/options/"
    ? { academic_years: [], grade_levels: [] }
    : [1, 2].map((id) => ({ id, name: `考试 ${id}`, date: "2026-01-01", academic_year: "2025-2026", grade_level: "初中2024级" })));
  mockDelete.mockResolvedValue(undefined);
});

// Mock next/navigation
const mockReplace = vi.fn();
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  default: vi.fn(),
}));

// Mock next/link (used in the page)
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => {
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    return <a href={href} {...props}>{children}</a>;
  },
}));

// Mock AuthContext
const mockUseAuth = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => mockUseAuth(),
}));

// Mock permissions
vi.mock("@/lib/permissions", () => ({
  canWriteExams: vi.fn((user: { role?: string } | null) => {
    if (!user) return false;
    return ["admin", "grade_manager", "staff"].includes(user.role || "");
  }),
}));

// Must import after mocks
import ExamsList from "./page";

function renderPage() {
  return render(<ExamsList />);
}

it("opens the academic year dropdown and filters by the selected year", async () => {
  mockUseAuth.mockReturnValue({ user: { role: "admin" }, token: "tok", loading: false });
  mockGet.mockImplementation(async (path: string) => path === "/exams/options/"
    ? { academic_years: [{ value: "2026-2027", label: "2026-2027" }], grade_levels: [] }
    : []);
  const user = userEvent.setup();
  renderPage();
  const toggle = screen.getAllByRole("button", { name: "全部学年" }).find((button) => button.hasAttribute("aria-expanded"))!;
  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  await user.click(await screen.findByRole("button", { name: "2026-2027" }));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await waitFor(() => expect(mockGet).toHaveBeenCalledWith("/exams/", expect.objectContaining({
    academic_year: "2026-2027", page: "1",
  })));
});

it("makes no delete request until the second confirmation for selected exams", async () => {
  mockUseAuth.mockReturnValue({ user: { role: "admin" }, token: "tok", loading: false });
  const user = userEvent.setup();
  renderPage();
  await user.click(await screen.findByRole("checkbox", { name: "选中本页所有考试" }));
  await user.click(screen.getByRole("button", { name: /删除所选/ }));
  expect(mockDelete).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "继续" }));
  expect(mockDelete).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "永久删除考试及成绩" }));
  expect(mockDelete.mock.calls).toEqual([["/exams/1/"], ["/exams/2/"]]);
  mockDelete.mockClear();
});

describe("ExamsList — subject_teacher redirect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects subject_teacher to / (dashboard)", () => {
    mockUseAuth.mockReturnValue({
      user: { id: 3, username: "t1", email: "t@t.com", name: "T", role: "subject_teacher" },
      token: "tok",
      loading: false,
    });
    renderPage();
    expect(mockReplace).toHaveBeenCalledWith("/");
  });

  it("does NOT redirect admin", () => {
    mockUseAuth.mockReturnValue({
      user: { id: 1, username: "a", email: "a@a.com", name: "A", role: "admin" },
      token: "tok",
      loading: false,
    });
    renderPage();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("does NOT redirect grade_manager", () => {
    mockUseAuth.mockReturnValue({
      user: { id: 2, username: "g", email: "g@g.com", name: "G", role: "grade_manager" },
      token: "tok",
      loading: false,
    });
    renderPage();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("does NOT redirect while still loading", () => {
    mockUseAuth.mockReturnValue({
      user: { id: 3, username: "t1", email: "t@t.com", name: "T", role: "subject_teacher" },
      token: "tok",
      loading: true,
    });
    renderPage();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("does NOT redirect when user is null", () => {
    mockUseAuth.mockReturnValue({
      user: null,
      token: null,
      loading: false,
    });
    renderPage();
    expect(mockReplace).not.toHaveBeenCalledWith("/");
  });
});
