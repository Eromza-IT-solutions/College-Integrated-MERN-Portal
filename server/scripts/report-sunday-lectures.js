// Sunday is the college's weekly holiday, so no lecture may be on Sunday (dayOfWeek 7).
// New Sunday lectures are refused by the API and the Timetable model; this script deals with OLDER ones.
//
// Run:  node scripts/report-sunday-lectures.js               (read-only: lists active Sunday lectures)
//       node scripts/report-sunday-lectures.js --deactivate  (also takes them off the timetable: isActive = false)
//
// Nothing is ever deleted: attendance taken in those lectures still points to them. Deactivated lectures
// disappear from every timetable page and free their period; the HOD can add them again on a weekday.
// The timetable pages already hide active Sunday lectures, so running this is about clean data, not display.
import mongoose from 'mongoose';
import { pathToFileURL } from 'url';
import env from '../src/config/env.js';
import Timetable from '../src/models/Timetable.js';
import '../src/models/Subject.js';
import '../src/models/Program.js';
import '../src/models/User.js';
import '../src/models/AcademicYear.js';

export async function findSundayLectures() {
  return Timetable.find({ dayOfWeek: 7, isActive: true })
    .populate('subjectId', 'code name').populate('programId', 'name').populate('teacherUserId', 'fullName')
    .populate('academicYearId', 'label').lean();
}

/** Takes the active Sunday lectures off the timetable. Returns how many were changed. */
export async function deactivateSundayLectures() {
  const res = await Timetable.updateMany({ dayOfWeek: 7, isActive: true }, { $set: { isActive: false } });
  return res.modifiedCount;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 10000 });
    try {
      const rows = await findSundayLectures();
      console.log(`Active Sunday lectures: ${rows.length}`);
      for (const r of rows) {
        console.log(`  ${r._id}  ${r.academicYearId?.label || '?'}  ${r.programId?.name || r.programId}  Sem ${r.semester} Div ${r.division}  `
          + `period ${r.period}  ${r.subjectId?.code || ''} ${r.subjectId?.name || ''}  teacher: ${r.teacherUserId?.fullName || r.teacherUserId}`);
      }
      if (process.argv.includes('--deactivate') && rows.length) {
        console.log(`Deactivated: ${await deactivateSundayLectures()} (records kept, attendance untouched)`);
      } else if (rows.length) {
        console.log('Nothing changed. Run again with --deactivate to take them off the timetable.');
      }
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
