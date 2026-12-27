import { createHash, randomBytes } from 'node:crypto';
import { auth, db } from '@/lib/firebase/admin';
import type { Actor } from '@/lib/auth/actor';
import {
  acceptInvitationClaims,
  canInviteToTeam,
  invitationStatus,
  PermissionError,
  type Claims,
  type InvitationData,
} from '@/lib/permissions';

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

// The document ID is the SHA-256 of the token; the token itself is never stored.
const invitations = () => db.collection('adminInvitations');
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function toInvitation(data: FirebaseFirestore.DocumentData): InvitationData {
  return {
    email: data.email,
    team: data.team,
    canInvite: data.canInvite === true,
    status: data.status,
    expiresAt: data.expiresAt.toDate(),
  };
}

function assertCanInvite(actor: Actor, teamId: string) {
  if (!canInviteToTeam(actor.claims, teamId)) throw new PermissionError('Forbidden');
}

export async function createInvitation(
  actor: Actor,
  teamId: string,
  input: { email?: unknown; canInvite?: unknown }
) {
  assertCanInvite(actor, teamId);

  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new PermissionError('A valid email is required', 400);
  }
  if (!(await db.collection('teams').doc(teamId).get()).exists) {
    throw new PermissionError('Team not found', 404);
  }

  const token = randomBytes(32).toString('base64url');
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + INVITATION_LIFETIME_MS);
  await invitations().doc(hashToken(token)).create({
    email,
    team: teamId,
    canInvite: input.canInvite === true,
    status: 'pending',
    createdBy: actor.uid,
    createdByEmail: actor.email,
    createdAt,
    expiresAt,
  });
  return { token, expiresAt: expiresAt.toISOString() };
}

export async function listInvitations(actor: Actor, teamId: string) {
  assertCanInvite(actor, teamId);
  const now = new Date();
  const snapshot = await invitations().where('team', '==', teamId).get();
  return snapshot.docs
    .map(doc => {
      const data = doc.data();
      const invitation = toInvitation(data);
      return {
        id: doc.id,
        email: invitation.email,
        canInvite: invitation.canInvite,
        status: invitationStatus(invitation, now),
        createdByEmail: data.createdByEmail || '',
        createdAt: data.createdAt.toDate().toISOString() as string,
        expiresAt: invitation.expiresAt.toISOString(),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function revokeInvitation(actor: Actor, teamId: string, invitationId: string) {
  assertCanInvite(actor, teamId);
  const ref = invitations().doc(invitationId);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    const data = doc.data();
    if (!data || data.team !== teamId) throw new PermissionError('Invitation not found', 404);
    if (data.status !== 'pending') {
      throw new PermissionError('Only pending invitations can be revoked', 409);
    }
    tx.update(ref, { status: 'revoked', revokedBy: actor.uid, revokedAt: new Date() });
  });
}

async function getActiveClaims(uid: string): Promise<Claims | null> {
  try {
    const user = await auth.getUser(uid);
    return user.disabled ? null : user.customClaims || {};
  } catch (error) {
    if ((error as { code?: string }).code === 'auth/user-not-found') return null;
    throw error;
  }
}

export async function acceptInvitation(token: string, uid: string) {
  const user = await auth.getUser(uid);
  const ref = invitations().doc(hashToken(token));

  // Mark the invitation as used first, so that it can never be redeemed twice.
  const claims = await db.runTransaction(async tx => {
    const data = (await tx.get(ref)).data();
    if (!data) throw new PermissionError('This invitation link is not valid', 404);
    const next = acceptInvitationClaims(
      toInvitation(data),
      await getActiveClaims(data.createdBy),
      { email: user.email, emailVerified: user.emailVerified, claims: user.customClaims || {} },
      new Date()
    );
    tx.update(ref, { status: 'accepted', acceptedBy: uid, acceptedAt: new Date() });
    return next;
  });

  try {
    await auth.setCustomUserClaims(uid, claims);
  } catch (error) {
    // Nothing was granted: make the invitation usable again.
    await ref.update({ status: 'pending' });
    throw error;
  }
  return { team: claims.team };
}
