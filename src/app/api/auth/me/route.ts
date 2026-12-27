import { NextResponse } from 'next/server';
import { getActor } from '@/lib/auth/actor';

export async function GET() {
  try {
    const actor = await getActor();

    if (!actor) {
      return NextResponse.json({ user: null });
    }

    return NextResponse.json({
      user: {
        uid: actor.uid,
        email: actor.email,
        role: actor.claims.role,
        team: actor.claims.team,
        canInvite: actor.claims.role === 'master' || actor.claims.canInvite === true,
      },
    });
  } catch (error) {
    console.error('Session verification error:', error);
    return NextResponse.json({ user: null });
  }
}
