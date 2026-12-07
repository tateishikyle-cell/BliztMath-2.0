import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import { AccountUser } from '../types/game';

interface AdminCodeGateModalProps {
  isOpen: boolean;
  mode: 'unlock' | 'setup';
  username: string;
  authToken: string | null;
  onClose: () => void;
  onActivated: (user: AccountUser) => void;
}

export function AdminCodeGateModal({
  isOpen,
  mode,
  username,
  authToken,
  onClose,
  onActivated,
}: AdminCodeGateModalProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setCode('');
      setError(null);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen, mode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError('Enter the verification code.');
      return;
    }
    if (mode === 'setup' && trimmed.length < 4) {
      setError('Verification code must be at least 4 characters.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const endpoint = mode === 'setup' ? '/api/admin/claim-code' : '/api/admin/unlock';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ code: trimmed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.message || 'Verification failed.');
        return;
      }
      if (data?.user) {
        onActivated(data.user as AccountUser);
      }
      onClose();
    } catch {
      setError('Network error verifying admin access.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-gate-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-[#131C2E] p-6 sm:p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
              <ShieldCheck className="h-4 w-4" />
              <span>
                {mode === 'setup' ? 'Owner Gate One-Time Setup' : 'Admin Verification'}
              </span>
            </div>
            <h2 id="admin-gate-title" className="mt-1 text-xl font-extrabold text-white">
              {mode === 'setup' ? 'Bind Owner Admin Gate' : 'Enter Admin Activation Code'}
            </h2>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              {mode === 'setup'
                ? `Set your personal secondary admin code for ${username}. Once bound, only ${username} will see this verification step.`
                : `Account ${username} is eligible for Admin Mode. Enter your secondary activation code to enable admin features.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin verification"
            className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="admin-gate-code-input"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              {mode === 'setup' ? 'Secondary Verification Code' : 'Activation Code'}
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400" />
              <input
                ref={inputRef}
                id="admin-gate-code-input"
                type="password"
                autoComplete="off"
                maxLength={128}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={
                  mode === 'setup'
                    ? 'Enter your chosen secondary code'
                    : 'Enter 6-character / numeric activation code'
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1120] py-3 pl-10 pr-4 font-mono text-base font-bold tracking-widest text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300">
              {error}
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-white/15 bg-[#0B1120] py-3 text-xs font-bold text-slate-300 hover:bg-white/5 hover:text-white transition-colors"
            >
              Stay Normal User
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-amber-400 py-3 text-xs font-extrabold text-slate-950 hover:bg-amber-300 transition-colors disabled:opacity-60"
            >
              {submitting
                ? 'Verifying…'
                : mode === 'setup'
                  ? 'Bind & Activate'
                  : 'Activate Admin Mode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
