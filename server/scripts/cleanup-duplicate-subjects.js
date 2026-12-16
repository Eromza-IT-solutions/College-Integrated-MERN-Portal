import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';

const APPLY = process.argv.includes('--apply');
const CONFIRM = process.env.MIGRATION_BACKUP_CONFIRMED === 'yes';

const Subject = mongoose.model('Subject');
const Enrollment = mongoose.model('Enrollment');
const Marks = mongoose.model('Marks');
const Timetable = mongoose.model('Timetable');
const ExamForm = mongoose.model('ExamForm');
const Attendance = mongoose.model('Attendance');
const Result = mongoose.model('Result');

const refsFor = async (id) => ({
  enrollments: await Enrollment.countDocuments({ subjectId: id }),
  marks: await Marks.countDocuments({ subjectId: id }),
  timetable: await Timetable.countDocuments({ subjectId: id }),
  attendance: await Attendance.countDocuments({ subjectId: id }),
  examFormSubjects: await ExamForm.countDocuments({ 'subjects.subjectId': id }),
  resultLines: await Result.countDocuments({ 'lines.subjectId': id }),
});
const totalRefs = (r) => Object.values(r).reduce((n, v) => n + v, 0);

async function main() {
  if (APPLY && !CONFIRM) {
    console.error('Refusing to apply without MIGRATION_BACKUP_CONFIRMED=yes (after verified backup).');
    process.exit(2);
  }

  await mongoose.connect(env.mongodbUri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  try {
    const dupCodeGroups = await Subject.aggregate([
      { $group: { _id: { programId: '$programId', semester: '$semester', code: '$code' }, ids: { $push: '$_id' }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $sort: { count: -1 } },
    ]);

    const nameGroups = await Subject.aggregate([
      { $group: {
        _id: { programId: '$programId', semester: '$semester', name: { $toLower: '$name' } },
        ids: { $push: '$_id' },
        codes: { $push: '$code' },
        names: { $push: '$name' },
        active: { $push: '$isActive' },
        count: { $sum: 1 },
      } },
      { $match: { count: { $gt: 1 } } },
      { $sort: { count: -1 } },
    ]);

    const plan = [];
    for (const g of dupCodeGroups) {
      const rows = await Subject.find({ _id: { $in: g.ids } }).sort({ createdAt: 1, _id: 1 }).lean();
      const keep = rows[0];
      const drops = rows.slice(1);
      const dropDetails = [];
      for (const row of drops) {
        const refs = await refsFor(row._id);
        dropDetails.push({ id: String(row._id), code: row.code, name: row.name, refs, refTotal: totalRefs(refs) });
      }
      const actionable = dropDetails.every((d) => d.refTotal === 0);
      plan.push({
        kind: 'duplicate-code',
        key: g._id,
        keepId: String(keep._id),
        keep: { code: keep.code, name: keep.name, isActive: keep.isActive },
        drops: dropDetails,
        actionable,
        action: actionable ? 'delete-unreferenced-duplicates' : 'manual-review',
      });
    }

    const ambiguousNameGroups = nameGroups.map((g) => ({
      kind: 'same-name-different-code',
      key: g._id,
      count: g.count,
      ids: g.ids.map(String),
      codes: g.codes,
      names: g.names,
      active: g.active,
      action: 'report-only',
      reason: 'Same display name but different subject codes; cannot safely merge/delete without domain confirmation.',
    }));

    const actionable = plan.filter((p) => p.actionable);
    const report = {
      mode: APPLY ? 'apply' : 'dry-run',
      backupConfirmed: CONFIRM,
      duplicateCodeGroups: plan.length,
      actionableDuplicateCodeGroups: actionable.length,
      ambiguousSameNameGroups: ambiguousNameGroups.length,
      plan,
      ambiguousSameNameGroupsDetail: ambiguousNameGroups,
    };

    if (!APPLY) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    const applied = [];
    for (const item of actionable) {
      for (const drop of item.drops) {
        const refs = await refsFor(drop.id);
        if (totalRefs(refs) !== 0) {
          applied.push({ id: drop.id, status: 'skipped-referenced', refs });
          continue;
        }
        const res = await Subject.deleteOne({ _id: drop.id });
        applied.push({ id: drop.id, status: res.deletedCount === 1 ? 'deleted' : 'not-found', refs });
      }
    }
    console.log(JSON.stringify({ ...report, applied }, null, 2));
  } finally {
    await mongoose.connection.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
