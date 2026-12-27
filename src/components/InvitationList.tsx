'use client';

import { useCallback, useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';

interface Invitation {
  id: string;
  email: string;
  canInvite: boolean;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  createdByEmail: string;
  expiresAt: string;
}

async function request(url: string, options?: RequestInit) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Request failed');

export default function InvitationList({ teamId }: { teamId: string }) {
  const url = `/api/teams/${teamId}/invitations`;
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [email, setEmail] = useState('');
  const [canInvite, setCanInvite] = useState(false);
  const [created, setCreated] = useState<{ email: string; link: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<Invitation | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(
    () =>
      request(url).then(
        data => setInvitations(data.invitations),
        err => setError(messageOf(err))
      ),
    [url]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { token } = await request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, canInvite }),
      });
      // The fragment is never sent to a server, so the token stays out of access logs
      setCreated({ email, link: `${window.location.origin}/invite#${token}` });
      setCopied(false);
      setEmail('');
      setCanInvite(false);
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.link);
      setCopied(true);
    } catch {
      setError('Copy failed. Select the link and copy it yourself.');
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setError('');
    try {
      await request(`${url}/${revokeTarget.id}`, { method: 'DELETE' });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setRevokeTarget(null);
      await refresh();
    }
  };

  return (
    <section className="mt-8 bg-white/80 backdrop-blur-sm rounded-2xl shadow-lg border border-sky-100 p-6">
      <h2 className="text-xl font-semibold text-sky-900">Admin Invitations</h2>
      <p className="text-sm text-sky-600 mt-1">
        Create a link and send it to the person yourself. It works once, for 7 days, and only for
        the verified email you enter.
      </p>

      {error && (
        <div className="mt-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleCreate} className="mt-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            aria-label="Email to invite"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@example.com"
            className="flex-1 px-3 py-2 border border-sky-200 rounded-lg focus:ring-2 focus:ring-sky-400 focus:border-sky-400"
            required
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg font-medium text-white bg-sky-500 hover:bg-sky-600 transition-colors disabled:opacity-50"
          >
            {saving ? 'Creating...' : 'Create Invitation Link'}
          </button>
        </div>
        <label className="flex items-center gap-2 text-sm text-sky-800">
          <input
            type="checkbox"
            checked={canInvite}
            onChange={(e) => setCanInvite(e.target.checked)}
          />
          Allow this person to invite other admins
        </label>
      </form>

      {created && (
        <div className="mt-4 p-4 bg-sky-50 border border-sky-200 rounded-lg">
          <p className="text-sm text-sky-800">
            Link for {created.email}. Copy it now, it is not shown again.
          </p>
          <div className="mt-2 flex gap-2">
            <input
              readOnly
              aria-label="Invitation link"
              value={created.link}
              onFocus={(e) => e.target.select()}
              className="flex-1 min-w-0 px-3 py-2 border border-sky-200 rounded-lg bg-white font-mono text-sm"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-2 rounded-lg font-medium text-sky-700 bg-white border border-sky-200 hover:bg-sky-100 transition-colors"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {invitations && invitations.length > 0 && (
        <ul className="mt-6 divide-y divide-sky-50 border-t border-sky-100">
          {invitations.map((invitation) => (
            <li key={invitation.id} className="py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sky-900 truncate">{invitation.email}</p>
                <p className="text-xs text-sky-500">
                  {invitation.status}
                  {invitation.status === 'pending' &&
                    ` until ${new Date(invitation.expiresAt).toLocaleDateString()}`}
                  {invitation.canInvite && ', can invite'}
                  {invitation.createdByEmail && `, invited by ${invitation.createdByEmail}`}
                </p>
              </div>
              {invitation.status === 'pending' && (
                <button
                  onClick={() => setRevokeTarget(invitation)}
                  className="px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        isOpen={!!revokeTarget}
        title="Revoke Invitation"
        message={`The link sent to ${revokeTarget?.email} will stop working.`}
        confirmText="Revoke"
        onConfirm={handleRevoke}
        onCancel={() => setRevokeTarget(null)}
        isDestructive
      />
    </section>
  );
}
