import { NextRequest, NextResponse } from 'next/server';
import { getActor } from '@/lib/auth/actor';
import { errorResponse } from '@/lib/apiError';
import { revokeInvitation } from '@/lib/invitations';

// DELETE - Revoke a pending invitation
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string; invitationId: string }> }
) {
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { teamId, invitationId } = await params;
    await revokeInvitation(actor, teamId, invitationId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, 'Failed to revoke invitation');
  }
}
