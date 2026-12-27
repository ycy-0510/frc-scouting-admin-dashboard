// Creates test teams and accounts in the Firebase emulators.
// Refuses to run against anything else.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { toEventKey } from '../src/lib/eventKey.ts';
import { getSeason } from '../src/lib/season.ts';
import { generateSerial } from '../src/lib/serial.ts';

const LOCAL_HOST = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/;
const projectId = process.env.GCLOUD_PROJECT || 'demo-frc-scouting';

for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  if (!LOCAL_HOST.test(process.env[name] || '')) {
    console.error(`Refusing to run: ${name} must point to an emulator on this machine.`);
    process.exit(1);
  }
}
// The emulators never reach real Firebase resources for demo- projects.
if (!projectId.startsWith('demo-')) {
  console.error('Refusing to run: GCLOUD_PROJECT must start with demo-.');
  process.exit(1);
}

const app = initializeApp({ projectId });
const auth = getAuth(app);
const db = getFirestore(app);

const season = getSeason();
const PASSWORD = 'emulator-only';
const teams = [
  { number: 9991, name: 'Test Team No Events', eventQuota: 1, events: [] },
  { number: 9992, name: 'Test Team Quota Left', eventQuota: 3, events: ['Test Regional'] },
  { number: 9993, name: 'Test Team Quota Full', eventQuota: 1, events: ['Test District Event'] },
];
const users = [
  { uid: 'test-master', email: 'master@example.com', claims: { role: 'master', team: '9991' } },
  { uid: 'test-inviter', email: 'inviter@example.com', claims: { role: 'admin', team: '9992', canInvite: true } },
  { uid: 'test-admin', email: 'admin@example.com', claims: { role: 'admin', team: '9992' } },
  { uid: 'test-member', email: 'member@example.com', claims: { role: 'member', team: '9992' } },
  { uid: 'test-other', email: 'other@example.com', claims: { role: 'admin', team: '9993', canInvite: true } },
];

for (const { events, ...team } of teams) {
  const id = String(team.number);
  await db.collection('teams').doc(id).set({
    ...team,
    serial: generateSerial(id),
    serialQuantity: 5,
    createdAt: new Date().toISOString(),
  });
  await db.collection('matches').doc(id).set(
    Object.fromEntries(events.map(name => [toEventKey(season, name), '']))
  );
}

for (const { uid, email, claims } of users) {
  await auth.deleteUser(uid).catch(() => {});
  await auth.createUser({ uid, email, password: PASSWORD, emailVerified: true, displayName: uid });
  await auth.setCustomUserClaims(uid, claims);
}

console.log(`Seeded ${teams.length} teams and ${users.length} users into ${projectId}.`);
console.log(`Password for every account: ${PASSWORD}`);
for (const { email, claims } of users) console.log(`  ${email} (${claims.role}, team ${claims.team})`);
