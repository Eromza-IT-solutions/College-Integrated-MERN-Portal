import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../context/AuthContext";
import AppRoutes from "./AppRoutes";

afterEach(cleanup);

function authValue(role) {
  return {
    user: {
      id: `demo-${role}`,
      name: "Test User",
      email: `${role}@eromza.test`,
      role,
      department: null,
      status: "active",
    },
    login: vi.fn(),
    logout: vi.fn(),
    switchRole: vi.fn(),
    isAuthenticated: true,
  };
}

function renderRoute(role, path) {
  render(
    <AuthContext.Provider value={authValue(role)}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

// Some roles keep their original layouts, which don't all render a <main>
// landmark (e.g. SuperAdminLayout), so search the whole rendered page.
async function expectPageHeading(name) {
  const headings = await screen.findAllByRole("heading", { name });
  expect(headings[0]).toBeInTheDocument();
}

async function expectPageText(text) {
  const matches = await screen.findAllByText(text);
  expect(matches[0]).toBeInTheDocument();
}

describe("admin role routes", () => {
  it("renders website content management route", async () => {
    renderRoute("websiteAdmin", "/website-admin/content");
    await expectPageHeading("Manage Website Content");
  });

  it("renders admission applications route", async () => {
    renderRoute("admissionAdmin", "/admission-admin/applications");
    await expectPageHeading("Manage Applications");
  });

  it("opens the admission fee page straight from a link (used in the installment emails)", async () => {
    renderRoute("student", "/student/payments/pay-admission-fee");
    await expectPageHeading("Pay Admission Fee");
  });

  it("renders the installment approval route", async () => {
    renderRoute("admissionAdmin", "/admission-admin/installments");
    await expectPageHeading("Installment Approval");
  });

  it("renders examination marks route", async () => {
    renderRoute("examAdmin", "/exam-admin/marks");
    await expectPageHeading("Marks & Results");
  });

  it("renders website departments route", async () => {
    renderRoute("websiteAdmin", "/website-admin/departments");
    await expectPageHeading("Departments & Courses");
  });

  it("renders website faculty route", async () => {
    renderRoute("websiteAdmin", "/website-admin/faculty");
    await expectPageHeading("Faculty Profiles");
  });

  it("renders website university toppers route", async () => {
    renderRoute("websiteAdmin", "/website-admin/toppers");
    await expectPageHeading("University Toppers");
  });

  it("renders website gallery route", async () => {
    renderRoute("websiteAdmin", "/website-admin/gallery");
    await expectPageHeading("Gallery & Documents");
  });

  // Verify Documents and Admission Status were merged into Manage Applications: old links open it.
  it("opens Manage Applications from the old document verification link", async () => {
    renderRoute("admissionAdmin", "/admission-admin/documents");
    await expectPageHeading("Manage Applications");
  });

  it("opens Manage Applications from the old admission status link", async () => {
    renderRoute("admissionAdmin", "/admission-admin/status");
    await expectPageHeading("Manage Applications");
  });

  it("renders the exam forms route", async () => {
    renderRoute("examAdmin", "/exam-admin/subjects");
    await expectPageHeading("Exam Forms");
  });

  it("renders examination timetables route", async () => {
    renderRoute("examAdmin", "/exam-admin/timetables");
    await expectPageHeading("Exam Timetables");
  });

  it("renders examination hall tickets route", async () => {
    renderRoute("examAdmin", "/exam-admin/hall-tickets");
    await expectPageHeading("Hall Tickets");
  });
});

describe("super admin secondary routes", () => {
  it("renders the users route", async () => {
    renderRoute("superAdmin", "/super-admin/users");
    await expectPageText("Total Users");
  });

  it("renders the admin panels route", async () => {
    renderRoute("superAdmin", "/super-admin/admin-panels");
    await expectPageText("Total panels");
  });

  it("renders the reports route", async () => {
    renderRoute("superAdmin", "/super-admin/reports");
    // await expectPageHeading("User Growth");
    await expectPageHeading("Reports & Analytics");
  });

  it("renders the audit logs route", async () => {
    renderRoute("superAdmin", "/super-admin/audit-logs");
    await expectPageHeading("Activity Log");
  });

  it("renders the system settings route", async () => {
    renderRoute("superAdmin", "/super-admin/settings");
    await expectPageText("College Name");
  });
});

describe("HOD routes", () => {
  it("renders the department info route", async () => {
    renderRoute("hod", "/hod/department");
    await expectPageText(
      /Maintain department details, facilities and contact information\./
    );
  });

  it("renders the manage teachers route", async () => {
    renderRoute("hod", "/hod/teachers");
    await expectPageHeading("Manage Teachers");
  });

  it("renders the manage students route", async () => {
    renderRoute("hod", "/hod/students");
    await expectPageHeading("Manage Students");
  });

  it("renders the attendance route", async () => {
    renderRoute("hod", "/hod/attendance");
    await expectPageHeading("Attendance");
  });

  it("renders the department reports route", async () => {
    renderRoute("hod", "/hod/reports");
    // await expectPageText("Reports Available");
    await expectPageText(/Organize, review and publish department reports/);
  });
});

const roleSecondaryRoutes = [
  // ["teacher", "/teacher/classes", "My Classes"],
  ["teacher", "/teacher/classes", "Class List"],
  // ["teacher", "/teacher/attendance", "Attendance"],
  ["teacher", "/teacher/attendance/report", "Attendance Report"],
  // ["teacher", "/teacher/marks", "Marks"],
  ["teacher", "/teacher/examinations/internal-marks", "Internal Marks"],
  ["teacher", "/teacher/timetable", "Timetable"],
  // ["teacher", "/teacher/updates", "Updates"],
  ["teacher", "/teacher/notices", "Notices"],
  ["student", "/student/profile", "Profile"],
  ["student", "/student/attendance", "Attendance"],
  ["student", "/student/examinations", "Examinations"],
  ["student", "/student/timetable", "Timetable"],
  ["student", "/student/hall-tickets", "Hall Tickets"],
  ["student", "/student/results", "Results"],
  ["student", "/student/fees", "Fees"],
  ["student", "/student/notices", "Notices"],
];

describe("teacher and student secondary routes", () => {
  it.each(roleSecondaryRoutes)(
    "renders %s route %s",
    async (role, path, heading) => {
      renderRoute(role, path);
      await expectPageHeading(heading);
    },
  );
});

// A signed-in user who logs out really loses the session, so the context drops the user. This lets
// the /login route render the sign-in form after PublicLogoutRoute has ended the session.
function renderRouteWithLogout(role, path) {
  const logout = vi.fn().mockResolvedValue();
  const base = authValue(role);

  function SignedInRoutes() {
    const [user, setUser] = useState(base.user);
    return (
      <AuthContext.Provider
        value={{
          ...base,
          user,
          isAuthenticated: Boolean(user),
          logout: vi.fn(async () => {
            logout();
            setUser(null);
          }),
        }}
      >
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthContext.Provider>
    );
  }

  render(<SignedInRoutes />);
  return { logout };
}

describe("signed-in users on public pages", () => {
  it("keeps the session while browsing the public site", async () => {
    const { logout } = renderRouteWithLogout("websiteAdmin", "/student-instructions");
    // Wait for the lazy public page to replace the suspense fallback.
    await waitFor(() => expect(screen.queryByText("Loading workspace...")).toBeNull());
    expect(logout).not.toHaveBeenCalled();
  });

  it("ends the session when the login page is opened", async () => {
    // The login page paints a canvas captcha; jsdom has no 2D context.
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillText: vi.fn(),
    });
    try {
      const { logout } = renderRouteWithLogout("websiteAdmin", "/login");
      await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
      expect(await screen.findByRole("button", { name: /sign in/i })).toBeInTheDocument();
    } finally {
      canvas.mockRestore();
    }
  });

  it("ends the session when a password-recovery page is opened", async () => {
    const { logout } = renderRouteWithLogout("websiteAdmin", "/forgot-password");
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    // The page renders for the (now signed-out) visitor instead of the portal dashboard.
    expect(await screen.findByRole("heading", { name: /forgot password/i })).toBeInTheDocument();
  });
});

describe("role dashboard routes", () => {
  it("renders the HOD dashboard route", async () => {
    renderRoute("hod", "/hod/dashboard");
    await expectPageHeading("Head of Department Dashboard");
  });

  it("renders the teacher dashboard route", async () => {
    renderRoute("teacher", "/teacher/dashboard");
    // await expectPageHeading("Teacher Dashboard");
    await expectPageHeading(/^(Good morning|Good afternoon|Good evening), Test$/);
  });

  it("renders the student dashboard route", async () => {
    renderRoute("student", "/student/dashboard");
    await expectPageHeading("Student Dashboard");
  });

  // Applicants have no separate dashboard any more: they use the student portal (admission form, fee payment).
  it("sends an applicant to the student dashboard", async () => {
    renderRoute("applicant", "/student/dashboard");
    await expectPageHeading("Student Dashboard");
  });

  it("redirects old applicant links to the student dashboard", async () => {
    renderRoute("applicant", "/applicant/dashboard");
    await expectPageHeading("Student Dashboard");
  });
});