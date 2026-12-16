# Operations Runbook

## Services

| Component | Directory | Dev command | Default URL |
| --- | --- | --- | --- |
| API server | `server` | `npm run dev` | `http://localhost:5000/api/v1` |
| Web client | `client` | `npm run dev` | Vite dev server URL |
| CI | repository | `.github/workflows/ci.yml` | GitHub Actions |

## Running locally

Start the API and the web client in two terminals:

```powershell
cd server; npm run dev
cd client; npm run dev
```

The client proxies `/api` to the API, so sign-in works from whichever URL Vite prints.

### Testing on a phone or another computer (same Wi-Fi)

1. Start both services as above.
2. On the computer, copy the **Network** URL Vite prints (for example `http://192.168.1.10:5173`).
3. Open that address on the other device. Do not use `http://...:5000` — that is the API only; a
   browser opening it now shows a short "This is the API server" page instead of a bare 404.
4. If Windows Firewall asks, allow Node.js on private networks.

`CLIENT_ORIGIN` may list several origins (comma-separated). In development the same client port on
this machine's private IPv4 addresses is accepted automatically, so the login POST is not blocked
when the DHCP address changes. In production list every real frontend origin explicitly.

If the frontend is hosted separately from the API (a static host, for example), set `VITE_API_URL`
to the full API address before building and add the frontend's origin to `CLIENT_ORIGIN`. Without
those, the browser sends `/api/v1/...` to the static host, which answers 404.

### Several accounts signed in at once (one per browser tab)

Browsers share one cookie jar across all tabs, so a cookie can only describe one signed-in user.
The web app therefore keeps each tab's session id in `sessionStorage` and sends it in the
`X-Session-Token` header (`X-Session-Mode: tab` tells the server this request belongs to one tab):

- open a new tab and sign in there to use a second account (Website Admin and Admission Admin, say)
  next to the first one;
- a new tab starts signed out — it never borrows another tab's account;
- signing out (or an idle timeout) affects only that tab; the others stay signed in;
- closing a tab ends its sign-in, because `sessionStorage` disappears with the tab.

Requests without the mode header (curl, scripts, older pages) still use the normal session cookie,
so nothing else changed. The server signs the tab's id with the session secret, exactly as it signs
the cookie, so a made-up token is simply treated as signed out.

## Required configuration

Create `server/.env` from `server/.env.example`.

Minimum required outside tests:

- `MONGODB_URI`
- `SESSION_SECRET` (at least 32 characters in production)
- `LOGIN_ID_HASH_SECRET` (at least 16 characters)
- `RATE_LIMIT_HASH_SECRET` (required in production, at least 32 characters)
- `CLIENT_ORIGIN`
- `SESSION_NAME` (defaults to `icms.sid`)
- `PAYMENT_GATEWAY` (`fake` in development only, or `razorpay`)
- `PAYMENT_KEY_ID` (`rzp_test_...` prefix), `PAYMENT_KEY_SECRET`, and `PAYMENT_WEBHOOK_SECRET` when using Razorpay

Payment variables are canonically named `PAYMENT_*`. Do not add `RAZORPAY_*` aliases.

Startup validation fails before the server listens when a required value is missing, a secret is too short, `PAYMENT_GATEWAY` is invalid, production uses `fake`, Razorpay credentials are missing, a live Razorpay key is used, or either `PAYMENT_RECONCILIATION_*` interval is malformed. The gateway is also built once during startup. Error messages name environment variables and never print their values.

Scheduled jobs are disabled by default in tests. For deployments, configure:

- `JOBS_ENABLED`
- `JOBS_RUN_ON_START`
- `ADMISSION_DEADLINE_INTERVAL_MS`
- `PAYMENT_RECONCILIATION_INTERVAL_MS`
- `PAYMENT_RECONCILIATION_MIN_AGE_MS`
- `JOB_BATCH_SIZE`

## First-time setup

```powershell
cd server
npm ci
npm run seed:permissions
npm run seed
```

Real college data seeding order:

```powershell
npm run seed:programs
npm run seed:fees
npm run seed:subjects
```

`seed:subjects` loads the 1,636-subject college catalog from `college-subjects.json`. `seed:sample-subjects` creates only the demo `SMP-*` subjects used by the sample exam, timetable, and demo student flows. They are not duplicates and should not be used together in production: `seed:subjects` prunes stale `SMP-*` rows.

Create a Super Admin:

```powershell
npm run create-super-admin
```

Optional demo-only data, in dependency order:

```powershell
npm run seed:sample-subjects
npm run seed:exam
npm run seed:timetable
npm run seed:demo-student
npm run seed:demo-applicant
npm run seed:website-content
npm run seed:audit-logs
```

`seed:exam`, `seed:timetable`, `seed:demo-student`, and `seed:demo-applicant` depend on the `SMP-*` subjects. Run `seed:subjects` only for real college data, and back up the database first because it prunes rows not present in the JSON catalog.

### One-time import of the existing public website

The public department, course, faculty, gallery and department-event pages used to be hard-coded in the website files. `seed:website-legacy` copies that existing content into the website content tables so the Website Admin screens show it. The public pages keep using the built-in content until the import is run, and then show the database version.

```powershell
npm run seed:website-legacy -- --dry-run   # report only, writes nothing
npm run seed:website-legacy                # writes what is missing
```

Back up the database first. The import only adds missing items (matched by department code/title/slug), never overwrites or deletes, is safe to run again, and refuses to run when `NODE_ENV=production`. A Website Admin or Super Admin account must exist because it becomes the author. It does not run automatically.

### Adding a department (and its faculty and courses) directly

`add:department` writes one department, its faculty and its programmes into the same website content store the public pages read. Because it uses the same records the Website Admin screens use, the result also appears under Departments & Courses and Faculty Profiles and can be edited there. Start from `server/scripts/data/departments-to-insert.example.json`.

```powershell
npm run add:department -- --file scripts/data/my-departments.json --dry-run  # report only
npm run add:department -- --file scripts/data/my-departments.json --apply    # write
```

It is a dry run unless `--apply` is passed, only adds missing items (matched by legacy id/slug/title, then department name), never overwrites, is safe to run again, and refuses to run when `NODE_ENV=production`. The department `stream` must be `Arts`, `Commerce` or `Science`; faculty and courses are linked by `meta.departmentRef`. It writes the website content store only. The public Departments pages now read the academic catalogue instead, so create or edit an academic department in **Academic Data** (see below) for the public profile.

Departments created in **Super Admin → Academic Data → Departments** are also published to the public website. Choose the **Faculty / Stream** (`Arts`, `Commerce` or `Science`) so the department is listed on that public department page. Editing an existing department to add a stream creates or updates its public profile; deactivating the department hides it again. A department with no stream stays out of the public department pages.

### Importing the college catalogue (departments, programmes, subjects)

The public Departments pages, the programme lists and the examination handbooks read the academic catalogue (`departments`, `programs`, `subjects`), not the website content store. `import:college-catalog` loads that catalogue from the parsed data under `server/scripts/data/`.

```powershell
npm run import:college-catalog                       # dry run, reports only
npm run import:college-catalog -- --apply            # insert missing rows
npm run import:college-catalog -- --apply --update   # also refresh existing rows and re-link programmes
```

It is add-only unless `--update` is passed, safe to run again, and refuses to run when `NODE_ENV=production`. Back up first. Departments, programmes and subjects are then edited by Super Admin and Website Admin in **Academic Data**; deactivating a record hides it from the public site without deleting it.

### Retiring the bootstrap department placeholders

If the database was seeded with placeholder departments (`ART`, `SCI`, `BBM`, `ANM`, `TST`) before the real catalogue existed, retire them after the import. A programme still attached to a placeholder is moved to a real department first, then the placeholder is deactivated (never deleted).

```powershell
npm run retire:placeholders            # dry run
npm run retire:placeholders -- --apply
```

### Re-aligning records after the real departments are imported

`reconcile:departments` fixes the academic records and demo staff accounts that still point at a retired placeholder after programmes moved to a real department (for example English records copied onto `ART`).

```powershell
npm run reconcile:departments            # dry run
npm run reconcile:departments -- --apply
```

Both cleanup scripts are dry runs unless `--apply`, idempotent, and refuse to run when `NODE_ENV=production`.

## Backups and restore

A backup is a folder holding the **whole MongoDB database**, the **uploaded files** (`UPLOAD_DIR`, default `server/uploads`), and a copy of `server/.env`. The database is the source of truth; the uploads and the encryption key in `.env` are needed for full disaster recovery, because an encrypted field cannot be read after a restore without `FIELD_ENCRYPTION_KEY`. All three belong to the same backup.

Take a backup before any migration or seed that changes live data. A backup does not create a second database or cluster; it writes files on disk. The folder defaults to `backups/` at the repository root and is git-ignored.

```powershell
cd server
npm run backup
npm run backup -- --out D:\backups\before-upgrade   # choose the folder
npm run backup -- --no-env --no-uploads             # database only
```

The command writes `db/` (the `mongodump` output), `uploads/`, `env/server.env`, and `manifest.json` with the document counts, then prints the totals. It never overwrites an existing backup folder. The `.env` copy contains secrets: keep the backup private and store the encryption key separately (see `docs/pii-storage.md`).

Restore is a dry run unless `--apply` is passed; it prints what it would do and writes nothing. On `NODE_ENV=production` it also needs `--yes`, and you should take a fresh backup first because `mongorestore --drop` replaces the collections present in the dump.

```powershell
cd server
npm run restore -- --from ..\backups\eromza_dev-2026-12-10T13-40-10                # dry run
npm run restore -- --from <dir> --apply                                            # restore the database
npm run restore -- --from <dir> --apply --uploads --env                            # also files and .env
```

Restoring `--uploads` first copies the current uploads to `backups/uploads-before-restore-<time>`; restoring `--env` first copies the current `.env` to `backups/env-before-restore-<time>`. Restart the server after restoring `.env`.

Both commands need `mongodump` and `mongorestore` on `PATH`, or `MONGO_TOOLS_DIR` pointing at their `bin` folder. They are downloaded by `npm run verify:restore-drill` and detected automatically from the OS temp folder. Install the [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools) if they are missing.

`npm run backup` and `npm run restore` wrap the raw commands used in the migration sections below; the raw `mongodump`/`mongorestore` forms still work.
### Enquiry form and Contact page contact list

- **Permissions first.** The enquiry routing adds 8 rules to `permission-matrix.json` (HOD `enquiries` view/update with department scope; Website Admin and Super Admin `enquiryContacts` view/create/update). Existing databases only get them after `npm run seed:permissions` (insert-only). Until then HODs get 403 on their Enquiries page and the Website Admin cannot open Enquiry Contacts.
- **Routing.** A form enquiry goes to the approved, active HOD of the chosen department: UG course → UG or All Sections HOD, PG course → PG or All Sections HOD, no course → every active HOD of the department. "Other", or a department with no eligible HOD, goes to every active Super Admin with status *Needs Assignment*. The Website Admin does not receive or see enquiries. HODs are also emailed when SMTP is configured; email failures never block the enquiry.
- **Contact list.** The Course / In-charge / Contact table is stored in `enquirycontacts` and edited in **Website Admin → Enquiry Contacts**. The public page shows active rows only and has no built-in fallback, so it is empty until rows are added. The rows that used to be hard-coded are kept, unverified, in `server/scripts/data/enquiry-contacts-from-contact-page.json`. After the college confirms them:

```powershell
npm run import:enquiry-contacts -- --file scripts/data/enquiry-contacts-from-contact-page.json            # dry run
npm run import:enquiry-contacts -- --file scripts/data/enquiry-contacts-from-contact-page.json --apply    # write
```

It is add-only (matched by level + course name), safe to run again, refuses `NODE_ENV=production`, and prints the target database. To undo, deactivate the rows in Website Admin.

## Data-integrity migration

Run this when upgrading a database that predates active-only enrollment uniqueness, `Payment.examFormId` references, or persisted refund gateway IDs.

1. Take a verified backup.

```powershell
cd server
npm run backup -- --out ..\backups\pre-data-integrity
```

2. Run the dry run. It never changes data; it reports duplicate active enrollments, payment/exam-form disagreements, unresolved refunds, and planned index changes.

```powershell
cd server
npm run migrate:data-integrity
```

To reproduce the final check on a representative scratch dataset (220 applications, 220 payments, 326 enrollments, 220 refunds and deliberate anomalies):

```powershell
npm run verify:migration-dryrun
```

That command creates a temporary local MongoDB, seeds it, runs `npm run migrate:data-integrity` in dry-run mode, and writes `docs/evidence/data-integrity-dryrun.md`. It never uses `--apply`.

3. Review the report. Mismatches and unresolved refunds must be resolved manually before apply; the script exits with code 1 after an apply that still has unresolved records.

4. Apply after the backup is confirmed. The script is idempotent; older duplicate active enrollments are marked `dropped`, the legacy full-tuple unique index is replaced with partial unique index `uniq_enrollment_active`, missing `Payment.examFormId` values are backfilled from `ExamForm.paymentId`, and refund gateway IDs are recovered from append-only audit logs.

```powershell
$env:MIGRATION_BACKUP_CONFIRMED = 'yes'
npm run migrate:data-integrity -- --apply
```

Rollback: restore the backup taken in step 1. This is the safe rollback because the apply step changes documents and indexes.

```powershell
cd server
npm run restore -- --from ..\backups\pre-data-integrity --apply --yes
```

For an index-only rollback on a database with no duplicate enrollment rows, drop `uniq_enrollment_active` and recreate `{ studentId: 1, subjectId: 1, semester: 1 }` as unique.

## PII encryption migration

Run this before loading real applicant data, or when upgrading a database that still holds plaintext Aadhaar numbers, mobile numbers or dates of birth. The decision, field list and key-management rules are in `docs/pii-storage.md`.

1. Take a verified backup (`npm run backup`, from the `server` folder) and back up `FIELD_ENCRYPTION_KEY` in the secrets manager plus the named custodian's escrow copy. Both must exist before real data; see `docs/pii-storage.md`.
2. Run the dry run (`npm run migrate:pii-encryption`) and review the per-collection counts, including blind-index updates.
3. Apply with `MIGRATION_BACKUP_CONFIRMED=yes`, then re-run the dry run; it must report zero plaintext values and zero blind-index updates. Re-running `--apply` is safe after a crash.
4. For key rotation, keep the old key in `FIELD_ENCRYPTION_PREVIOUS_KEYS`, use a new `FIELD_ENCRYPTION_KEY_ID`, and run `npm run migrate:pii-encryption -- --apply --rewrap`. Dry-run first and again afterwards; the final run must report zero old-key values.
5. Reproduce the full apply/repeat-apply/rewrap/read-back/reverse sequence on a scratch database with `npm run verify:pii-dryrun`; evidence is written to `docs/evidence/pii-encryption-dryrun.md`.

Rollback is `npm run migrate:pii-encryption -- --apply --reverse` with the same key, or a full database restore plus the matching key restore.

## Restore drill

Verify the backup/restore path before release and after any MongoDB or Database Tools upgrade. The drill runs on two temporary local single-node replica sets; it never touches a real database.

```powershell
cd server
npm run verify:restore-drill
```

The command needs `mongodump` and `mongorestore` on `PATH`, or `MONGO_TOOLS_DIR` pointing at their `bin` folder. It seeds a representative database, synchronises every model index, takes a `mongodump` backup, restores it with `mongorestore --drop`, compares collection lists, document counts, index definitions and sample documents, then runs the `check-*` scripts against the restored database. It also writes the encryption key to a separate local escrow file, removes it from the deployment environment, and runs `check-field-encryption-key.js` to restore it from that file and decrypt a row in the restored database; only the key fingerprint is recorded. For a production drill, point `FIELD_ENCRYPTION_BACKUP_FILE` at the real secrets-manager export instead. Evidence is written to `docs/evidence/restore-drill.md`; the latest run passed all seven checks, the key restore check and the snapshot comparison.

Run the list-query performance check after index changes or a MongoDB upgrade:

```powershell
npm run verify:query-performance
```

It seeds 3,000 rows per collection in a scratch database, runs `explain("executionStats")` on the application, payment and audit-log list queries, and records the chosen index in `docs/evidence/query-performance.md`.

## Verification

Run before every release:

```powershell
cd client
npm run lint
npm test
npm run build
```

```powershell
cd server
npm run lint
npm run openapi:check
npm test
```

The application connects with `autoIndex: false`. Indexes are created only by the deploy step below, after the backup has been verified:

```powershell
$env:SYNC_INDEXES_CONFIRMED = 'yes'
npm run sync:indexes
```

CI runs these checks on pull requests and pushes to `main` and `develop`: client lint/test/build, server lint, OpenAPI validation, and server tests.

## Repository protection

Branch protection is a GitHub repository setting, not a repository file. Configure it on `main` and `develop`:

- Require a pull request before merging.
- Require at least one approving review.
- Dismiss stale approvals when new commits are pushed.
- Require these status checks: client lint/test/build, server lint, `openapi:check`, and server test.
- Require branches to be up to date before merging.
- Block force pushes and branch deletion.
- Restrict direct pushes to maintainers.

This cannot be verified from a local checkout; confirm it in GitHub repository settings before release.

## Deployment target

Status: not selected. This is a release blocker, not an implemented component.

A deployment decision is required for the API host, MongoDB provider, client host, domain/TLS, public webhook URL, and environment-secret store. Until those are chosen, the runbook can describe local and CI behavior only. Do not configure production payment credentials or scheduled jobs against an unapproved target.

`docs/production-db.md` specifies the least-privilege MongoDB users required before go-live. Creating those users is an external administrator task and is still pending.

## Data inventory

- `docs/db-model-map.md` lists every model, relationship, and invariant.
- `docs/data-dictionary.md` lists stored fields and their meaning.
- `docs/data-retention.md` is the proposed retention policy; only the `AuthToken` TTL is automated today.
- `docs/local-replica-set.md` explains the required local single-node replica set.
- `docs/openapi.yaml` lists the HTTP contract, including `/exams/reference`, hall tickets, payments, and reports.
- `server/scripts/data/college-programs.json` has 60 programs, enforced by `server/tests/college-alignment.test.js`.
- `server/scripts/data/college-subjects.json` has 1,636 subjects across 32 programs.
- `server/scripts/data/college-fees-2026-27.json` has 28 confirmed fee groups.

Known data gaps requiring college decisions:

- 28 programs have no subjects.
- 22 programs have no admission fee mapping.
- Diploma/certificate durations, departments, failed-subject SGPA rule, and cash/challan acceptance are unresolved.

## Operational workflows

### Admissions

1. Applicant registers, verifies email, and submits the application.
2. Admission staff approves subjects and documents.
3. Fee order is created through `POST /payments/orders` with `purpose: admission`.
4. Payment verification or reconciliation marks the payment paid.
5. Hard copy is received and application is approved.
6. `POST /admissions/applications/:id/student` creates the Student and semester-1 enrollments.

Overdue applications are listed by `GET /admissions/applications/overdue`.

Uploaded documents are validated before storage: JPG or PNG only, 500 KB maximum, non-empty, with the file extension, client MIME type and actual bytes all agreeing. Image dimensions are read from the bytes; `photo` must be 80x100 px and `signature` 80x50 px. SVG, archives, executables, PDFs and malformed images are rejected with 400. Uploads are disabled until this validation is deployed.

### Payments

- `POST /payments/webhook` is public and must remain above `/:id` in the router.
- Webhook signatures are verified over the raw request body.
- Gateway webhook events are deduplicated with `Payment.gatewayEventIds`.
- Receipts: `GET /payments/:id/receipt` for JSON or `GET /payments/:id/receipt?format=pdf` for PDF.
- Manual reconciliation: `npm run job:payment-reconciliation`.
- Refund approval by the requester is blocked by model/route rules.

### Examinations and hall tickets

1. Exam admin creates an exam session with form open/close window.
2. Exam admin enters `Exam.schedule`; every offered subject needs a date, start time, end time, and room.
   - Papers of earlier semesters of the same program are accepted too, for students clearing a backlog.
3. Students submit exam forms and pay the exam fee.
   - One form covers the regular subjects and the student's backlog papers: subjects of earlier semesters failed in a published result and not passed since.
   - The fee is one flat amount per form; backlog papers add nothing to it.
4. Exam admin approves or rejects forms.
5. Exam admin generates hall tickets with `POST /exams/:id/hall-tickets/generate`.
   - Use `{ "overwrite": true }` to regenerate existing tickets.
   - Incomplete schedules return `409 EXAM_SCHEDULE_INCOMPLETE`.
   - Missing schedule data returns `409 EXAM_SCHEDULE_MISSING`.
6. Hall ticket seat/room/status can be patched.
7. Students download PDFs from `GET /exam-forms/hall-tickets/:id/pdf`.

Issued tickets snapshot the schedule. Later `Exam.schedule` edits do not alter issued tickets.

### Results

1. Result entry opens from an approved exam form.
2. Internal marks come from approved `Marks`.
3. `Result` computes CBCS lines, grade points, SGPA, and outcome automatically.
4. Publish a single result or all complete results for an exam.
5. Students only see published results through `GET /results`.

### Scheduled jobs

- `server/src/jobs/scheduler.js` starts after DB connection in `server/src/server.js`.
- Admission deadlines and stale payment reconciliation run according to environment intervals.
- Scheduler shuts down cleanly on `SIGINT` and `SIGTERM`.
- One-off commands:
  - `npm run job:admission-deadlines`
  - `npm run job:payment-reconciliation`

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `401` on API calls | Session expired; log in again and confirm `icms.sid` is sent with credentials |
| `403` on admin action | Permission matrix row missing or caller scope is `own`/`department` |
| Cross-department record returns `404` | Expected behavior: hidden resources are not disclosed |
| `/exams/reference` missing subjects | Caller needs `exams:view`; examAdmin has no `programs:view` or `subjects:view` |
| Hall ticket generation returns `409` | Enter a complete `Exam.schedule` covering every approved form subject |
| Payment stays `created` | Check gateway keys, webhook URL, `gatewayEventIds`, and reconciliation job |
| Receipt PDF fails | Payment must be `paid`; use `?format=pdf` on `/payments/:id/receipt` |
| Vite test/key warnings | Ensure list keys are unique; chart labels use full month names |
| Student list hides mobile/Aadhaar | Expected: list responses expose only last-four values |

## Security reminders

- Never log secrets, session cookies, Aadhaar numbers, or gateway signatures.
- `aadhaarNumber` and `passwordHash` use `select: false`.
- Student list responses must not include full mobile/Aadhaar.
- Student self-update allowlist is `mobile`.
- Enrollment add/drop/promote requires `scope: all`.
- Deleting a student means deactivate the student and linked user, never hard delete.
- MIME, size, and image-dimension validation for admission documents is tracked as `SEC-001` in `docs/security-backlog.md`.

## Release checklist

- [ ] All CI checks pass, including `npm run openapi:check`.
- [ ] Branch protection is enabled on `main` and `develop`.
- [ ] Deployment target and domain/TLS decisions are approved.
- [ ] Required env variables are set in the target environment.
- [ ] `npm run seed:permissions` has been run after permission-matrix changes.
- [ ] `docs/openapi.yaml` matches deployed routes.
- [ ] `docs/db-model-map.md` matches deployed models.
- [ ] Payment gateway is set to the intended mode.
- [ ] Webhook URL is public and signature secret matches.
- [ ] Scheduled jobs are enabled with intended intervals.
- [ ] Backup taken before any seed or data-integrity migration that mutates live data.
- [ ] `npm run migrate:data-integrity` dry run reviewed and apply completed if needed.
- [ ] `SEC-001` is triaged and either fixed or explicitly accepted before admitting real uploads.
- [ ] Rollback plan identified.
