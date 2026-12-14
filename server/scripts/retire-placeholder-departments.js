// Retires the placeholder departments that were used to bootstrap the public site
// before the real college departments were imported. A placeholder that still owns a
// programme has that programme moved to a real department first, so nothing disappears.
//
//   • Programmes are re-pointed at MOVE_TO[code] (for example ANM's B.Des -> CSC).
//   • The placeholder department is then deactivated (isActive = false). Never deleted.
//
// Safety:
//   • Refused when NODE_ENV=production.
//   • Dry run by default; nothing is written unless you pass --apply.
//   • Idempotent: an already-inactive department is left as it is.
//
// Run (from the server folder):
//   node scripts/retire-placeholder-departments.js           (dry run)
//   node scripts/retire-placeholder-departments.js --apply
//
// Take a verified database backup before using --apply on real data.
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import env from '../src/config/env.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';

// Placeholder departments created by hand before the real catalogue was imported.
const RETIRE = ['ART', 'SCI', 'BBM', 'ANM', 'TST'];
// Where to move a placeholder's programmes when it still owns some.
const MOVE_TO = { ANM: 'CSC' };

export async function retirePlaceholderDepartments({ dryRun = true } = {}) {
  const departments = await Department.find({ code: { $in: RETIRE } }).select('code name isActive').lean();
  const plan = [];

  for (const department of departments) {
    const programmes = await Program.find({ departmentId: department._id }).select('code name').lean();
    const targetCode = MOVE_TO[department.code];
    let target = null;
    if (programmes.length) {
      if (!targetCode) {
        plan.push({ code: department.code, name: department.name, programmes: programmes.length, action: 'blocked', reason: 'has programmes but no MOVE_TO target' });
        continue;
      }
      target = await Department.findOne({ code: targetCode, isActive: true }).select('_id code name').lean();
      if (!target) {
        plan.push({ code: department.code, name: department.name, programmes: programmes.length, action: 'blocked', reason: `target ${targetCode} not found` });
        continue;
      }
    }

    if (!dryRun) {
      if (programmes.length && target) {
        await Program.updateMany({ departmentId: department._id }, { $set: { departmentId: target._id } });
      }
      if (department.isActive !== false) {
        await Department.updateOne({ _id: department._id }, { $set: { isActive: false } });
      }
    }

    plan.push({
      code: department.code,
      name: department.name,
      programmes: programmes.length,
      movedTo: target?.code ?? null,
      action: programmes.length ? 'moved+retired' : 'retired',
    });
  }

  return { dryRun, plan };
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
      const { plan } = await retirePlaceholderDepartments({ dryRun });
      for (const item of plan) {
        if (item.action === 'blocked') {
          console.log(`BLOCKED  ${item.code.padEnd(4)} ${item.name} — ${item.reason}`);
        } else {
          console.log(`${item.action === 'moved+retired' ? 'MOVED+RETIRED' : 'RETIRED'}  ${item.code.padEnd(4)} ${item.name}` +
            `${item.movedTo ? ` (${item.programmes} programme(s) -> ${item.movedTo})` : ''}`);
        }
      }
      console.log(dryRun ? '\nDRY RUN - nothing was written.' : '\nPlaceholders retired.');
    } finally {
      await mongoose.connection.close();
    }
  })().catch((err) => {
    console.error('Retiring placeholders failed:', err.message);
    process.exit(1);
  });
}
