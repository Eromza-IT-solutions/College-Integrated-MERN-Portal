# College Portal browser and dynamic data audit

Date: 1 December 2026, Asia/Kolkata. Local branch: `backend/aafiya`. Base commit: `72a566a`, with existing uncommitted changes.

**The application is partly dynamic, but it cannot be described as entirely dynamic or as showing verified real college data.** The public news and notice features load database-backed records. Some displayed records match the repository's dummy-data seed scripts. Other sections are static, some features are incomplete, and several source-level integrations still need authenticated browser verification.

**This is a partial browser audit.** No valid role credentials were available during this run. All 64 sidebar destinations were visited while signed out; they redirect to login after loading. Their authenticated screens, actions and persistence remain unverified. The role tables below describe source wiring, not successful end-to-end tests. Credentials are needed to finish the requested audit of every module.

No application code or environment files were edited. This report and its evidence files are the only project files added by this audit. The existing integration report was preserved.

## Environment and method

| Item | Observation |
|---|---|
| Frontend | Vite at `http://localhost:5173` |
| Backend | Express at `http://localhost:5000/api/v1` |
| Database | Startup reported MongoDB connected to `eromza_dev`; health API reported `database: connected` |
| Browser | Isolated Microsoft Edge headless profile, desktop viewport 1440 by 1000 |
| Browser evidence | Rendered page text, network response status and bodies, selected screenshots, form submissions and tab interactions |
| Payment configuration | `PAYMENT_GATEWAY=fake`; this is a simulated gateway, not a live payment provider |
| Email configuration | Backend startup reported emails printed to the console, not delivered |
| Background jobs | Disabled for this audit process; scheduled admission and reconciliation jobs were not exercised |
| Frontend origin | Used `localhost`, matching the configured API/CORS origin. An initial `127.0.0.1` pass produced CORS failures and is excluded from application failure counts |
| Code under review | Local working tree, including pre-existing uncommitted work; not a fresh GitHub checkout |

There were 18 public URL load checks, an additional published notice detail check, targeted public interactions, and 64 signed-out sidebar destination checks. Nineteen internal student views were inventoried from their layout/provider wiring. Three student sub-page URLs were also tested directly.

Only invalid submissions and invalid tokens were used. No successful registration, enquiry creation, payment, admission decision, mark change, user change or other business-record update was performed. Authentication attempts can still produce normal operational records such as audit or rate-limit entries. Automated unit-test results from the older report were not reused as browser evidence.

## Verified dynamic behavior in the browser

| Feature | Result and evidence | What this proves |
|---|---|---|
| Backend health | `GET /health` returned 200, status `ok`, database `connected` | The API could reach its configured database at the time checked |
| Homepage news ticker | Notice and news list requests returned 200; displayed titles changed from the fallback titles to API titles | The ticker reads API records while the API succeeds |
| Notice board | `GET /website/public?type=notice...` returned 200 and rendered notices | Database-backed public notice reads work |
| News tab | Clicking News requested `type=news`, returned 200 and displayed news records | The tab loads a different API dataset |
| Events tab | Clicking Events requested `type=event`, returned 200 and displayed event records | The tab loads a different API dataset |
| Published notice detail | `/notices/notice/admission-process-for-a-y-2026-27` loaded the matching detail API with 200 and rendered its body | Public detail routing and API reads work for this record |
| Login rejection | An unknown account submission returned 401 `INVALID_CREDENTIALS`; the page displayed the API message | Login calls the backend and handles a rejected login; successful login is untested |
| Registration backend validation | A password accepted by client validation reached `POST /auth/register`; API returned 400 `WEAK_PASSWORD` | Registration is connected to the backend, with a validation mismatch described below |
| Invalid verification link | `POST /auth/verify-email` returned 400; the page displayed the invalid/expired message | Invalid token handling is connected; valid activation is untested |
| Invalid reset link | `POST /auth/reset-password` returned 400 `INVALID_OR_EXPIRED_TOKEN`; the page displayed the error | Invalid reset handling works; a successful reset is untested |
| Contact backend validation | `POST /enquiries` returned 400 for a message shorter than 10 characters | The enquiry form reaches backend validation; successful storage and staff retrieval are untested |
| Signed-out access control | All 64 sidebar destinations ultimately displayed login. `/teacher/classes` needed a slower repeat check | The listed routes require a session; this does not verify permissions between authenticated roles |

Public notice titles including “Admission Process for A.Y. 2026-27”, “Annual Cultural Fest 2027” and “Students Win Inter-College Quiz” match entries in [seed-dummy-data.js](../server/scripts/seed-dummy-data.js). “Fresher's Welcome 2026” also appears in [seed-website-content.js](../server/scripts/seed-website-content.js). These are **database-backed records consistent with seeded content**, not evidence of genuine operational college records. Their provenance was not checked through direct database inspection.

## Public website coverage

An ordinary 401 from `/auth/me` is expected for signed-out pages and is not counted as a broken page. The corrected `localhost` load pass recorded no JavaScript exceptions or failed network loads for these 18 public URLs during its observation windows.

| Page or URL | Classification | Browser result |
|---|---|---|
| Home `/` | Partial | API-backed news ticker; most marketing content is hardcoded; fallback conceals website API failure |
| Notices `/notices` | Dynamic reads verified | Notices, News and Events tabs returned API records |
| About `/about` | Static | Informational content rendered; no page-content API request observed |
| Contact `/contact` | Partial | Hardcoded contact details; enquiry API integration and rejection verified, successful persistence untested |
| Login `/login` | Partial verification | Form rendered and rejected login handled; successful role login untested |
| Teacher login `/teacher-login` | Source wired, unverified login | Form rendered; successful login and role selection behavior untested |
| Teacher registration `/teacher-register` | Deliberately unavailable | Valid-looking form submission showed that staff accounts must be created by the administration; no registration API request |
| Student registration `/student-register` | Partial | Instruction screen continued to registration; empty validation and backend weak-password rejection verified |
| Email verification `/verify-email` | Partial | Registration UI without a token; invalid token correctly rejected; valid activation untested |
| Forgot password `/forgot-password` | Delivery unavailable | Form rendered; no real email delivery is configured; reset request and delivered-link flow untested |
| Reset password `/reset-password` | Partial verification | Missing-token message and invalid-token API rejection verified |
| Prospectus `/prospectus` | Static | Informational sections rendered; no page-content API request observed |
| Examination `/examination` | Static and incomplete content | Initial handbook table displayed “Not available” for all 12 listed programmes |
| Arts `/departments/arts` | Static | Hardcoded departments and topper content rendered |
| Commerce `/departments/commerce` | Static | Hardcoded departments; displayed the same M.A. English topper as the other department pages |
| Science `/departments/science` | Static | Hardcoded departments; displayed the same M.A. English topper as the other department pages |
| NAAC `/iqac/naac` | Static | Informational/document links rendered; individual external documents not exhaustively tested |
| NIRF `/iqac/nirf` | Static | Informational/document links rendered; individual external documents not exhaustively tested |

The public pages were checked for loads and the interactions listed above. This is not a claim that every external PDF, embedded video, menu item or informational tab was exercised.

## Browser confirmed problems and limitations

| ID | Finding | Reproduction and impact |
|---|---|---|
| B1 | Registration password instructions disagree with the API | Enter a valid-looking registration form, matching captcha and an 8-character letter/number password. Client validation accepts it; backend returns “Use at least 12 characters.” The form still advertises 8 characters. See [StudentRegistration.jsx](../client/src/features/admissions/StudentRegistration.jsx) and [passwordPolicy.js](../server/src/utils/passwordPolicy.js) |
| B2 | Homepage masks a content API failure with hardcoded news | Blocking only `/website/public` requests in the audit browser and reloading Home still showed the built-in news ticker, without a visible failure indicator. This can look like current news even when the data service fails. See [HomePage.jsx](../client/src/features/public-website/HomePage.jsx) |
| B3 | Contact form loses useful server validation detail | A short nonempty message passes client validation. The API returns the field message “Please write at least 10 characters”; the UI shows only “Invalid request.” See [ContactPage.jsx](../client/src/features/public-website/pages/ContactPage.jsx) and [http.js](../client/src/services/http.js) |
| B4 | Staff registration UI advertises an unavailable OTP flow | The page instructs staff to register and receive OTPs, but submission is refused with the administration-only account message. This is deliberate policy in the handler, but the visible instructions describe an unavailable service. No teacher account was created |
| B5 | Student registration instructions promise SMS and OTP behavior | The rendered instructions mention mobile/email OTP and SMS confirmation. The active integration uses an email verification link; backend email delivery is not configured. No end-to-end SMS or email verification service was demonstrated |
| B6 | Student sub-page URLs return the app's 404 screen | Direct visits to `/student/examinations/abc-id`, `/student/admission/fill-form` and `/student/payments/pay-pending-fee` displayed “Page not found.” Source uses local `activePage` state for these views, while AppRoutes does not register their paths. In-session state navigation still needs a student login test |
| B7 | Public examination handbooks are unavailable in the initial view | All 12 programme handbook entries displayed “Not available”; this is not a live exam-data view |
| B8 | Department topper content is reused across faculties | Arts, Commerce and Science all displayed Fernandes Valerie Jerome, M.A. English, 2018. These pages did not request department-content data |

## Additional source confirmed gaps

These findings are visible in the local source or runtime configuration. Their authenticated UI impact has not been reproduced with a valid session.

| ID | Module | Finding |
|---|---|---|
| S1 | Payments | Runtime uses the `fake` gateway. API-backed orders and receipts would still represent simulated payments, not verified live money movement |
| S2 | Email and SMS | Runtime prints email to the console. No operational SMS service was demonstrated. Registration and password recovery delivery remain incomplete in this environment |
| S3 | Exam Admin Dashboard | Four hero sparklines receive literal arrays, although their counters use API data. The charts are not actual historical trends. See [ExamAdminDashboard.jsx](../client/src/features/admin/examination/ExamAdminDashboard.jsx) |
| S4 | System Settings | Settings have GET/PUT persistence, but `SystemSetting` is consumed by the settings module rather than the authentication, notification or backup services. Saved security switches and schedules do not establish that those behaviors are enforced. “Back up now” only opens an explanatory alert. “Last backup” is populated from the settings document's `updatedAt`, not backup-job evidence. See [SystemSettings.jsx](../client/src/features/admin/super/SystemSettings.jsx) and [settings.routes.js](../server/src/modules/settings/settings.routes.js) |
| S5 | Manage Admin Panels | “Create panel” explains that a developer must add a built-in role; it does not create a new operational panel. Existing toggles target role account statuses. See [ManageAdminPanels.jsx](../client/src/features/admin/super/ManageAdminPanels.jsx) |
| S6 | Student payments | Brochure codes, miscellaneous fee catalogue and college/offline receipts are explicitly passed as empty arrays. They have no connected list loader in this layout. See [StudentLayout.jsx](../client/src/features/student/StudentLayout.jsx) |
| S7 | Student admission | Submission dates and fee tables default to empty values. New submissions and edits are rejected as already admitted; the workspace is a limited view of an existing admission. See [AdmissionShared.jsx](../client/src/features/student/admission/AdmissionShared.jsx) and [studentPortalApi.js](../client/src/services/studentPortalApi.js) |
| S8 | Student, Applicant and HOD data errors | Several loaders use `safe(..., [])` or equivalent fallbacks that discard API errors. Missing records and failed requests can become indistinguishable. StudentLayout also does not render the exam/payment/admission resource errors. This contradicts a blanket claim that every API failure is visibly reported. See [studentPortalApi.js](../client/src/services/studentPortalApi.js), [applicantPortalApi.js](../client/src/services/applicantPortalApi.js) and [hodApi.js](../client/src/services/hodApi.js) |
| S9 | Student dates and timetable | Missing exam deadlines fall back to today's date; a missing admission date can become the current time. Teacher/student timetable adapters can derive clock times from period numbers. These values are calculated fallbacks, not authoritative database dates or times |
| S10 | Student pending-fee checkout | UI adds a hardcoded late fine of Rs 10/day, capped at Rs 500. `payStudentDues` forwards form IDs rather than the displayed total/fines; backend order amounts use the form's stored fee amount. A displayed-total versus charged-total mismatch is possible for overdue dues and requires an authenticated payment test. Local receipt construction also uses the UI total. See [PaymentsShared.jsx](../client/src/features/student/payments/PaymentsShared.jsx), [PayPendingFee.jsx](../client/src/features/student/payments/PayPendingFee.jsx) and [payments.service.js](../server/src/modules/payments/payments.service.js) |
| S11 | Student revaluation | Request submission has an API, with a fee stored on the request, but the reviewed payment flow supports admission and exam payments rather than a complete revaluation checkout. Do not treat the displayed per-subject fee as a collected payment |
| S12 | Notice read status | Teacher and Student notice read state uses browser localStorage. It is not cross-device server persistence. This differs from the separate notification API's read/read-all actions |
| S13 | Applicant application workflow | The loader tells a new applicant to start in My Application, but the routed MyApplication component displays details and a CSV export; the reviewed applicant service has document upload and profile actions, not application create/edit/submit actions. A newly registered applicant's complete application path needs attention and browser reproduction. See [MyApplication.jsx](../client/src/features/applicant/MyApplication.jsx) and [applicantPortalApi.js](../client/src/services/applicantPortalApi.js) |
| S14 | Super Admin Dashboard labels | “System Uptime” is 100 or 0 from a current health response, not measured uptime history. “Admin Panels” counts active admin accounts, not distinct panel definitions. The data is derived, but the labels can imply a different metric. See [SuperAdmin_dashboard.jsx](../client/src/features/admin/super/SuperAdmin_dashboard.jsx) |
| S15 | Registration birth date | The form requires birth date, but the default registration adapter forwards full name, email, mobile and password without that date. Its retention by registration is not supported by this adapter |

Static constants for labels, grading rules or display formatting are not automatically fake records. Likewise, unused legacy demo files are not proof that routed screens use demo rows. For example, ExamSessions currently sets `allSessions = databaseSessions` despite leftover demo-related comments and modal text.

## Role module inventory

**Browser status for every row in this section: authenticated behavior blocked by missing credentials.** Source wiring means an API call or shared data provider exists; it does not prove that permissions, database contents, actions, downloads or persistence work for the current role.

### Super Admin

| Module | Source wiring or limitation |
|---|---|
| Dashboard | User totals, role-user totals, audit logs and health; metric-label limits S14 |
| Users | User list/create/update/deactivation service wiring; all actions untested |
| Admin Panels | Roles/users wiring; panel creation unavailable, S5 |
| Reports and Analytics | Report API and CSV export wiring; date filters and exports untested |
| Audit Logs | Audit-log fetch, filters and local CSV export wiring |
| Academic Data | Department/programme/subject master API wiring; CRUD untested |
| Refunds | Refund service wiring; decisions and payment-provider effects untested |
| Timetable | Timetable API wiring; allocation/conflict checks untested |
| System Settings | GET/PUT wiring; persisted settings do not establish enforcement, S4 |

### Website Admin

| Module | Source wiring or limitation |
|---|---|
| Dashboard | Website content statistics API; successful role fetch untested |
| Manage Content | WebsiteContent management wiring; create/edit/publish untested |
| Departments and Courses | WebsiteContent wiring, separate from academic master records; public static department pages do not automatically prove this content is displayed |
| Faculty Profiles | WebsiteContent wiring; public rendering and save persistence untested |
| Gallery and Documents | Content/media management wiring; uploads and downloads untested |
| Notices and Announcements | Content management wiring; public reads verified separately, admin publishing untested |

### Admission Admin

| Module | Source wiring or limitation |
|---|---|
| Dashboard | Admission statistics and fee-summary API wiring; fee-summary errors can become null |
| Applications | Admission application lists/detail/actions wiring; searches, decisions and transitions untested |
| Verify Documents | Document list/review/download wiring; actual file retrieval and review untested |
| Admission Status | Status lists and admission workflow actions wired; effects untested |
| Fees and Payments | Payment/fee-summary wiring; gateway is simulated, S1 |
| Refunds | Refund list/decision wiring; approval effects untested |

### Exam Admin

| Module | Source wiring or limitation |
|---|---|
| Dashboard | Exams/forms/tickets/reference API wiring; decorative hardcoded trends, S3 |
| Exam Sessions | Exam/reference API wiring; current list uses database records |
| Subjects and Exam Forms | Reference/form lists and approve/reject API wiring; subjects are read-only in this view |
| Exam Timetables | Exam schedule update wiring; save/conflict validation untested |
| Marks and Results | Marks/result APIs; result opening, editing, publish/unpublish and PDF actions untested |
| Hall Tickets | Form/ticket/generation/block/PDF wiring; generation and file downloads untested |
| Refunds | Refund service wiring; provider effects untested |

### HOD

| Module | Source wiring or limitation |
|---|---|
| Dashboard | Department report and aggregated users/attendance/results/timetable/approval sources; swallowed secondary errors, S8 |
| Department Info | Department detail and facility-record wiring; facility CRUD untested |
| Manage Teachers | Staff/timetable-derived lists; read-only information paths rather than complete teacher CRUD |
| Manage Students | Student/result-derived lists; read-only information paths rather than complete student CRUD |
| Attendance | Student attendance reads and faculty attendance CRUD wiring |
| Department Reports | Report and department activity-record wiring; CRUD/export untested |
| Marks Approval | Submitted marks lists and approval/return API wiring |
| Timetable | Timetable management wiring; department scoping/conflict checks untested |

### Teacher

The shared [teacherApi.js](../client/src/services/teacherApi.js) and [TeacherShared.jsx](../client/src/features/teacher/TeacherShared.jsx) supply these views. A provider-level API does not by itself prove that every control persists its state.

| Module | Source wiring or limitation |
|---|---|
| Dashboard | Teacher workspace aggregation from timetable, attendance, marks, leaves and related APIs |
| My Classes | Classes derived from timetable and student lists |
| Attendance Report | Attendance/register wiring; save behavior and reports untested |
| Defaulter List | Attendance aggregation and reminder API wiring; notifications untested |
| Timetable | Own timetable source; period-derived time fallback, S9 |
| Internal Marks | Component save and submission API wiring; HOD handoff untested |
| Exam Duty | Own duty list and acknowledgement API wiring; duty assignment path untested |
| Results | Teacher-scoped published-results endpoint wiring |
| Assignments | Assignment creation/grading wiring; student submission path and files untested |
| Apply Leave | Leave submission/cancellation wiring; balances and overlap behavior untested |
| Leave Status | Own leave records; approval workflow untested |
| Notices | Member notice API; local read markers, S12 |

### Student sidebar pages

| Module | Source wiring or limitation |
|---|---|
| Dashboard | Student overview, attendance, timetable, results, notices and payments; secondary error masking, S8 |
| Profile | Own profile/mobile/photo wiring; full profile editing is restricted and untested |
| Attendance | Student attendance summary wiring |
| Examinations | Connected exam summary view; internal workflows listed below |
| Timetable | Student timetable wiring; fallback times, S9 |
| Hall Tickets | Ticket list/PDF wiring; eligibility and file validity untested |
| Results | Published result/PDF wiring; calculation and download untested |
| Fees | Fee/payment wiring; simulated gateway and incomplete fee categories, S1/S6 |
| Notices | Member notice wiring; browser-local read status, S12 |

### Applicant

| Module | Source wiring or limitation |
|---|---|
| Dashboard | Own application/documents/payments/notifications aggregate; secondary errors can be swallowed, S8 |
| My Application | Existing application detail and CSV display; new application create/edit/submit path missing in reviewed wiring, S13 |
| Documents | Existing application document upload wiring; requires an application and actual upload test |
| Application Status | Application-derived timeline; full transition correctness untested |
| Payments | Approved application fee targets and payment flow; simulated gateway, S1 |
| Notifications | List/read/read-all API wiring; persistence untested |
| Profile | Phone save wiring; address/guardian edits refused with guidance to an application-edit flow that still needs verification |

## Student internal views

All 19 views below need a student session for their in-layout behavior. They are selected by state inside StudentLayout; their names should not be treated as proof of registered browser routes.

| Area | View | Source classification |
|---|---|---|
| Examinations | Dashboard | API-derived workspace; missing deadlines can become today, S9 |
| Examinations | Examination Form | Start/select/continue API wiring; submission untested |
| Examinations | Form Fee Payment | Exam payment wiring; fake gateway, S1 |
| Examinations | ABC ID | Own ABC ID update wiring; direct URL returned 404, B6 |
| Examinations | Upload Student Photo | Private upload wiring; file validation/retrieval untested |
| Examinations | Revaluation Form | Request API wiring; fee collection incomplete, S11 |
| Admission | Fill Form | New submission refused for admitted students, S7; direct URL returned 404 |
| Admission | Update Form | Save refused with contact-office guidance, S7 |
| Admission | Print Form | Existing admission-derived view; print output untested |
| Admission | Download Form | Existing admission-derived local export; downloaded file untested |
| Admission | Form Submission Dates | Empty default schedule, S7 |
| Admission | View Fee Details | Empty default fee tables, S7 |
| Admission | My Admission Info | Limited profile/application-derived record; assumed final tracker stage and date fallbacks need verification |
| Payments | View Brochure Codes | Explicitly empty catalogue, S6 |
| Payments | Pay Admission Fee | Paid/locked view derived from an existing admission payment; not a general new admission checkout |
| Payments | Pay Pending Fee | Exam dues wiring; fine/total discrepancy needs testing, S10; direct URL returned 404 |
| Payments | Pay Miscellaneous Fee | Explicitly empty catalogue and unsupported online payment type, S6 |
| Payments | Download Payment Receipts | Paid-record mapping and client export/print wiring; receipt consistency untested |
| Payments | Download College Receipts | Explicitly empty offline receipt list, S6 |

## Remaining browser tests

Valid credentials are required for each of the eight roles, with department/class associations and representative records. `DEMO_PASSWORD` was not configured with a usable value in the local environment. No password was guessed, reset or bypassed to obtain a session.

The following checks remain necessary before any claim that every module works dynamically:

1. Log in as each role, visit every listed screen, and compare visible rows and totals with its actual network response. Check empty, populated and API-failure cases.
2. Exercise search, filters, sorting, pagination and date ranges against multiple pages of records. Several service methods request at most 100 rows; the generic staff loader also has a 30-page cap. Complete dataset coverage is unverified.
3. Create a clearly identified test record through each supported form, reload, and verify it from a fresh session or the receiving role. Test allowed edits, rejection and cancellation paths.
4. Complete an applicant's registration, email verification, application creation, document upload, review, admission payment and student provisioning flow.
5. Complete teacher marks submission, HOD decision, result publishing and student result/hall-ticket downloads. Validate downloaded file contents, not just button responses.
6. Test assignment creation/submission/grading, leave decision/cancellation, duty assignment/acknowledgement, department records and faculty attendance.
7. Compare the amount shown at checkout, the server order amount, the verified payment and the downloaded receipt. Test overdue dues, multiple selected dues, refunds and revaluation charges.
8. Verify notification delivery and read state across roles and fresh sessions, as well as authorization boundaries between departments and individual students/applicants.
9. Test mobile layouts, keyboard interactions, external documents, print views and uploads. Browser/device coverage in this run was limited to desktop Edge.

The earlier [dynamic integration report](EROMZA_DYNAMIC_INTEGRATION_FINAL_REPORT.md) lists 81 pages as fully dynamic and zero blocked. This audit does not certify those figures: it found additional partial/static behavior and could not verify authenticated modules. The appropriate present status is **partially verified, with confirmed gaps and authenticated browser testing pending**.

## Evidence files

Evidence is saved under [evidence/browser-audit-2026-12-01](evidence/browser-audit-2026-12-01). Browser response captures omit cookies and authorization headers. The captured account identifiers are deliberately invalid test identifiers; no working credentials are included.

- [Public page loads](evidence/browser-audit-2026-12-01/public-pages.json)
- [Public interactions and API failure test](evidence/browser-audit-2026-12-01/public-interactions.json)
- [Registration, login, reset and enquiry rejections](evidence/browser-audit-2026-12-01/negative-flows.json)
- [Signed-out checks of all 64 sidebar destinations](evidence/browser-audit-2026-12-01/auth-gates.json)
- [Slower role-route repeat and direct student URL checks](evidence/browser-audit-2026-12-01/followup.json)
- [Notice board screenshot](evidence/browser-audit-2026-12-01/notices.png)
- [Public examination screenshot](evidence/browser-audit-2026-12-01/public-examination.png)
- [Commerce page screenshot](evidence/browser-audit-2026-12-01/commerce.png)
