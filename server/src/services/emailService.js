// Sends email. One place for everything that leaves the server by email, so the rest of the code never
// touches SMTP details.
//
// Every message is routed by its RECIPIENT (see emailRouting.js):
//   demo address  -> NEVER sent through SMTP. The message, with its link, is printed in the server console so
//                    the link can be copied. Not printed when NODE_ENV=production (no secrets in prod logs).
//   real address  -> sent through SMTP only (SMTP_HOST + EMAIL_FROM). Links are never printed. When SMTP is not
//                    configured or fails, the problem is logged (without the link) and reported to the caller.
import nodemailer from 'nodemailer';
import env from '../config/env.js';
import { EMAIL_ROUTE, emailRouteFor } from './emailRouting.js';

export { isDemoEmail, emailRouteFor, EMAIL_ROUTE } from './emailRouting.js';

let transport = null; // created on first use
let overrideTransport = null; // tests can plug in a fake one

// Result of the last SMTP connection check, so we do not open a test connection for every request.
const READY_CACHE_MS = 5 * 60 * 1000; // a good check is trusted for 5 minutes
const NOT_READY_CACHE_MS = 30 * 1000; // a failed check is retried after 30 seconds
let readiness = null; // { ok, reason, at }

export function smtpConfigured() {
  return Boolean(overrideTransport) || Boolean(env.smtp.host && env.smtp.from);
}

/** 'smtp' when real email can be sent, otherwise 'disabled'. Demo addresses never use SMTP either way. */
export function emailMode() {
  return smtpConfigured() ? 'smtp' : 'disabled';
}

const missingSmtpVars = () => ['SMTP_HOST', 'EMAIL_FROM'].filter((k) => !process.env[k]);

export function describeEmailMode() {
  const demo = env.nodeEnv === 'production'
    ? 'demo addresses: not sent, not printed (production)'
    : `demo addresses (${env.demoEmail.domains.join(', ') || 'reserved domains only'}): printed in this console, never sent`;
  if (smtpConfigured()) return `real addresses: SMTP (${env.smtp.host || 'custom transport'}); ${demo}`;
  return `real addresses: NOT CONFIGURED - set ${missingSmtpVars().join(' and ')} in .env (real emails are refused); ${demo}`;
}

/** For tests only: replace the real SMTP connection with a fake that records messages. */
export function setEmailTransportForTests(fake) {
  overrideTransport = fake;
  readiness = null;
}

function getTransport() {
  if (overrideTransport) return overrideTransport;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      // Some internal relays need no login, so only add auth when a user is configured.
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }
  return transport;
}

const markNotReady = (reason) => { readiness = { ok: false, reason, at: Date.now() }; };

/**
 * Can real (non-demo) email be sent right now? Resolves to { ok: true } or { ok: false, reason } where reason is
 * 'notConfigured' or 'unreachable'. It checks the SMTP login/connection, never a recipient, so its answer (and
 * how long it takes) is the same for every visitor: it reveals nothing about which accounts exist.
 */
export async function checkSmtpReady({ force = false } = {}) {
  if (!smtpConfigured()) return { ok: false, reason: 'notConfigured' };
  if (!force && readiness) {
    const ttl = readiness.ok ? READY_CACHE_MS : NOT_READY_CACHE_MS;
    if (Date.now() - readiness.at < ttl) return readiness.ok ? { ok: true } : { ok: false, reason: readiness.reason };
  }
  const t = getTransport();
  if (typeof t.verify !== 'function') { readiness = { ok: true, at: Date.now() }; return { ok: true }; }
  try {
    await t.verify();
    readiness = { ok: true, at: Date.now() };
    return { ok: true };
  } catch (err) {
    console.error(`SMTP connection check failed: ${err.message}`); // nodemailer errors never contain the password
    markNotReady('unreachable');
    return { ok: false, reason: 'unreachable' };
  }
}

/** Is email to this address possible right now? Demo addresses always are (they go to the console). */
export async function canEmail(to) {
  if (emailRouteFor(to) === EMAIL_ROUTE.DEMO) return { ok: true, route: EMAIL_ROUTE.DEMO };
  const ready = await checkSmtpReady();
  return { ...ready, route: EMAIL_ROUTE.REAL };
}

/** Logged once at start-up: tells the operator whether real email will work. */
export async function logSmtpStatusAtStartup() {
  if (!smtpConfigured()) {
    console.warn(`Email: SMTP is not configured. Real email addresses will get an error. Add ${missingSmtpVars().join(', ')} (and SMTP_USER / SMTP_PASS if your server needs a login) to server/.env`);
    return;
  }
  const r = await checkSmtpReady({ force: true });
  console.log(r.ok ? `Email: SMTP connection to ${env.smtp.host} OK` : `Email: SMTP connection to ${env.smtp.host} FAILED - real emails will get an error until it works`);
}

/**
 * Send one email. Resolves to { sent: true, route } or { sent: false, route, reason }. It NEVER throws.
 * reason: 'demo' (printed instead of sent), 'notConfigured', 'sendFailed'.
 */
export async function sendEmail({ to, subject, text, html }) {
  const route = emailRouteFor(to);

  if (route === EMAIL_ROUTE.DEMO) {
    if (env.nodeEnv === 'production') {
      console.warn(`Email to a demo address NOT sent and not printed (production): "${subject}"`);
    } else {
      console.log(`\n--- EMAIL (demo account: printed here, NOT sent) ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n--- end of email ---\n`);
    }
    return { sent: false, route, reason: 'demo' };
  }

  if (!smtpConfigured()) {
    console.error(`Email NOT sent (SMTP is not configured; set ${missingSmtpVars().join(' and ')}): "${subject}"`);
    return { sent: false, route, reason: 'notConfigured' };
  }
  try {
    await getTransport().sendMail({ from: env.smtp.from, to, subject, text, html });
    return { sent: true, route };
  } catch (err) {
    console.error(`Email NOT sent (SMTP error): "${subject}": ${err.message}`); // never the body or the link
    markNotReady('unreachable');
    return { sent: false, route, reason: 'sendFailed' };
  }
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function sendEmailVerificationEmail({ to, fullName, link, validHours }) {
  const text =
`Hello ${fullName},

Welcome to the EROMZA College Portal. Please confirm your email address to activate your applicant account.
Open this link (it works once and expires in ${validHours} hours):

${link}

If you did not create this account, ignore this email.`;
  const html =
`<p>Hello ${escapeHtml(fullName)},</p>
<p>Welcome to the EROMZA College Portal. Please confirm your email address to activate your applicant account.</p>
<p><a href="${escapeHtml(link)}">Verify my email address</a><br>This link works once and expires in ${validHours} hours.</p>
<p>If you did not create this account, ignore this email.</p>`;
  return sendEmail({ to, subject: 'Verify your EROMZA College Portal email', text, html });
}

export function sendPasswordResetEmail({ to, fullName, link, validMinutes }) {
  const text =
`Hello ${fullName},

We received a request to reset the password of your EROMZA College Portal account.
Open this link to choose a new password (it works once and expires in ${validMinutes} minutes):

${link}

If you did not ask for this, ignore this email. Your password stays the same.`;
  const html =
`<p>Hello ${escapeHtml(fullName)},</p>
<p>We received a request to reset the password of your EROMZA College Portal account.</p>
<p><a href="${escapeHtml(link)}">Choose a new password</a><br>This link works once and expires in ${validMinutes} minutes.</p>
<p>If you did not ask for this, ignore this email. Your password stays the same.</p>`;
  return sendEmail({ to, subject: 'Reset your EROMZA College Portal password', text, html });
}

export function sendPasswordChangedEmail({ to, fullName }) {
  const text =
`Hello ${fullName},

The password of your EROMZA College Portal account was just changed, and you were signed out everywhere.
If this was not you, contact the college office immediately.`;
  const html =
`<p>Hello ${escapeHtml(fullName)},</p>
<p>The password of your EROMZA College Portal account was just changed, and you were signed out everywhere.</p>
<p>If this was not you, contact the college office immediately.</p>`;
  return sendEmail({ to, subject: 'Your EROMZA College Portal password was changed', text, html });
}

// ---- staff (Teacher / HOD) registration ----
// SMS is not set up yet, so the mobile code is also delivered by email, clearly labelled. Both codes are checked.
export function sendStaffRegistrationOtpEmail({ to, fullName, emailCode, mobileCode, validMinutes }) {
  const text =
`Hello ${fullName},

Use these codes to confirm your EROMZA College Portal staff registration (they expire in ${validMinutes} minutes):

  Email OTP:  ${emailCode}
  Mobile OTP: ${mobileCode}   (SMS is not set up yet, so your mobile code is sent here)

Enter each code in its own box on the registration page. If you did not register, ignore this email.`;
  const html =
`<p>Hello ${escapeHtml(fullName)},</p>
<p>Use these codes to confirm your EROMZA College Portal staff registration (they expire in ${validMinutes} minutes):</p>
<p><b>Email OTP:</b> <span style="font-size:18px;letter-spacing:3px">${emailCode}</span><br>
<b>Mobile OTP:</b> <span style="font-size:18px;letter-spacing:3px">${mobileCode}</span> <small>(SMS is not set up yet, so your mobile code is sent here)</small></p>
<p>Enter each code in its own box on the registration page. If you did not register, ignore this email.</p>`;
  return sendEmail({ to, subject: 'Your EROMZA College Portal registration codes', text, html });
}

export function sendStaffRegistrationRequestEmail({ to, approverName, applicantName, roleLabel, departmentName, link }) {
  const text =
`Hello ${approverName},

${applicantName} has registered as ${roleLabel} in ${departmentName} and is waiting for your approval.
Review the request here: ${link}`;
  const html =
`<p>Hello ${escapeHtml(approverName)},</p>
<p>${escapeHtml(applicantName)} has registered as ${escapeHtml(roleLabel)} in ${escapeHtml(departmentName)} and is waiting for your approval.</p>
<p><a href="${escapeHtml(link)}">Review the request</a></p>`;
  return sendEmail({ to, subject: `New ${roleLabel} registration waiting for approval`, text, html });
}

// Tells a HOD that a public enquiry arrived for their department. Holds no visitor contact details or message:
// the HOD signs in to read them.
export function sendEnquiryNotificationEmail({ to, recipientName, referenceNumber, visitorName, departmentName, programName, submittedOn, link }) {
  const course = programName || 'General enquiry (no specific course)';
  const text =
`Hello ${recipientName},

A new student enquiry has arrived for your department.

Reference: ${referenceNumber}
Name: ${visitorName}
Department: ${departmentName}
Course of interest: ${course}
Submitted: ${submittedOn}

Sign in to view and answer it: ${link}`;
  const html =
`<p>Hello ${escapeHtml(recipientName)},</p>
<p>A new student enquiry has arrived for your department.</p>
<p><b>Reference:</b> ${escapeHtml(referenceNumber)}<br><b>Name:</b> ${escapeHtml(visitorName)}<br><b>Department:</b> ${escapeHtml(departmentName)}<br><b>Course of interest:</b> ${escapeHtml(course)}<br><b>Submitted:</b> ${escapeHtml(submittedOn)}</p>
<p><a href="${escapeHtml(link)}">Sign in to view the enquiry</a></p>`;
  return sendEmail({ to, subject: `New Student Enquiry ${referenceNumber}`, text, html });
}

export function sendStaffRegistrationDecisionEmail({ to, fullName, roleLabel, approved, reason, loginLink }) {
  const text = approved
    ? `Hello ${fullName},\n\nYour ${roleLabel} registration for the EROMZA College Portal has been approved. You can now sign in with the email and password you registered with:\n\n${loginLink}`
    : `Hello ${fullName},\n\nYour ${roleLabel} registration for the EROMZA College Portal was not approved.${reason ? `\nReason: ${reason}` : ''}\nPlease contact the college office if you think this is a mistake.`;
  const html = approved
    ? `<p>Hello ${escapeHtml(fullName)},</p><p>Your ${escapeHtml(roleLabel)} registration for the EROMZA College Portal has been approved. You can now sign in with the email and password you registered with.</p><p><a href="${escapeHtml(loginLink)}">Sign in</a></p>`
    : `<p>Hello ${escapeHtml(fullName)},</p><p>Your ${escapeHtml(roleLabel)} registration for the EROMZA College Portal was not approved.</p>${reason ? `<p>Reason: ${escapeHtml(reason)}</p>` : ''}<p>Please contact the college office if you think this is a mistake.</p>`;
  return sendEmail({ to, subject: `Your ${roleLabel} registration was ${approved ? 'approved' : 'not approved'}`, text, html });
}

// ---- daily attendance ----
// Sent to the parent's email from the admission form when a student is marked absent in a lecture.
export function sendAbsenceNotificationEmail({ to, studentName, subjectName, lectureDate, lectureText, teacherName }) {
  const text =
`Dear Parent,

This is to inform you that ${studentName} was marked ABSENT in the following lecture:

  Subject: ${subjectName}
  Date:    ${lectureDate}
  Lecture: ${lectureText}
  Teacher: ${teacherName}

If you think this is a mistake, please contact the college office.

M.C.E. Society's Abeda Inamdar Senior College`;
  const html =
`<p>Dear Parent,</p>
<p>This is to inform you that <b>${escapeHtml(studentName)}</b> was marked <b>absent</b> in the following lecture:</p>
<table cellpadding="4" style="border-collapse:collapse">
<tr><td>Subject</td><td><b>${escapeHtml(subjectName)}</b></td></tr>
<tr><td>Date</td><td><b>${escapeHtml(lectureDate)}</b></td></tr>
<tr><td>Lecture</td><td><b>${escapeHtml(lectureText)}</b></td></tr>
<tr><td>Teacher</td><td><b>${escapeHtml(teacherName)}</b></td></tr>
</table>
<p>If you think this is a mistake, please contact the college office.</p>
<p>M.C.E. Society's Abeda Inamdar Senior College</p>`;
  return sendEmail({ to, subject: `Absence notice: ${studentName}, ${subjectName} on ${lectureDate}`, text, html });
}
