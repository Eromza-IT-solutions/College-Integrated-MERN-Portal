import mongoose from 'mongoose';
import env from '../config/env.js';
import User from '../models/User.js';
import { notify } from './notificationService.js';
import { sendEmail } from './emailService.js';

/**
 * Tell an applicant that something happened to their admission: an in-app notification (as before) and, when SMTP is
 * set up, an email to the address of their account (demo addresses are printed in the console, never sent).
 *
 * Called only AFTER the change was saved. It never throws and never changes the result of the action: a failed
 * notification or email is logged without personal details. The email is sent in the background so a slow mail server
 * does not hold up the admission office.
 */
export async function notifyApplicant(application, { title, message, category = 'admission', link = '/student/dashboard', email = true }) {
  const userId = application && application.applicantUserId;
  if (!userId || !title) return;

  await notify(userId, { title, message, category, link });

  if (!email || mongoose.connection.readyState !== 1) return;
  const ref = application.applicationNumber ? ` (${application.applicationNumber})` : '';
  Promise.resolve()
    .then(async () => {
      const user = await User.findById(userId).select('email fullName').lean();
      if (!user || !user.email) return;
      await sendEmail({
        to: user.email,
        subject: `${title}${ref} - Abeda Inamdar Senior College`,
        text: [
          `Dear ${user.fullName || 'Applicant'},`,
          '',
          `${message}`,
          '',
          `Application: ${application.applicationNumber || 'not numbered yet'}`,
          `Sign in to the college portal to see the details: ${env.clientOrigin}${link}`,
          '',
          'Admission Office, Abeda Inamdar Senior College',
        ].join('\n'),
      });
    })
    .catch((err) => console.error('[admission] could not email the applicant:', err.message));
}
