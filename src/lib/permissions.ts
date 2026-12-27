// Pure permission rules based on the Firebase custom claims:
//   role: 'master' | 'admin' | 'member', team: team id, canInvite: boolean
export interface Claims {
  role?: string;
  team?: string;
  canInvite?: boolean;
  [key: string]: unknown;
}

export interface InvitationData {
  email: string;
  team: string;
  canInvite: boolean;
  status: 'pending' | 'accepted' | 'revoked';
  expiresAt: Date;
}

export class PermissionError extends Error {
  status: number;

  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

export function canManageTeam(claims: Claims, teamId: string): boolean {
  return claims.role === 'master' || (claims.role === 'admin' && claims.team === teamId);
}

export function canInviteToTeam(claims: Claims, teamId: string): boolean {
  return (
    claims.role === 'master' ||
    (claims.role === 'admin' && claims.team === teamId && claims.canInvite === true)
  );
}

// Returns the target's new claims, or throws when the actor may not make the change.
export function changeMemberClaims(
  actor: Claims,
  target: Claims,
  teamId: string,
  change: { role?: unknown; canInvite?: unknown }
): Claims {
  assertCanManageMember(actor, target, teamId);
  const next: Claims = { ...target };

  if (change.role !== undefined) {
    if (change.role !== 'admin' && change.role !== 'member') {
      throw new PermissionError('Role must be admin or member', 400);
    }
    next.role = change.role;
  }

  if (change.canInvite !== undefined) {
    if (typeof change.canInvite !== 'boolean') {
      throw new PermissionError('canInvite must be a boolean', 400);
    }
    if (!canInviteToTeam(actor, teamId)) {
      throw new PermissionError('You cannot change the right to invite admins');
    }
    if (change.canInvite && next.role !== 'admin') {
      throw new PermissionError('Only admins can invite other admins', 400);
    }
    next.canInvite = change.canInvite;
  }

  // The right to invite never outlives the admin role.
  if (next.role !== 'admin' || !next.canInvite) delete next.canInvite;
  return next;
}

export function assertCanManageMember(actor: Claims, target: Claims, teamId: string): void {
  if (!canManageTeam(actor, teamId)) throw new PermissionError('Forbidden');
  if (target.team !== teamId) throw new PermissionError('User not in team');
  if (target.role === 'master' && actor.role !== 'master') {
    throw new PermissionError('Only master can change a master account');
  }
}

export function invitationStatus(
  invitation: Pick<InvitationData, 'status' | 'expiresAt'>,
  now: Date
): 'pending' | 'accepted' | 'revoked' | 'expired' {
  if (invitation.status === 'pending' && invitation.expiresAt <= now) return 'expired';
  return invitation.status;
}

// Returns the invitee's new claims, or throws when the invitation cannot be accepted.
export function acceptInvitationClaims(
  invitation: InvitationData,
  inviter: Claims | null,
  invitee: { email?: string; emailVerified: boolean; claims: Claims },
  now: Date
): Claims {
  const status = invitationStatus(invitation, now);
  if (status === 'accepted') throw new PermissionError('This invitation has already been used', 410);
  if (status === 'revoked') throw new PermissionError('This invitation has been revoked', 410);
  if (status === 'expired') throw new PermissionError('This invitation has expired', 410);
  if (invitee.email?.toLowerCase() !== invitation.email) {
    throw new PermissionError('This invitation was issued for a different email address');
  }
  if (!invitee.emailVerified) {
    throw new PermissionError('Verify your email address before accepting this invitation');
  }
  // The inviter must still hold the rights being granted.
  if (!inviter || !canInviteToTeam(inviter, invitation.team)) {
    throw new PermissionError('The person who invited you can no longer invite admins');
  }
  if (invitee.claims.role === 'master') {
    throw new PermissionError('Master accounts do not need an invitation', 409);
  }
  if (invitee.claims.team && invitee.claims.team !== invitation.team) {
    throw new PermissionError('Your account already belongs to another team', 409);
  }

  const claims: Claims = { ...invitee.claims, role: 'admin', team: invitation.team };
  const keepsInvite = invitee.claims.role === 'admin' && invitee.claims.canInvite === true;
  if (invitation.canInvite || keepsInvite) claims.canInvite = true;
  else delete claims.canInvite;
  return claims;
}
