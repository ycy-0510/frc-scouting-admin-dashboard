// Drives the real API routes against the Firebase emulators.
// Run with: npm run test:emulator
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const PORT = 3210;
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'emulator-only';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
let server, auth, db;
const sessions = {};

async function idToken(email) {
  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
    }
  );
  return (await response.json()).idToken;
}

async function call(method, path, { as, body } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(as && { Cookie: sessions[as] }) },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

async function login(name) {
  const response = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: await idToken(`${name}@example.com`) }),
  });
  assert.equal(response.status, 200, name);
  sessions[name] = response.headers.get('set-cookie').split(';')[0];
}

async function newUser(email, options = {}) {
  await auth.createUser({ uid: email.split('@')[0], email, password: PASSWORD, emailVerified: true, ...options });
}
const invite = (as, team, body) => call('POST', `/api/teams/${team}/invitations`, { as, body });
const accept = async (token, email) =>
  call('POST', '/api/invitations/accept', { body: { token, idToken: await idToken(email) } });

before(async () => {
  // The seed script refuses anything but local emulators, so run it first.
  execFileSync('npm', ['run', 'seed:emulator'], { stdio: 'inherit' });
  const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT });
  auth = getAuth(app);
  db = getFirestore(app);

  server = spawn('node', ['node_modules/next/dist/bin/next', 'dev', '-p', String(PORT)], {
    env: {
      ...process.env,
      DEBUG: '1',
      FRC_SEASON: '2027',
      TBA_API_KEY: 'mock',
      NEXT_PUBLIC_FIREBASE_API_KEY: 'fake',
      NODE_OPTIONS: `--import ${new URL('./mock-tba.mjs', import.meta.url)}`,
    },
    stdio: ['ignore', process.env.SHOW_SERVER ? 'inherit' : 'ignore', 'inherit'],
  });
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/api/auth/me`).then(r => r.ok, () => false)) break;
    if (i > 120) throw new Error('Next.js did not start');
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  await Promise.all(['master', 'inviter', 'admin', 'other'].map(login));
});

after(() => server?.kill());

test('TBA lookup is for master only and reports each failure', async () => {
  assert.equal((await call('GET', '/api/tba/teams/9001')).status, 401);
  assert.equal((await call('GET', '/api/tba/teams/9001', { as: 'inviter' })).status, 403);
  assert.equal((await call('GET', '/api/tba/teams/abc', { as: 'master' })).status, 400);
  assert.equal((await call('GET', '/api/tba/teams/9008', { as: 'master' })).status, 404);
  assert.equal((await call('GET', '/api/tba/teams/9009', { as: 'master' })).status, 502);

  const { data } = await call('GET', '/api/tba/teams/9001', { as: 'master' });
  assert.deepEqual(data.team, { number: 9001, name: 'Mock Team', location: 'Taipei, Chinese Taipei' });
  assert.deepEqual(data.events.map(e => e.code), ['2027aaa', '2027bbb']);

  const rookie = await call('GET', '/api/tba/teams/9002', { as: 'master' });
  assert.deepEqual([rookie.data.events, rookie.data.eventsAvailable], [[], true]);
  const partial = await call('GET', '/api/tba/teams/9003', { as: 'master' });
  assert.deepEqual([partial.status, partial.data.eventsAvailable], [200, false]);
});

test('creating a team stores confirmed events within the quota', async () => {
  const events = [{ name: 'First Regional No. 1', code: '2027aaa' }, { name: 'Second Regional', code: '2027bbb' }];
  const body = { number: '9001', name: 'Mock Team', eventQuota: 1, events };
  assert.equal((await call('POST', '/api/teams', { as: 'inviter', body })).status, 403);
  assert.equal((await call('POST', '/api/teams', { as: 'master', body })).status, 400);
  assert.equal((await db.doc('teams/9001').get()).exists, false);

  const created = await call('POST', '/api/teams', { as: 'master', body: { ...body, eventQuota: 2 } });
  assert.equal(created.status, 200);
  assert.match(created.data.team.serial, /^[A-Z]{4}9001$/);
  assert.deepEqual((await db.doc('matches/9001').get()).data(), {
    '2027_First_Regional_No_1': '2027aaa',
    '2027_Second_Regional': '2027bbb',
  });
  assert.equal((await call('POST', '/api/teams', { as: 'master', body })).status, 409);

  const manual = await call('POST', '/api/teams', { as: 'master', body: { number: '9009', name: 'By Hand' } });
  assert.equal(manual.status, 200);
});

test('event routes use the season and keep the quota', async () => {
  const add = (as, team, eventName) => call('POST', `/api/matches/${team}`, { as, body: { eventName } });
  assert.equal((await add('other', '9993', '2027_More')).status, 400);
  assert.equal((await add('inviter', '9992', '2026_Old')).status, 400);
  assert.equal((await add('inviter', '9993', '2027_X')).status, 403);
  assert.equal((await add('inviter', '9992', '2027_X')).status, 200);
  const { data } = await call('GET', '/api/matches/9992', { as: 'inviter' });
  assert.equal(data.season, 2027);
  assert.equal(data.events.length, 2);
});

test('only master can regenerate a serial', async () => {
  const old = (await db.doc('teams/9992').get()).data().serial;
  assert.equal((await call('POST', '/api/teams/9992/serial', { as: 'inviter' })).status, 403);
  const { data } = await call('POST', '/api/teams/9992/serial', { as: 'master' });
  assert.match(data.serial, /^[A-Z]{4}9992$/);
  assert.notEqual(data.serial, old);
  assert.equal((await db.doc('teams/9992').get()).data().serial, data.serial);
  assert.equal((await call('POST', '/api/teams/1/serial', { as: 'master' })).status, 404);
});

test('invitations need the right to invite and stay within the team', async () => {
  const body = { email: 'x@example.com' };
  assert.equal((await call('POST', '/api/teams/9992/invitations', { body })).status, 401);
  assert.equal((await invite('admin', '9992', body)).status, 403);
  assert.equal((await invite('other', '9992', body)).status, 403);
  assert.equal((await call('GET', '/api/teams/9992/invitations', { as: 'other' })).status, 403);
  assert.equal((await call('GET', '/api/teams/9992/invitations', { as: 'admin' })).status, 403);
  assert.equal((await invite('inviter', '9992', { email: 'nope' })).status, 400);
  assert.equal((await invite('master', '1', body)).status, 404);
  assert.equal((await invite('master', '9993', body)).status, 200);
});

test('an invitation is hashed, bound to the verified email and single use', async () => {
  await newUser('guest@example.com', { emailVerified: false });
  await newUser('stranger@example.com');
  const { data } = await invite('inviter', '9992', { email: ' Guest@Example.com ', canInvite: true });

  const id = createHash('sha256').update(data.token).digest('hex');
  const stored = await db.doc(`adminInvitations/${id}`).get();
  assert.equal(stored.data().email, 'guest@example.com');
  assert.equal(JSON.stringify(stored.data()).includes(data.token), false);
  const list = await call('GET', '/api/teams/9992/invitations', { as: 'inviter' });
  assert.equal(JSON.stringify(list.data).includes(data.token), false);

  assert.equal((await accept('wrong', 'guest@example.com')).status, 404);
  assert.equal((await accept(data.token, 'stranger@example.com')).status, 403);
  assert.equal((await accept(data.token, 'guest@example.com')).status, 403);
  await auth.updateUser('guest', { emailVerified: true });

  const results = await Promise.all([1, 2, 3].map(() => accept(data.token, 'guest@example.com')));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 410, 410]);
  assert.deepEqual((await auth.getUser('guest')).customClaims, { role: 'admin', team: '9992', canInvite: true });
  assert.equal((await auth.getUser('stranger')).customClaims, undefined);

  // The new admin can sign in and invite in turn.
  await login('guest');
  assert.equal((await invite('guest', '9992', { email: 'y@example.com' })).status, 200);
});

test('revoked and expired invitations do not work', async () => {
  await newUser('late@example.com');
  const revoked = (await invite('inviter', '9992', { email: 'late@example.com' })).data.token;
  const id = createHash('sha256').update(revoked).digest('hex');
  assert.equal((await call('DELETE', `/api/teams/9993/invitations/${id}`, { as: 'other' })).status, 404);
  assert.equal((await call('DELETE', `/api/teams/9992/invitations/${id}`, { as: 'admin' })).status, 403);
  assert.equal((await call('DELETE', `/api/teams/9992/invitations/${id}`, { as: 'inviter' })).status, 200);
  assert.equal((await accept(revoked, 'late@example.com')).status, 410);

  const expired = (await invite('inviter', '9992', { email: 'late@example.com' })).data.token;
  await db
    .doc(`adminInvitations/${createHash('sha256').update(expired).digest('hex')}`)
    .update({ expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await accept(expired, 'late@example.com')).status, 410);

  // An account of another team cannot be pulled over.
  const foreign = (await invite('inviter', '9992', { email: 'other@example.com' })).data.token;
  assert.equal((await accept(foreign, 'other@example.com')).status, 409);
  assert.equal((await auth.getUser('late')).customClaims, undefined);
});

test('member changes cannot escalate, and losing rights applies to open sessions', async () => {
  const patch = (as, team, uid, body) => call('PATCH', `/api/teams/${team}/members/${uid}`, { as, body });
  assert.equal((await patch('admin', '9992', 'test-member', { role: 'master' })).status, 400);
  assert.equal((await patch('admin', '9992', 'test-member', { canInvite: true })).status, 403);
  assert.equal((await patch('admin', '9992', 'test-admin', { canInvite: true })).status, 400);
  assert.equal((await patch('other', '9992', 'test-member', { role: 'admin' })).status, 403);
  assert.equal((await patch('master', '9992', 'test-admin', { canInvite: true })).status, 200);
  assert.equal((await invite('admin', '9992', { email: 'z@example.com' })).status, 200);

  await newUser('orphan@example.com');
  const { token } = (await invite('inviter', '9992', { email: 'orphan@example.com' })).data;
  assert.equal((await patch('master', '9992', 'test-inviter', { role: 'member' })).status, 200);
  assert.equal((await invite('inviter', '9992', { email: 'z@example.com' })).status, 403);
  assert.equal((await accept(token, 'orphan@example.com')).status, 403);
  assert.equal((await call('DELETE', '/api/teams/9992/members/test-member', { as: 'inviter' })).status, 403);
});
