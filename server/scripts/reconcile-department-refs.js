// Re-aligns the academic data after the college catalog import moved programmes
// from the bootstrap placeholder departments (ART, SCI, BBM, ANM, TST) to the real
// college departments.
//
// The import updates `Program.departmentId`. Several records copy the department at
// the moment they are created (marks, timetables, attendance, teaching plans,
// assignments), so their copied `departmentId` can still point at an old placeholder.
// A record's department must match its programme's department, otherwise a
// department-scoped teacher or HOD (see utils/scope.js) cannot see it.
//
// This script:
//   1. Sets `departmentId = program.departmentId` on academic records that are still
//      sitting on a retired placeholder (marks, timetables, attendance, teaching
//      plans, assignments). Records already on an active department are left alone:
//      a real teacher can legitimately share a course, and moving the record would
//      hide it from that teacher's department scope.
//   2. Moves demo teacher/HOD accounts off a retired placeholder to the real
//      department of the programmes they teach (derived from their timetable,
//      teaching plans and marks). An account whose work spans several departments is
//      reported and left untouched.
//   3. Clears `hodUserId` on a retired department when its HOD has been moved.
//
// Safety:
//   • Refused when NODE_ENV=production.
//   • Dry run by default; nothing is written unless you pass --apply.
//   • Idempotent: a second run finds nothing to change.
//
// Run (from the server folder):
//   node scripts/reconcile-department-refs.js            (dry run)
//   node scripts/reconcile-department-refs.js --apply
//
// Take a verified database backup before using --apply on real data.
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';
import User from '../src/models/User.js';
import Teacher from '../src/models/Teacher.js';
import Marks from '../src/models/Marks.js';
import Timetable from '../src/models/Timetable.js';
import Attendance from '../src/models/Attendance.js';
import TeachingPlan from '../src/models/TeachingPlan.js';
import Assignment from '../src/models/Assignment.js';
import { ROLES } from '../src/utils/constants.js';

// The bootstrap departments replaced by the real catalogue.
export const RETIRED_CODES = ['ART', 'SCI', 'BBM', 'ANM', 'TST'];

// Models that copy the department from their programme.
const PROGRAMME_RECORDS = [
  ['marks', Marks],
  ['timetables', Timetable],
  ['attendances', Attendance],
  ['teachingplans', TeachingPlan],
  ['assignments', Assignment],
];

const countBy = (values) => {
  const tally = new Map();
  for (const v of values) if (v) tally.set(v, (tally.get(v) || 0) + 1);
  return tally;
};

// The real department a person's work belongs to, or null when it cannot be told.
async function departmentOfWork(userId, programDept) {
  const votes = [];
  for (const Model of [Timetable, TeachingPlan, Marks]) {
    const filter = Model === Marks ? { enteredByUserId: userId } : { teacherUserId: userId };
    const rows = await Model.find({ ...filter, programId: { $ne: null } }).select('programId').lean();
    for (const row of rows) {
      const dept = row.programId ? programDept.get(String(row.programId)) : null;
      if (dept) votes.push(String(dept));
    }
  }
  const tally = countBy(votes);
  if (tally.size === 1) return [...tally.keys()][0];
  return tally.size === 0 ? null : { ambiguous: [...tally.keys()] };
}

export async function reconcileDepartmentRefs({ dryRun = true } = {}) {
  const allDepartments = await Department.find({}).select('_id code name hodUserId').lean();
  const deptCode = new Map(allDepartments.map((d) => [String(d._id), d.code]));
  const retired = allDepartments.filter((d) => RETIRED_CODES.includes(d.code));
  const retiredIdSet = new Set(retired.map((d) => String(d._id)));
  const retiredObjectIds = retired.map((d) => d._id);

  const programs = await Program.find({}).select('_id departmentId').lean();
  const programDept = new Map(programs.map((p) => [String(p._id), String(p.departmentId)]));

  // 1. Academic records still sitting on a retired placeholder. Their programme has
  //    moved to a real department. Records on an active department are left alone:
  //    a real teacher may legitimately own a shared course, and moving the record
  //    would hide it from that teacher's department scope.
  const recordChanges = [];
  for (const [name, Model] of PROGRAMME_RECORDS) {
    const rows = await Model.find({ programId: { $ne: null }, departmentId: { $in: retiredObjectIds } })
      .select('_id programId departmentId').lean();
    const byPair = new Map();
    for (const row of rows) {
      const target = programDept.get(String(row.programId));
      if (!target || String(row.departmentId) === target) continue;
      const key = `${String(row.departmentId)}->${target}`;
      if (!byPair.has(key)) byPair.set(key, { from: String(row.departmentId), to: target, ids: [] });
      byPair.get(key).ids.push(row._id);
    }
    for (const change of byPair.values()) {
      recordChanges.push({
        model: name,
        ...change,
        fromRetired: retiredIdSet.has(change.from),
        fromCode: deptCode.get(change.from) ?? null,
        toCode: deptCode.get(change.to) ?? null,
      });
    }
  }

  // 2. Teacher / HOD accounts left on a retired department.
  const accounts = [];
  const staff = await User.find({ role: { $in: [ROLES.TEACHER, ROLES.HOD] }, departmentId: { $in: retiredObjectIds } })
    .select('_id name email role departmentId').lean();
  for (const user of staff) {
    const target = await departmentOfWork(user._id, programDept);
    if (target && typeof target === 'object') {
      accounts.push({ user, action: 'ambiguous', candidates: target.ambiguous });
    } else if (target) {
      accounts.push({ user, action: 'move', to: target, toCode: deptCode.get(target) ?? null });
    } else {
      accounts.push({ user, action: 'unresolved', reason: 'no programme-linked work' });
    }
  }

  // 3. Retired departments whose HOD is one of the moved accounts.
  const movedUserIds = new Set(accounts.filter((a) => a.action === 'move').map((a) => String(a.user._id)));
  const hodToClear = retired.filter((d) => d.hodUserId && movedUserIds.has(String(d.hodUserId)));

  if (!dryRun) {
    for (const change of recordChanges) {
      const Model = PROGRAMME_RECORDS.find(([name]) => name === change.model)[1];
      await Model.updateMany({ _id: { $in: change.ids } }, { $set: { departmentId: change.to } });
    }
    for (const account of accounts) {
      if (account.action !== 'move') continue;
      // Keep the identity and the staff profile together.
      await User.updateOne({ _id: account.user._id }, { $set: { departmentId: account.to } });
      await Teacher.updateOne({ userId: account.user._id }, { $set: { departmentId: account.to } });
    }
    for (const department of hodToClear) {
      await Department.updateOne({ _id: department._id }, { $set: { hodUserId: null } });
    }
  }

  return {
    dryRun,
    recordChanges: recordChanges.map(({ ids, ...rest }) => ({ ...rest, count: ids.length })),
    accounts: accounts.map((a) => ({
      email: a.user.email,
      role: a.user.role,
      from: deptCode.get(String(a.user.departmentId)) ?? String(a.user.departmentId),
      action: a.action,
      toCode: a.toCode ?? null,
      candidates: a.candidates ?? null,
      reason: a.reason ?? null,
    })),
    hodsCleared: hodToClear.map((d) => d.code),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run: NODE_ENV=production. This script writes real data.');
    process.exit(1);
  }
  const dryRun = !process.argv.includes('--apply');
  (async () => {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      const plan = await reconcileDepartmentRefs({ dryRun });
      console.log(`\nAcademic records to re-align (${plan.recordChanges.length} group(s)):`);
      for (const c of plan.recordChanges) {
        console.log(`  ${c.model.padEnd(14)} ${String(c.count).padStart(3)}  ${c.fromCode || c.from} -> ${c.toCode || c.to}`);
      }
      console.log(`\nStaff accounts on a retired department (${plan.accounts.length}):`);
      for (const a of plan.accounts) {
        const detail = a.action === 'move' ? `-> ${a.toCode}`
          : a.action === 'ambiguous' ? `AMBIGUOUS (${a.candidates?.join(', ')})`
            : `UNRESOLVED (${a.reason})`;
        console.log(`  ${a.email.padEnd(28)} ${a.role.padEnd(5)} ${a.from} ${detail}`);
      }
      console.log(`\nRetired HOD links to clear: ${plan.hodsCleared.join(', ') || '(none)'}`);
      console.log(dryRun ? '\nDRY RUN - nothing was written.' : '\nReconciliation applied.');
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => {
    console.error('Reconciliation failed:', err.message);
    process.exit(1);
  });
}
