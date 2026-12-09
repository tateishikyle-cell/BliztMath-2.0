import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Delete,
  KeyRound,
  Lock,
  LockOpen,
  RotateCcw,
  Send,
  StopCircle,
  Trophy,
  X,
} from 'lucide-react';
import { PublicSpecialEventState } from '../types/game';
import { getCountdownPoints, previewCountdownExpression } from '../utils/countdownParser';
import { soundFX } from '../utils/sound';
import { MatchCountdown } from './MatchCountdown';

interface SpecialEventArenaProps {
  event: PublicSpecialEventState;
  myClientId: string;
  canManage: boolean;
  feedbackMsg?: { type: 'success' | 'error'; text: string } | null;
  clueResultMsg?: { lockId: string; ok: boolean; message: string } | null;
  onSubmitSafeGuess: (eventId: string, guess: string) => void;
  onUnlockSafeClue: (eventId: string, lockId: string, answer: number) => void;
  onSubmitCountdown: (eventId: string, expression: string) => void;
  onEndEvent: (eventId: string) => void;
  onDismissEvent: (eventId: string) => void;
  onCloseView?: () => void;
}

export function SpecialEventArena({
  event,
  myClientId,
  canManage,
  feedbackMsg,
  clueResultMsg,
  onSubmitSafeGuess,
  onUnlockSafeClue,
  onSubmitCountdown,
  onEndEvent,
  onDismissEvent,
  onCloseView,
}: SpecialEventArenaProps) {
  const isEnded = event.status === 'ended';

  // Safe Cracker state
  const [safeGuess, setSafeGuess] = useState('');
  const [clueInputs, setClueInputs] = useState<Record<string, string>>({});

  // Countdown Numbers state
  const [countdownExpr, setCountdownExpr] = useState('');

  useEffect(() => {
    setSafeGuess('');
    setClueInputs({});
    setCountdownExpr('');
  }, [event.eventId]);

  const codeLength = event.safeConfig?.codeLength ?? 4;
  const safeAttempts = event.safeConfig?.myAttempts ?? [];
  const hasCrackedSafe = Boolean(safeAttempts.some((a) => a.cracked));

  const tileValues = useMemo(
    () => (event.countdownConfig?.tiles ?? []).map((t) => t.value),
    [event.countdownConfig?.tiles]
  );

  const countdownPreview = useMemo(() => {
    if (event.type !== 'countdown_numbers') return null;
    if (!countdownExpr.trim()) return null;
    return previewCountdownExpression(countdownExpr, tileValues);
  }, [event.type, countdownExpr, tileValues]);

  // Determine how many instances of each tile value are already used in countdownExpr
  const usedTileCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    if (event.type !== 'countdown_numbers') return counts;
    const matches = countdownExpr.match(/\d+/g) || [];
    for (const m of matches) {
      const n = Number(m);
      counts[n] = (counts[n] || 0) + 1;
    }
    return counts;
  }, [event.type, countdownExpr]);

  const tileRemainingState = useMemo(() => {
    const usedSoFar: Record<number, number> = {};
    return (event.countdownConfig?.tiles ?? []).map((tile) => {
      const seen = usedSoFar[tile.value] || 0;
      const totalUsed = usedTileCounts[tile.value] || 0;
      const isUsed = seen < totalUsed;
      usedSoFar[tile.value] = seen + 1;
      return { tile, isUsed };
    });
  }, [event.countdownConfig?.tiles, usedTileCounts]);

  const handleAppendCountdownToken = (token: string, isNumber: boolean) => {
    if (isEnded) return;
    soundFX.playClick();
    setCountdownExpr((prev) => {
      const trimmed = prev.trimEnd();
      if (!trimmed) return token;
      const lastChar = trimmed[trimmed.length - 1];
      if (isNumber && /\d|\)/.test(lastChar)) {
        return `${trimmed} × ${token}`;
      }
      if (!isNumber && token === '(' && /\d|\)/.test(lastChar)) {
        return `${trimmed} × (`;
      }
      if (!isNumber && token !== '(' && token !== ')') {
        return `${trimmed} ${token} `;
      }
      return `${trimmed}${trimmed.endsWith(' ') || token === ')' ? '' : ' '}${token}`;
    });
  };

  const handleSafeSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isEnded || hasCrackedSafe) return;
    const clean = safeGuess.replace(/\D/g, '').slice(0, codeLength);
    if (clean.length !== codeLength) return;
    soundFX.playClick();
    onSubmitSafeGuess(event.eventId, clean);
    setSafeGuess('');
  };

  const handleCountdownFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isEnded || !countdownPreview?.ok || countdownPreview.value === undefined) return;
    soundFX.playClick();
    onSubmitCountdown(event.eventId, countdownExpr);
  };

  const previewDiff =
    countdownPreview?.ok &&
    countdownPreview.value !== undefined &&
    event.countdownConfig
      ? Math.abs(countdownPreview.value - event.countdownConfig.target)
      : null;
  const previewPoints = previewDiff !== null ? getCountdownPoints(previewDiff) : 0;

  return (
    <section
      aria-label={event.title}
      className="rounded-2xl border border-amber-200 bg-white p-6 sm:p-7 space-y-6 shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-600">
            <span>{event.scope === 'global' ? 'Global Event' : `Room ${event.roomId ?? ''} Event`}</span>
            <span aria-hidden="true">·</span>
            <span>{event.type === 'safe_crack' ? 'Safe Cracker' : 'Countdown Numbers'}</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-500 font-normal">Started by {event.startedBy}</span>
          </div>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900 tracking-tight truncate">
            {event.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {event.status === 'active' ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 font-mono text-sm font-extrabold tabular-nums">
              <MatchCountdown
                endsAt={event.endsAt}
                suffix="s left"
                normalClassName="text-amber-600"
                urgentClassName="text-rose-600"
              />
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-extrabold text-emerald-700">
              Event Ended
            </div>
          )}

          {canManage && event.status === 'active' && (
            <button
              type="button"
              onClick={() => onEndEvent(event.eventId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors"
            >
              <StopCircle className="h-3.5 w-3.5" />
              <span>End Event</span>
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => onDismissEvent(event.eventId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}

          {onCloseView && (
            <button
              type="button"
              onClick={onCloseView}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              Minimize
            </button>
          )}
        </div>
      </div>

      {feedbackMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedbackMsg.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {feedbackMsg.text}
        </div>
      )}

      {/* MAIN GAMEPLAY AREA */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-6">
          {event.type === 'safe_crack' && event.safeConfig && (
            <>
              {event.safeConfig.revealedCode ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{hasCrackedSafe ? 'You Cracked the Safe!' : 'Vault Combination Revealed'}</span>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {event.safeConfig.revealedCode.split('').map((digit, idx) => (
                      <span
                        key={idx}
                        className="inline-flex h-12 w-11 items-center justify-center rounded-xl border border-emerald-300 bg-white font-mono text-2xl font-extrabold text-emerald-700 tabular-nums shadow-2xs"
                      >
                        {digit}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSafeSubmit} className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Enter {codeLength}-Digit Combination
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {safeAttempts.length}/40 attempts
                    </span>
                  </div>

                  {/* Digit Slots Preview + Input */}
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={codeLength}
                      value={safeGuess}
                      onChange={(e) => setSafeGuess(e.target.value.replace(/\D/g, '').slice(0, codeLength))}
                      placeholder={'0'.repeat(codeLength)}
                      className="flex-1 min-w-[180px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 font-mono text-2xl font-extrabold tracking-[0.45em] text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none tabular-nums"
                    />
                    <button
                      type="submit"
                      disabled={safeGuess.length !== codeLength || isEnded}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FACC15] to-[#F59E0B] hover:from-[#FDE047] hover:to-[#FACC15] px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-xs transition-all disabled:opacity-50"
                    >
                      <KeyRound className="h-4 w-4" />
                      <span>Try Code</span>
                    </button>
                  </div>

                  {/* Quick On-Screen Keypad */}
                  <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          if (safeGuess.length < codeLength) {
                            soundFX.playClick();
                            setSafeGuess((prev) => `${prev}${d}`.slice(0, codeLength));
                          }
                        }}
                        className="rounded-lg border border-slate-200 bg-[#F8FAFC] py-2.5 font-mono text-sm font-bold text-slate-900 hover:border-amber-300 hover:bg-amber-50 transition-colors"
                      >
                        {d}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSafeGuess((prev) => prev.slice(0, -1))}
                      aria-label="Backspace digit"
                      className="col-span-3 sm:col-span-2 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                    >
                      <Delete className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              )}

              {/* Guess History */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">Attempt History</span>
                  <span>Green = exact spot · Amber = wrong spot</span>
                </div>
                {safeAttempts.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-5 text-center text-xs text-slate-500">
                    No guesses yet. Solve the clue locks on the right or test a {codeLength}-digit combination above.
                  </p>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {[...safeAttempts].reverse().map((attempt, idx) => (
                      <div
                        key={`${attempt.submittedAt}-${idx}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2">
                          {attempt.guess.split('').map((ch, dIdx) => {
                            const status = attempt.feedback[dIdx];
                            const colorCls =
                              status === 'exact'
                                ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                                : status === 'present'
                                  ? 'border-amber-300 bg-amber-100 text-amber-800'
                                  : 'border-slate-200 bg-white text-slate-500';
                            return (
                              <span
                                key={dIdx}
                                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border font-mono text-base font-extrabold tabular-nums ${colorCls}`}
                              >
                                {ch}
                              </span>
                            );
                          })}
                        </div>
                        <div className="text-right text-xs tabular-nums">
                          {attempt.cracked ? (
                            <span className="font-bold text-emerald-600">Unlocked!</span>
                          ) : (
                            <span className="text-slate-500">
                              <strong className="text-emerald-600">{attempt.exactCount}</strong> exact ·{' '}
                              <strong className="text-amber-600">{attempt.presentCount}</strong> misplaced
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {event.type === 'countdown_numbers' && event.countdownConfig && (
            <>
              {/* Target Banner */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-[#FFFCF4] p-5">
                <div>
                  <div className="text-xs font-semibold text-slate-500">Target Number</div>
                  <div className="mt-1 font-mono text-5xl font-extrabold tracking-tight text-amber-600 tabular-nums">
                    {event.countdownConfig.target}
                  </div>
                </div>
                <div className="text-right text-xs text-slate-600 space-y-1">
                  <div>Exact = <strong className="text-emerald-600">10 pts</strong></div>
                  <div>Within 5 = <strong className="text-amber-600">7 pts</strong> · Within 10 = <strong className="text-sky-600">5 pts</strong></div>
                  <div>Positive exact integers only</div>
                </div>
              </div>

              {/* 6 Number Tiles */}
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-700">
                  Available Number Tiles (click to add — each used once)
                </div>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                  {tileRemainingState.map(({ tile, isUsed }) => (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={isUsed || isEnded}
                      onClick={() => handleAppendCountdownToken(String(tile.value), true)}
                      className={`rounded-xl border py-3.5 font-mono text-xl font-extrabold tabular-nums transition-all ${
                        isUsed || isEnded
                          ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                          : tile.kind === 'large'
                            ? 'border-amber-300 bg-[#FFF9E6] text-amber-700 hover:bg-amber-100'
                            : 'border-slate-200 bg-white text-slate-900 hover:border-sky-300 hover:bg-sky-50 shadow-2xs'
                      }`}
                    >
                      {tile.value}
                    </button>
                  ))}
                </div>
              </div>

              {/* Expression Builder + Live Preview */}
              <form onSubmit={handleCountdownFormSubmit} className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: '+', val: '+' },
                    { label: '−', val: '-' },
                    { label: '×', val: '*' },
                    { label: '÷', val: '/' },
                    { label: '(', val: '(' },
                    { label: ')', val: ')' },
                  ].map((op) => (
                    <button
                      key={op.val}
                      type="button"
                      disabled={isEnded}
                      onClick={() => handleAppendCountdownToken(op.val, false)}
                      className="min-w-[44px] rounded-lg border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 font-mono text-base font-extrabold text-slate-800 hover:border-amber-300 hover:bg-amber-50 transition-colors disabled:opacity-40"
                    >
                      {op.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={isEnded || !countdownExpr}
                    onClick={() => setCountdownExpr((prev) => prev.trimEnd().slice(0, -1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Delete className="h-3.5 w-3.5" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    disabled={isEnded || !countdownExpr}
                    onClick={() => setCountdownExpr('')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-3">
                  <input
                    type="text"
                    disabled={isEnded}
                    value={countdownExpr}
                    onChange={(e) => setCountdownExpr(e.target.value)}
                    placeholder="e.g. (100 + 25) * 3 - 7"
                    className="flex-1 min-w-[220px] rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 font-mono text-base font-bold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={isEnded || !countdownPreview?.ok}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FACC15] to-[#F59E0B] hover:from-[#FDE047] hover:to-[#FACC15] px-6 py-3 text-sm font-extrabold text-slate-950 shadow-xs transition-all disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    <span>Submit Answer</span>
                  </button>
                </div>

                {countdownPreview && (
                  <div
                    className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
                      countdownPreview.ok
                        ? previewDiff === 0
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-sky-200 bg-sky-50 text-sky-800'
                        : 'border-rose-200 bg-rose-50 text-rose-700'
                    }`}
                  >
                    {countdownPreview.ok && countdownPreview.value !== undefined ? (
                      <span className="font-mono tabular-nums">
                        Result = <strong>{countdownPreview.value}</strong> ·{' '}
                        {previewDiff === 0
                          ? 'Exact target! (+10 pts)'
                          : `${previewDiff} away from ${event.countdownConfig.target}${
                              previewPoints > 0 ? ` (+${previewPoints} pts)` : ' (outside 10)'
                            }`}
                      </span>
                    ) : (
                      <span>{countdownPreview.message}</span>
                    )}
                  </div>
                )}
              </form>

              {/* My Best Score */}
              {event.countdownConfig.myBestValue !== null && (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    Your Best:{' '}
                    <strong className="font-mono text-slate-900">
                      {event.countdownConfig.myBestExpression} = {event.countdownConfig.myBestValue}
                    </strong>{' '}
                    ({event.countdownConfig.myBestDiff === 0
                      ? 'exact'
                      : `${event.countdownConfig.myBestDiff} away`})
                  </span>
                  <span className="font-mono font-extrabold text-amber-600">
                    {event.countdownConfig.myPoints} pts
                  </span>
                </div>
              )}

              {/* End-of-round Official Solution Reveal */}
              {isEnded && event.countdownConfig.revealedSolutionExpression && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                    <Calculator className="h-4 w-4" />
                    <span>
                      Official Solution ({event.countdownConfig.revealedSolutionValue})
                    </span>
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900">
                    {event.countdownConfig.revealedSolutionExpression} ={' '}
                    {event.countdownConfig.revealedSolutionValue}
                  </div>
                  {event.countdownConfig.revealedSolutionSteps &&
                    event.countdownConfig.revealedSolutionSteps.length > 0 && (
                      <div className="text-xs text-slate-600 space-y-0.5 font-mono">
                        {event.countdownConfig.revealedSolutionSteps.map((step, i) => (
                          <div key={i}>• {step}</div>
                        ))}
                      </div>
                    )}
                </div>
              )}
            </>
          )}
        </div>

        {/* RIGHT SIDEBAR: Clue Locks (Safe Cracker) + Live Standings */}
        <div className="lg:col-span-5 space-y-6">
          {event.type === 'safe_crack' && event.safeConfig && (
            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-600">
                Math Clue Locks
              </div>
              {event.safeConfig.clueLocks.map((lock) => {
                const lockMsg =
                  clueResultMsg && clueResultMsg.lockId === lock.id ? clueResultMsg : null;
                return (
                  <div
                    key={lock.id}
                    className={`rounded-xl border p-4 space-y-2.5 ${
                      lock.unlocked
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-slate-200 bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className={lock.unlocked ? 'text-emerald-700' : 'text-slate-900'}>
                        {lock.label}
                      </span>
                      {lock.unlocked ? (
                        <LockOpen className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </div>

                    {lock.unlocked && lock.clueText ? (
                      <p className="text-xs font-semibold text-emerald-800 leading-relaxed">
                        {lock.clueText}
                      </p>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const raw = (clueInputs[lock.id] || '').trim();
                          if (!raw) return;
                          const parsed = Number(raw);
                          if (!Number.isFinite(parsed)) return;
                          onUnlockSafeClue(event.eventId, lock.id, parsed);
                        }}
                        className="space-y-2"
                      >
                        <div className="text-xs text-slate-700 font-mono">{lock.prompt}</div>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            value={clueInputs[lock.id] ?? ''}
                            onChange={(e) =>
                              setClueInputs((prev) => ({ ...prev, [lock.id]: e.target.value }))
                            }
                            placeholder="Answer"
                            className="w-28 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={isEnded}
                            className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-sky-600 transition-colors disabled:opacity-50"
                          >
                            Unlock Clue
                          </button>
                        </div>
                        {lockMsg && !lockMsg.ok && (
                          <div className="text-[11px] font-semibold text-rose-600">
                            {lockMsg.message}
                          </div>
                        )}
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Event Standings */}
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 text-amber-600" />
                <span>Event Standings ({event.leaderboard.length})</span>
              </span>
              <span className="text-slate-500 font-normal">Live updates</span>
            </div>

            {event.leaderboard.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                Submit a guess or answer to appear on the event board.
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {event.leaderboard.map((entry, idx) => {
                  const isMe = entry.clientId === myClientId;
                  return (
                    <div
                      key={entry.clientId}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className={`font-bold truncate ${isMe ? 'text-amber-600' : 'text-slate-900'}`}>
                          #{idx + 1} · {entry.username} {isMe ? '(You)' : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {event.type === 'safe_crack'
                            ? entry.cracked
                              ? `Cracked in ${Math.round((entry.crackedAtMs ?? 0) / 100) / 10}s (${entry.attemptsCount} tries)`
                              : `${entry.bestExactCount}/${codeLength} exact · ${entry.attemptsCount} tries`
                            : entry.bestDiff !== null
                              ? entry.bestDiff === 0
                                ? `Exact (${entry.bestValue})`
                                : `${entry.bestValue} (${entry.bestDiff} away)`
                              : `${entry.attemptsCount} tries`}
                        </div>
                      </div>
                      <div className="font-mono text-sm font-extrabold text-amber-600 tabular-nums shrink-0">
                        {entry.pointsAwarded} pts
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
