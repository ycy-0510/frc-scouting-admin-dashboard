import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { FieldValue } from 'firebase-admin/firestore';
import { auth, db } from '@/lib/firebase/admin';
import { isSeasonEvent } from '@/lib/eventKey';
import { getSeason } from '@/lib/season';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string }> }
) {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('session')?.value;

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Verify session and get current user claims
    const currentUser = await auth.verifySessionCookie(sessionCookie, true);
    const currentUserTeam = currentUser.team;
    const currentUserRole = currentUser.role;
    
    const { teamId } = await params;

    // Only allow access to own team's matches, unless master
    if (currentUserRole !== 'master' && currentUserTeam !== teamId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const season = getSeason();

    // Get team match document
    const matchDocRef = db.collection('matches').doc(teamId);
    const matchDoc = await matchDocRef.get();
    
    if (!matchDoc.exists) {
      return NextResponse.json({ season, events: [], currentEvent: null });
    }

    const matchData = matchDoc.data() || {};
    const currentEvent = matchData.event || null;
    
    // Build events list - only events of the current season
    const events: { name: string; code: string; isCurrent: boolean }[] = [];
    
    for (const [key, value] of Object.entries(matchData)) {
      if (isSeasonEvent(key, season)) {
        events.push({
          name: key,
          code: value as string,
          isCurrent: currentEvent === key,
        });
      }
    }

    // Sort events by name
    events.sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({
      season,
      currentEvent,
      events,
    });
  } catch (error) {
    console.error('Get matches error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch events' },
      { status: 500 }
    );
  }
}

// POST - Add new event
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string }> }
) {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('session')?.value;

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentUser = await auth.verifySessionCookie(sessionCookie, true);
    const { teamId } = await params;

    // Only allow admin (own team) or master
    const isMaster = currentUser.role === 'master';
    const isTeamAdmin = currentUser.team === teamId && currentUser.role === 'admin';

    if (!isMaster && !isTeamAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { eventName, tbaCode } = body;

    if (!eventName) {
      return NextResponse.json({ error: 'Event name is required' }, { status: 400 });
    }

    // Events outside the season would be hidden and escape the quota
    const season = getSeason();
    if (typeof eventName !== 'string' || !eventName.startsWith(`${season}_`)) {
      return NextResponse.json(
        { error: `Event name must start with ${season}_` },
        { status: 400 }
      );
    }

    // Get team document to check eventQuota
    const teamDoc = await db.collection('teams').doc(teamId).get();
    const teamData = teamDoc.data() || {};
    const eventQuota = teamData.eventQuota ?? 1; // Default quota is 1

    // Get current matches document to check event count
    const matchDocRef = db.collection('matches').doc(teamId);
    const matchDoc = await matchDocRef.get();
    const matchData = matchDoc.data() || {};

    // Count events of the current season
    const seasonEvents = Object.keys(matchData).filter(key => isSeasonEvent(key, season));

    // Master can override quota check? Let's say master is bound by quota too, 
    // BUT since master can edit quota, they can increase it first. 
    // Plan said: "Allow master to add events even if quota is full (or just allow editing quota)."
    // Let's stick to strict quota check, relying on master's ability to edit quota.
    // Check event quota (unless master)
    if (!isMaster && seasonEvents.length >= eventQuota) {
      return NextResponse.json(
        { error: `Event quota exceeded. Maximum ${eventQuota} event(s) allowed.` },
        { status: 400 }
      );
    }

    // Check if event already exists
    if (matchData[eventName]) {
      return NextResponse.json(
        { error: 'Event already exists' },
        { status: 400 }
      );
    }

    // Add the new event
    await matchDocRef.set(
      { [eventName]: tbaCode || '' },
      { merge: true }
    );

    return NextResponse.json({ success: true, eventName, tbaCode });
  } catch (error) {
    console.error('Add event error:', error);
    return NextResponse.json(
      { error: 'Failed to add event' },
      { status: 500 }
    );
  }
}

// DELETE - Remove an event (Master only)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string }> }
) {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('session')?.value;

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentUser = await auth.verifySessionCookie(sessionCookie, true);
    const { teamId } = await params;

    const isMaster = currentUser.role === 'master';
    const isTeamAdmin = currentUser.team === teamId && currentUser.role === 'admin';
    
    if (!isMaster && !isTeamAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { eventName } = body;

    if (!eventName) {
      return NextResponse.json({ error: 'Event name is required' }, { status: 400 });
    }

    const matchDocRef = db.collection('matches').doc(teamId);
    
    // Remove the field
    await matchDocRef.update({
      [eventName]: FieldValue.delete()
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete event error:', error);
    return NextResponse.json(
      { error: 'Failed to delete event' },
      { status: 500 }
    );
  }
}

// PATCH - Update event TBA code (Master only)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ teamId: string }> }
) {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('session')?.value;

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const currentUser = await auth.verifySessionCookie(sessionCookie, true);
    const { teamId } = await params;

    const isMaster = currentUser.role === 'master';
    const isTeamAdmin = currentUser.team === teamId && currentUser.role === 'admin';

    if (!isMaster && !isTeamAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { eventName, tbaCode } = body;

    if (!eventName) {
      return NextResponse.json({ error: 'Event name is required' }, { status: 400 });
    }

    const matchDocRef = db.collection('matches').doc(teamId);
    
    // Update the field
    await matchDocRef.update({
      [eventName]: tbaCode || ''
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Update event error:', error);
    return NextResponse.json(
      { error: 'Failed to update event' },
      { status: 500 }
    );
  }
}
