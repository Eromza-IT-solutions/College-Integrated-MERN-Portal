// Several accounts signed in at the same time: each browser tab carries its own session id in a
// header, so a second login (Admission Admin) no longer replaces the first (Website Admin).
import request from 'supertest';
import express from 'express';
import session from 'express-session';
import mongoose from 'mongoose';
import { createTestMongo } from './helpers/memoryMongo.js';
import { createSessionMiddleware, tabSessionTransport } from '../src/config/session.js';
import { requestId } from '../src/middleware/requestId.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import authRoutes from '../src/modules/auth/auth.routes.js';
import User from '../src/models/User.js';
import { hashPassword } from '../src/utils/password.js';

const PASSWORD = 'Correct-Horse-Battery-9';
const store = new session.MemoryStore();
store.setMaxListeners(0);

// The same middleware order as the real app, with only the parts this behaviour needs.
function testApp() {
  const a = express();
  a.use(requestId);
  a.use(tabSessionTransport); // must run before the session middleware
  a.use(express.json());
  a.use(createSessionMiddleware({ store }));
  a.use('/api/v1/auth', authRoutes);
  a.use(errorHandler);
  return a;
}

const TAB = { 'X-Session-Mode': 'tab' };
const tabHeaders = (token) => (token ? { ...TAB, 'X-Session-Token': token } : TAB);

let mongod;
let users;

beforeAll(async () => {
  mongod = await createTestMongo();
  await mongoose.connect(mongod.getUri());
  const hash = await hashPassword(PASSWORD);
  users = {
    websiteAdmin: await User.create({ fullName: 'Website Admin', email: 'website-admin@demo.example', passwordHash: hash, status: 'active', role: 'websiteAdmin' }),
    admissionAdmin: await User.create({ fullName: 'Admission Admin', email: 'admission-admin@demo.example', passwordHash: hash, status: 'active', role: 'admissionAdmin' }),
  };
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

async function loginInTab(email) {
  const res = await request(testApp()).post('/api/v1/auth/login').set(TAB).send({ identifier: email, password: PASSWORD });
  expect(res.status).toBe(200);
  expect(res.body.data.sessionToken).toBeTruthy();
  return res.body.data.sessionToken;
}

const whoAmI = (token) => request(testApp()).get('/api/v1/auth/me').set(tabHeaders(token));

describe('one sign-in per browser tab', () => {
  test('two tabs stay signed in as two different users at the same time', async () => {
    const websiteToken = await loginInTab('website-admin@demo.example');
    const admissionToken = await loginInTab('admission-admin@demo.example');
    expect(websiteToken).not.toBe(admissionToken);

    // Interleaved on purpose: the second login must not have replaced the first tab's session.
    expect((await whoAmI(websiteToken)).body.data.user.role).toBe('websiteAdmin');
    expect((await whoAmI(admissionToken)).body.data.user.role).toBe('admissionAdmin');
    expect((await whoAmI(websiteToken)).body.data.user.fullName).toBe('Website Admin');
  });

  test('logging out in one tab leaves the other tab signed in', async () => {
    const first = await loginInTab('website-admin@demo.example');
    const second = await loginInTab('admission-admin@demo.example');

    const out = await request(testApp()).post('/api/v1/auth/logout').set(tabHeaders(first));
    expect(out.status).toBe(200);

    expect((await whoAmI(first)).status).toBe(401);
    expect((await whoAmI(second)).status).toBe(200);
  });

  test('a tab never borrows the shared cookie session', async () => {
    const agent = request.agent(testApp());
    const res = await agent.post('/api/v1/auth/login').send({ identifier: 'website-admin@demo.example', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.sessionToken).toBeUndefined(); // cookie clients get no token
    expect((await agent.get('/api/v1/auth/me')).body.data.user.role).toBe('websiteAdmin');

    // The same cookie is in the jar, but a tab with no token of its own is signed out.
    const cookie = res.headers['set-cookie'].map((line) => line.split(';')[0]).join('; ');
    const newTab = await request(testApp()).get('/api/v1/auth/me').set(TAB).set('Cookie', cookie);
    expect(newTab.status).toBe(401);
    expect(newTab.body.error.code).toBe('UNAUTHENTICATED');
  });

  test('a missing or made-up token is simply signed out', async () => {
    expect((await whoAmI('')).status).toBe(401);
    expect((await whoAmI('not-a-real-session-id-at-all')).status).toBe(401);
    expect((await whoAmI('../../etc/passwd')).status).toBe(401);
  });

  test('signing in again in the same tab replaces that tab session only', async () => {
    const first = await loginInTab('website-admin@demo.example');
    const other = await loginInTab('admission-admin@demo.example');

    const relogin = await request(testApp())
      .post('/api/v1/auth/login')
      .set(tabHeaders(first))
      .send({ identifier: 'admission-admin@demo.example', password: PASSWORD });
    expect(relogin.status).toBe(200);
    const replacement = relogin.body.data.sessionToken;
    expect(replacement).not.toBe(first);

    expect((await whoAmI(first)).status).toBe(401); // session fixation is impossible too
    expect((await whoAmI(replacement)).body.data.user.role).toBe('admissionAdmin');
    expect((await whoAmI(other)).status).toBe(200); // the other tab is untouched
    expect(users.admissionAdmin.email).toBe('admission-admin@demo.example');
  });
});
