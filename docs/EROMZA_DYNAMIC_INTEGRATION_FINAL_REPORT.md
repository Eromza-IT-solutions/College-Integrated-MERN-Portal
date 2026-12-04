# EROMZA College Portal: Dynamic Integration Final Report

**Branch:** `backend/aafiya` · **Base commit:** `72a566a` · **Date:** 2026-12-01
**State:** all work is uncommitted in the working tree. Nothing was committed, pushed or merged.

---

## A. Executive summary

The goal was to make every data page of the portal read and write real MongoDB data without changing how the frontend looks. That is done for all 8 roles. On the public website, the pages with forms are done (contact form, applicant registration, teacher login). Five gaps remain; they are listed in section I.

| | Pages |
|---|---|
| Pages audited (sidebar pages + student sub-pages + public pages) | **96** |
| Fully dynamic (real data, actions persist, errors shown) | **81** |
| Partially dynamic (real data, but one feature has no backend or no UI control) | **7** |
| Static by decision (informational public pages, unchanged) | **8** |
| Blocked | **0** |

**How the work was done:**
- Pages kept their markup. Only data loading, handlers and a few status texts changed.
- Where a role has a shared context (Teacher, Student exam/payment/admission), the provider loads real data. Where pages are prop-driven (Student Dashboard/Profile), a container feeds them. The page markup is untouched in both cases.
- Every demo array, `SEED_*` list, `optionalFetch` fallback and simulated delay or gateway on a routed page was removed.
- When an API fails, the page shows its existing error or empty state, or the shared `ErrorState`. It never falls back to sample rows.
- New backend features follow the existing module pattern: zod validation, `requirePermission`, scope and ownership checks, audit log, tests.

**Test results:**

| Suite | Result |
|---|---|
| Server tests | **1172 / 1172 pass** (52 suites). 43 of these tests are new. |
| Server lint | clean |
| OpenAPI | valid, 150 paths (was 125) |
| Client tests | **125 / 125 pass** (19 files) |
| Client lint | 0 errors, 73 warnings (was 76, all pre-existing) |
| Client production build | succeeds |

---

## B. Results by role

Legend: **A** fully dynamic · **B** partial · **S** static by decision.

### Super Admin (9)
| Page | Status | Data source / actions |
|---|---|---|
| Dashboard | A | Real numbers: users and active % from `/admin/users`, active admin accounts, report exports from `/audit-logs?action=reportExported`, API/DB health from `/health`. Recent activity is the latest audit-log entries, refreshed every 60 s. The simulated live updates were removed. |
| Manage Users | A | `GET/POST/PATCH/DELETE /admin/users`. Uses the portal's real 8 roles instead of "Admin/Faculty". Create gives a one-time temporary password (the user must change it at first sign-in). Status toggle sends PATCH. Delete deactivates the account (soft), and Undo re-activates it. |
| Manage Admin Panels | A | Each panel is one built-in admin role (`/roles` plus that role's users). The toggle deactivates or re-activates that role's accounts after a confirm. Super Admin is protected. "Create panel" explains that panels map to built-in roles. "Manage" goes to Manage Users. |
| System Settings | A | New `GET/PUT /settings` (SystemSetting model). Fields load and save. "Run backup" explains that backups run on the database server. |
| Reports, Audit Logs, Academic Data, Refunds, Timetable | A | Already dynamic; unchanged. |

### Website Admin (6)
| Page | Status | Notes |
|---|---|---|
| Dashboard, Manage Content, Departments, Faculty, Gallery, Notices | A | Already dynamic (WebsiteContent). Departments and Faculty stay WebsiteContent, which avoids conflicting writes into the Department/Teacher masters. `archiveContent` exists, but no archive button exists in the UI, so nothing was added. |

### Admission Admin (6)
| Page | Status | Notes |
|---|---|---|
| Dashboard, Manage Applications, Verify Documents, Admission Status, Fees & Payments, Refunds | A | The user's WIP integration is preserved unchanged. One addition: applicants now get an in-app notification on approve / waitlist / return / reject / cancel / document verify (additive lines in `admission.service.js`). |

### Exam Admin (7)
| Page | Status | Changes |
|---|---|---|
| Dashboard, Exam Sessions, Refunds | A | Unchanged. |
| Exam Timetables | A | The injected demo schedule was removed. An exam without a schedule now starts empty. Load errors are shown. |
| Subjects & Exam Forms | A | **Subjects:** real subjects from `/exams/reference`, read-only (Exam Admin has no `subjects` permission). **Exam Forms:** real student forms from `/exam-forms`. Edit or a status click records **Approve/Reject via `POST /exam-forms/:id/decision`**, and a reason is required to reject. The student is notified. The demo add/edit/delete was removed. |
| Hall Tickets | A | The 12 `SEED_TICKETS` were removed. Add opens Generate (tickets come from approved forms). Delete **blocks** the ticket, which is auditable (tickets are never deleted). PDF download is limited to issued tickets. |
| Marks & Results | A | Demo rows were removed. **Marks:** real `/marks`, read-only. **Results:** real result sheets. Add opens sheets for approved forms (`/results/open`). Enter marks (`PUT /results/:id/marks`), publish (`/results/:id/publish`), **unpublish/withhold** (status click), **PDF** (`/results/:id/pdf`). |

### HOD (8)
All 6 pages that called missing `fetchHod*` functions now use the new `services/hodApi.js`. The server limits every list to the HOD's department.
| Page | Status | Data / actions |
|---|---|---|
| Dashboard | A | Department report, attendance trend per month, programme performance from published results, workload from the timetable, pending approvals (leaves, submitted marks, teaching plans), and activity. |
| Department Info | A | Details are live from Department / reports / users (read-only). **Facilities** are new CRUD in `/department-records` (kind `facility`). |
| Manage Teachers | A | `/admin/teachers` + `/admin/users` + timetable hours. Allocations come from the timetable. Both are read-only, with an explanation. |
| Manage Students | A | `/students` (department scope). Performance comes from published `/results`. Read-only. |
| Attendance | A | Students: aggregated from `/attendance` registers. **Faculty:** new CRUD in `/faculty-attendance`. |
| Marks Approval | A | Real submitted marks grouped per subject/component. Approve/Return goes through `POST /marks/decision`. The Practical tab shows practical/lab components, from the same marks records. |
| Department Reports | A | Academic: live department report figures. **Activity reports:** new CRUD in `/department-records` (kind `activity`). |
| Timetable | A | Unchanged. |

### Teacher (12)
The `TeacherShared` provider now loads everything from the API (`services/teacherApi.js`). Pages read classes, timetable and students from context. The topbar shows the teacher's real name and unread notifications.
| Page | Status | Data / actions |
|---|---|---|
| Dashboard, My Classes, Timetable | A | Own timetable (`/timetable`) and students per class (`/students`). |
| Attendance Report, Defaulter List | A | Own registers (`/attendance`). **Remind** sends a real in-app notification to the student (new `POST /attendance-reminders`, own classes only). |
| Internal Marks | A | Save draft goes through `POST /marks` (one component per column). Submit goes through `POST /marks/submit` and then to HOD approval. The page loads in a locked state once submitted. |
| Exam Results | A | New `GET /teaching-results`: published results only for subjects the teacher teaches (see the security section). |
| Notices | A | `/website/members/notices`. Read state is kept per viewer in browser storage. |
| Assignments | A | New `/assignments`: create (only for classes in own timetable) and grade submissions. |
| Apply Leave, Leave Status | A | New `/leaves`: apply (server checks overlap and the yearly balance) and cancel a pending leave. |
| Exam Duty | A | New `/exam-duties`: list own duties and acknowledge. |

### Student (9 sidebar pages + 19 sub-pages)
| Page | Status | Data / actions |
|---|---|---|
| Dashboard | A | Container: `/students/me`, `/attendance/summary`, today's `/timetable`, `/results` (average SGPA), hall-ticket papers, notices, fees (paid payments plus pending exam fees). |
| Profile | A | Container: `/students/me` + new `/students/me/profile` (own admission record). Mobile is saved via `PATCH /students/:id`. Photo upload goes to private storage. Changing other fields is refused with an explanation. |
| Attendance, Timetable, Hall Tickets, Results, Notices | A | Already dynamic. |
| Examinations (`/student/examinations`) and Fees (`/student/fees`) | A | Now render the existing connected `Examinations.jsx` / `Fees.jsx`. These routes previously showed a bare placeholder. |
| Exam sub-pages: Dashboard, Form, Fee Payment | A | Real exam form flow (start, subjects, continue) and real fee payment (order, gateway, verify). The gateway is in test mode. |
| Exam sub-pages: ABC ID, Photo | A | New `PATCH /students/me/abc-id`, `POST/GET /students/me/photo` (JPEG ≤500 KB, validated bytes, private). |
| Exam sub-page: Revaluation | A | New `/revaluations`: request subjects of own published result. The Exam Admin decides through the API. |
| Payments: Pay Pending Fee, Download Payment Receipts | A | Real pending exam fees and real paid receipts. |
| Payments: Pay Admission Fee | A | Shows the real admission payment (paid) or locked. |
| Payments: Brochure Codes, Misc Fee, College Receipts | **B** | No backend exists for brochure codes, miscellaneous fees or offline cash receipts. The lists are empty, never fake. |
| Admission sub-pages ×7 | **B** | Show the student's own admitted application (tracker at "confirmed"). Dates and fee tables are empty (students have no `applications` or `feeStructures` permission). Re-submission is refused with an explanation. |

### Applicant (7)
All pages load through `ApplicantData.jsx` → `services/applicantPortalApi.js`. Only the applicant's own records are returned.
| Page | Status | Data / actions |
|---|---|---|
| Dashboard, Application Status, My Application | A | Own application, documents status, stage timeline, fee status, unread count. |
| Documents | A | Real upload and re-upload (`POST /admissions/applications/:id/documents`). The file name field opens a hidden file picker, so the look is unchanged. |
| Notifications | A | New `/notifications`. Read and read-all are saved on the server. Applicants are notified on admission decisions and document reviews. |
| Profile | A | Phone is saved through `PATCH /admin/users/:id` (own). Address and guardian details belong to the application form, so changes are refused with guidance. |
| Payments | A | Already dynamic. |

### Public website (16)
| Page | Status | Notes |
|---|---|---|
| Home (notices/news), Notice board, Content detail, Login, Forgot/Reset password | A | Already dynamic. |
| Contact | A | New public `POST /enquiries` (rate limited 10/h/IP, honeypot, validation). Staff list them via `GET /enquiries`. |
| Student Registration | A | `POST /auth/register`. The server verifies by **email link**: the page says "Verify your email", and the new `/verify-email?token=` route activates the account (`POST /auth/verify-email`). The SMS OTP step is skipped because no SMS/OTP service exists. |
| Teacher Login | A | `POST /auth/login` through the auth context, then redirects to the role home. The role always comes from the server. |
| Teacher Registration | A | Self-registration is refused with a clear message, because staff accounts are created by administrators. |
| About, Examination, Prospectus, Arts/Commerce/Science departments, NAAC, NIRF | **S** | Informational content, unchanged. Published `page` WebsiteContent can already be served at `/pages/:slug`. |
| Home (hero/static sections) | B | Notices and news are live; the marketing sections are static by design. |

### Shared components
- **Topbar** (shared by Super Admin, Exam Admin, HOD): shows the signed-in user's real role. "Live" follows `/health`.
- **Notification bell:** shows the user's real notifications and count. Mark-all-read is saved on the server.
- **Teacher and Student topbars:** real name and unread notifications.

---

## C. File change report

### Created (backend)
| File | Why |
|---|---|
| `server/src/models/Leave.js`, `ExamDuty.js`, `Assignment.js`, `FacultyAttendance.js`, `DepartmentRecord.js`, `Notification.js`, `SystemSetting.js`, `Enquiry.js`, `Revaluation.js` | Models for features shown in the UI that had no data store. |
| `server/src/modules/staff/staff.validation.js`, `staff.service.js`, `staff.routes.js` | Leaves, exam duties, assignments, faculty attendance, department records, attendance reminders. |
| `server/src/modules/notifications/notifications.routes.js` | Own notifications (bell + applicant page). |
| `server/src/modules/settings/settings.routes.js` | System Settings. |
| `server/src/modules/enquiries/enquiries.routes.js` | Contact form. |
| `server/src/modules/examinations/revaluations.routes.js` | Student revaluation. |
| `server/src/modules/academics/teachingResults.routes.js` | Teacher Exam Results, limited to the teacher's own subjects. |
| `server/src/modules/students/students.self.routes.js` | Student profile, ABC ID, private photo. |
| `server/src/services/notificationService.js` | Best-effort `notify()` used by decisions. It returns at once when the database is not connected, so it can never hold up the action it reports on. |
| `server/tests/staffModules.test.js` (31 tests), `server/tests/portalModules.test.js` (12 tests) | Route, permission, scope, validation and persistence tests. |

### Created (frontend)
| File | Why |
|---|---|
| `client/src/services/staffApi.js` | Client for the new endpoints. Includes a paginated `fetchAllPages`. |
| `client/src/services/hodApi.js` | HOD loaders and actions (replaces the 12 missing functions). |
| `client/src/services/teacherApi.js` | Teacher workspace loader and actions. |
| `client/src/services/studentPortalApi.js` | Student dashboard, profile, exam, payments and admission loaders. |
| `client/src/services/applicantPortalApi.js` | Applicant workspace loader and actions. |
| `client/src/services/userAdminApi.js` | Users, roles and permissions for Super Admin. |
| `client/src/hooks/useNotifications.js` | Shared notifications hook. |
| `client/src/features/applicant/ApplicantData.jsx` | Loader/error gate for applicant pages. |
| `client/src/features/dynamicIntegration.test.jsx` | Teacher and exam-form decision flow tests. |

### Modified (backend)
`server/src/app.js`, `config/env.js` and `.env.example` (rate limit) · `routes/index.js` (mount new routes) · `models/index.js`, `models/Student.js` (`abcId`, `photoKey`) · `utils/constants.js` (new enums) · `modules/students/students.routes.js` (mount self routes) · `modules/examinations/examinations.service.js` (subject details in reference data; schedule in eligibility; notify on form decision) · `modules/admission/admission.service.js` (additive applicant notifications only; WIP preserved) · `scripts/data/permission-matrix.json` (196 → 252 rows, insert-only) · `docs/openapi.yaml` (+25 paths) · `server/tests/seedPermissions.test.js` (the signed-off matrix count is re-pinned from 196 to 252 as a named constant; it is still a change detector).

### Modified (frontend)
- **Exam Admin:** `HallTickets`, `SubjectsAndExamForms`, `MarksAndResults`, `ExamTimetables`.
- **HOD:** `HODDashboard`, `DepartmentInfo`, `ManageTeachers`, `ManageStudents`, `Attendance`, `MarksApproval`, `DepartmentReports`.
- **Teacher:** `TeacherShared`, `TeacherLayout`, and the pages `ApplyLeave`, `Assignments`, `AttendanceReport`, `DefaulterList`, `ExamResults`, `InternalMarks`, `MyClasses`, `TeacherDashboard`, `Timetable` (data source and handler lines only).
- **Student:** `StudentLayout`, `StudentDashboard`, `Profile`, `examinations/*` (provider and 6 handlers), `payments/PaymentsShared`, `admission/AdmissionShared`.
- **Applicant:** all 6 pages.
- **Super Admin:** `ManageUsers`, `ManageAdminPanels`, `SystemSettings`, `SuperAdmin_dashboard`, `SuperAdmin_Topbar`.
- **Shared and public:** `components/common/NotificationBell`, `public-website/pages/ContactPage`, `admissions/StudentRegistration`, `auth/TeacherLogin`, `auth/TeacherRegistration`, `routes/AppRoutes` (`/verify-email` route), `services/authService` (`registerApplicant`, `verifyEmail`).
- **Tests updated** to assert API data instead of demo names: `hodPages`, `roleDashboards`, `adminSecondaryPages`, `superAdminSecondaryPages`, `SuperAdmin_Topbar.title`, `AppRoutes`.

### Deleted
None. The now-unused mock files (`client/src/mocks/{hodData,applicantData,teacherData,studentData,superAdminData,…}.js`) and the untracked exam files of unknown origin were left in place for the team to decide.

---

## D. Database report

| Model (collection) | Key fields / relations | Indexes |
|---|---|---|
| Leave (`leaves`) | `userId`→User, `departmentId`→Department, type, from/to, days, status, decidedBy | `{departmentId,status,createdAt}` |
| ExamDuty (`examduties`) | `userId`→User, `examId`→Exam, date, start/end, venue, role, acknowledgedAt | unique `{userId,date,startTime}` |
| Assignment (`assignments`) | `teacherUserId`, `subjectId`, `programId`, `academicYearId`, semester, division, `submissions[{studentId,marks}]` | `{programId,semester,division,subjectId}` |
| FacultyAttendance (`facultyattendances`) | `teacherUserId`, `departmentId`, month, workingDays, daysPresent, status | unique `{teacherUserId,month}` |
| DepartmentRecord (`departmentrecords`) | `departmentId`, kind (facility/activity), name, category, recordDate, status | `{departmentId,kind,recordDate}` |
| Notification (`notifications`) | `userId`, title, message, category, link, readAt | `{userId,createdAt}`, `{userId,readAt}` |
| SystemSetting (`systemsettings`) | single doc `key: "system"`: general / security / notifications / backup | unique `key` |
| Enquiry (`enquiries`) | name, email, phone, subject, message, status | `{createdAt}` |
| Revaluation (`revaluations`) | `studentId`, `resultId`, `examId`, `subjectId`, reason, fee, status | unique `{resultId,subjectId}` |
| Student (existing) | + `abcId` (12 digits), `photoKey` (private path, `select:false`) | — |

The tests use an in-memory MongoDB replica set. No real database was read, seeded, modified or deleted.

---

## E. API report

**Reused and now connected to the UI:** `/admin/users` (CRUD), `/admin/teachers`, `/admin/departments`, `/roles`, `/audit-logs`, `/students`, `/students/:id` (mobile), `/attendance`, `/attendance/summary`, `/attendance/mark`, `/marks`, `/marks/submit`, `/marks/decision`, `/results`, `/results/open`, `/results/:id/{marks,publish,unpublish,pdf}`, `/exam-forms`, `/exam-forms/:id/decision`, `/exam-forms/hall-tickets/:id`, `/exams/reference`, `/exams/eligibility`, `/exams/:id/form`, `/exam-forms/:id/{subjects,continue}`, `/payments`, `/payments/orders`, `/payments/:id/verify`, `/teaching-plans`, `/timetable`, `/timetable/reference`, `/reports/department`, `/website/members/notices`, `/admissions/applications(/:id)(/documents|/pdf)`, `/auth/login`, `/auth/register`, `/auth/verify-email`, `/auth/me`, `/health`.

**Added:**
- **Staff:** `GET/POST /leaves`, `POST /leaves/:id/cancel`, `POST /leaves/:id/decision`, `GET/POST /exam-duties`, `POST /exam-duties/:id/acknowledge`, `DELETE /exam-duties/:id`, `GET/POST /assignments`, `PUT /assignments/:id/submissions/:studentId`, `GET/POST /faculty-attendance`, `PATCH/DELETE /faculty-attendance/:id`, `GET/POST /department-records`, `PATCH/DELETE /department-records/:id`, `POST /attendance-reminders`.
- **Portal:** `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/:id/read`, `GET/PUT /settings`, `POST /enquiries` (public), `GET /enquiries`, `PATCH /enquiries/:id`.
- **Students and exams:** `GET /teaching-results`, `GET/POST /revaluations`, `POST /revaluations/:id/decision`, `GET /students/me/profile`, `PATCH /students/me/abc-id`, `GET/POST /students/me/photo`.

**Modified (additive):** `GET /exams/reference` returns subject category, max marks and active flag. `GET /exams/eligibility` includes the exam `schedule`.

All added paths are documented in `docs/openapi.yaml`.

---

## F. Security report

- **RBAC:** every new route uses `requirePermission(resource, action)`. Rows were added to the matrix insert-only. No existing rule was changed or widened.
  | Resource | Rules |
  |---|---|
  | `leaves` | teacher/hod own create/update/view; hod view+approve department; superAdmin view+approve all |
  | `examDuties` | examAdmin/superAdmin create/view/delete; teacher/hod view own (hod department) and acknowledge own |
  | `assignments` | teacher/hod own; hod view department |
  | `facultyAttendance`, `departmentRecords` | hod department CRUD; superAdmin view |
  | `notifications` | all roles view own |
  | `systemSettings` | superAdmin only |
  | `enquiries` | websiteAdmin/superAdmin view/update; create is public and rate limited |
  | `revaluations` | student create/view own; examAdmin view/approve |
  | `teachingResults` | teacher view own |
- **Decision: teacher results.** Giving teachers the existing `results:view` would have exposed **every** result, because the existing scope logic returns "all" for roles that are neither student nor department-scoped. A separate `teachingResults` resource and endpoint were added instead. It returns only published result lines for subjects in the teacher's active timetable, for students of those class divisions. A test proves teachers still get 403 on `/results`.
- **Ownership and department checks:** leave decisions are department-checked, and an HOD cannot decide their own leave. Exam-duty acknowledgement is owner-only. Grading is owner-only. Faculty attendance is checked against the teacher's department. Reminders are filtered to the teacher's own classes. Revaluation only accepts the caller's own published result. Student self-service routes take no id and only touch the caller's own record. Applicant data is own-scope only.
- **Documents and photos:** student photos use the same image byte validation as admission documents (real JPEG check, ≤500 KB). They are stored outside the web root, served `private, no-store` with `nosniff`, and never public. The admission document rules were not weakened.
- **Global rate limit:** the hard-coded 100 requests / 15 min / IP lockout was replaced. Signed-in users are now counted **per account** (default 1500 / 15 min) and anonymous visitors per IP (default 3000). All three values come from env (`RATE_LIMIT_GLOBAL_WINDOW_MS`, `RATE_LIMIT_GLOBAL_USER_MAX`, `RATE_LIMIT_GLOBAL_IP_MAX`). The login, forgot and reset limiters are unchanged. The enquiry form has its own 10/h/IP limiter.
- **`FIELD_ENCRYPTION_KEY`:** already required outside tests and validated as a 32-byte base64 key; the server exits on a bad or missing key. No change was needed. No key was generated or read. The shared database still needs the team's key in each developer's `server/.env`.
- **Payments:** unchanged. The amount always comes from the server, and the gateway signature is verified on the server. The client uses the fake gateway only in development builds; Razorpay requires `rzp_test_` keys. Admin bulk actions and staff account creation are audited by the existing endpoints.
- **Staff registration:** still admin-only. The page now refuses self-registration.
- **Audit logging:** every new create/update/decision writes an audit row through `auditSafe`.

---

## G. Test report

| Suite | Command | Result |
|---|---|---|
| Server tests (Jest + mongodb-memory-server) | `npm test` (server) | **1172 passed / 1172** (52 suites). Baseline before this work: 1129. |
| New server tests | `staffModules.test.js`, `portalModules.test.js` | 31 + 12 pass. They cover RBAC (403), other department and other owner (404), validation (400), duplicates (409), persistence and notifications. |
| Server lint | `npx eslint src tests scripts` | clean |
| OpenAPI | `npm run openapi:check` | valid: 150 paths, 601 refs |
| Client tests (Vitest) | `npx vitest run` | **125 passed / 125** (19 files) |
| Client lint | `npm run lint` | 0 errors, 73 warnings (pre-existing types; was 76) |
| Client build | `npm run build` | succeeds (existing chunk-size warning only) |

**Role and permission coverage in the tests:**
- Teacher, HOD (own and other department), Exam Admin, Super Admin, student (own and other), applicant (own) and anonymous are each exercised against the new endpoints.
- Client tests assert that each page renders API data, that actions call the right service with the right payload, and that an API failure shows an error rather than demo rows. This covers HOD (7 tests), dashboards (4), Teacher and exam-form decision (5), Super Admin pages (13), route smoke tests (44).

**Browser testing (2026-12-02):** headless Edge against local test databases. 98 pages opened as every role and 36 forms or actions verified in the database. It found 7 bugs, all fixed and re-tested. See `docs/EROMZA_BROWSER_TEST_REPORT.md`.

---

## H. UI preservation report

- Changes are limited to data loading, state, handlers and a few status texts. Every touched page keeps its JSX structure and Tailwind/CSS classes.
- An audit of every added line containing `className` in the changed page files (`git diff -U0 | grep '^+.*className'`) shows only three kinds of line:
  - existing class strings on lines whose handler or text changed;
  - two Student container loader/error wrappers that copy the layout's existing `p-6` placeholder;
  - the PDF row action in Marks & Results, which copies the style of the neighbouring row buttons.
- Text changed only where it described demo behaviour. Examples: "Add Demo" became "Add Tickets", and "Demo records are…" became "…stored in the college database". Status labels on the Exam Forms tab now use the real statuses (Submitted / Approved / Rejected). No fonts, colours, spacing, layouts, sidebars or topbar designs changed.
- Non-visual additions:
  - a hidden `<input type="file">` behind the existing Applicant "File name" field;
  - `readOnly` on two hall-ticket identity fields;
  - native `confirm`/`prompt` dialogs for withholding a result and bulk panel toggles;
  - a `key` on the Teacher `<Outlet>` and on the student providers, so pages remount once data loads.
- The existing route tests (44) and page tests still find every original heading and control.

---

## I. Remaining work and decisions for the team

1. **No HOD control to decide teacher leaves.** The API (`POST /leaves/:id/decision`) and the dashboard's pending-approvals list exist, but no HOD page has an approve/reject control. Adding one is a UI change, so it needs the frontend team. Until then, leave decisions can only be made through the API.
2. **No Exam Admin UI to decide revaluations.** The API exists (`POST /revaluations/:id/decision`); no screen exposes it.
3. **Brochure codes, miscellaneous fees and college (cash) receipts** have no backend or business rules. These lists show empty. The fee catalogue and amounts need an institutional decision.
4. **Student admission sub-pages:** dates and fee tables are empty because students have no `applications` or `feeStructures` permission. A read-only "current admission schedule" endpoint would need a product decision.
5. **SMS OTP:** no SMS provider exists, so registration uses the existing email-link verification.
6. **System Settings are stored but not enforced yet.** Session timeout, password length and 2-step still come from env and code. Wiring them into auth is a separate security change.
7. **Static public pages** (About, Prospectus, departments, NAAC, NIRF) were left as informational content.
8. **Teacher substitutes:** teachers cannot list other staff (least privilege), so the substitute list only offers "Not required".
9. **Assignment submissions:** teachers can grade submissions, but no student page exists to submit an assignment.
10. **Unused code** (mock files, `examAdminDemoAdapter`, `StudentPortal`/`TeacherPortal`, untracked exam files) is left for the team to delete.
11. **Shared database** needs the team's `FIELD_ENCRYPTION_KEY`. Run `npm run seed:permissions` (insert-only) to load the 56 new permission rules into each database.

---

## J. Git report

- **Branch:** `backend/aafiya` (HEAD `72a566a`, same as `origin/main`). Nothing committed, pushed or merged.
- **Backups of earlier user WIP:** tag `wip-backup-2026-12-01` and `stash@{0}` (from the previous session). There is also a temporary archive of the pre-session WIP in the session scratchpad.
- **Working tree:** 86 tracked files modified (includes the earlier Admission Admin WIP) and 30 untracked paths. Full list:

```
 M client/src/components/common/NotificationBell.jsx
 M client/src/features/admin/adminPages.test.jsx                      (earlier WIP)
 M client/src/features/admin/adminSecondaryPages.test.jsx
 M client/src/features/admin/admission/*                              (earlier WIP, untouched this session)
 M client/src/features/admin/examination/{ExamTimetables,HallTickets,MarksAndResults,SubjectsAndExamForms}.jsx
 M client/src/features/admin/super/{ManageAdminPanels,ManageUsers,SuperAdmin_Topbar,SuperAdmin_dashboard,SystemSettings}.jsx
 M client/src/features/admin/super/SuperAdmin_Topbar.title.test.jsx
 M client/src/features/admin/superAdminSecondaryPages.test.jsx
 M client/src/features/admissions/StudentRegistration.jsx
 M client/src/features/applicant/{ApplicantDashboard,ApplicationStatus,Documents,MyApplication,Notifications,Profile}.jsx
 M client/src/features/auth/{TeacherLogin,TeacherRegistration}.jsx
 M client/src/features/hod/{Attendance,DepartmentInfo,DepartmentReports,HODDashboard,ManageStudents,ManageTeachers,MarksApproval}.jsx
 M client/src/features/hod/hodPages.test.jsx
 M client/src/features/public-website/pages/ContactPage.jsx
 M client/src/features/roleDashboards.test.jsx
 M client/src/features/student/{Profile,StudentDashboard,StudentLayout}.jsx
 M client/src/features/student/admission/AdmissionShared.jsx
 M client/src/features/student/examinations/{ExamAbcId,ExamDashboard,ExamFeePayment,ExamForm,ExamRevaluation,ExamShared,ExamUploadPhoto}.jsx
 M client/src/features/student/payments/PaymentsShared.jsx
 M client/src/features/teacher/{ApplyLeave,Assignments,AttendanceReport,DefaulterList,ExamResults,InternalMarks,MyClasses,TeacherDashboard,TeacherLayout,TeacherShared,Timetable}.jsx
 M client/src/routes/{AppRoutes,AppRoutes.test}.jsx
 M client/src/services/authService.js
 M docs/openapi.yaml
 M server/.env.example
 M server/scripts/data/permission-matrix.json
 M server/src/{app.js,config/env.js,routes/index.js,utils/constants.js}
 M server/src/models/{Student,index}.js
 M server/src/modules/admission/*                                     (earlier WIP + additive notify calls)
 M server/src/modules/examinations/examinations.service.js
 M server/src/modules/payments/*                                      (earlier WIP, untouched this session)
 M server/src/modules/students/students.routes.js
 M server/tests/{admissionFlow,paymentFlow}.test.js                   (earlier WIP)
?? client/src/features/applicant/ApplicantData.jsx
?? client/src/features/dynamicIntegration.test.jsx
?? client/src/hooks/useNotifications.js
?? client/src/services/{applicantPortalApi,hodApi,staffApi,studentPortalApi,teacherApi,userAdminApi}.js
?? server/src/models/{Assignment,DepartmentRecord,Enquiry,ExamDuty,FacultyAttendance,Leave,Notification,Revaluation,SystemSetting}.js
?? server/src/modules/{enquiries,notifications,settings,staff}/
?? server/src/modules/academics/teachingResults.routes.js
?? server/src/modules/examinations/revaluations.routes.js
?? server/src/modules/students/students.self.routes.js
?? server/src/services/notificationService.js
?? server/tests/{portalModules,staffModules}.test.js
?? docs/EROMZA_DYNAMIC_INTEGRATION_FINAL_REPORT.md
   (plus the earlier untracked WIP files: admissionAdminApi.js, admissionData.js, admission fixtures/tests,
    admissionAdminFlow.test.js, and the exam files of unknown origin)
```
