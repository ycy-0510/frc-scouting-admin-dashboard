import { cookies } from 'next/headers';
import { auth } from '@/lib/firebase/admin';
import type { Claims } from '@/lib/permissions';

export interface Actor {
  uid: string;
  email: string;
  claims: Claims;
}

// Returns the signed-in user with their current claims. The claims inside the
// session cookie can be up to five days old, so they are not used for decisions.
export async function getActor(): Promise<Actor | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get('session')?.value;
  if (!sessionCookie) return null;

  let uid: string;
  try {
    ({ uid } = await auth.verifySessionCookie(sessionCookie, true));
  } catch {
    return null;
  }
  const user = await auth.getUser(uid);
  return { uid, email: user.email || '', claims: user.customClaims || {} };
}
