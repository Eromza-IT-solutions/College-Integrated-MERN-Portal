import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';
import { firstSemesterOf } from '../src/utils/academic.js';

const APPLY = process.argv.includes('--apply');
const CONFIRM = process.env.MIGRATION_BACKUP_CONFIRMED === 'yes';

const Student = mongoose.model('Student');
const Application = mongoose.model('Application');
const Enrollment = mongoose.model('Enrollment');

async function inferSemester(student) {
  if (student.currentSemester != null) return { value: student.currentSemester, source: 'existing' };
  if (student.applicationId) {
    const app = await Application.findById(student.applicationId).select('yearOfStudy').lean();
    if (app?.yearOfStudy) return { value: firstSemesterOf(app.yearOfStudy), source: 'application.yearOfStudy' };
  }
  const latest = await Enrollment.findOne({ studentId: student._id }).sort({ semester: -1 }).select('semester').lean();
  if (latest?.semester) return { value: latest.semester, source: 'latest-enrollment' };
  return { value: 1, source: 'default-1' };
}

async function main() {
  if (APPLY && !CONFIRM) {
    console.error('Refusing to apply without MIGRATION_BACKUP_CONFIRMED=yes (after verified backup).');
    process.exit(2);
  }

  await mongoose.connect(env.mongodbUri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
  try {
    const students = await Student.find({ $or: [{ currentSemester: { $exists: false } }, { currentSemester: null }] })
      .select('_id enrollmentNumber userId applicationId programId currentSemester status')
      .lean();

    const plan = [];
    for (const student of students) {
      const inferred = await inferSemester(student);
      plan.push({
        studentId: String(student._id),
        enrollmentNumber: student.enrollmentNumber || null,
        status: student.status,
        programId: student.programId ? String(student.programId) : null,
        applicationId: student.applicationId ? String(student.applicationId) : null,
        currentSemester: student.currentSemester ?? null,
        nextCurrentSemester: inferred.value,
        source: inferred.source,
      });
    }

    const report = {
      mode: APPLY ? 'apply' : 'dry-run',
      backupConfirmed: CONFIRM,
      scannedMissingCurrentSemester: students.length,
      plan,
    };

    if (!APPLY) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    let updated = 0;
    for (const item of plan) {
      const res = await Student.updateOne(
        { _id: item.studentId, $or: [{ currentSemester: { $exists: false } }, { currentSemester: null }] },
        { $set: { currentSemester: item.nextCurrentSemester } }
      );
      updated += res.modifiedCount || 0;
    }
    console.log(JSON.stringify({ ...report, updated }, null, 2));
  } finally {
    await mongoose.connection.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
