import mongoose from 'mongoose';
import env from '../src/config/env.js';
import '../src/models/index.js';

const Subject = mongoose.model('Subject');
const Program = mongoose.model('Program');

await mongoose.connect(env.mongodbUri, { autoIndex: false, serverSelectionTimeoutMS: 10000 });
try {
  const total = await Subject.countDocuments();
  const missingProgram = await Subject.countDocuments({ $or: [{ programId: { $exists: false } }, { programId: null }] });
  const missingSemester = await Subject.countDocuments({ $or: [{ semester: { $exists: false } }, { semester: null }] });
  const missingCode = await Subject.countDocuments({ $or: [{ code: { $exists: false } }, { code: '' }, { code: null }] });
  const inactive = await Subject.countDocuments({ isActive: false });

  const badProgram = await Subject.aggregate([
    { $group: { _id: '$programId', count: { $sum: 1 } } },
  ]);
  const programIds = badProgram.map((r) => r._id).filter(Boolean);
  const programs = await Program.find({ _id: { $in: programIds } }).select('_id code name').lean();
  const known = new Set(programs.map((p) => String(p._id)));
  const orphanProgramRows = badProgram.filter((r) => !r._id || !known.has(String(r._id)));
  const orphanProgramCount = orphanProgramRows.reduce((n, r) => n + r.count, 0);

  const dupGroups = await Subject.aggregate([
    { $group: { _id: { programId: '$programId', semester: '$semester', code: '$code' }, ids: { $push: '$_id' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $sort: { count: -1 } },
  ]);

  // also detect duplicates by program+semester+name (case-insensitive) which can cause wrong-looking lists
  const nameDupGroups = await Subject.aggregate([
    { $group: { _id: { programId: '$programId', semester: '$semester', name: { $toLower: '$name' } }, ids: { $push: '$_id' }, codes: { $push: '$code' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 50 },
  ]);

  const byProgramSemester = await Subject.aggregate([
    { $group: { _id: { programId: '$programId', semester: '$semester' }, count: { $sum: 1 } } },
    { $sort: { '_id.semester': 1 } },
  ]);

  console.log(JSON.stringify({
    total, missingProgram, missingSemester, missingCode, inactive,
    orphanProgramCount,
    orphanProgramRows: orphanProgramRows.slice(0, 20),
    duplicateProgramSemesterCodeGroups: dupGroups.length,
    duplicateProgramSemesterCodeSamples: dupGroups.slice(0, 20).map((g) => ({ ...g._id, count: g.count, ids: g.ids })),
    duplicateProgramSemesterNameGroups: nameDupGroups.length,
    duplicateProgramSemesterNameSamples: nameDupGroups.slice(0, 20).map((g) => ({ ...g._id, count: g.count, codes: g.codes, ids: g.ids })),
    byProgramSemester: byProgramSemester.slice(0, 60),
  }, null, 2));
} finally {
  await mongoose.connection.close();
}
