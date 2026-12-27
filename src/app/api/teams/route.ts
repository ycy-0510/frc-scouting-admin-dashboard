import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { auth, db } from '@/lib/firebase/admin';
import { getActor } from '@/lib/auth/actor';
import { errorResponse } from '@/lib/apiError';
import { isSeasonEvent, toEventKey } from '@/lib/eventKey';
import { PermissionError } from '@/lib/permissions';
import { getSeason } from '@/lib/season';
import { generateSerial } from '@/lib/serial';

export async function GET() {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get('session')?.value;

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Verify session and get claims
    const decodedClaims = await auth.verifySessionCookie(sessionCookie, true);
    const userTeam = decodedClaims.team;
    const userRole = decodedClaims.role;

    if (userRole === 'master') {
      // Master can see all teams
      const teamsSnapshot = await db.collection('teams').get();
      const teams = teamsSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      return NextResponse.json({ teams });
    }

    if (!userTeam) {
      return NextResponse.json({ error: 'No team assigned' }, { status: 403 });
    }

    // Get only the user's team from Firestore
    const teamDoc = await db.collection('teams').doc(userTeam).get();

    if (!teamDoc.exists) {
      return NextResponse.json({ teams: [] });
    }

    const teamData = teamDoc.data();
    const team = {
      id: teamDoc.id,
      name: teamData?.name || '',
      number: teamData?.number || 0,
      serial: teamData?.serial || '',
      serialQuantity: teamData?.serialQuantity || 0,
      eventQuota: teamData?.eventQuota ?? 1, // Default 1
    };

    return NextResponse.json({ teams: [team] });
  } catch (error) {
    console.error('Teams fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch teams' },
      { status: 500 }
    );
  }
}

// POST - Create new team (Master only)
export async function POST(request: NextRequest) {
  try {
    const actor = await getActor();
    if (!actor) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (actor.claims.role !== 'master') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { name, number, serialQuantity, eventQuota, events = [] } = body;

    if (!name || !number) {
      return NextResponse.json({ error: 'Name and number are required' }, { status: 400 });
    }

    const teamId = String(number);
    if (!/^[1-9]\d{0,4}$/.test(teamId)) {
      return NextResponse.json({ error: 'Invalid team number' }, { status: 400 });
    }

    // Confirmed events, stored the same way as in /api/matches/[teamId]
    const season = getSeason();
    const eventFields: Record<string, string> = {};
    for (const event of Array.isArray(events) ? events : []) {
      const key = typeof event?.name === 'string' ? toEventKey(season, event.name) : '';
      if (!key || typeof event.code !== 'string' || key in eventFields) {
        return NextResponse.json({ error: 'Invalid event list' }, { status: 400 });
      }
      eventFields[key] = event.code;
    }

    const teamData = {
      name,
      number: Number(number),
      serial: generateSerial(teamId),
      serialQuantity: Number(serialQuantity) || 0,
      eventQuota: Number(eventQuota) || 1,
      createdAt: new Date().toISOString(),
    };

    const teamDocRef = db.collection('teams').doc(teamId);
    const matchDocRef = db.collection('matches').doc(teamId);
    await db.runTransaction(async tx => {
      const [teamDoc, matchDoc] = await tx.getAll(teamDocRef, matchDocRef);
      if (teamDoc.exists) throw new PermissionError('Team already exists', 409);

      if (Object.keys(eventFields).length > 0) {
        const allEvents = { ...matchDoc.data(), ...eventFields };
        const eventCount = Object.keys(allEvents).filter(key => isSeasonEvent(key, season)).length;
        if (eventCount > teamData.eventQuota) {
          throw new PermissionError(
            `Event quota exceeded. Maximum ${teamData.eventQuota} event(s) allowed.`,
            400
          );
        }
        tx.set(matchDocRef, eventFields, { merge: true });
      }
      tx.create(teamDocRef, teamData);
    });

    return NextResponse.json({ 
      success: true, 
      team: { id: teamId, ...teamData } 
    });
  } catch (error) {
    return errorResponse(error, 'Failed to create team');
  }
}
