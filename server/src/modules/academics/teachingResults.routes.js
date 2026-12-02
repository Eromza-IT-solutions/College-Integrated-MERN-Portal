import express from 'express';
import asyncHandler from '../../utils/asyncHandler.js';
import Result from '../../models/Result.js';
import Exam from '../../models/Exam.js';
import Student from '../../models/Student.js';
import Timetable from '../../models/Timetable.js';
import { requirePermission, getActor } from '../../middleware/requirePermission.js';
import { ok } from './academics.helpers.js';

// GET /teaching-results — published results of the classes a teacher teaches, limited to the teacher's
// own subjects. Uses its own `teachingResults` permission so the general /results routes (which show every
// result to roles with "all" scope) stay closed to teachers.
const router = express.Router();

router.get('/', requirePermission('teachingResults', 'view'), asyncHandler(async (req, res) => {
  const actor = getActor(req);
  const slots = await Timetable.find({ teacherUserId: actor.id, isActive: true })
    .select('programId semester division subjectId').lean();

  const classes = new Map();
  for (const slot of slots) {
    const key = `${slot.subjectId}|${slot.programId}|${slot.semester}|${slot.division}`;
    if (!classes.has(key)) classes.set(key, slot);
  }

  const out = [];
  for (const [key, slot] of classes) {
    const students = await Student.find({ programId: slot.programId, division: slot.division }).select('_id').lean();
    if (!students.length) continue;
    const results = await Result.find({
      isPublished: true,
      studentId: { $in: students.map((s) => s._id) },
      'lines.subjectId': slot.subjectId,
    }).select('examId studentId enrollmentNumber fullName semester lines.$ publishedAt').lean();
    const examIds = [...new Set(results.map((r) => String(r.examId)))];
    const exams = new Map((await Exam.find({ _id: { $in: examIds } }).select('name').lean()).map((e) => [String(e._id), e.name]));
    for (const r of results) {
      const line = r.lines?.[0] || {};
      out.push({
        classKey: key,
        resultId: r._id,
        examName: exams.get(String(r.examId)) || '',
        studentId: r.studentId,
        enrollmentNumber: r.enrollmentNumber,
        fullName: r.fullName,
        semester: r.semester,
        subjectId: line.subjectId,
        subjectName: line.name,
        total: line.total ?? null,
        max: line.max ?? null,
        percent: line.percent ?? null,
        grade: line.grade || null,
        status: line.status || null,
        absent: !!line.absent,
        publishedAt: r.publishedAt || null,
      });
    }
  }
  ok(req, res, out);
}));

export default router;
