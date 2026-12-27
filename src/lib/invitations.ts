import type { UserRecord } from 'firebase-admin/auth';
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

// An invitation is applied when someone signs in with its verified email.
const invitations = () => db.collection('adminInvitations');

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

  const createdAt = new Date();
  const existing = (await invitations().where('email', '==', email).get()).docs.map(doc => toInvitation(doc.data()));
  if (existing.some(i => i.team === teamId && invitationStatus(i, createdAt) === 'pending')) {
    throw new PermissionError('This email already has a pending invitation', 409);
  }

  const expiresAt = new Date(createdAt.getTime() + INVITATION_LIFETIME_MS);
  await invitations().add({
    email,
    team: teamId,
    canInvite: input.canInvite === true,
    status: 'pending',
    createdBy: actor.uid,
    createdByEmail: actor.email,
    createdAt,
    expiresAt,
  });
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

// Applies the newest pending invitation for the user's email.
// Returns whether the user's claims changed.
export async function acceptPendingInvitation(uid: string): Promise<boolean> {
  const user = await auth.getUser(uid);
  if (!user.email) return false;

  const now = new Date();
  const snapshot = await invitations().where('email', '==', user.email.toLowerCase()).get();
  const pending = snapshot.docs
    .filter(doc => invitationStatus(toInvitation(doc.data()), now) === 'pending')
    .sort((a, b) => b.data().createdAt.toMillis() - a.data().createdAt.toMillis());

  let refusal: PermissionError | null = null;
  for (const { ref } of pending) {
    try {
      await redeem(ref, user);
      return true;
    } catch (error) {
      if (!(error instanceof PermissionError)) throw error;
      refusal ??= error;
    }
  }
  if (refusal) throw refusal;
  return false;
}

async function redeem(ref: FirebaseFirestore.DocumentReference, user: UserRecord) {
  // Mark the invitation as used first, so that it can never be redeemed twice.
  const claims = await db.runTransaction(async tx => {
    const data = (await tx.get(ref)).data();
    if (!data) throw new PermissionError('Invitation not found', 404);
    const next = acceptInvitationClaims(
      toInvitation(data),
      await getActiveClaims(data.createdBy),
      { email: user.email, emailVerified: user.emailVerified, claims: user.customClaims || {} },
      new Date()
    );
    tx.update(ref, { status: 'accepted', acceptedBy: user.uid, acceptedAt: new Date() });
    return next;
  });

  try {
    await auth.setCustomUserClaims(user.uid, claims);
  } catch (error) {
    // Nothing was granted: make the invitation usable again.
    await ref.update({ status: 'pending' });
    throw error;
  }
}
