import { NextRequest, NextResponse } from 'next/server';
import { getActor } from '@/lib/auth/actor';
import { errorResponse } from '@/lib/apiError';
import { createInvitation, listInvitations } from '@/lib/invitations';

type Context = { params: Promise<{ teamId: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { teamId } = await params;
    return NextResponse.json({ invitations: await listInvitations(actor, teamId) });
  } catch (error) {
    return errorResponse(error, 'Failed to fetch invitations');
  }
}

// POST - Create an admin invitation. The token is only returned here.
export async function POST(request: NextRequest, { params }: Context) {
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { teamId } = await params;
    const { email, canInvite } = await request.json();
    return NextResponse.json(await createInvitation(actor, teamId, { email, canInvite }));
  } catch (error) {
    return errorResponse(error, 'Failed to create invitation');
  }
}
