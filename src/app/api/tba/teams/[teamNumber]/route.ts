import { NextRequest, NextResponse } from 'next/server';
import { getActor } from '@/lib/auth/actor';
import { getSeason } from '@/lib/season';
import { getTeam, getTeamEvents, TBAError } from '@/lib/tba';

// GET - Look up a team and its events of the season (Master only)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ teamNumber: string }> }
) {
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (actor.claims.role !== 'master') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { teamNumber } = await params;
    if (!/^[1-9]\d{0,4}$/.test(teamNumber)) {
      return NextResponse.json({ error: 'Invalid team number' }, { status: 400 });
    }

    const season = getSeason();
    const number = Number(teamNumber);
    const [team, events] = await Promise.all([
      getTeam(number),
      // The team is still useful when only its events cannot be loaded.
      getTeamEvents(number, season).catch(() => null),
    ]);
    return NextResponse.json({ season, team, events: events ?? [], eventsAvailable: events !== null });
  } catch (error) {
    if (error instanceof TBAError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('TBA team error:', error);
    return NextResponse.json({ error: 'Failed to look up team' }, { status: 500 });
  }
}
