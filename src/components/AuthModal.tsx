import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, User, X } from 'lucide-react';
import { AccountUser } from '../types/game';
import { adoptServerDeviceId, getOrCreateDeviceId } from '../utils/deviceId';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  initialError?: string | null;
  adminSetupRequired?: boolean;
  envCodeConfigured?: boolean;
  onClose: () => void;
  onDeviceBanned?: (payload: { message: string; reason?: string | null; deviceId?: string }) => void;
  onSuccess: (
    token: string,
    user: AccountUser,
    adminSetupRequired?: boolean,
    envCodeConfigured?: boolean
  ) => void;
}

export function AuthModal({
  isOpen,
  initialMode = 'login',
  initialError = null,
  adminSetupRequired = false,
  envCodeConfigured = false,
  onClose,
  onDeviceBanned,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [adminCode, setAdminCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showAdminCode, setShowAdminCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveSetupRequired, setLiveSetupRequired] = useState(adminSetupRequired);
  const [liveEnvConfigured, setLiveEnvConfigured] = useState(envCodeConfigured);

  const usernameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLiveSetupRequired(adminSetupRequired);
  }, [adminSetupRequired]);

  useEffect(() => {
    setLiveEnvConfigured(envCodeConfigured);
  }, [envCodeConfigured]);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setError(initialError ?? null);
    setPassword('');
    setAdminCode('');
    window.setTimeout(() => usernameRef.current?.focus(), 40);

    let cancelled = false;
    fetch('/api/admin/status', { method: 'GET', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((status) => {
        if (cancelled || !status) return;
        if (typeof status.adminSetupRequired === 'boolean') {
          setLiveSetupRequired(status.adminSetupRequired);
        }
        if (typeof status.envConfigured === 'boolean') {
          setLiveEnvConfigured(status.envConfigured);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialMode, initialError]);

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
    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (typeof document.requestStorageAccess === 'function') {
        await document.requestStorageAccess().catch(() => {});
      }
      const trimmedAdminCode = adminCode.trim();
      const deviceId = getOrCreateDeviceId();
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': deviceId,
        },
        body: JSON.stringify({
          username: cleanUser,
          password,
          ...(trimmedAdminCode ? { adminCode: trimmedAdminCode } : {}),
        }),
      });
      const rawText = await res.text().catch(() => '');
      let data: Record<string, unknown> = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          data = {};
        }
      }
      if (typeof data?.deviceId === 'string') {
        adoptServerDeviceId(data.deviceId);
      }
      if (!res.ok) {
        const serverMsg = typeof data?.message === 'string' ? data.message : '';
        if (res.status === 403 && data?.deviceBanned === true) {
          onDeviceBanned?.({
            message: serverMsg || 'This device has been banned by an admin.',
            reason: typeof data.reason === 'string' ? data.reason : null,
            deviceId: typeof data.deviceId === 'string' ? data.deviceId : deviceId,
          });
          return;
        }
        if (serverMsg === 'Invalid admin passcode.') {
          let latestEnvConfigured = liveEnvConfigured;
          const statusRes = await fetch('/api/admin/status', {
            method: 'GET',
            cache: 'no-store',
          }).catch(() => null);
          const statusData = statusRes && statusRes.ok ? await statusRes.json().catch(() => null) : null;
          if (statusData && typeof statusData.envConfigured === 'boolean') {
            latestEnvConfigured = statusData.envConfigured;
            setLiveEnvConfigured(statusData.envConfigured);
          }
          if (statusData && typeof statusData.adminSetupRequired === 'boolean') {
            setLiveSetupRequired(statusData.adminSetupRequired);
          }
          setError(
            latestEnvConfigured
              ? 'Invalid admin passcode. Update ADMIN_ACCESS_CODE in AI Studio Settings (gear icon) → Secrets, or remove it from Secrets.'
              : 'Invalid admin passcode. Check your passcode or leave it blank for a standard account.'
          );
        } else if (serverMsg) {
          setError(serverMsg);
        } else {
          setError(`Unable to authenticate (HTTP ${res.status}). Please try again.`);
        }
        return;
      }
      if (!data?.token || !data?.user || typeof data.token !== 'string') {
        setError('Unexpected response from server.');
        return;
      }

      onSuccess(
        data.token,
        data.user as AccountUser,
        Boolean(data.adminSetupRequired),
        Boolean(data.envCodeConfigured)
      );
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 px-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-title" className="text-xl font-extrabold text-slate-900">
              {mode === 'login' ? 'Log In to Your Account' : 'Sign In — New Account'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Log in to an existing account or sign in to create a new one to play online matches, track stats, and build personal question sets.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1"
          role="tablist"
          aria-label="Account mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-bold transition-colors ${
              mode === 'login'
                ? 'bg-[#FACC15] text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Log In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-bold transition-colors ${
              mode === 'register'
                ? 'bg-[#FACC15] text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Sign In
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="auth-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Username
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={usernameRef}
                id="auth-username"
                type="text"
                autoComplete="username"
                maxLength={20}
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="3–20 characters (letters, numbers, _)"
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm font-semibold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                maxLength={128}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-11 text-sm font-semibold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 transition-colors"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="auth-admin-code" className="block text-xs font-semibold text-amber-700 mb-1.5">
              Admin Passcode <span className="font-normal text-slate-500">(Optional)</span>
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-600" />
              <input
                id="auth-admin-code"
                type={showAdminCode ? 'text' : 'password'}
                autoComplete="off"
                maxLength={128}
                value={adminCode}
                onChange={(e) => {
                  setAdminCode(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Leave blank for standard account"
                className="w-full rounded-xl border border-amber-200 bg-[#FFFCF4] py-2.5 pl-10 pr-11 font-mono text-sm font-semibold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowAdminCode((prev) => !prev)}
                aria-label={showAdminCode ? 'Hide admin passcode' : 'Show admin passcode'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 transition-colors"
              >
                {showAdminCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {liveSetupRequired && !liveEnvConfigured
                ? 'First-run setup: entering a passcode (4+ characters) here sets it and grants Admin Mode.'
                : 'Enter the admin passcode to give this account Admin Mode.'}
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-gradient-to-r from-[#FACC15] to-[#F59E0B] hover:from-[#FDE047] hover:to-[#FACC15] py-3 text-sm font-extrabold text-slate-950 shadow-xs transition-all disabled:opacity-60"
            >
              {submitting
                ? mode === 'login'
                  ? 'Logging In…'
                  : 'Signing In…'
                : mode === 'login'
                  ? 'Log In'
                  : 'Sign In'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              Continue as Guest (Solo Only)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
