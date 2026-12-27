import { NextResponse } from 'next/server';
import { getSeason } from '@/lib/season';
import { getSeasonEvents, TBAError } from '@/lib/tba';

export async function GET() {
  try {
    const season = getSeason();
    return NextResponse.json({ season, events: await getSeasonEvents(season) });
  } catch (error) {
    if (error instanceof TBAError) {
      return NextResponse.json(
        { error: error.status === 500 ? error.message : 'Failed to fetch events from TBA' },
        { status: error.status === 500 ? 500 : 502 }
      );
    }
    console.error('TBA events error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch events' },
      { status: 500 }
    );
  }
}
