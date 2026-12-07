import React, { memo, useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { AccountUser } from '../types/game';

interface AccountAdminCodeBoxProps {
  accountUser: AccountUser;
  authToken: string | null;
  adminSetupRequired: boolean;
  onAdminUnlocked: (user: AccountUser) => void;
  onOpenAdminStats: () => void;
}

export const AccountAdminCodeBox = memo(function AccountAdminCodeBox({
  accountUser,
  authToken,
  adminSetupRequired,
  onAdminUnlocked,
  onOpenAdminStats,
}: AccountAdminCodeBoxProps) {
  const [codeInput, setCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    setCodeInput('');
    setFeedback(null);
  }, [accountUser.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = codeInput.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', text: 'Enter an admin code.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const endpoint = adminSetupRequired ? '/api/admin/claim-code' : '/api/admin/unlock';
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
        setFeedback({
          type: 'error',
          text: data?.message || 'Unable to verify admin code.',
        });
        return;
      }

      if (data?.user) {
        onAdminUnlocked(data.user as AccountUser);
        setCodeInput('');
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error verifying admin code.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (accountUser.isAdmin) {
    return (
      <div className="border-t border-white/10 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 font-bold text-amber-400">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Admin Mode Active</span>
          </div>
          <div className="text-[11px] text-slate-400">
            Press <kbd className="rounded border border-white/20 bg-[#131C2E] px-1 py-0.5 font-mono text-[10px] font-bold text-white">Space</kbd> in a round for instant answer.
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAdminStats}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/25 transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Edit Stats</span>
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="border-t border-white/10 pt-3 space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor="lobby-admin-code" className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
          <KeyRound className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span>Admin Code</span>
        </label>
        {feedback && (
          <span
            className={
              feedback.type === 'error'
                ? 'font-semibold text-rose-400'
                : 'font-semibold text-emerald-400'
            }
          >
            {feedback.text}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          id="lobby-admin-code"
          type="password"
          autoComplete="off"
          value={codeInput}
          onChange={(e) => {
            setCodeInput(e.target.value);
            if (feedback) setFeedback(null);
          }}
          placeholder={adminSetupRequired ? 'Enter code to set & unlock' : 'Enter admin code'}
          className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#131C2E] px-3 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg border border-white/15 bg-[#131C2E] px-3 py-1.5 text-xs font-bold text-white hover:border-amber-400/50 hover:text-amber-300 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
        >
          {submitting ? 'Checking…' : 'Unlock'}
        </button>
      </div>
    </form>
  );
});
