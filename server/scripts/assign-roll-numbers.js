// One-time catch-up: gives a roll number to every student who has none yet (students admitted before roll numbers
// existed). Numbers run per class - admission year, program and year of study - in the order the students were
// admitted, and continue the same counter new admissions use, so no number is ever given twice.
//
// Safe:
//   - Dry run by default: lists each class, how many students would be numbered and the numbers they would get.
//     Add --apply to save.
//   - Never changes a roll number that is already set. Running it again numbers only students still without one.
//   - Prints class codes and counts only, never student names.
//
// Run:  npm run assign:roll-numbers                 (dry run, report only)
//       npm run assign:roll-numbers -- --apply      (save)
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';
import Student from '../src/models/Student.js';
import Program from '../src/models/Program.js';
import AcademicYear from '../src/models/AcademicYear.js';
import Counter from '../src/models/Counter.js';

const apply = process.argv.includes('--apply');
const YEAR_CODES = { 1: 'FY', 2: 'SY', 3: 'TY' };

async function main() {
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 15000 });
  const report = { classes: 0, students: 0, assigned: 0, skipped: 0, problems: 0 };
  try {
    await Student.init(); // make sure the "one roll number per year" index exists before numbering
    const students = await Student.find({ $or: [{ rollNumber: { $exists: false } }, { rollNumber: null }, { rollNumber: '' }] })
      .select('_id programId admissionYearId yearOfStudy admittedAt createdAt')
      .sort({ admittedAt: 1, createdAt: 1, _id: 1 })
      .lean();

    const classes = new Map();
    for (const s of students) {
      const key = `${s.admissionYearId}|${s.programId}|${s.yearOfStudy || 1}`;
      if (!classes.has(key)) classes.set(key, []);
      classes.get(key).push(s);
    }

    for (const [key, members] of classes) {
      const [yearId, programId, yearOfStudyText] = key.split('|');
      const yearOfStudy = Number(yearOfStudyText);
      const [year, program] = await Promise.all([
        AcademicYear.findById(yearId).select('label').lean(),
        Program.findById(programId).select('code').lean(),
      ]);
      report.classes += 1;
      report.students += members.length;
      if (!year || !program) {
        report.problems += members.length;
        console.log(`cannot number    ${members.length} student(s): ${!year ? 'admission year' : 'program'} not found (${key})`);
        continue;
      }
      const label = `${program.code}-${YEAR_CODES[yearOfStudy] || `Y${yearOfStudy}`} ${year.label}`;

      if (!apply) {
        const counter = await Counter.findById(`roll:${year.label}:${program._id}:${yearOfStudy}`).lean();
        const from = (counter?.seq || 0) + 1;
        const pad = (n) => String(n).padStart(3, '0');
        console.log(`would number     ${label}: ${members.length} student(s), ${program.code}-${YEAR_CODES[yearOfStudy] || `Y${yearOfStudy}`}-${pad(from)} to -${pad(from + members.length - 1)}`);
        continue;
      }

      let given = 0;
      for (const s of members) {
        const rollNumber = await Student.nextRollNumber({ yearLabel: year.label, program, yearOfStudy });
        const r = await Student.updateOne(
          { _id: s._id, $or: [{ rollNumber: { $exists: false } }, { rollNumber: null }, { rollNumber: '' }] },
          { $set: { rollNumber } }
        );
        if (r.modifiedCount) given += 1;
        else report.skipped += 1; // got one meanwhile (for example a second run at the same time)
      }
      report.assigned += given;
      console.log(`numbered         ${label}: ${given} student(s)`);
    }
  } finally {
    await mongoose.connection.close();
  }
  console.log(`\n${apply ? 'Done' : 'Dry run'}:`, JSON.stringify(report, null, 2));
  if (!apply && report.students) console.log('\nNothing was saved. Run again with --apply to give these roll numbers.');
  if (report.problems) process.exitCode = 1;
}

main().catch((err) => {
  console.error('Assigning roll numbers failed:', err.message);
  process.exit(1);
});
