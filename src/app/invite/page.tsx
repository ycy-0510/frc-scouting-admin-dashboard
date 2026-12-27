'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { clientAuth } from '@/lib/firebase/config';

const INPUT_CLASS =
  'w-full px-4 py-3 border border-sky-200 rounded-lg focus:ring-2 focus:ring-sky-400 focus:border-sky-400 bg-white/70';
const PRIMARY_CLASS =
  'block w-full text-center bg-sky-500 text-white py-3 px-4 rounded-lg font-medium hover:bg-sky-600 transition-colors disabled:opacity-50';
const SECONDARY_CLASS =
  'w-full text-sky-700 py-2 px-4 rounded-lg font-medium hover:bg-sky-50 transition-colors disabled:opacity-50';

export default function InvitePage() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [team, setTeam] = useState<string | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(clientAuth, (current) => {
        setUser(current);
        setReady(true);
      }),
    []
  );

  const run = async (action: () => Promise<void>) => {
    setWorking(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setWorking(false);
    }
  };

  const sendVerification = async (target: User) => {
    await sendEmailVerification(target);
    setNotice('Verification email sent. Open the link in it, then come back here and accept.');
  };

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (isNew) {
        const { user: created } = await createUserWithEmailAndPassword(clientAuth, email, password);
        await sendVerification(created);
      } else {
        await signInWithEmailAndPassword(clientAuth, email, password);
      }
    });
  };

  const handleAccept = () =>
    run(async () => {
      const token = window.location.hash.slice(1);
      if (!token || !user) throw new Error('This invitation link is not valid');

      const response = await fetch('/api/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, idToken: await user.getIdToken() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to accept invitation');

      // Pick up the new role before signing in to the dashboard
      await user.getIdToken(true);
      setTeam(data.team);
    });

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-sky-50 to-sky-100">
      <div className="bg-white/80 backdrop-blur-sm p-8 rounded-2xl shadow-xl w-full max-w-md border border-sky-100">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-sky-900 mb-2">FRC Scouting</h1>
          <p className="text-sky-600">Admin Invitation</p>
        </div>

        <div className="space-y-4">
          {error && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="bg-sky-50 border border-sky-200 text-sky-700 px-4 py-3 rounded-lg text-sm">
              {notice}
            </div>
          )}

          {!ready ? (
            <p className="text-center text-sky-500">Loading...</p>
          ) : team ? (
            <>
              <p className="text-center text-sky-800">You are now an admin of team {team}.</p>
              <Link href="/login" className={PRIMARY_CLASS}>
                Go to Sign In
              </Link>
            </>
          ) : user && !user.isAnonymous ? (
            <>
              <p className="text-center text-sky-800">Signed in as {user.email}</p>
              <button onClick={handleAccept} disabled={working} className={PRIMARY_CLASS}>
                Accept Invitation
              </button>
              {!user.emailVerified && (
                <button
                  onClick={() => run(() => sendVerification(user))}
                  disabled={working}
                  className={SECONDARY_CLASS}
                >
                  Send Verification Email
                </button>
              )}
              <button
                onClick={() => run(() => signOut(clientAuth))}
                disabled={working}
                className={SECONDARY_CLASS}
              >
                Use Another Account
              </button>
            </>
          ) : (
            <form onSubmit={handleSignIn} className="space-y-4">
              <p className="text-sm text-sky-700">
                {isNew
                  ? 'Create an account with the email address that was invited.'
                  : 'Sign in with the email address that was invited.'}
              </p>
              <input
                type="email"
                aria-label="Email"
                autoComplete="email"
                placeholder="admin@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASS}
                required
              />
              <input
                type="password"
                aria-label="Password"
                autoComplete={isNew ? 'new-password' : 'current-password'}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={INPUT_CLASS}
                required
              />
              <button type="submit" disabled={working} className={PRIMARY_CLASS}>
                {isNew ? 'Create Account' : 'Sign In'}
              </button>
              <button type="button" onClick={() => setIsNew(!isNew)} className={SECONDARY_CLASS}>
                {isNew ? 'I already have an account' : 'I need an account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
