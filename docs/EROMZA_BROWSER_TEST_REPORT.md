# EROMZA College Portal: Browser Test Report

**Date:** 2026-12-02 · **Branch:** `backend/aafiya` (uncommitted working tree)
**Purpose:** check in a real browser that every module, page and form reads and writes real database data, and list anything that does not.

---

## 1. Summary

| | Result |
|---|---|
| Pages opened as each role | **98** (15 public, 64 role pages, 19 student sub-pages) |
| Pages that load real data with no errors (final run) | **98 / 98**. The only remaining console errors are the missing `favicon.ico` and the expected `/auth/me` 401s on public pages. |
| Forms and actions driven in the browser and checked in the database | **36 work**, 2 are correctly blocked by a business rule (see 4.3) |
| Bugs found by browser testing | **7**, all fixed and re-tested |
| Features that are still not dynamic or have no screen | **8** (section 5) |

Each action was checked in the database after it ran, and most were also checked after a page reload.

---

## 2. Test environment

| Component | Setup |
|---|---|
| Browser | Headless Microsoft Edge driven by Playwright (`playwright-core`, installed in a temporary folder, not in the project) |
| App | The current working tree. API on port 5055, Vite client on port 5185. Your own dev servers on 5000/5173 were not touched. |
| Database | Separate **local** test databases only. **Never the shared Atlas database.** |
| Test data | `seed-dummy-data.js` (35 invented users, 15 students, 23 applications, payments, results, timetable, attendance, marks, website content) plus a test Super Admin |
| Secrets | A throwaway encryption key for these local test databases only. SMTP was blanked, so no real email was sent; verification emails were printed to the API console. |
| Payments | Fake test gateway (development only). Real Razorpay was not used. |

**Environment finding:** payment verification uses a MongoDB transaction, which needs a replica set. On a plain standalone local MongoDB, `POST /payments/:id/verify` fails with **500 "Transaction numbers are only allowed on a replica set member"**. Atlas is a replica set, so production and the shared database are fine. Developers who test payments locally need a single-node replica set. The payment tests below were run against one.

Accounts used:

| Role | Account |
|---|---|
| Super Admin | `super.admin@demo.example` |
| Website Admin | `website.admin@` |
| Admission Admin | `admission.admin@` |
| Exam Admin | `exam.admin@` |
| HOD | `hod.com@` |
| Teacher | `teacher.com@` and `teacher.sci@` |
| Students | `dummy.aman.shaikh@`, `dummy.omkar.deshmukh@`, `dummy.faiz.sayyed@` |
| Applicants | `dummy.pooja.naik@` (approved), `dummy.danish.attar@` (submitted) |

---

## 3. Page check (phase 1)

For every page the test recorded:
- each API call and its status;
- console and page errors;
- error banners;
- leftover demo markers ("Demo record", "Ayesha Khan", `SEED_`, etc.);
- the main text content;
- a screenshot.

| Role | Pages | Result | What the pages showed (examples from the seeded data) |
|---|---|---|---|
| Public | 15 | OK | Home shows live notices and news. Informational pages are static by design. |
| Super Admin | 9 | OK after fixes 1–2 | 36 users with real roles; 4 departments, 60 courses, 30 subjects; 88 audit events; refunds; settings |
| Website Admin | 6 | OK | 7 notices (6 published), 1 gallery item, content stats |
| Admission Admin | 6 | OK | Real applications, documents, statuses, fee totals (₹4,24,465), refunds |
| Exam Admin | 7 | OK | 3 exam sessions, 30 real subjects, real exam forms, 6 results (4 published). Hall tickets: 0 (none generated in the seed data). |
| HOD | 8 | OK | Commerce (COM): 2 teachers, 5 students, 35 attendance rows, live department details and reports |
| Teacher | 12 | OK | 5 classes (Financial Accounting …), 25 students, 82 % attendance, 2 defaulters, real notices, real results |
| Student | 9 + 19 | OK after fixes 3–4 and 6 | Aman Shaikh: attendance 82–83 %, SGPA 8.20, two receipts (₹15,780 + ₹2,285 = ₹18,065, matching the database), exam form submitted and paid, admission confirmed |
| Applicant | 7 | OK after fix 3 | Pooja Naik: application approved, 9/9 documents, ₹38,155 due |

The "Demo …" names that appear on some pages (for example "Demo Teacher (Commerce)", employee code `DEMO-T-001`) are **real records created by the seed script**, not sample data in the code.

---

## 4. Forms and actions (phase 2)

### 4.1 Working: verified in the database (36)

| Area | Action in the browser | Result checked |
|---|---|---|
| Public | Contact form submit | New `enquiries` record |
| Public | Student registration | Pending applicant account created |
| Public | Open the emailed verification link | Account activated; one API call (after fix 5) |
| Public | Teacher login form (with captcha) | Signed in, redirected to `/teacher/dashboard` |
| Super Admin | System Settings save | Saved and still shown after reload |
| Super Admin | Manage Users: add user | Account created with `mustChangePassword: true`, listed after reload |
| Super Admin | Manage Users: status toggle | Saved as `deactivated` |
| Super Admin | Dashboard | Shows the real user count |
| Super Admin | Admin Panels | Panels built from real roles (after fix 2) |
| Website Admin | Create notice | Saved (7 → 8), listed after reload |
| Admission Admin | Verify a document | Document `verified`; applicant gets a "Document verified" notification |
| Exam Admin | Approve a submitted exam form | Status `approved`, the student is notified, list correct after reload |
| Exam Admin | Reject without a note | Blocked with a message; nothing saved |
| Exam Admin | Publish a ready result | Result published |
| Exam Admin | Hall tickets page | Real list (no seed tickets) |
| HOD | Add a department facility | Saved, listed after reload |
| HOD | Record faculty attendance | Saved |
| HOD | Approve submitted marks | Marks `approved` |
| HOD | Dashboard | Real department name; pending leave requests listed |
| Teacher | My Classes | Real subjects and students |
| Teacher | Apply leave | Saved as pending, listed on Leave Status |
| Teacher | Acknowledge exam duty | `acknowledgedAt` saved |
| Teacher | Create assignment | Saved |
| Teacher | Internal marks: save draft | Draft mark saved |
| Teacher | Defaulter: Remind | Student gets a "Low attendance" notification |
| Student | Save ABC ID | Saved on the student record |
| Student | Upload passport photo | Stored privately (`photoKey` set) |
| Student | Request revaluation | Saved |
| Student | Profile: change mobile | Accepted by the server |
| Student | Pay pending exam fee (UPI, test gateway) | Form `submitted`, receipt `RCT-2026-27-000029` / `-000031`; success screen shown (after fix 6) |
| Student | Exam dashboard | No invented exam date (after fix 4) |
| Applicant | Upload a document | Document replaced, status `pending` |
| Applicant | Pay admission fee (test gateway) | Receipt `RCT-2026-27-000028`; application moved to `feePaid` |
| Applicant | Notifications | Real notifications listed; "Mark all read" saved |
| API only (no screen exists) | Exam office assigns a duty; HOD decides a leave | Both endpoints work (201 / 200) |

### 4.2 Tested only partly
| Action | Why |
|---|---|
| Admission Admin: approve an application | The button and its rule work: the server refused with **409 "Some required documents are not uploaded"** because the seeded applicant has only 3 of the required documents. The message is shown. The full approve path is covered by the Admission Admin automated server tests, not by this browser run. |

### 4.3 Correctly blocked by business rules
- Approving an application whose documents are not all uploaded and verified is refused.
- Rejecting an exam form without a reason is refused.

---

## 5. What is still not dynamic, or has no screen

| # | Module / page | Status | Detail |
|---|---|---|---|
| 1 | HOD: leave approval | **No screen** | Pending leaves appear on the HOD dashboard, and the API (`POST /leaves/:id/decision`) works, but no page has an Approve/Reject control. |
| 2 | Exam Admin: revaluation decisions | **No screen** | Students can request revaluation and the API (`POST /revaluations/:id/decision`) works, but no Exam Admin page lists or decides the requests. |
| 3 | Student → Payments → View Brochure Codes, Pay Miscellaneous Fee, Download College Receipts | **No backend** | These pages show empty lists ("No brochure codes found", nothing to select, 0 college receipts). There is no data model for brochures, miscellaneous fees or offline receipts. |
| 4 | Student → Admission → View Fee Details, Form Submission Dates | **Partly empty** | Students have no permission to read fee structures or admission schedules, so fee tables and dates are empty. The application status and form are real. |
| 5 | Public: About, Examination, Prospectus, Arts/Commerce/Science departments, NAAC, NIRF | **Static (by decision)** | Informational content written in the page code. |
| 6 | Super Admin → System Settings | **Saved, not enforced** | Values persist, but session timeout, password length and 2-step are not yet applied by the login system. "Run backup" only shows an explanation. |
| 7 | Teacher → Apply Leave → Substitute | **Fixed list** | Only "Not required", because teachers cannot list other staff (least privilege). |
| 8 | Missing `favicon.ico` | Cosmetic | A 404 in the browser console on first load. Pre-existing. |

---

## 6. Bugs found by browser testing (all fixed and re-tested)

| # | Bug | Cause | Fix | Re-test |
|---|---|---|---|---|
| 1 | Super Admin dashboard went **blank** (React error in the sparkline) | The sparkline received an empty history before data loaded | Start with a flat two-point line; real figures replace it | Page loads, real counts shown |
| 2 | Manage Admin Panels showed "Could not load … is not a function" | `/roles` returns `{ roles: [...] }`; the client expected an array (the unit-test mock had the same wrong shape) | Unwrap `roles`, `role` and `permissions` | 5 panels from real roles |
| 3 | Student and applicant **payments silently missing** (`GET /payments` → 400) | `purpose` is required; a fallback hid the error and showed "no payments" | Send `purpose` (admission + exam for students, admission for applicants); removed the fallback on the Payments pages | Receipts match the database |
| 4 | Student exam dashboard showed **"Next exam: 29 days"** with no paper scheduled | The loader used the form deadline as a paper date | Leave the date empty; dates show "TBA" | Shows "—" |
| 5 | Email verification link sent **twice** in development | React StrictMode ran the effect twice; the second call used the spent token | Guard so it runs once | One call, account activated |
| 6 | Payment **success/receipt screen disappeared** after paying | Data reload remounted the Exam/Payments providers and reset the page | Providers update their data in place | "Payment successful … Receipt no. RCT-2026-27-000031" shown |
| 7 | React duplicate-key warning on Admin Panels | Avatars keyed by initials; two HODs share "DH" | Key by position | No warning |

After these fixes:
- **Client:** 125 / 125 unit tests pass; lint shows 0 errors.
- **Server:** no server code changed during browser testing (the last full run was 1172 / 1172).

---

## 7. Not covered by this browser run
- Exam timetable save, hall-ticket **generate** and block, result unpublish and PDF download. The seed data has no exam schedule, so hall tickets cannot be generated.
- Exam session create/edit, Academic Data and Timetable editing, refunds, and Website Admin content edits other than creating a notice. These were already-dynamic pages; they were opened and showed real data, but their forms were not driven.
- The student exam form submission itself. Its API path was exercised to create a pending fee, but the form wasn't filled in through the page.
- Applicant profile save.
- Real email delivery, SMS, and the live Razorpay gateway.

---

## 8. Evidence

The test scripts, logs, `results-full.json` / `results.json` / `actions*.json` and screenshots are in the session scratchpad. That folder is temporary and may be cleared:
`C:\Users\aafiya\AppData\Local\Temp\claude\c2d4c669f8e89065\5554927e-37d6-4b40-8fbe-62d68eb97ab0\scratchpad\browser\`
- `shots\`: 98 page screenshots
- `shots2\`: action and failure screenshots
- `results-full.json`: per-page API calls and content
- `actions*.json`: action results

---

## 9. Final verification pass (2026-12-02)

Same isolated local replica-set database (`127.0.0.1:27018`), headless Edge. Each result is marked browser, database or API.

### 9.1 HOD department isolation (Commerce HOD vs Computer Science HOD): all checks pass
| Check | Result |
|---|---|
| Dashboards | Commerce HOD sees "Commerce (COM)"; CSC HOD sees "Computer Science (CSC)"; neither sees the other |
| Student lists | 5/5 own students shown on each; 0 from the other department |
| Facilities | Each HOD sees only their own facility |
| Faculty attendance, leave list | The other department's rows are not visible |
| Cross-department actions from the logged-in browser session | All refused with HTTP 404: view a student, edit or delete a facility, edit faculty attendance, decide a teacher's leave, edit a timetable slot (both directions) |
| Approving the other department's submitted marks | `decided 0, skipped 3`; the 3 marks stay `submitted` in the database |
| Database after all attempts | CSC records unchanged |

### 9.2 Hall tickets: pass
| Step | Result |
|---|---|
| Exam Admin creates the schedule in Exam Timetables (UI) | 5/5 papers saved (Exam Hall 1–5, 15–19 Dec 10:00–13:00), listed after reload |
| Generate hall tickets (UI) | 2 tickets for the 2 approved forms, both `issued`, seats S-001/S-002, 5 papers each |
| Exam Admin ticket PDF | Correct name, enrolment, seat, subject code, room |
| Student ticket PDF | Correct |
| Student downloading another student's ticket | Refused (404) |

### 9.3 PDF downloads (text extracted from every file and compared with the database)
| PDF | Where | Result |
|---|---|---|
| Hall ticket | Exam Admin, Student | PASS |
| Result marksheet | Student Results; Exam Admin Marks & Results | PASS (name, enrolment, subjects) |
| Exam fee receipt | Student Fees | PASS (receipt RCT-…018, "INR 2285.00") |
| Admission fee receipts | Applicant Payments (2 applicants) | PASS (receipt numbers, "INR 38155.00") |
| Application form | Admission Admin "PDF"; Applicant "Download application" (fixed, see 9.5) | PASS (number, status, email, mobile) |
| Exam form | **No button exists in the UI**; checked through the student's own endpoint | PASS (content), GAP (no button) |

Findings about PDF content (pre-existing, not changed):
- Every generated PDF is hard-coded **"SAMPLE / NOT AN OFFICIAL COLLEGE DOCUMENT"** (`server/src/utils/pdfDocuments.js`). This is independent of test mode. The official template needs an institutional decision.
- The application PDF prints raw **Program ID / Academic year ID** values instead of their names.

### 9.4 Complete applicant workflow
| Step | How | Result |
|---|---|---|
| 1. Register | browser | PASS (pending applicant) |
| 2. Open verification link | browser | PASS (active) |
| 3. Log in on the login page | browser | PASS (`/applicant/dashboard`) |
| 4. Fill the multi-step application form | browser | **BLOCKED.** The applicant portal has no form or "start application" control, and no frontend code calls `POST /admissions/applications`. The only multi-step form (`FormWizard`) is in the Student portal and is not connected. |
| 4b. Create the application with the full form | API, as the applicant | PASS (draft, no missing fields) |
| 5. Submit | API, as the applicant | PASS (APP-2026-27-000024); Status page shows it (browser) |
| 6. Upload documents | browser | 4/8 PASS: Class XII marksheet, Government ID, Leaving certificate, Photograph |
| 6b. Remaining 4 required documents | API | **BLOCKED in the UI.** Class X marksheet, eligibility, anti-ragging and undertaking forms are not in the page's document list. |
| 7. Admission Admin "Verify All" | browser | PASS (8 verified, documents approved) |
| 8. Approve application | browser | PASS (approved, fee ₹38,155); the applicant is notified (browser) |
| 9. Applicant pays the admission fee (test gateway) | browser | PASS (`feePaid`, receipt RCT-2026-27-000032, receipt PDF correct) |
| 10. "Hard copy received" | browser | PASS (`admitted`) |
| 11. "Create student record" | browser | PASS (ENR-2026-27-000016; user role now student) |
| 12. New student logs in | browser | PASS (own student dashboard) |

Business rules confirmed: the admission photograph must be exactly **80 × 100 px** (anything else is refused with a clear message), and approval is refused until all required documents are uploaded and verified.

### 9.5 Fixes made in this pass (handler and text only; no layout or style change)
1. **Applicant "Download application"** exported a CSV. It now downloads the application PDF from the applicant's own endpoint, falling back to the previous CSV only when no application exists yet. Verified in the browser for 2 applicants.
2. **Documents upload hint** now states the 80 × 100 px photograph rule.

After the fixes: client 125/125 tests pass and lint shows 0 errors. No server code changed.

### 9.6 Still unverified or blocked
- Applicant **application form UI** (does not exist), and **4 required document types** not offered on the Documents page.
- **Exam form PDF** has no download button.
- Real email delivery, SMS (no service exists), live Razorpay.
- Hall-ticket **block / re-issue** and result **unpublish** in the browser. Both are covered by the automated server tests.

## 10. Applicant dashboard removed — applicants use the Student portal (2026-12-02)

**Change.** The separate Applicant dashboard and its 7 screens were deleted (`client/src/features/applicant/*`, `services/applicantPortalApi.js`, `mocks/applicantData.js`). After registering and verifying their email (link printed in the API terminal in development), an applicant logs in and lands on the **Student dashboard**. They fill the admission form from **Admission → Fill Form**, follow it in **My Admission Info**, and pay from **Payments & Brochures → Pay Admission Fee**. The flow after approval is unchanged: fee paid → hard copy received → the Admission Admin creates the student record, which turns the role into `student` and assigns the enrollment number (ENR-…). Old `/applicant/...` links redirect to `/student/dashboard`.

**What changed (no layout or styling changes):**
- Student-only data calls answer "nothing yet" for an applicant, so every student page renders instead of showing an error.
- The admission form now saves to the server: create, then upload the documents, then submit. The class list comes from the database programmes. Dropdown values were changed to the server's official values. Photo and signature sizes are checked in the form.
- The Results page shows the shared empty state when there are no results. Before, it crashed for any student without a published result.
- Backend: the eligibility, anti-ragging and undertaking forms are no longer required online (they are collected with the hard copy). Notification links point to the student portal.

**Browser run, isolated local DB only (127.0.0.1:27018): 24/24 PASS.**
- **Before approval:**
  - register → verify email → login lands on `/student/dashboard`;
  - the old link redirects;
  - all 8 student pages render for an applicant;
  - the class list is real (60 programmes);
  - a 120×150 photo is refused;
  - Submit creates APP-2026-27-000027 with 5 documents;
  - My Admission Info shows it.
- **From approval:**
  - the admin verifies all documents and approves (₹15,780);
  - the applicant pays from Pay Admission Fee (RCT-2026-27-000033);
  - hard copy, then student record (ENR-2026-27-000017), and the role becomes `student`;
  - re-login shows the enrollment number;
  - no page errors.

**Known limits:**
- Reserved-category (caste/EWS/other state/foreign) applicants still need extra documents (caste certificate, income certificate, etc.) that the form has no upload box for, so their approval stays blocked by the document rule.
- Rejected or cancelled applications show as "Under review" on the tracker. The reason arrives as a notification.
- When updating a form, the Aadhaar number must be typed again (the server never sends it back).
