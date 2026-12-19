import React, { useEffect, useState } from 'react';
import { fetchAuthMe } from '../utils/account-sync';
import { passwordProblem } from '../utils/password';
import { Lock } from 'lucide-react';

export const AccountPasswordCard: React.FC = () => {
  const [available, setAvailable] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchAuthMe().then((me) => {
      if (!me?.user || !me.providers?.password) return;
      setAvailable(true);
      setHasPassword(Boolean(me.user.hasPassword));
    });
  }, []);

  if (!available) return null;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, password }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error || 'The password could not be saved.');
        return;
      }
      setHasPassword(true);
      setCurrentPassword('');
      setPassword('');
      setConfirm('');
      setMessage('Password saved. Use it the next time you sign in.');
    } catch {
      setError('The password could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void save(event)} className="border border-slate-100 rounded-xl p-4 flex flex-col gap-3">
      <span className="text-xs font-bold text-slate-800 uppercase tracking-widest font-mono flex items-center gap-1.5">
        <Lock className="w-4 h-4 text-blue-600" />
        Account password
      </span>
      <p className="text-[11px] text-slate-500 leading-relaxed">
        {hasPassword
          ? 'Change the password for this account. Your saved books stay with the account.'
          : 'Set a password so you can sign in without waiting for an email code. Your books stay with this account.'}
      </p>
      {hasPassword && (
        <input
          type="password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          placeholder="Current password"
          autoComplete="current-password"
          className="border border-slate-200 bg-slate-50 rounded-lg p-2.5 text-xs outline-none focus:border-blue-500"
        />
      )}
      <input
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="New password"
        autoComplete="new-password"
        className="border border-slate-200 bg-slate-50 rounded-lg p-2.5 text-xs outline-none focus:border-blue-500"
      />
      <input
        type="password"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        placeholder="Confirm new password"
        autoComplete="new-password"
        className="border border-slate-200 bg-slate-50 rounded-lg p-2.5 text-xs outline-none focus:border-blue-500"
      />
      {error && <p className="text-[11px] text-red-600">{error}</p>}
      {message && <p className="text-[11px] text-emerald-700">{message}</p>}
      <button
        type="submit"
        disabled={busy}
        className="self-start bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg text-xs cursor-pointer disabled:opacity-60"
      >
        {busy ? 'Saving…' : hasPassword ? 'Change password' : 'Save password'}
      </button>
    </form>
  );
};
