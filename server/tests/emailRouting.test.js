// Demo addresses -> console only, never SMTP. Real addresses -> SMTP only, never a link in the console.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import session from 'express-session';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import env from '../src/config/env.js';
import { createSessionMiddleware } from '../src/config/session.js';
import { requestId } from '../src/middleware/requestId.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import authRoutes from '../src/modules/auth/auth.routes.js';
import User from '../src/models/User.js';
import AuthToken from '../src/models/AuthToken.js';
import AuditLog from '../src/models/AuditLog.js';
import { hashPassword } from '../src/utils/password.js';
import { isDemoEmail, emailRouteFor, sendEmail, setEmailTransportForTests } from '../src/services/emailService.js';
import { DEMO_USERS } from '../scripts/seed-demo-data.js';

const PASSWORD = 'Correct-Horse-Battery-9';
const NEW_PASSWORD = 'Brand-New-Secret-77x';
const store = new session.MemoryStore();
store.setMaxListeners(0);

function testApp() {
  const a = express();
  a.use(requestId);
  a.use(express.json());
  a.use(createSessionMiddleware({ store }));
  a.use('/api/v1/auth', authRoutes);
  a.use(errorHandler);
  return a;
}
const post = (path, body) => request(testApp()).post(`/api/v1/auth/${path}`).send(body);

// fake SMTP server
let sent;
let failSend;
let failVerify;
const fakeTransport = {
  sendMail: async (m) => { if (failSend) throw new Error('550 mailbox unavailable'); sent.push(m); },
  verify: async () => { if (failVerify) throw new Error('Invalid login: 535 Authentication failed'); return true; },
};

let logs; // everything written to console.log / warn / error during a test
let spies;
const logged = () => JSON.stringify(logs);
const waitFor = async (cond, ms = 2000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const tokenIn = (text, path) => text.match(new RegExp(`${path}\\?token=([0-9a-f]{64})`))?.[1];

let mongod;
let hash;
let n = 0;
const demoAddress = () => `routing${++n}@demo.example`;
const realAddress = () => `routing${++n}@student-mail.in`;

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri());
  hash = await hashPassword(PASSWORD);
}, 120000);
afterAll(async () => {
  setEmailTransportForTests(null);
  await mongoose.disconnect();
  await mongod.stop();
});
beforeEach(() => {
  sent = []; failSend = false; failVerify = false; logs = [];
  setEmailTransportForTests(fakeTransport);
  spies = ['log', 'warn', 'error'].map((k) => jest.spyOn(console, k).mockImplementation((...a) => { logs.push(a.join(' ')); }));
});
afterEach(() => spies.forEach((s) => s.mockRestore()));

describe('which addresses are demo addresses', () => {
  test('every seeded demo account is a demo address', () => {
    for (const u of DEMO_USERS) expect(isDemoEmail(u.email)).toBe(true);
    expect(isDemoEmail('dummy.aman.shaikh@demo.example')).toBe(true);
    expect(isDemoEmail('super.admin@demo.example')).toBe(true);
  });

  test('reserved, undeliverable domains are demo addresses', () => {
    for (const e of ['a@example.com', 'a@mail.example.org', 'a@foo.test', 'a@x.invalid', 'a@box.localhost', 'a@anything.example']) {
      expect(emailRouteFor(e)).toBe('demo');
    }
  });

  test('the word "demo" alone does NOT make an address a demo address', () => {
    for (const e of ['demo@gmail.com', 'demo.user@college.edu', 'a@demo.com', 'a@notdemo.example.in', 'a@demo.example.in']) {
      expect(emailRouteFor(e)).toBe('real');
    }
  });

  test('DEMO_EMAIL_ADDRESSES and DEMO_EMAIL_DOMAINS add demo accounts', () => {
    const saved = { ...env.demoEmail };
    env.demoEmail.addresses = ['tester@gmail.com'];
    env.demoEmail.domains = ['demo.example', 'qa.college.in'];
    try {
      expect(isDemoEmail('Tester@Gmail.com')).toBe(true);
      expect(isDemoEmail('a@qa.college.in')).toBe(true);
      expect(isDemoEmail('a@x.qa.college.in')).toBe(true);
      expect(isDemoEmail('other@gmail.com')).toBe(false);
    } finally { Object.assign(env.demoEmail, saved); }
  });
});

describe('demo account: links in the console, never SMTP', () => {
  test('registration + verification link is printed and works; nothing goes to SMTP', async () => {
    const address = demoAddress();
    const res = await post('register', { fullName: 'Demo Person', email: address, password: PASSWORD });
    expect(res.status).toBe(201);
    expect(sent).toHaveLength(0);
    const token = tokenIn(logged(), '/verify-email');
    expect(token).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain(token); // never in the response
    expect((await post('verify-email', { token })).status).toBe(200);
    expect((await post('verify-email', { token })).status).toBe(400); // single use
  });

  test('resend-verification prints a new link, no SMTP', async () => {
    const address = demoAddress();
    await post('register', { fullName: 'Demo Person', email: address, password: PASSWORD });
    logs.length = 0;
    expect((await post('resend-verification', { email: address })).status).toBe(200);
    await waitFor(() => tokenIn(logged(), '/verify-email'));
    expect(sent).toHaveLength(0);
  });

  test('forgot-password link is printed and resets the password; no SMTP', async () => {
    const user = await User.create({ fullName: 'Demo Student', email: demoAddress(), passwordHash: hash, role: 'student', status: 'active' });
    expect((await post('forgot-password', { email: user.email })).status).toBe(200);
    await waitFor(() => tokenIn(logged(), '/reset-password'));
    const token = tokenIn(logged(), '/reset-password');
    expect((await post('reset-password', { token, password: NEW_PASSWORD })).status).toBe(200);
    expect((await post('reset-password', { token, password: NEW_PASSWORD })).status).toBe(400); // single use
    await new Promise((r) => setTimeout(r, 50));
    expect(sent).toHaveLength(0); // also the "password changed" notice stayed in the console
  });

  test('demo addresses still work when SMTP is not configured at all', async () => {
    setEmailTransportForTests(null);
    const res = await post('register', { fullName: 'Demo Person', email: demoAddress(), password: PASSWORD });
    expect(res.status).toBe(201);
    expect(tokenIn(logged(), '/verify-email')).toBeTruthy();
  });

  test('in production a demo link is neither sent nor printed', async () => {
    const saved = env.nodeEnv;
    env.nodeEnv = 'production';
    try {
      const r = await sendEmail({ to: 'student@demo.example', subject: 'x', text: 'token=' + 'a'.repeat(64) });
      expect(r).toMatchObject({ sent: false, reason: 'demo' });
      expect(sent).toHaveLength(0);
      expect(logged()).not.toContain('token=');
    } finally { env.nodeEnv = saved; }
  });
});

describe('real account: SMTP only, never a link in the console', () => {
  test('registration sends the verification email through SMTP; nothing printed', async () => {
    const address = realAddress();
    const res = await post('register', { fullName: 'Real Person', email: address, password: PASSWORD });
    expect(res.status).toBe(201);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(address);
    const token = tokenIn(sent[0].text, '/verify-email');
    expect(token).toBeTruthy();
    expect(logged()).not.toContain('token=');
    expect((await post('verify-email', { token })).status).toBe(200);
  });

  test('forgot-password sends the reset email through SMTP; nothing printed', async () => {
    const user = await User.create({ fullName: 'Real Student', email: realAddress(), passwordHash: hash, role: 'student', status: 'active' });
    expect((await post('forgot-password', { email: user.email })).status).toBe(200);
    await waitFor(() => sent.length === 1);
    expect(sent[0].to).toBe(user.email);
    expect(tokenIn(sent[0].text, '/reset-password')).toBeTruthy();
    expect(logged()).not.toContain('token=');
  });
});

describe('real account: SMTP failures are reported, never hidden', () => {
  test('SMTP not configured: registration answers 503, creates no account, logs no link', async () => {
    setEmailTransportForTests(null);
    const address = realAddress();
    const res = await post('register', { fullName: 'Real Person', email: address, password: PASSWORD });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('EMAIL_UNAVAILABLE');
    expect(await User.countDocuments({ email: address })).toBe(0);
    expect(logged()).not.toContain('token=');
    const audit = await AuditLog.findOne({ action: 'applicantRegistered', 'details.reason': 'emailUnavailable' }).lean();
    expect(audit).toBeTruthy();
    expect(JSON.stringify(audit)).not.toContain(address);
  });

  test('SMTP login/connection fails: forgot-password and resend answer 503', async () => {
    failVerify = true;
    const user = await User.create({ fullName: 'Real Student', email: realAddress(), passwordHash: hash, role: 'student', status: 'active' });
    const f = await post('forgot-password', { email: user.email });
    expect(f.status).toBe(503);
    expect(f.body.error.code).toBe('EMAIL_UNAVAILABLE');
    expect(await AuthToken.countDocuments({ userId: user._id })).toBe(0);
    expect((await post('resend-verification', { email: realAddress() })).status).toBe(503);
    expect(sent).toHaveLength(0);
    expect(logged()).toMatch(/SMTP connection check failed/);
    expect(logged()).not.toContain(env.smtp.pass || 'no-password-configured-in-tests');
  });

  test('sending the verification email fails: 503 and the half-made account is removed, so retry works', async () => {
    failSend = true;
    const address = realAddress();
    const res = await post('register', { fullName: 'Real Person', email: address, password: PASSWORD });
    expect(res.status).toBe(503);
    expect(await User.countDocuments({ email: address })).toBe(0);
    expect(logged()).toMatch(/Email NOT sent \(SMTP error\)/);
    expect(logged()).not.toContain('token=');

    setEmailTransportForTests(fakeTransport); // SMTP recovered
    failSend = false;
    expect((await post('register', { fullName: 'Real Person', email: address, password: PASSWORD })).status).toBe(201);
  });

  test('demo addresses are never affected by a broken SMTP server', async () => {
    failVerify = true; failSend = true;
    expect((await post('register', { fullName: 'Demo Person', email: demoAddress(), password: PASSWORD })).status).toBe(201);
    expect(sent).toHaveLength(0);
  });
});
