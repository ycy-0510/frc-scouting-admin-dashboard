import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebase/admin';
import { getActor } from '@/lib/auth/actor';
import { errorResponse } from '@/lib/apiError';
import { generateSerial } from '@/lib/serial';

// POST - Replace the team serial with a new random one (Master only)
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string }> }
) {
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (actor.claims.role !== 'master') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { teamId } = await params;
    const teamRef = db.collection('teams').doc(teamId);
    const team = (await teamRef.get()).data();
    if (!team) return NextResponse.json({ error: 'Team not found' }, { status: 404 });

    const serial = generateSerial(team.number ?? teamId, team.serial);
    await teamRef.update({ serial });
    return NextResponse.json({ success: true, serial });
  } catch (error) {
    return errorResponse(error, 'Failed to regenerate serial');
  }
}
