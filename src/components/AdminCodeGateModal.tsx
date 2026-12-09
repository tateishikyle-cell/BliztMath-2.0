import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import { AccountUser } from '../types/game';
import { getOrCreateDeviceId } from '../utils/deviceId';

interface AdminCodeGateModalProps {
  isOpen: boolean;
  mode: 'unlock' | 'setup';
  username: string;
  authToken: string | null;
  envCodeConfigured?: boolean;
  onClose: () => void;
  onActivated: (user: AccountUser) => void;
}

export function AdminCodeGateModal({
  isOpen,
  mode,
  username,
  authToken,
  envCodeConfigured = false,
  onClose,
  onActivated,
}: AdminCodeGateModalProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [effectiveMode, setEffectiveMode] = useState<'unlock' | 'setup'>(mode);
  const [liveEnvConfigured, setLiveEnvConfigured] = useState(envCodeConfigured);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEffectiveMode(mode);
  }, [mode]);

  useEffect(() => {
    setLiveEnvConfigured(envCodeConfigured);
  }, [envCodeConfigured]);

  useEffect(() => {
    if (!isOpen) return;
    setCode('');
    setError(null);
    window.setTimeout(() => inputRef.current?.focus(), 40);

    let cancelled = false;
    fetch('/api/admin/status', { method: 'GET', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((status) => {
        if (cancelled || !status) return;
        if (typeof status.adminSetupRequired === 'boolean') {
          setEffectiveMode(status.adminSetupRequired ? 'setup' : 'unlock');
        }
        if (typeof status.envConfigured === 'boolean') {
          setLiveEnvConfigured(status.envConfigured);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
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
      setError('Enter the admin passcode.');
      return;
    }
    if (effectiveMode === 'setup' && trimmed.length < 4) {
      setError('Admin passcode must be at least 4 characters.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const endpoint = effectiveMode === 'setup' ? '/api/admin/claim-code' : '/api/admin/unlock';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': getOrCreateDeviceId(),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ code: trimmed }),
      });
      const rawText = await res.text().catch(() => '');
      let data: Record<string, unknown> | null = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          data = null;
        }
      }
      if (!res.ok) {
        const msg = typeof data?.message === 'string' ? data.message : '';
        if (msg === 'Invalid admin passcode.' && liveEnvConfigured) {
          setError(
            'Invalid admin passcode. Update ADMIN_ACCESS_CODE in Settings (gear icon) → Secrets, or remove it from Secrets.'
          );
        } else {
          setError(msg || `Verification failed (HTTP ${res.status}).`);
        }
        return;
      }
      if (data?.user) {
        onActivated(data.user as AccountUser);
      }
      onClose();
    } catch {
      setError('Network error verifying admin passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 px-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-gate-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 sm:p-7 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600">
              <ShieldCheck className="h-4 w-4" />
              <span>{effectiveMode === 'setup' ? 'Initial Admin Setup' : 'Admin Passcode'}</span>
            </div>
            <h2 id="admin-gate-title" className="mt-1 text-xl font-extrabold text-slate-900">
              {effectiveMode === 'setup' ? 'Set Admin Passcode' : 'Activate Admin Mode'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              {effectiveMode === 'setup' && !liveEnvConfigured
                ? `Choose an admin passcode (4+ characters) to activate Admin Mode for ${username} and future logins.`
                : `Enter the admin passcode to give ${username} Admin Mode.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin passcode dialog"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="admin-gate-code-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Admin Passcode
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-600" />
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
                placeholder="Enter admin passcode"
                className="w-full rounded-xl border border-slate-200 bg-[#FFFCF4] py-3 pl-10 pr-4 font-mono text-base font-bold tracking-widest text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 bg-[#F8FAFC] py-3 text-xs font-bold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-gradient-to-r from-[#FACC15] to-[#F59E0B] hover:from-[#FDE047] hover:to-[#FACC15] py-3 text-xs font-extrabold text-slate-950 shadow-xs transition-all disabled:opacity-60"
            >
              {submitting ? 'Checking…' : 'Activate Admin Mode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
