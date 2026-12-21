import mongoose from 'mongoose';
import Notification from '../models/Notification.js';

const isDuplicateKey = (err) => err?.code === 11000 || (err?.writeErrors || []).some((e) => e.code === 11000 || e.err?.code === 11000);

/** insertMany that skips rows already stored under the same (userId, dedupeKey) and returns how many were new. */
async function insertRows(rows) {
  if (!rows.length) return 0;
  if (mongoose.connection.readyState !== 1) return 0;
  try {
    const saved = await Notification.insertMany(rows, { ordered: false });
    return saved.length;
  } catch (err) {
    if (isDuplicateKey(err)) return err.insertedDocs?.length ?? err.result?.insertedCount ?? err.result?.result?.nInserted ?? 0;
    console.error('[notify] could not save notification:', err.message);
    return 0;
  }
}

/**
 * Put a message in one or more users' notification lists. Best effort: a failure is logged and never
 * changes the result of the action that caused it (approving an application, deciding a leave ...).
 * Without a live database connection it returns at once instead of waiting for Mongoose to buffer.
 *   await notify(userId, { title: 'Leave approved', message: '...', category: 'leave', link: '/teacher/leave/status' });
 * Optional entityType / entityId say what the message is about; dedupeKey makes it a once-only message per user.
 */
export async function notify(userIds, { title, message = '', category = 'general', link = '', entityType = null, entityId = null, dedupeKey } = {}) {
  const ids = [].concat(userIds || []).filter(Boolean).map(String);
  if (!ids.length || !title) return 0;
  return insertRows(ids.map((userId) => ({ userId, title, message, category, link, entityType, entityId, ...(dedupeKey ? { dedupeKey } : {}) })));
}

/** Different message per user (each item is { userId, title, message, category, link, entityType, entityId, dedupeKey }). */
export async function notifyEach(items) {
  const rows = (items || []).filter((i) => i && i.userId && i.title).map(({ userId, title, message = '', category = 'general', link = '', entityType = null, entityId = null, dedupeKey }) => ({
    userId: String(userId), title, message, category, link, entityType, entityId, ...(dedupeKey ? { dedupeKey } : {}),
  }));
  return insertRows(rows);
}

/** Frees dedupe keys so the same condition can notify again (for example attendance that recovered, then dropped). */
export async function releaseDedupeKeys(pairs) {
  const ops = (pairs || []).map(({ userId, dedupeKey }) => ({ updateOne: { filter: { userId, dedupeKey }, update: { $unset: { dedupeKey: '' } } } }));
  if (!ops.length || mongoose.connection.readyState !== 1) return 0;
  try {
    const res = await Notification.bulkWrite(ops, { ordered: false });
    return res.modifiedCount || 0;
  } catch (err) {
    console.error('[notify] could not release dedupe keys:', err.message);
    return 0;
  }
}

export const RESULT_AVAILABLE = Object.freeze({ title: 'Result Available', message: 'Your result is available. Please log in to view your result.' });

/** One "Result Available" message per published result (results: [{ _id, studentId, publishedAt }]). Returns how many were new. */
export async function notifyResultsPublished(results) {
  try {
    const list = results || [];
    if (!list.length) return 0;
    const Student = mongoose.model('Student');
    const students = await Student.find({ _id: { $in: list.map((r) => r.studentId) } }).select('userId').lean();
    const userOf = new Map(students.map((s) => [String(s._id), s.userId]));
    return await notifyEach(list.map((r) => ({
      userId: userOf.get(String(r.studentId)), ...RESULT_AVAILABLE, category: 'result', link: '/student/results',
      entityType: 'result', entityId: r._id, dedupeKey: `resultPublished:${r._id}:${new Date(r.publishedAt || 0).getTime()}`,
    })));
  } catch (err) {
    console.error('[notify] could not send result notifications:', err.message);
    return 0;
  }
}
