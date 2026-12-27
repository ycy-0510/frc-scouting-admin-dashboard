import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/firebase/admin';
import { errorResponse } from '@/lib/apiError';
import { acceptPendingInvitation } from '@/lib/invitations';

// POST - Apply a pending invitation for the signed-in email, called before login
export async function POST(request: NextRequest) {
  try {
    const { idToken } = await request.json();
    if (typeof idToken !== 'string' || !idToken) {
      return NextResponse.json({ error: 'Missing ID token' }, { status: 400 });
    }

    let uid: string;
    try {
      ({ uid } = await auth.verifyIdToken(idToken, true));
    } catch {
      return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
    }

    return NextResponse.json({ accepted: await acceptPendingInvitation(uid) });
  } catch (error) {
    return errorResponse(error, 'Failed to accept invitation');
  }
}
