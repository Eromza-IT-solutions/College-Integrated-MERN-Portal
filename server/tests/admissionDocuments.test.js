// Conditional admission documents, shared (GridFS) document storage, the full application record and the subject
// rule, on a real in-memory MongoDB through the real /api/v1 router.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../src/models/User.js';
import Application from '../src/models/Application.js';
import AdmissionDocument from '../src/models/AdmissionDocument.js';
import Subject from '../src/models/Subject.js';
import Program from '../src/models/Program.js';
import apiRoutes from '../src/routes/index.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { documentChecklist, requiredDocuments } from '../src/utils/documentRules.js';
import { readStoredFile, saveUploadedFile, deleteStoredFile } from '../src/utils/fileStore.js';
import { jpegBuffer } from './helpers/testImages.js';
import { prepareDatabase, buildWorld } from './helpers/academicsWorld.js';

jest.setTimeout(60000);

let mongod;
let w;
let office;
let applicant;
let other;

function appAs(user) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (user) req.user = { id: String(user._id), role: user.role, departmentId: user.departmentId || null, mustChangePassword: false };
    next();
  });
  app.use('/api/v1', apiRoutes);
  app.use(errorHandler);
  return app;
}
const as = (user) => request(appAs(user));
const makeUser = (role, key) => User.create({ fullName: `${key} Name`, email: `${key}@docs.test`, passwordHash: 'x'.repeat(60), role, status: 'active' });

const ADDRESS = { line1: 'A', line2: 'B', country: 'India', pincode: '411001', state: 'Maharashtra', district: 'Pune', taluka: 'Pune City', location: 'Urban' };
function completeForm(over = {}) {
  return {
    admissionType: 'Provisional', divisionType: 'P.N.G.', feesCategory: 'PAYING', aadhaarNumber: '123412345678',
    abcId: '444455556666',
    student: {
      surname: 'Shaikh', firstName: 'Ayesha', middleName: 'R', nameCombination: 'Surname First Middle', fullName: 'Shaikh Ayesha R',
      gender: 'Female', address: ADDRESS, mobile: '9876543210', email: 'ayesha@docs.test', birthDate: '2007-01-02', birthPlace: 'Pune',
      birthPlaceCountry: 'India', nationality: 'Indian', motherTongue: 'Urdu', maritalStatus: 'Single', bloodGroup: 'O+',
      religion: 'ISLAM', caste: 'Not Applicable', casteCategory: 'OPEN',
    },
    parent: { fatherFullName: 'F', motherFirstName: 'M', address: ADDRESS, fatherMobile: '9876543211', isAlumni: false },
    lastExam: {
      lastClass: 'XII', instituteName: 'I', boardName: 'B', eligibility: 'Same Institute/College', stateOfResidence: 'Maharashtra',
      qualifiedExam: 'HSC', passingMonth: 'Mar', passingYear: '2026', obtainedMarks: 450, outOfMarks: 600, percentage: 75,
      result: 'Distinction', attempt: '1st', seatNo: 'S1', hasGap: false,
    },
    subjects: { mainGroup: 'Computer Science', majorGroup: 'Mathematics', minorGroup: 'Physics' },
    ...over,
  };
}

async function newDraft(user, over = {}, { choose = true } = {}) {
  const res = await as(user).post('/api/v1/admissions/applications').send({
    academicYearId: String(w.year._id), programId: String(w.progA._id), yearOfStudy: 1, ...completeForm(over),
  });
  expect(res.status).toBe(201);
  // Like the form: the subjects are saved with the draft (the class's compulsory majors are always included).
  if (choose) expect((await as(user).put(`/api/v1/admissions/applications/${res.body.data._id}/subjects`).send({})).status).toBe(200);
  return res.body.data._id;
}

const upload = (user, appId, type, image = jpegBuffer(600, 800), proofType) => {
  let req = as(user).post(`/api/v1/admissions/applications/${appId}/documents`).field('type', type);
  if (proofType) req = req.field('proofType', proofType);
  return req.attach('file', image, { filename: `${type}.jpg`, contentType: 'image/jpeg' });
};
const imageFor = (type) => (type === 'photo' ? jpegBuffer(80, 100) : type === 'signature' ? jpegBuffer(80, 50) : jpegBuffer(600, 800));

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { dbName: 'admission_documents' });
  await prepareDatabase();
  await Promise.all([Application.init(), AdmissionDocument.init()]);
  w = await buildWorld();
  office = await makeUser('admissionAdmin', 'office');
  applicant = await makeUser('applicant', 'applicant');
  other = await makeUser('applicant', 'other');
  // Shared storage for the whole file: every upload goes to GridFS in the test database.
  process.env.DOCUMENT_STORAGE = 'gridfs';
}, 180000);

afterAll(async () => {
  process.env.DOCUMENT_STORAGE = 'local';
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

describe('one set of document rules', () => {
  const types = (details) => documentChecklist(details).filter((d) => d.required).map((d) => d.type);

  test('OPEN / PAYING / no gap: only the seven documents everyone needs are required', () => {
    expect(types({ casteCategory: 'OPEN', feesCategory: 'PAYING', hasGap: false }).sort()).toEqual(['aadhaar', 'addressProof', 'marksheet10', 'marksheet12', 'originalLc', 'photo', 'signature']);
    const optional = documentChecklist({ casteCategory: 'OPEN', feesCategory: 'PAYING' }).filter((d) => !d.required).map((d) => d.type);
    expect(optional).toEqual(['eligibilityForm']); // anti-ragging and undertaking forms go in with the hard copy, on paper
    expect(optional).not.toContain('addressProof'); // the local address proof is required from everyone
    expect(optional).not.toContain('signature'); // the scanned signature is required from everyone
    expect(optional).not.toContain('casteCertificate');
  });

  test('reserved categories, EWS, gap, other state and foreign students get their own documents', () => {
    expect(types({ casteCategory: 'OBC', feesCategory: 'PAYING' })).toEqual(expect.arrayContaining(['scholarshipForm', 'casteCertificate', 'casteValidityCertificate', 'incomeCertificate', 'bankPassbook', 'domicileCertificate']));
    const ews = types({ casteCategory: 'EWS', feesCategory: 'PAYING' });
    expect(ews).toEqual(expect.arrayContaining(['concessionForm', 'incomeCertificate', 'bankPassbook', 'domicileCertificate']));
    expect(ews).not.toContain('casteCertificate');
    expect(types({ casteCategory: 'OPEN', feesCategory: 'PAYING', hasGap: true })).toContain('gapCertificate');
    expect(types({ casteCategory: 'OPEN', feesCategory: 'OTHER STATE' })).toContain('migrationCertificate');
    for (const feesCategory of ['N.R.I.', 'SAARC', 'FOREIGNER']) {
      const foreign = types({ casteCategory: 'OPEN', feesCategory });
      expect(foreign).toEqual(expect.arrayContaining(['universityAdmissionLetter', 'passportVisa', 'residentialProof', 'policeRegistration', 'cForm']));
      expect(foreign).not.toContain('aadhaar');
    }
  });

  test('the checklist marks exactly the documents requiredDocuments() requires, with labels and image sizes', () => {
    const details = { casteCategory: 'SC', feesCategory: 'OTHER STATE', hasGap: true };
    expect(types(details).sort()).toEqual(requiredDocuments(details).map((d) => d.type).sort());
    const photo = documentChecklist(details).find((d) => d.type === 'photo');
    expect(photo).toMatchObject({ label: 'Passport Size Photo', image: { width: 80, height: 100 } });
  });

  test('the form asks the server for the list while it is being filled in', async () => {
    const obc = await as(applicant).get('/api/v1/admissions/document-rules?casteCategory=OBC&feesCategory=PAYING&hasGap=false');
    expect(obc.status).toBe(200);
    expect(obc.body.data.documents.filter((d) => d.required).map((d) => d.type)).toContain('casteCertificate');
    const open = await as(applicant).get('/api/v1/admissions/document-rules?casteCategory=OPEN&feesCategory=PAYING');
    expect(open.body.data.documents.find((d) => d.type === 'casteCertificate')).toBeUndefined();
    expect((await as(applicant).get('/api/v1/admissions/document-rules?bad=1')).status).toBe(400);
  });
});

describe('uploading, submitting and verifying the right documents', () => {
  let appId;

  test('an OBC applicant cannot submit until every required document is uploaded; optional ones never block', async () => {
    appId = await newDraft(applicant, { student: { ...completeForm().student, casteCategory: 'OBC' } });
    const required = documentChecklist({ casteCategory: 'OBC', feesCategory: 'PAYING' }).filter((d) => d.required).map((d) => d.type);

    const early = await as(applicant).post(`/api/v1/admissions/applications/${appId}/submit`);
    expect(early.status).toBe(400);
    expect(early.body.error.errors.map((e) => e.field).sort()).toEqual(required.map((t) => `documents.${t}`).sort());

    for (const type of required) {
      const res = await upload(applicant, appId, type, imageFor(type), type === 'addressProof' ? 'Ration Card' : undefined);
      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('pending');
    }
    // Every required document is uploaded; the optional forms do not block the submit.
    const submitted = await as(applicant).post(`/api/v1/admissions/applications/${appId}/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.status).toBe('submitted');
  });

  test('the files are in the shared storage and come back after a reload', async () => {
    const list = await as(applicant).get(`/api/v1/admissions/applications/${appId}/documents`);
    const photo = list.body.data.checklist.find((d) => d.type === 'photo');
    expect(photo).toMatchObject({ required: true, uploaded: true, state: 'pending', fileName: 'photo.jpg' });
    const files = await mongoose.connection.db.collection('admissionFiles.files').countDocuments();
    expect(files).toBeGreaterThanOrEqual(10);
    const download = await as(applicant).get(`/api/v1/admissions/documents/${photo.documentId}/download`);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toBe('image/jpeg');
  });

  test('the office sees required, optional and missing documents correctly', async () => {
    const res = await as(office).get(`/api/v1/admissions/applications/${appId}/documents`);
    expect(res.status).toBe(200);
    const { checklist, missing } = res.body.data;
    expect(missing).toEqual([]);
    expect(checklist.find((d) => d.type === 'signature')).toMatchObject({ required: true, uploaded: true, state: 'pending' });
    const addressProof = checklist.find((d) => d.type === 'addressProof');
    expect(addressProof).toMatchObject({ required: true, uploaded: true, state: 'pending', proofType: 'Ration Card' });
    // Not required for an OBC / PAYING applicant without a gap: not listed at all, so never "missing".
    expect(checklist.find((d) => d.type === 'gapCertificate')).toBeUndefined();
    expect(checklist.find((d) => d.type === 'concessionForm')).toBeUndefined();
    expect(checklist.filter((d) => d.state === 'missing')).toEqual([]);
  });

  test('rejected documents block approval, carry the reason and reviewer, and a replacement goes back to pending', async () => {
    const list = (await as(office).get(`/api/v1/admissions/applications/${appId}/documents`)).body.data.checklist;
    const lc = list.find((d) => d.type === 'originalLc');

    expect((await as(office).post(`/api/v1/admissions/documents/${lc.documentId}/verify`).send({ approve: false })).status).toBe(400);
    expect((await as(office).post(`/api/v1/admissions/documents/${lc.documentId}/verify`).send({ approve: false, note: 'Blurred scan' })).status).toBe(200);
    for (const doc of list.filter((d) => d.uploaded && d.type !== 'originalLc')) {
      expect((await as(office).post(`/api/v1/admissions/documents/${doc.documentId}/verify`).send({ approve: true })).status).toBe(200);
    }
    const blocked = await as(office).post(`/api/v1/admissions/applications/${appId}/documents/approve`);
    expect(blocked.status).toBe(409);

    const applicantView = (await as(applicant).get(`/api/v1/admissions/applications/${appId}/documents`)).body.data.checklist;
    const rejected = applicantView.find((d) => d.type === 'originalLc');
    expect(rejected).toMatchObject({ state: 'rejected', reviewNote: 'Blurred scan', reviewedBy: { name: 'office Name' } });

    const replaced = await upload(applicant, appId, 'originalLc');
    expect(replaced.status).toBe(201);
    expect(replaced.body.data.status).toBe('pending');
    expect((await as(office).post(`/api/v1/admissions/applications/${appId}/documents/approve`)).status).toBe(409);

    const again = (await as(office).get(`/api/v1/admissions/applications/${appId}/documents`)).body.data.checklist.find((d) => d.type === 'originalLc');
    expect((await as(office).post(`/api/v1/admissions/documents/${again.documentId}/verify`).send({ approve: true })).status).toBe(200);
    // Every required document verified, including the local address proof; the optional forms do not block.
    const approved = await as(office).post(`/api/v1/admissions/applications/${appId}/documents/approve`);
    expect(approved.status).toBe(200);
    expect(approved.body.data.documentsApprovedAt).toBeTruthy();
  });

  test('another applicant, a teacher and a student cannot see or review these documents', async () => {
    const doc = (await as(office).get(`/api/v1/admissions/applications/${appId}/documents`)).body.data.checklist.find((d) => d.type === 'photo');
    expect((await as(other).get(`/api/v1/admissions/documents/${doc.documentId}/download`)).status).toBe(404);
    expect((await as(other).get(`/api/v1/admissions/applications/${appId}`)).status).toBe(404);
    expect((await as(w.teacher1).post(`/api/v1/admissions/documents/${doc.documentId}/verify`).send({ approve: true })).status).toBe(403);
    // A student may open only their own application and documents; another person's do not exist for them.
    expect((await as(w.stu1User).get(`/api/v1/admissions/documents/${doc.documentId}/download`)).status).toBe(404);
    expect((await as(w.stu1User).get(`/api/v1/admissions/applications/${appId}`)).status).toBe(404);
    expect((await as(w.stu1User).get('/api/v1/admissions/applications')).body.data).toEqual([]);
    expect((await as(w.stu1User).post(`/api/v1/admissions/documents/${doc.documentId}/verify`).send({ approve: true })).status).toBe(403);
    expect((await as(applicant).post(`/api/v1/admissions/documents/${doc.documentId}/verify`).send({ approve: true })).status).toBe(403);
  });

  test('a document whose file is gone answers 404, not a server error', async () => {
    const id = new mongoose.Types.ObjectId();
    await AdmissionDocument.collection.insertOne({
      _id: id, applicationId: new mongoose.Types.ObjectId(appId), type: 'gapCertificate', fileName: 'gone.jpg', mimeType: 'image/jpeg', sizeBytes: 10,
      storageKey: `admissions/${appId}/gapCertificate-1-deadbeef.jpg`, status: 'pending', createdAt: new Date(), updatedAt: new Date(),
    });
    const res = await as(office).get(`/api/v1/admissions/documents/${id}/download`);
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Document file not found');
  });
});

describe('the full application record and the chosen subjects', () => {
  test('subjects can only be approved after real subjects are chosen, and every name is readable', async () => {
    const appId = await newDraft(other, { student: { ...completeForm().student, email: 'other@docs.test' } }, { choose: false });
    for (const type of ['photo', 'marksheet10', 'marksheet12', 'originalLc', 'aadhaar', 'signature', 'addressProof']) {
      expect((await upload(other, appId, type, imageFor(type), type === 'addressProof' ? 'Ration Card' : undefined)).status).toBe(201);
    }
    // Both majors of the class are compulsory: the form cannot be submitted without them.
    const noSubjects = await as(other).post(`/api/v1/admissions/applications/${appId}/submit`);
    expect(noSubjects.status).toBe(400);
    expect(noSubjects.body.error.errors.map((e) => e.message)).toEqual(['CS101 Programming is compulsory', 'CS102 Mathematics is compulsory']);
    // A request that leaves one out still gets it: compulsory subjects cannot be removed.
    const onlyOne = await as(other).put(`/api/v1/admissions/applications/${appId}/subjects`).send({ major: [String(w.subject1._id)] });
    expect(onlyOne.status).toBe(200);
    expect(onlyOne.body.data.subjects.nep.major.map(String).sort()).toEqual([String(w.subject1._id), String(w.subject2._id)].sort());
    expect(onlyOne.body.data.subjects.mainGroup).toBe('Computer Science'); // the department of the class (no faculty recorded)
    expect((await as(other).post(`/api/v1/admissions/applications/${appId}/submit`)).status).toBe(200);

    // An older application submitted before the subjects were checked: the office still cannot approve no subjects.
    await Application.updateOne({ _id: appId }, { $set: { 'subjects.nep.major': [] } });
    const noPicks = await as(office).post(`/api/v1/admissions/applications/${appId}/subjects/approve`);
    expect(noPicks.status).toBe(409);

    const back = await as(office).post(`/api/v1/admissions/applications/${appId}/return`).send({ note: 'Choose your subjects' });
    expect(back.status).toBe(200);
    const picks = await as(other).put(`/api/v1/admissions/applications/${appId}/subjects`).send({ major: [String(w.subject1._id), String(w.subject2._id)] });
    expect(picks.status).toBe(200);
    expect((await as(other).post(`/api/v1/admissions/applications/${appId}/submit`)).status).toBe(200);
    expect((await as(office).post(`/api/v1/admissions/applications/${appId}/subjects/approve`)).status).toBe(200);

    const full = await as(office).get(`/api/v1/admissions/applications/${appId}`);
    expect(full.status).toBe(200);
    expect(full.body.data.program).toMatchObject({ name: 'F.Y.B.Sc. CS', code: 'FYCS' });
    expect(full.body.data.academicYear.label).toBe(w.year.label);
    expect(full.body.data.subjectChoices.major.map((s) => s.code).sort()).toEqual(['CS101', 'CS102']);
    expect(full.body.data.aadhaarMasked).toBe('XXXX XXXX 5678');
    expect(full.body.data.aadhaarNumber).toBeUndefined();
    expect(full.body.data.student.fullName).toBe('Shaikh Ayesha R');

    const pdf = await as(office).get(`/api/v1/admissions/applications/${appId}/pdf`).buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(pdf.status).toBe(200);
    const text = pdf.body.toString('latin1');
    expect(text).toContain('F.Y.B.Sc. CS');
    expect(text).toContain('CS101 - Programming');
    expect(text).not.toContain(String(w.progA._id));
    expect(text).not.toContain('SAMPLE');
  });
});

describe('complete workflow with the 2026-12 rules (real routes and database)', () => {
  const PASSPORT = {
    notApplicable: false, passportType: 'P', country: 'Other', countryCode: 'AF', number: 'P1234567', placeOfIssue: 'Kabul',
    issueDate: '2024-01-01', expiryDate: '2034-01-01', visaNo: 'V77', visaNature: 'Student', visaIssuedAt: 'Kabul', visaEntries: 'Multiple',
    visaIssueDate: '2026-05-01', visaExpiryDate: '2029-05-01', universityLetterNo: 'UL1', universityLetterDate: '2026-04-01',
    universityIdNo: 'UID1', residencePermitNo: 'RP1', residencePermitFrom: '2026-06-01', residencePermitTill: '2029-05-31', fsisId: 'FSIS1',
  };

  test('a FOREIGNER applicant: draft -> refused without passport, ABC ID or signature -> completed -> submitted -> returned -> updated', async () => {
    const foreigner = await makeUser('applicant', 'foreigner');
    // A draft from step 1 only: no IDs, "not applicable" still ticked, nothing uploaded.
    const appId = await newDraft(foreigner, {
      feesCategory: 'FOREIGNER', abcId: undefined, passport: { notApplicable: true },
      student: { ...completeForm().student, email: 'foreigner@docs.test' },
    });

    const first = await as(foreigner).post(`/api/v1/admissions/applications/${appId}/submit`);
    expect(first.status).toBe(400);
    const fields = first.body.error.errors.map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['abcId', 'passport.notApplicable', 'passport.number', 'passport.visaNo']));

    // The draft is completed: the ABC / APAAR ID and the full passport.
    const saved = await as(foreigner).patch(`/api/v1/admissions/applications/${appId}`).send({ abcId: '210987654321', passport: PASSPORT });
    expect(saved.status).toBe(200);
    expect(saved.body.data.missingForSubmit).toEqual([]);

    // Documents: the foreign set, the required signature (JPEG 80 x 50), an address proof with its type.
    const required = documentChecklist({ casteCategory: 'OPEN', feesCategory: 'FOREIGNER' }).filter((d) => d.required).map((d) => d.type);
    expect(required).toEqual(expect.arrayContaining(['signature', 'passportVisa']));
    for (const type of required.filter((t) => t !== 'signature')) expect((await upload(foreigner, appId, type, imageFor(type), type === 'addressProof' ? 'Light Bill' : undefined)).status).toBe(201);
    const noSignature = await as(foreigner).post(`/api/v1/admissions/applications/${appId}/submit`);
    expect(noSignature.status).toBe(400);
    expect(noSignature.body.error.errors).toEqual([expect.objectContaining({ field: 'documents.signature', message: 'Scanned Signature is required' })]);
    expect((await upload(foreigner, appId, 'signature', jpegBuffer(80, 100))).status).toBe(400); // wrong size
    expect((await upload(foreigner, appId, 'signature', imageFor('signature'))).status).toBe(201);
    const proof = await as(foreigner).post(`/api/v1/admissions/applications/${appId}/documents`)
      .field('type', 'addressProof').field('proofType', 'Ration Card')
      .attach('file', jpegBuffer(600, 800), { filename: 'ration.jpg', contentType: 'image/jpeg' });
    expect(proof.status).toBe(201);

    const submitted = await as(foreigner).post(`/api/v1/admissions/applications/${appId}/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.status).toBe('submitted');

    // Everything saved comes back (Update Form / Review).
    const full = (await as(foreigner).get(`/api/v1/admissions/applications/${appId}`)).body.data;
    expect(full).toMatchObject({ abcId: '210987654321', feesCategory: 'FOREIGNER' });
    expect(full.passport).toMatchObject({ notApplicable: false, number: 'P1234567', fsisId: 'FSIS1' });
    expect(full.subjects.mainGroup).toBe('Computer Science');
    expect(full.subjectChoices.major.map((s) => s.code).sort()).toEqual(['CS101', 'CS102']);
    const checklist = (await as(foreigner).get(`/api/v1/admissions/applications/${appId}/documents`)).body.data.checklist;
    expect(checklist.find((d) => d.type === 'addressProof')).toMatchObject({ uploaded: true, proofType: 'Ration Card' });
    expect(checklist.find((d) => d.type === 'signature')).toMatchObject({ required: true, uploaded: true });

    // Locked while under review; after "return for correction" an update keeps every earlier answer and file.
    expect((await as(foreigner).patch(`/api/v1/admissions/applications/${appId}`).send({ abcId: '999988887777' })).status).toBe(409);
    expect((await as(office).post(`/api/v1/admissions/applications/${appId}/return`).send({ note: 'Fix the ABC ID' })).status).toBe(200);
    const updated = await as(foreigner).patch(`/api/v1/admissions/applications/${appId}`).send({ abcId: '999988887777' });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ abcId: '999988887777', feesCategory: 'FOREIGNER' });
    expect(updated.body.data.passport.number).toBe('P1234567');
    // Removing the signature through the API does not get around the rule.
    const signatureDoc = checklist.find((d) => d.type === 'signature');
    expect((await as(foreigner).delete(`/api/v1/admissions/documents/${signatureDoc.documentId}`)).status).toBe(200);
    const again = await as(foreigner).post(`/api/v1/admissions/applications/${appId}/submit`);
    expect(again.status).toBe(400);
    expect(again.body.error.errors).toEqual([expect.objectContaining({ field: 'documents.signature' })]);
    expect((await upload(foreigner, appId, 'signature', imageFor('signature'))).status).toBe(201);
    expect((await as(foreigner).post(`/api/v1/admissions/applications/${appId}/submit`)).status).toBe(200);
  });

  test('a subject of another class and the Main Group of another class are refused', async () => {
    const mixer = await makeUser('applicant', 'mixer');
    const appId = await newDraft(mixer, { student: { ...completeForm().student, email: 'mixer@docs.test' } });
    const commerce = await Program.create({ name: 'B.Com. Test', code: 'BCTEST', departmentId: w.deptB._id, level: 'Undergraduate', faculty: 'Commerce and Management' });
    const otherSubject = await Subject.create({ code: 'COM101', name: 'Accounts', programId: commerce._id, semester: 1, category: 'minor' });

    const refused = await as(mixer).put(`/api/v1/admissions/applications/${appId}/subjects`).send({ minor: [String(otherSubject._id)] });
    expect(refused.status).toBe(400);
    expect(refused.body.error.errors).toEqual([expect.objectContaining({ field: 'subjects.nep.minor', message: 'COM101 is not offered for this class' })]);

    const wrongGroup = await as(mixer).patch(`/api/v1/admissions/applications/${appId}`).send({ subjects: { mainGroup: 'Commerce and Management' } });
    expect(wrongGroup.status).toBe(400);
    expect(wrongGroup.body.error.errors).toEqual([expect.objectContaining({ field: 'subjects.mainGroup' })]);
    // Nothing changed.
    const row = await Application.findById(appId).lean();
    expect(row.subjects.mainGroup).toBe('Computer Science');
    expect(row.subjects.nep.minor).toEqual([]);
    // The class list shows each class's Main Group: the faculty, or the department when no faculty is recorded.
    const options = (await as(mixer).get('/api/v1/admissions/options')).body.data.programs;
    expect(options.find((p) => p.code === 'BCTEST').mainGroup).toBe('Commerce and Management');
    expect(options.find((p) => p.code === 'FYCS').mainGroup).toBe('Computer Science');
  });
});

describe('shared storage', () => {
  test('a saved file can be read and deleted; an unknown key reads as null', async () => {
    const applicationId = new mongoose.Types.ObjectId();
    const key = await saveUploadedFile({ applicationId, type: 'photo', file: { buffer: Buffer.from('hello'), mimetype: 'image/jpeg' }, extension: '.jpg' });
    expect(key).toMatch(new RegExp(`^admissions/${applicationId}/photo-\\d+-[a-f0-9]{8}\\.jpg$`));
    expect((await readStoredFile(key)).toString()).toBe('hello');
    await deleteStoredFile(key);
    expect(await readStoredFile(key)).toBeNull();
    expect(await readStoredFile('../../etc/passwd')).toBeNull();
  });
});
