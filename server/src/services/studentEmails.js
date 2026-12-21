import env from '../config/env.js';
import User from '../models/User.js';
import { sendEmail } from './emailService.js';
import { USER_STATUS } from '../utils/constants.js';

const COLLEGE = 'Abeda Inamdar Senior College';

/**
 * Email each of these users at their account address, one by one (demo addresses are printed in the console, never
 * sent; see emailService.js). action: what to do on the portal, for example "fill the form"; link: the page for it.
 * Resolves to { sent, notSent }; never rejects, so it can run in the background.
 */
export async function emailStudents(userIds, { title, message, action, link }) {
  const counts = { sent: 0, notSent: 0 };
  try {
    const users = await User.find({ _id: { $in: userIds }, status: USER_STATUS.ACTIVE, email: { $nin: [null, ''] } })
      .select('email fullName').lean();
    for (const user of users) {
      const result = await sendEmail({
        to: user.email,
        subject: `${title} - ${COLLEGE}`,
        text: [
          `Dear ${user.fullName || 'Student'},`,
          '',
          message,
          '',
          `Sign in to the college portal to ${action}: ${env.clientOrigin}${link}`,
          '',
          `Examination Office, ${COLLEGE}`,
        ].join('\n'),
      });
      if (result.sent) counts.sent += 1;
      else counts.notSent += 1;
    }
  } catch (err) {
    console.error('[exam] could not email students:', err.message);
  }
  return counts;
}
