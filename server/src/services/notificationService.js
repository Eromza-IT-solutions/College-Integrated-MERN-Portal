import mongoose from 'mongoose';
import Notification from '../models/Notification.js';

/**
 * Put a message in one or more users' notification lists. Best effort: a failure is logged and never
 * changes the result of the action that caused it (approving an application, deciding a leave ...).
 * Without a live database connection it returns at once instead of waiting for Mongoose to buffer.
 *   await notify(userId, { title: 'Leave approved', message: '...', category: 'leave', link: '/teacher/leave/status' });
 */
export async function notify(userIds, { title, message = '', category = 'general', link = '' }) {
  const ids = [].concat(userIds || []).filter(Boolean).map(String);
  if (!ids.length || !title) return 0;
  if (mongoose.connection.readyState !== 1) return 0;
  try {
    const rows = await Notification.insertMany(ids.map((userId) => ({ userId, title, message, category, link })), { ordered: false });
    return rows.length;
  } catch (err) {
    console.error('[notify] could not save notification:', err.message);
    return 0;
  }
}
