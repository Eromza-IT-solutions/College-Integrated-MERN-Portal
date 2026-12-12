import mongoose from 'mongoose';
import Revision from '../models/Revision.js';

// History is a safety net, not part of the answer to the user. A failure to write it must never fail the change
// that was already saved (the same rule as auditSafe). The caller decides whether to await it or not.

const snapshotOf = (value) => {
  if (value === undefined || value === null) return null;
  return value.toObject ? value.toObject() : value;
};

/**
 * Save one version of a record.
 *   await recordRevision({ entityType: 'marks', entityId: row._id, action: 'marksUpdated',
 *                          byUserId: actor.id, before: oldRow, after: row });
 */
async function recordRevision({ entityType, entityId, action, byUserId = null, before = null, after = null }, { session } = {}) {
  if (!entityType || !entityId || !action) return null;
  // Tests and scripts run services against fake stores with no database; buffering would only stall them.
  if (!session && mongoose.connection.readyState !== 1) return null;
  try {
    const [row] = await Revision.create(
      [{ entityType, entityId, action, byUserId: byUserId || null, before: snapshotOf(before), after: snapshotOf(after) }],
      { session }
    );
    return row || null;
  } catch {
    return null;
  }
}

/** Newest first. Used by detail screens and by scripts that need to explain how a record reached its current state. */
function revisionsFor(entityType, entityId, { limit = 50 } = {}) {
  return Revision.find({ entityType, entityId }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
}

export { recordRevision, revisionsFor, snapshotOf };
