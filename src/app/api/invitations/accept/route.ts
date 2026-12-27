import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/firebase/admin';
import { errorResponse } from '@/lib/apiError';
import { acceptInvitation } from '@/lib/invitations';

export async function POST(request: NextRequest) {
  try {
    const { token, idToken } = await request.json();
    if (typeof token !== 'string' || !token || typeof idToken !== 'string' || !idToken) {
      return NextResponse.json({ error: 'Missing invitation or ID token' }, { status: 400 });
    }

    let uid: string;
    try {
      ({ uid } = await auth.verifyIdToken(idToken, true));
    } catch {
      return NextResponse.json({ error: 'Please sign in again' }, { status: 401 });
    }

    return NextResponse.json({ success: true, ...(await acceptInvitation(token, uid)) });
  } catch (error) {
    return errorResponse(error, 'Failed to accept invitation');
  }
}
