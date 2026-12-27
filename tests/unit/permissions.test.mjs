import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  acceptInvitationClaims,
  canInviteToTeam,
  canManageTeam,
  changeMemberClaims,
  invitationStatus,
} from '../../src/lib/permissions.ts';

const master = { role: 'master', team: '1' };
const inviter = { role: 'admin', team: '1', canInvite: true };
const admin = { role: 'admin', team: '1' };
const member = { role: 'member', team: '1' };
const now = new Date('2027-01-10T00:00:00Z');
const status = code => error => error.status === code;

test('inviting needs the right and stays within the team', () => {
  assert.equal(canInviteToTeam(master, '2'), true);
  assert.equal(canInviteToTeam(inviter, '1'), true);
  assert.equal(canInviteToTeam(inviter, '2'), false);
  assert.equal(canInviteToTeam(admin, '1'), false);
  assert.equal(canInviteToTeam({ ...member, canInvite: true }, '1'), false);
  assert.equal(canInviteToTeam({ ...admin, canInvite: 'true' }, '1'), false);
  assert.equal(canManageTeam(member, '1'), false);
  assert.equal(canManageTeam(admin, '2'), false);
});

test('member changes cannot exceed the rights of the actor', () => {
  assert.throws(() => changeMemberClaims(inviter, member, '1', { role: 'master' }), status(400));
  assert.throws(() => changeMemberClaims(master, member, '1', { role: 'master' }), status(400));
  assert.throws(() => changeMemberClaims(admin, admin, '1', { canInvite: true }), status(403));
  assert.throws(() => changeMemberClaims(inviter, member, '1', { canInvite: true }), status(400));
  assert.throws(() => changeMemberClaims(inviter, { ...member, team: '2' }, '1', { role: 'admin' }), status(403));
  assert.throws(() => changeMemberClaims(inviter, member, '2', { role: 'admin' }), status(403));
  assert.throws(() => changeMemberClaims(inviter, master, '1', { role: 'member' }), status(403));
});

test('member changes keep other claims and drop the invite right with the role', () => {
  assert.deepEqual(changeMemberClaims(admin, { ...member, x: 1 }, '1', { role: 'admin' }), { ...admin, x: 1 });
  assert.deepEqual(changeMemberClaims(inviter, admin, '1', { canInvite: true }), inviter);
  assert.deepEqual(changeMemberClaims(admin, inviter, '1', { role: 'member' }), member);
});

const invitation = {
  email: 'new@example.com',
  team: '1',
  canInvite: false,
  status: 'pending',
  expiresAt: new Date('2027-01-11T00:00:00Z'),
};
const invitee = { email: 'New@example.com', emailVerified: true, claims: {} };
const accept = (i = {}, by = inviter, who = {}, at = now) =>
  acceptInvitationClaims({ ...invitation, ...i }, by, { ...invitee, ...who }, at);

test('accepting grants exactly what was offered', () => {
  assert.deepEqual(accept(), admin);
  assert.deepEqual(accept({ canInvite: true }), inviter);
  assert.deepEqual(accept({}, master, { claims: { ...member, x: 1 } }), { ...admin, x: 1 });
  assert.deepEqual(accept({}, inviter, { claims: { ...member, canInvite: true } }), admin);
  assert.deepEqual(accept({}, inviter, { claims: inviter }), inviter);
});

test('accepting is refused when the invitation or the invitee does not qualify', () => {
  assert.throws(() => accept({ status: 'accepted' }), status(410));
  assert.throws(() => accept({ status: 'revoked' }), status(410));
  assert.throws(() => accept({}, inviter, {}, invitation.expiresAt), status(410));
  assert.throws(() => accept({}, inviter, { email: 'else@example.com' }), status(403));
  assert.throws(() => accept({}, inviter, { email: undefined }), status(403));
  assert.throws(() => accept({}, inviter, { emailVerified: false }), status(412));
  assert.throws(() => accept({}, inviter, { claims: { role: 'admin', team: '2' } }), status(409));
  assert.throws(() => accept({}, inviter, { claims: master }), status(409));
});

test('accepting is refused when the inviter lost the right', () => {
  for (const by of [null, admin, member, { ...inviter, team: '2' }]) {
    assert.throws(() => accept({}, by), status(403));
  }
});

test('only pending invitations expire', () => {
  assert.equal(invitationStatus(invitation, now), 'pending');
  assert.equal(invitationStatus(invitation, invitation.expiresAt), 'expired');
  assert.equal(invitationStatus({ ...invitation, status: 'revoked' }, invitation.expiresAt), 'revoked');
});
