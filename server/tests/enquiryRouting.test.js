import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import express from 'express';
import request from 'supertest';
import { readFileSync } from 'fs';
import { createTestMongo } from './helpers/memoryMongo.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { clearPermissionCache } from '../src/services/permissionService.js';
import { setEmailTransportForTests } from '../src/services/emailService.js';
import enquiriesRoutes from '../src/modules/enquiries/enquiries.routes.js';
import enquiryContactsRoutes from '../src/modules/enquiries/enquiryContacts.routes.js';
import Permission from '../src/models/Permission.js';
import Department from '../src/models/Department.js';
import Program from '../src/models/Program.js';
import User from '../src/models/User.js';
import Enquiry from '../src/models/Enquiry.js';
import EnquiryContact from '../src/models/EnquiryContact.js';
import Notification from '../src/models/Notification.js';
import Counter from '../src/models/Counter.js';
import AuditLog from '../src/models/AuditLog.js';

// Public enquiry form -> MongoDB -> HOD notification, and the Contact page contact list.
// Every account here uses a reserved test domain, so no email can ever leave the machine.

jest.setTimeout(60000);

const matrix = JSON.parse(readFileSync(new URL('../scripts/data/permission-matrix.json', import.meta.url), 'utf8'));

let mongod;
let w;

function appFor(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (user) {
      req.user = {
        id: String(user._id), role: user.role, fullName: user.fullName,
        departmentId: user.departmentId ? String(user.departmentId) : null, academicSection: user.academicSection || null,
      };
    }
    next();
  });
  app.use('/enquiries', enquiriesRoutes);
  app.use('/enquiry-contacts', enquiryContactsRoutes);
  app.use(errorHandler);
  return app;
}
const anonymous = () => appFor(null);

let seq = 0;
const mkUser = (role, extra = {}) => {
  seq += 1;
  return User.create({ fullName: `${role} ${seq}`, email: `${role}${seq}@college.test`, passwordHash: 'x'.repeat(60), role, status: 'active', ...extra });
};

let visitor = 0;
/** A valid form submission; each call uses a new email so the duplicate check does not interfere. */
const form = (extra = {}) => {
  visitor += 1;
  return {
    name: 'Rahul Patil',
    email: `rahul${visitor}@mail.test`,
    phone: '98765 43210',
    message: 'I want to know about admission eligibility for this course.',
    ...extra,
  };
};
const submit = (body) => request(anonymous()).post('/enquiries').send(body);
const notificationsFor = (user) => Notification.find({ userId: user._id }).lean();

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri(), { dbName: 'enquiry_routing_test' });
  await Promise.all([Permission, Department, Program, User, Enquiry, EnquiryContact, Notification, Counter, AuditLog].map((m) => m.init()));
  await Permission.insertMany(matrix);
  clearPermissionCache();

  // Computer Science: separate UG and PG HODs (plus a pending and a deactivated HOD who must never be told).
  const cs = await Department.create({ code: 'CS', name: 'Computer Science' });
  const bsc = await Program.create({ name: 'B.Sc. Computer Science', code: 'BSCCS', departmentId: cs._id, level: 'Undergraduate' });
  const msc = await Program.create({ name: 'M.Sc. Computer Science', code: 'MSCCS', departmentId: cs._id, level: 'Post Graduate' });
  await Program.create({ name: 'Old CS Diploma', code: 'OLDCS', departmentId: cs._id, level: 'UG Diploma', isActive: false });
  // Commerce: one All Sections HOD.
  const com = await Department.create({ code: 'COM', name: 'Commerce' });
  const bcom = await Program.create({ name: 'B.Com.', code: 'BCOM', departmentId: com._id, level: 'Undergraduate' });
  const mcom = await Program.create({ name: 'M.Com.', code: 'MCOM', departmentId: com._id, level: 'Post Graduate' });
  // Arts: no HOD at all.
  const arts = await Department.create({ code: 'ARTS', name: 'Arts' });
  const ba = await Program.create({ name: 'B.A. English', code: 'BAENG', departmentId: arts._id, level: 'Undergraduate' });
  const closed = await Department.create({ code: 'OLD', name: 'Closed Department', isActive: false });

  const [csUgHod, csPgHod, comHod, csPendingHod, csInactiveHod, superAdmin, websiteAdmin, teacher, inactiveSuper] = await Promise.all([
    mkUser('hod', { departmentId: cs._id, academicSection: 'UG' }),
    mkUser('hod', { departmentId: cs._id, academicSection: 'PG' }),
    mkUser('hod', { departmentId: com._id, academicSection: 'ALL' }),
    mkUser('hod', { departmentId: cs._id, academicSection: 'UG', status: 'pending' }),
    mkUser('hod', { departmentId: cs._id, academicSection: 'PG', status: 'deactivated' }),
    mkUser('superAdmin'),
    mkUser('websiteAdmin'),
    mkUser('teacher', { departmentId: cs._id, academicSection: 'UG' }),
    mkUser('superAdmin', { status: 'deactivated' }),
  ]);
  w = { cs, bsc, msc, com, bcom, mcom, arts, ba, closed, csUgHod, csPgHod, comHod, csPendingHod, csInactiveHod, superAdmin, websiteAdmin, teacher, inactiveSuper };
}, 180000);

afterAll(async () => {
  setEmailTransportForTests(null);
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  await Promise.all([Enquiry.deleteMany({}), Notification.deleteMany({})]);
});

describe('public form options', () => {
  test('lists active departments and their active programmes only, with nothing about HODs', async () => {
    const res = await request(anonymous()).get('/enquiries/options');
    expect(res.status).toBe(200);
    const { departments, programs } = res.body.data;
    expect(departments.map((d) => d.name)).toEqual(['Arts', 'Commerce', 'Computer Science']);
    expect(programs.map((p) => p.code).sort()).toEqual(['BAENG', 'BCOM', 'BSCCS', 'MCOM', 'MSCCS']);
    expect(programs.find((p) => p.code === 'MSCCS')).toMatchObject({ section: 'PG', departmentId: String(w.cs._id) });
    expect(JSON.stringify(res.body)).not.toMatch(/hod|email|userId/i);
  });
});

describe('submitting an enquiry', () => {
  test('a valid Computer Science UG enquiry is saved and only the approved UG HOD is notified', async () => {
    const res = await submit(form({ departmentId: String(w.cs._id), programId: String(w.bsc._id) }));
    expect(res.status).toBe(201);
    // The visitor only gets the reference and the time back.
    expect(Object.keys(res.body.data).sort()).toEqual(['createdAt', 'referenceNumber']);
    expect(res.body.data.referenceNumber).toMatch(/^ENQ-\d{4}-\d{6}$/);

    const row = await Enquiry.findOne({ referenceNumber: res.body.data.referenceNumber }).lean();
    expect(row).toMatchObject({
      name: 'Rahul Patil', phone: '9876543210', departmentName: 'Computer Science', programName: 'B.Sc. Computer Science',
      section: 'UG', routing: 'hod', status: 'assigned',
    });
    expect(String(row.departmentId)).toBe(String(w.cs._id));
    expect(String(row.programId)).toBe(String(w.bsc._id));
    expect(row.createdAt).toBeInstanceOf(Date);

    const [n] = await notificationsFor(w.csUgHod);
    expect(n).toMatchObject({ title: 'New Student Enquiry', category: 'enquiry', link: `/hod/enquiries?ref=${row.referenceNumber}` });
    expect(n.message).toContain(row.referenceNumber);
    expect(n.message).toContain('Rahul Patil');
    expect(n.message).toContain('Computer Science');
    expect(n.message).toContain('B.Sc. Computer Science');
    // No private contact details in the preview.
    expect(n.message).not.toContain('9876543210');
    expect(n.message).not.toContain('@mail.test');

    for (const other of [w.csPgHod, w.comHod, w.csPendingHod, w.csInactiveHod, w.superAdmin, w.websiteAdmin, w.teacher]) {
      expect(await notificationsFor(other)).toHaveLength(0);
    }
  });

  test('a PG programme goes to the PG HOD only', async () => {
    expect((await submit(form({ departmentId: String(w.cs._id), programId: String(w.msc._id) }))).status).toBe(201);
    expect(await notificationsFor(w.csPgHod)).toHaveLength(1);
    expect(await notificationsFor(w.csUgHod)).toHaveLength(0);
    expect(await notificationsFor(w.csInactiveHod)).toHaveLength(0);
  });

  test('a department without a course notifies every approved HOD of it, each once', async () => {
    const res = await submit(form({ departmentId: String(w.cs._id) }));
    expect(res.status).toBe(201);
    expect(await notificationsFor(w.csUgHod)).toHaveLength(1);
    expect(await notificationsFor(w.csPgHod)).toHaveLength(1);
    expect(await notificationsFor(w.csPendingHod)).toHaveLength(0);
    const row = await Enquiry.findOne({ referenceNumber: res.body.data.referenceNumber }).lean();
    expect(row).toMatchObject({ section: null, programId: null, routing: 'hod', status: 'assigned' });
    expect(row.notifiedUserIds.map(String).sort()).toEqual([String(w.csUgHod._id), String(w.csPgHod._id)].sort());
  });

  test('an All Sections HOD receives both UG and PG enquiries of their department', async () => {
    await submit(form({ departmentId: String(w.com._id), programId: String(w.bcom._id) }));
    await submit(form({ departmentId: String(w.com._id), programId: String(w.mcom._id) }));
    expect(await notificationsFor(w.comHod)).toHaveLength(2);
    expect(await notificationsFor(w.csUgHod)).toHaveLength(0);
  });

  test('no eligible HOD: saved as needsAssignment and only the active Super Admins are told', async () => {
    const res = await submit(form({ departmentId: String(w.arts._id), programId: String(w.ba._id) }));
    expect(res.status).toBe(201);
    const row = await Enquiry.findOne({ referenceNumber: res.body.data.referenceNumber }).lean();
    expect(row).toMatchObject({ routing: 'fallback', status: 'needsAssignment', departmentName: 'Arts' });
    const [sa] = await notificationsFor(w.superAdmin);
    expect(sa.link).toBe(`/super-admin/enquiries?ref=${row.referenceNumber}`);
    expect(await notificationsFor(w.websiteAdmin)).toHaveLength(0);
    expect(sa.message).toMatch(/^Needs assignment\./);
    expect(await notificationsFor(w.inactiveSuper)).toHaveLength(0);
    expect(await notificationsFor(w.teacher)).toHaveLength(0);
  });

  test('"Other" is a general enquiry routed to the Super Admin, never to a HOD or the Website Admin', async () => {
    const res = await submit(form({ departmentId: 'other' }));
    expect(res.status).toBe(201);
    const row = await Enquiry.findOne({ referenceNumber: res.body.data.referenceNumber }).lean();
    expect(row).toMatchObject({ departmentId: null, subject: 'Other', routing: 'fallback', status: 'needsAssignment' });
    expect(await notificationsFor(w.superAdmin)).toHaveLength(1);
    expect(await notificationsFor(w.websiteAdmin)).toHaveLength(0);
    for (const hod of [w.csUgHod, w.csPgHod, w.comHod]) expect(await notificationsFor(hod)).toHaveLength(0);
  });

  test('reference numbers are unique and increase', async () => {
    const a = (await submit(form({ departmentId: 'other' }))).body.data.referenceNumber;
    const b = (await submit(form({ departmentId: 'other' }))).body.data.referenceNumber;
    expect(a).not.toBe(b);
    expect(Number(b.slice(-6))).toBe(Number(a.slice(-6)) + 1);
  });

  test('the department and course are checked on the server', async () => {
    // A course of another department, an inactive course, an inactive department, a made-up id.
    const bad = [
      { departmentId: String(w.cs._id), programId: String(w.bcom._id) },
      { departmentId: String(w.cs._id), programId: (await Program.findOne({ code: 'OLDCS' }))._id.toString() },
      { departmentId: String(w.closed._id) },
      { departmentId: new mongoose.Types.ObjectId().toString() },
      { departmentId: 'other', programId: String(w.bsc._id) },
    ];
    for (const choice of bad) {
      const res = await submit(form(choice));
      expect(res.status).toBe(400);
    }
    expect(await Enquiry.countDocuments()).toBe(0);
    expect(await Notification.countDocuments()).toBe(0);
  });

  test('invalid email, mobile, empty fields, unknown fields and the honeypot are refused', async () => {
    const base = { departmentId: String(w.cs._id) };
    const cases = [
      form({ ...base, email: 'not-an-email' }),
      form({ ...base, phone: '12345' }),
      form({ ...base, phone: '5876543210' }),
      form({ ...base, name: '' }),
      form({ ...base, message: '' }),
      form({ ...base, message: 'short' }),
      form({ departmentId: '' }),
      form({ ...base, query: 'old field name' }),
      form({ ...base, website: 'http://spam' }),
      form({ ...base, name: '<script>x</script>' }),
    ];
    for (const body of cases) expect((await submit(body)).status).toBe(400);
    const res = await submit(form({ ...base, email: 'nope' }));
    expect(res.body.error.errors.some((d) => d.field === 'email')).toBe(true);
    expect(await Enquiry.countDocuments()).toBe(0);
  });

  test('the same message from the same email within a day is refused as a duplicate', async () => {
    const body = form({ departmentId: String(w.cs._id) });
    const first = await submit(body);
    expect(first.status).toBe(201);
    const again = await submit({ ...body, message: `  ${body.message}  ` });
    expect(again.status).toBe(409);
    expect(again.body.error.message).toContain(first.body.data.referenceNumber);
    expect(await Enquiry.countDocuments()).toBe(1);
  });

  test('an SMTP failure does not stop the enquiry or the in-app notification', async () => {
    const hod = await mkUser('hod', { departmentId: w.arts._id, academicSection: 'ALL', email: 'arts.hod@realcollege.in' });
    const sendMail = jest.fn().mockRejectedValue(new Error('SMTP down'));
    setEmailTransportForTests({ sendMail });
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await submit(form({ departmentId: String(w.arts._id) }));
      expect(res.status).toBe(201);
      await new Promise((r) => setTimeout(r, 50)); // the email is sent in the background
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(sendMail.mock.calls[0][0].to).toBe('arts.hod@realcollege.in');
      expect(sendMail.mock.calls[0][0].text).not.toContain('I want to know'); // the message stays in the portal
      expect(await notificationsFor(hod)).toHaveLength(1);
      expect(await Enquiry.countDocuments({ routing: 'hod' })).toBe(1);
    } finally {
      errorLog.mockRestore();
      setEmailTransportForTests(null);
      await User.deleteOne({ _id: hod._id });
    }
  });
});

describe('reading and handling enquiries', () => {
  let ugRow;
  let pgRow;
  let deptRow;
  let comRow;

  beforeEach(async () => {
    const ref = async (body) => (await submit(body)).body.data.referenceNumber;
    const ug = await ref(form({ departmentId: String(w.cs._id), programId: String(w.bsc._id) }));
    const pg = await ref(form({ departmentId: String(w.cs._id), programId: String(w.msc._id) }));
    const dept = await ref(form({ departmentId: String(w.cs._id) }));
    const com = await ref(form({ departmentId: String(w.com._id) }));
    [ugRow, pgRow, deptRow, comRow] = await Promise.all([ug, pg, dept, com].map((r) => Enquiry.findOne({ referenceNumber: r }).lean()));
  });

  const refsOf = (res) => res.body.data.map((r) => r.referenceNumber).sort();

  test('visitors and staff without the permission cannot read enquiries', async () => {
    expect((await request(anonymous()).get('/enquiries')).status).toBe(401);
    expect((await request(anonymous()).get(`/enquiries/${ugRow._id}`)).status).toBe(401);
    expect((await request(anonymous()).patch(`/enquiries/${ugRow._id}`).send({ status: 'resolved' })).status).toBe(401);
    expect((await request(appFor(w.teacher)).get('/enquiries')).status).toBe(403);
  });

  test('a UG HOD sees UG and department-wide enquiries of their department only', async () => {
    const res = await request(appFor(w.csUgHod)).get('/enquiries');
    expect(res.status).toBe(200);
    expect(refsOf(res)).toEqual([ugRow.referenceNumber, deptRow.referenceNumber].sort());
    expect(res.body.data[0].notifiedUserIds).toBeUndefined();
  });

  test('a PG HOD sees PG and department-wide enquiries; an All Sections HOD sees their whole department', async () => {
    expect(refsOf(await request(appFor(w.csPgHod)).get('/enquiries'))).toEqual([pgRow.referenceNumber, deptRow.referenceNumber].sort());
    expect(refsOf(await request(appFor(w.comHod)).get('/enquiries'))).toEqual([comRow.referenceNumber]);
  });

  test('the Super Admin sees every enquiry; the reference filter finds one', async () => {
    expect(refsOf(await request(appFor(w.superAdmin)).get('/enquiries'))).toHaveLength(4);
    const one = await request(appFor(w.superAdmin)).get('/enquiries').query({ reference: comRow.referenceNumber });
    expect(refsOf(one)).toEqual([comRow.referenceNumber]);
  });

  test('the Website Admin cannot read or change enquiries, even with the old rule still in the database', async () => {
    const app = appFor(w.websiteAdmin);
    expect((await request(app).get('/enquiries')).status).toBe(403);

    const oldRules = ['view', 'update'].map((action) => ({ roleKey: 'websiteAdmin', resource: 'enquiries', action, scope: 'all' }));
    await Permission.insertMany(oldRules);
    clearPermissionCache();
    try {
      expect(refsOf(await request(app).get('/enquiries'))).toEqual([]);
      expect((await request(app).get(`/enquiries/${ugRow._id}`)).status).toBe(404);
      expect((await request(app).patch(`/enquiries/${ugRow._id}`).send({ status: 'resolved' })).status).toBe(404);
      await submit(form({ departmentId: 'other' }));
      expect(await notificationsFor(w.websiteAdmin)).toHaveLength(0);
    } finally {
      await Permission.deleteMany({ roleKey: 'websiteAdmin', resource: 'enquiries' });
      clearPermissionCache();
    }
  });

  test('a HOD cannot open or change another department or section by changing the id', async () => {
    expect((await request(appFor(w.comHod)).get(`/enquiries/${ugRow._id}`)).status).toBe(404);
    expect((await request(appFor(w.csUgHod)).get(`/enquiries/${pgRow._id}`)).status).toBe(404);
    expect((await request(appFor(w.comHod)).patch(`/enquiries/${ugRow._id}`).send({ status: 'resolved' })).status).toBe(404);
    // The same filters cannot be widened through the query string.
    expect((await request(appFor(w.comHod)).get('/enquiries').query({ departmentId: String(w.cs._id) })).status).toBe(400);
    expect((await Enquiry.findById(ugRow._id).lean()).status).toBe('assigned');
  });

  test('the HOD opens an enquiry, changes its status and adds an internal note; it is audited', async () => {
    const hod = appFor(w.csUgHod);
    const open = await request(hod).get(`/enquiries/${ugRow._id}`);
    expect(open.status).toBe(200);
    expect(open.body.data).toMatchObject({ email: ugRow.email, phone: '9876543210', message: ugRow.message, referenceNumber: ugRow.referenceNumber });

    const res = await request(hod).patch(`/enquiries/${ugRow._id}`).send({ status: 'inProgress', note: 'Called back, sending the brochure.' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('inProgress');
    expect(res.body.data.notes).toHaveLength(1);
    expect(res.body.data.notes[0]).toMatchObject({ text: 'Called back, sending the brochure.', byName: w.csUgHod.fullName });
    expect(String(res.body.data.handledByUserId)).toBe(String(w.csUgHod._id));

    const log = await AuditLog.findOne({ action: 'enquiryUpdated', entityId: ugRow._id }).lean();
    expect(log.details).toMatchObject({ status: 'inProgress', previousStatus: 'assigned', noteAdded: true });

    expect((await request(hod).patch(`/enquiries/${ugRow._id}`).send({})).status).toBe(400);
    expect((await request(hod).patch(`/enquiries/${ugRow._id}`).send({ status: 'done' })).status).toBe(400);
  });
});

describe('Contact page contact list', () => {
  beforeEach(async () => {
    await EnquiryContact.deleteMany({});
  });

  const admin = () => appFor(w.websiteAdmin);
  const row = (extra = {}) => ({ courseName: 'B.Sc. CS', section: 'UG', inCharges: ['Ms. Example'], contacts: ['98220 00000'], ...extra });

  test('the Website Admin adds, edits and deactivates a row; the public list follows', async () => {
    const created = await request(admin()).post('/enquiry-contacts').send(row({ displayOrder: 2 }));
    expect(created.status).toBe(201);
    expect(created.body.data.contacts).toEqual(['9822000000']);
    const id = created.body.data.id;
    await request(admin()).post('/enquiry-contacts').send(row({ courseName: 'M.Com', section: 'PG', displayOrder: 1 }));

    let pub = await request(anonymous()).get('/enquiry-contacts');
    expect(pub.status).toBe(200);
    expect(pub.body.data.map((r) => `${r.section}:${r.courseName}`).sort()).toEqual(['PG:M.Com', 'UG:B.Sc. CS']);
    expect(pub.body.data[0]).not.toHaveProperty('createdBy');

    const edited = await request(admin()).patch(`/enquiry-contacts/${id}`).send({ inCharges: ['Ms. Example', 'Mr. Second'], contacts: ['9822000000', '+91 9822111111'] });
    expect(edited.status).toBe(200);
    pub = await request(anonymous()).get('/enquiry-contacts');
    expect(pub.body.data.find((r) => r.id === id)).toMatchObject({ inCharges: ['Ms. Example', 'Mr. Second'], contacts: ['9822000000', '9822111111'] });

    expect((await request(admin()).patch(`/enquiry-contacts/${id}`).send({ isActive: false })).status).toBe(200);
    pub = await request(anonymous()).get('/enquiry-contacts');
    expect(pub.body.data.map((r) => r.id)).not.toContain(id);
    // Still kept, and visible to the admin.
    const manage = await request(admin()).get('/enquiry-contacts/manage');
    expect(manage.body.data.find((r) => r.id === id)).toMatchObject({ isActive: false });
    expect(await AuditLog.countDocuments({ entityType: 'enquiryContact' })).toBeGreaterThanOrEqual(3);
  });

  test('linking a programme takes its level and department; a wrong level is refused', async () => {
    const res = await request(admin()).post('/enquiry-contacts').send(row({ courseName: 'M.Sc Comp Sc', section: undefined, programId: String(w.msc._id) }));
    expect(res.status).toBe(201);
    expect(res.body.data.section).toBe('PG');
    const stored = await EnquiryContact.findById(res.body.data.id).lean();
    expect(String(stored.departmentId)).toBe(String(w.cs._id));
    expect((await request(admin()).post('/enquiry-contacts').send(row({ courseName: 'X', section: 'UG', programId: String(w.msc._id) }))).status).toBe(400);
  });

  test('duplicates, bad numbers and missing fields are refused', async () => {
    expect((await request(admin()).post('/enquiry-contacts').send(row())).status).toBe(201);
    expect((await request(admin()).post('/enquiry-contacts').send(row({ courseName: 'b.sc.  cs' }))).status).toBe(409);
    // Same course name in the other tab is allowed.
    expect((await request(admin()).post('/enquiry-contacts').send(row({ section: 'PG' }))).status).toBe(201);
    for (const bad of [row({ contacts: ['12345'] }), row({ contacts: [] }), row({ inCharges: [] }), row({ courseName: '' }), row({ section: undefined }), row({ extra: 1 })]) {
      expect((await request(admin()).post('/enquiry-contacts').send({ ...bad, courseName: bad.courseName === '' ? '' : `${bad.courseName} ${Math.random()}` })).status).toBe(400);
    }
  });

  test('only the Website Admin and Super Admin may manage the list', async () => {
    const created = await request(appFor(w.superAdmin)).post('/enquiry-contacts').send(row());
    expect(created.status).toBe(201);
    for (const user of [w.csUgHod, w.teacher]) {
      expect((await request(appFor(user)).post('/enquiry-contacts').send(row({ courseName: 'Other' }))).status).toBe(403);
      expect((await request(appFor(user)).patch(`/enquiry-contacts/${created.body.data.id}`).send({ isActive: false })).status).toBe(403);
      expect((await request(appFor(user)).get('/enquiry-contacts/manage')).status).toBe(403);
      expect((await request(appFor(user)).delete(`/enquiry-contacts/${created.body.data.id}`)).status).toBe(403);
    }
    expect((await request(anonymous()).post('/enquiry-contacts').send(row({ courseName: 'Anon' }))).status).toBe(401);
    expect((await request(anonymous()).get('/enquiry-contacts/manage')).status).toBe(401);
    expect((await request(anonymous()).delete(`/enquiry-contacts/${created.body.data.id}`)).status).toBe(401);
    expect((await EnquiryContact.findById(created.body.data.id).lean()).isActive).toBe(true);
  });

  test('a deleted row is gone from both lists, and the audit log keeps what it was', async () => {
    const id = (await request(admin()).post('/enquiry-contacts').send(row())).body.data.id;
    const res = await request(admin()).delete(`/enquiry-contacts/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id });
    expect(await EnquiryContact.findById(id).lean()).toBeNull();
    expect((await request(anonymous()).get('/enquiry-contacts')).body.data.map((r) => r.id)).not.toContain(id);
    expect((await request(admin()).get('/enquiry-contacts/manage')).body.data.map((r) => r.id)).not.toContain(id);
    const log = await AuditLog.findOne({ action: 'enquiryContactDeleted', entityId: id }).lean();
    expect(log.details).toMatchObject({ courseName: 'B.Sc. CS', section: 'UG', contacts: ['9822000000'] });
    // The same course can be added again afterwards.
    expect((await request(admin()).post('/enquiry-contacts').send(row())).status).toBe(201);
    // Deleting twice, or an unknown id, is a 404.
    expect((await request(admin()).delete(`/enquiry-contacts/${id}`)).status).toBe(404);
    expect((await request(admin()).delete('/enquiry-contacts/not-an-id')).status).toBe(404);
    // The Super Admin may delete too.
    const other = (await request(admin()).post('/enquiry-contacts').send(row({ courseName: 'M.Com', section: 'PG' }))).body.data.id;
    expect((await request(appFor(w.superAdmin)).delete(`/enquiry-contacts/${other}`)).status).toBe(200);
  });

  test('the public list is empty when nothing is active', async () => {
    const res = await request(anonymous()).get('/enquiry-contacts');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });
});

describe('import script for the old hard-coded contacts', () => {
  const shipped = JSON.parse(readFileSync(new URL('../scripts/data/enquiry-contacts-from-contact-page.json', import.meta.url), 'utf8'));

  beforeEach(async () => {
    await EnquiryContact.deleteMany({});
  });

  test('every row of the shipped file passes the same checks as the admin screen', async () => {
    const { validateContactRow } = await import('../scripts/import-enquiry-contacts.js');
    expect(shipped.contacts).toHaveLength(17);
    shipped.contacts.forEach((row, i) => expect(() => validateContactRow(row, i)).not.toThrow());
  });

  test('dry run writes nothing; --apply adds every row once; a second run keeps them', async () => {
    const { importEnquiryContacts } = await import('../scripts/import-enquiry-contacts.js');
    const dry = await importEnquiryContacts({ payload: shipped, dryRun: true });
    expect(dry.added).toHaveLength(17);
    expect(await EnquiryContact.countDocuments()).toBe(0);

    const applied = await importEnquiryContacts({ payload: shipped, authorUserId: String(w.websiteAdmin._id), dryRun: false });
    expect(applied.added).toHaveLength(17);
    expect(await EnquiryContact.countDocuments({ isActive: true, createdBy: w.websiteAdmin._id })).toBe(17);

    const again = await importEnquiryContacts({ payload: shipped, dryRun: false });
    expect(again).toMatchObject({ added: [], kept: expect.arrayContaining(['UG B.Sc. CS']) });
    expect(await EnquiryContact.countDocuments()).toBe(17);
  });

  test('a bad row stops the whole import before anything is written', async () => {
    const { importEnquiryContacts } = await import('../scripts/import-enquiry-contacts.js');
    const payload = { contacts: [shipped.contacts[0], { ...shipped.contacts[1], contacts: ['123'] }] };
    await expect(importEnquiryContacts({ payload, dryRun: false })).rejects.toThrow(/contacts\[1\]/);
    expect(await EnquiryContact.countDocuments()).toBe(0);
  });
});
