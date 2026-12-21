// One-time: before subject allocations were stored, the lectures on the timetable were the only record of who teaches
// what. This saves an allocation for every subject + teacher + class division that already has active lectures, so
// those teachers keep their subjects on the Subject Allocation screen and in the "Add lecture" form.
// Dry run by default. Run: node scripts/migrate-subject-allocations.js [--apply]
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';

export async function migrateSubjectAllocations({ apply = false } = {}) {
  const Timetable = mongoose.model('Timetable');
  const SubjectAllocation = mongoose.model('SubjectAllocation');
  const groups = await Timetable.aggregate([
    { $match: { isActive: true, dayOfWeek: { $ne: 7 } } },
    {
      $group: {
        _id: {
          academicYearId: '$academicYearId', programId: '$programId', departmentId: '$departmentId', semester: '$semester',
          division: { $toUpper: { $trim: { input: '$division' } } }, subjectId: '$subjectId', teacherUserId: '$teacherUserId',
        },
      },
    },
  ]);
  const missing = [];
  for (const { _id: { departmentId, ...key } } of groups) {
    if (!(await SubjectAllocation.exists(key))) missing.push({ ...key, departmentId });
  }
  if (apply && missing.length) await SubjectAllocation.create(missing);
  return { fromTimetable: groups.length, missing: missing.length, applied: apply };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    const apply = process.argv.includes('--apply');
    await mongoose.connect(env.mongodbUri, { autoIndex: false, autoCreate: apply, serverSelectionTimeoutMS: 10000 });
    try {
      console.log(`Database host: ${mongoose.connection.host} / ${mongoose.connection.name}`);
      const r = await migrateSubjectAllocations({ apply });
      console.log(`${r.fromTimetable} subject + teacher + class on the timetable, ${r.missing} without an allocation.`);
      console.log(apply ? 'Written.' : 'Dry run: nothing written. Pass --apply to write.');
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => { console.error('Migration failed:', err.message); process.exit(1); });
}
