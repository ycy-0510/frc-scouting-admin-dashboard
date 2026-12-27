import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/firebase/admin';
import { getActor } from '@/lib/auth/actor';
import { errorResponse } from '@/lib/apiError';
import { assertCanManageMember, changeMemberClaims } from '@/lib/permissions';

// DELETE - Delete a member
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string; uid: string }> }
) {
  try {
    const currentUser = await getActor();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { teamId, uid } = await params;

    // Cannot delete self
    if (currentUser.uid === uid) {
      return NextResponse.json(
        { error: 'Cannot delete yourself' },
        { status: 400 }
      );
    }

    // Verify target user belongs to same team
    const targetUser = await auth.getUser(uid);
    assertCanManageMember(currentUser.claims, targetUser.customClaims || {}, teamId);

    await auth.deleteUser(uid);

    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, 'Failed to delete member');
  }
}

// PATCH - Update a member (displayName, role, canInvite, disabled)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string; uid: string }> }
) {
  try {
    const currentUser = await getActor();
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { teamId, uid } = await params;
    const body = await request.json();

    // Display names can only be changed within the own team, even by master
    if (body.displayName !== undefined && currentUser.claims.team !== teamId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Verify target user belongs to same team
    const targetUser = await auth.getUser(uid);
    assertCanManageMember(currentUser.claims, targetUser.customClaims || {}, teamId);

    // Work out the new claims before changing anything (cannot change own role)
    const changesClaims = body.role !== undefined || body.canInvite !== undefined;
    if (changesClaims && currentUser.uid === uid) {
      return NextResponse.json(
        { error: 'Cannot change your own role' },
        { status: 400 }
      );
    }
    const newClaims = changesClaims
      ? changeMemberClaims(currentUser.claims, targetUser.customClaims || {}, teamId, {
          role: body.role,
          canInvite: body.canInvite,
        })
      : null;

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
      if (currentUser.claims.role !== 'master') {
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
      if (currentUser.claims.role !== 'master') {
        return NextResponse.json(
          { error: 'Only master can change emails' },
          { status: 403 }
        );
      }
      updates.email = body.email;
    }

    if (newClaims) {
      await auth.setCustomUserClaims(uid, newClaims);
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
        canInvite: updatedUser.customClaims?.canInvite === true,
        disabled: updatedUser.disabled,
        emailVerified: updatedUser.emailVerified,
      },
    });
  } catch (error) {
    return errorResponse(error, 'Failed to update member');
  }
}
