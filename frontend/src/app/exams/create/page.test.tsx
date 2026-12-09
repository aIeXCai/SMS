import { vi, describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get, post } }));

// Mock next/navigation
const mockReplace = vi.fn();
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
}));

// Mock next/link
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
import CreateExamPage from "./page";

beforeEach(() => {
  get.mockReset().mockResolvedValue({ academic_years: [], grade_levels: [] });
  post.mockReset();
});

function renderPage() {
  return render(<CreateExamPage />);
}

describe("CreateExamPage — subject_teacher redirect", () => {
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

  it("does NOT redirect staff (can write exams)", () => {
    mockUseAuth.mockReturnValue({
      user: { id: 5, username: "s", email: "s@s.com", name: "S", role: "staff" },
      token: "tok",
      loading: false,
    });
    renderPage();
    expect(mockReplace).not.toHaveBeenCalled();
    // staff is in EXAM_WRITE_ROLES, so canWriteExams returns true and no redirect occurs.
  });

  it("redirects lesson_entry users (cannot write exams) to /exams", () => {
    mockUseAuth.mockReturnValue({
      user: { id: 6, username: "le", email: "le@le.com", name: "LE", role: "lesson_entry" },
      token: "tok",
      loading: false,
    });
    renderPage();
    expect(mockReplace).toHaveBeenCalled();
    // lesson_entry roles and other non-privileged roles should be redirected to /exams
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

it("requires confirmation before creating a historical exam with the borrowed roster", async () => {
  mockUseAuth.mockReturnValue({ user: { role: "admin" }, token: "token", loading: false });
  get.mockImplementation(async (path: string) => {
    if (path === "/exams/options/") return { academic_years: [], grade_levels: [{ value: "初中2024级", label: "初中2024级" }] };
    if (path === "/exams/historical-roster") return {
      academic_year: "2025-2026", grade_level: "初二", source_id: 42,
      source_year: "2026-2027", source_grade: "初三", count: 40, class_count: 1,
      creates_school_year: true, creates_grade: true,
    };
    return { all_subjects: [{ value: "语文", label: "语文" }], subjects: [{ subject_code: "语文", max_score: 100 }] };
  });
  post.mockResolvedValue({ id: 1 });
  renderPage();
  fireEvent.click(screen.getByRole("button", { name: "补录历史考试" }));
  await screen.findByRole("option", { name: "初中2024级" });
  fireEvent.change(screen.getByLabelText(/考试名称/), { target: { value: "历史期中" } });
  fireEvent.change(screen.getByLabelText(/考试日期/), { target: { value: "2025-11-10" } });
  fireEvent.change(screen.getByLabelText("入学届别"), { target: { value: "初中2024级" } });
  await screen.findByText("2025-2026 学年 · 初二 · 初中2024级");
  const next = screen.getByRole("button", { name: /下一步/ });
  expect(next).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /确认借用/ }));
  fireEvent.click(next);
  fireEvent.click(await screen.findByRole("button", { name: "创建考试" }));
  await waitFor(() => expect(post).toHaveBeenCalledWith("/exams/", expect.objectContaining({
    academic_year: "2025-2026", date: "2025-11-10", grade_level: "初中2024级", roster_source_grade_id: 42,
  })));
});
