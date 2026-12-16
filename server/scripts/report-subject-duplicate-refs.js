import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';

const Subject = mongoose.model('Subject');
const Enrollment = mongoose.model('Enrollment');
const Marks = mongoose.model('Marks');
const Timetable = mongoose.model('Timetable');
const ExamForm = mongoose.model('ExamForm');
const Attendance = mongoose.model('Attendance');
const Result = mongoose.model('Result');

await mongoose.connect(env.mongodbUri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
try {
  const dupGroups = await Subject.aggregate([
    { $group: { _id: { programId: '$programId', semester: '$semester', code: '$code' }, ids: { $push: '$_id' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
  ]);
  const refs = {};
  for (const g of dupGroups) {
    for (const id of g.ids) {
      refs[String(id)] = {
        enrollments: await Enrollment.countDocuments({ subjectId: id }),
        marks: await Marks.countDocuments({ subjectId: id }),
        timetable: await Timetable.countDocuments({ subjectId: id }),
        attendance: await Attendance.countDocuments({ subjectId: id }),
        examFormSubjects: await ExamForm.countDocuments({ 'subjects.subjectId': id }),
        resultLines: await Result.countDocuments({ 'lines.subjectId': id }),
      };
    }
  }
  console.log(JSON.stringify({ duplicateProgramSemesterCodeGroups: dupGroups.length, refsBySubjectId: refs }, null, 2));
} finally { await mongoose.connection.close(); }
