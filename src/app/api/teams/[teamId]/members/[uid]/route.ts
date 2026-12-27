import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { auth } from '@/lib/firebase/admin';

type Claims = { role?: string; team?: string; [key: string]: unknown } | undefined;

// Only a master may touch a master account.
function canManageMember(actor: Claims, target: Claims, teamId: string) {
  if (target?.team !== teamId) return false;
  if (actor?.role === 'master') return true;
  return actor?.role === 'admin' && actor.team === teamId && target.role !== 'master';
}

// DELETE - Delete a member
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string; uid: string }> }
) {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('session')?.value;

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentUser = await auth.verifySessionCookie(sessionCookie, true);
    const { teamId, uid } = await params;

    // Check team access
    if (currentUser.role != 'master' && currentUser.team !== teamId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Cannot delete self
    if (currentUser.uid === uid) {
      return NextResponse.json(
        { error: 'Cannot delete yourself' },
        { status: 400 }
      );
    }

    // Verify target user belongs to same team and may be managed
    const targetUser = await auth.getUser(uid);
    if (!canManageMember(currentUser, targetUser.customClaims, teamId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await auth.deleteUser(uid);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete member error:', error);
    return NextResponse.json(
      { error: 'Failed to delete member' },
      { status: 500 }
    );
  }
}

// PATCH - Update a member (displayName, role, disabled)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string; uid: string }> }
) {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('session')?.value;

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentUser = await auth.verifySessionCookie(sessionCookie, true);
    const { teamId, uid } = await params;
    const body = await request.json();

    // Check team access
    if ((currentUser.role != 'master' || body.displayName !== undefined) && currentUser.team !== teamId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Verify target user belongs to same team and may be managed
    const targetUser = await auth.getUser(uid);
    if (!canManageMember(currentUser, targetUser.customClaims, teamId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (body.role !== undefined && !['master', 'admin', 'member'].includes(body.role)) {
      return NextResponse.json({ error: 'Invalid role' }, { status: 400 });
    }

    // Only a master can make someone master. The session can be days old, so
    // check the current role of the account instead.
    if (body.role === 'master') {
      const actor = await auth.getUser(currentUser.uid);
      if (actor.customClaims?.role !== 'master') {
        return NextResponse.json(
          { error: 'Only master can assign the master role' },
          { status: 403 }
        );
      }
    }

    const updates: {
      displayName?: string;
      disabled?: boolean;
      emailVerified?: boolean;
      email?: string;
    } = {};

    // Update displayName if provided
    if (body.displayName !== undefined) {
      updates.displayName = body.displayName;
    }

    // Update disabled status if provided (cannot disable self)
    if (body.disabled !== undefined) {
      if (currentUser.uid === uid) {
        return NextResponse.json(
          { error: 'Cannot disable yourself' },
          { status: 400 }
        );
      }
      updates.disabled = body.disabled;
    }

    // Update emailVerified status if provided (only master)
    if (body.emailVerified !== undefined) {
      if (currentUser.role !== 'master') {
        return NextResponse.json(
          { error: 'Only master can verify emails' },
          { status: 403 }
        );
      }
      updates.emailVerified = body.emailVerified;
    }

    // Apply auth updates
    if (Object.keys(updates).length > 0) {
      await auth.updateUser(uid, updates);
    }

    // Update email if provided (only master)
    if (body.email !== undefined) {
      if (currentUser.role !== 'master') {
        return NextResponse.json(
          { error: 'Only master can change emails' },
          { status: 403 }
        );
      }
      updates.email = body.email;
    }

    // Update role claim if provided (cannot change own role)
    if (body.role !== undefined) {
      if (currentUser.uid === uid) {
        return NextResponse.json(
          { error: 'Cannot change your own role' },
          { status: 400 }
        );
      }

      const existingClaims = targetUser.customClaims || {};
      await auth.setCustomUserClaims(uid, {
        ...existingClaims,
        role: body.role,
      });
    }

    // Get updated user
    const updatedUser = await auth.getUser(uid);

    return NextResponse.json({
      success: true,
      member: {
        uid: updatedUser.uid,
        email: updatedUser.email || '',
        displayName: updatedUser.displayName || '',
        role: updatedUser.customClaims?.role || 'member',
        disabled: updatedUser.disabled,
        emailVerified: updatedUser.emailVerified,
      },
    });
  } catch (error) {
    console.error('Update member error:', error);
    return NextResponse.json(
      { error: 'Failed to update member' },
      { status: 500 }
    );
  }
}
