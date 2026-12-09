import React, { useEffect, useState } from 'react';
import {
  Flame,
  Gauge,
  MonitorOff,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Send,
  ShieldCheck,
  StopCircle,
  UserMinus,
  UserX,
} from 'lucide-react';
import {
  AdminCustomQuestionPayload,
  AdminHardQuestionPreset,
  RoomPlayer,
} from '../types/game';

interface AdminLiveControlsProps {
  isSolo: boolean;
  myClientId: string;
  players: RoomPlayer[];
  myScore: number;
  correctCount: number;
  wrongCount: number;
  streak: number;
  onAdjustLiveStats: (next: {
    score: number;
    correctCount: number;
    wrongCount: number;
    streak: number;
  }) => void;
  onSendOpponentEffect: (effect: {
    targetClientId: string;
    lagMs: number;
    frozen: boolean;
    stopped: boolean;
    forcedPreset: AdminHardQuestionPreset | null;
    customQuestion?: AdminCustomQuestionPayload | null;
  }) => void;
  onOpponentAction?: (payload: {
    targetClientId: string;
    action: 'update-score' | 'kick' | 'ban-account' | 'ban-device';
    reason?: string;
    score?: number;
    correctCount?: number;
    wrongCount?: number;
    streak?: number;
  }) => void;
}

const LAG_OPTIONS = [
  { label: 'No Lag', ms: 0 },
  { label: '800ms', ms: 800 },
  { label: '2s Lag', ms: 2000 },
  { label: '4s Lag', ms: 4000 },
  { label: '7s Lag', ms: 7000 },
];

const HARD_PRESETS: Array<{ id: AdminHardQuestionPreset; label: string }> = [
  { id: 'transcendent_percent', label: 'Transcendental %' },
  { id: 'insane_algebra', label: 'Insane Algebra' },
  { id: 'mega_multiply', label: '4-Digit Multiply' },
  { id: 'transcendent_powers', label: 'Power Chains' },
];

export function AdminLiveControls({
  isSolo,
  myClientId,
  players,
  myScore,
  correctCount,
  wrongCount,
  streak,
  onAdjustLiveStats,
  onSendOpponentEffect,
  onOpponentAction,
}: AdminLiveControlsProps) {
  const opponents = players.filter((p) => p.clientId !== myClientId);

  const [scoreDraft, setScoreDraft] = useState(String(myScore));
  const [correctDraft, setCorrectDraft] = useState(String(correctCount));
  const [wrongDraft, setWrongDraft] = useState(String(wrongCount));
  const [streakDraft, setStreakDraft] = useState(String(streak));

  const [targetClientId, setTargetClientId] = useState<string>('ALL');
  const [lagMs, setLagMs] = useState<number>(0);
  const [frozen, setFrozen] = useState<boolean>(false);
  const [stopped, setStopped] = useState<boolean>(false);
  const [forcedPreset, setForcedPreset] = useState<AdminHardQuestionPreset | null>(null);
  const [customExpr, setCustomExpr] = useState('');
  const [customAnswer, setCustomAnswer] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [oppScoreDraft, setOppScoreDraft] = useState('0');
  const [oppCorrectDraft, setOppCorrectDraft] = useState('0');
  const [oppWrongDraft, setOppWrongDraft] = useState('0');
  const [oppStreakDraft, setOppStreakDraft] = useState('0');
  const [liveBanReason, setLiveBanReason] = useState('');

  useEffect(() => {
    setScoreDraft(String(myScore));
    setCorrectDraft(String(correctCount));
    setWrongDraft(String(wrongCount));
    setStreakDraft(String(streak));
  }, [myScore, correctCount, wrongCount, streak]);

  const handleApplyLiveStats = (e: React.FormEvent) => {
    e.preventDefault();
    const nextScore = Math.round(Number(scoreDraft) || 0);
    const nextCorrect = Math.max(0, Math.round(Number(correctDraft) || 0));
    const nextWrong = Math.max(0, Math.round(Number(wrongDraft) || 0));
    const nextStreak = Math.max(0, Math.round(Number(streakDraft) || 0));
    onAdjustLiveStats({
      score: nextScore,
      correctCount: nextCorrect,
      wrongCount: nextWrong,
      streak: nextStreak,
    });
    setStatusNote('Live round stats applied.');
  };

  const pushEffect = (overrides: {
    targetClientId?: string;
    lagMs?: number;
    frozen?: boolean;
    stopped?: boolean;
    forcedPreset?: AdminHardQuestionPreset | null;
    customQuestion?: AdminCustomQuestionPayload | null;
    note?: string;
  }) => {
    const nextTarget = overrides.targetClientId ?? targetClientId;
    const nextLag = overrides.lagMs ?? lagMs;
    const nextFrozen = overrides.frozen ?? frozen;
    const nextStopped = overrides.stopped ?? stopped;
    const nextPreset =
      overrides.forcedPreset !== undefined ? overrides.forcedPreset : forcedPreset;

    setLagMs(nextLag);
    setFrozen(nextFrozen);
    setStopped(nextStopped);
    setForcedPreset(nextPreset);
    onSendOpponentEffect({
      targetClientId: nextTarget,
      lagMs: nextLag,
      frozen: nextFrozen,
      stopped: nextStopped,
      forcedPreset: nextPreset,
      customQuestion: overrides.customQuestion ?? null,
    });
    if (overrides.note) {
      setStatusNote(overrides.note);
    }
  };

  const handleSendCustomQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const expr = customExpr.trim();
    const parsedAns = Number(customAnswer.trim());
    if (!expr) {
      setCustomError('Enter a question prompt.');
      return;
    }
    if (!customAnswer.trim() || !Number.isFinite(parsedAns)) {
      setCustomError('Enter a valid numeric answer (integers or decimals).');
      return;
    }
    setCustomError(null);
    pushEffect({
      forcedPreset: 'custom',
      customQuestion: { expression: expr, answer: parsedAns },
      note: 'Custom question sent to opponent.',
    });
  };

  const handleFillTranscendentSample = () => {
    const sampleBases = [742, 1250, 1890, 2640, 3140];
    const base = sampleBases[Math.floor(Math.random() * sampleBases.length)];
    const ans = Math.round(((Math.PI * Math.E) / 100) * base * 100) / 100;
    setCustomExpr(`Round to 2 decimal places: What is (π × e)% of ${base}?`);
    setCustomAnswer(String(ans));
    setCustomError(null);
  };

  return (
    <section className="rounded-2xl border border-amber-200 bg-white p-5 sm:p-6 shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-600">
          <ShieldCheck className="h-4 w-4" />
          <span>Admin Match Controls</span>
        </div>
        {statusNote && <span className="text-xs font-semibold text-emerald-600">{statusNote}</span>}
      </div>

      {/* Live Score / Correct / Wrong / Streak Override */}
      <form onSubmit={handleApplyLiveStats} className="space-y-2.5">
        <div className="text-xs font-semibold text-slate-700">
          Edit Live Round Stats (Correct / Wrong / Score / Streak)
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 items-end">
          <label className="block space-y-1">
            <span className="block text-[11px] font-medium text-slate-500">Score</span>
            <input
              type="number"
              value={scoreDraft}
              onChange={(e) => setScoreDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-sm font-bold text-slate-900 focus:border-amber-400 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-[11px] font-medium text-slate-500">Correct</span>
            <input
              type="number"
              min={0}
              value={correctDraft}
              onChange={(e) => setCorrectDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-sm font-bold text-emerald-600 focus:border-amber-400 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-[11px] font-medium text-slate-500">Wrong</span>
            <input
              type="number"
              min={0}
              value={wrongDraft}
              onChange={(e) => setWrongDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-sm font-bold text-rose-600 focus:border-amber-400 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-[11px] font-medium text-slate-500">Streak</span>
            <input
              type="number"
              min={0}
              value={streakDraft}
              onChange={(e) => setStreakDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-sm font-bold text-sky-600 focus:border-amber-400 focus:bg-white focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="rounded-lg bg-[#FACC15] px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-[#FDE047] transition-colors h-[38px] shadow-2xs"
          >
            Apply Live
          </button>
        </div>
      </form>

      {/* Online Opponent Controls */}
      {!isSolo && (
        <div className="border-t border-slate-200 pt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Online Opponent Controls
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="admin-target-opponent" className="text-xs text-slate-500">
                Target:
              </label>
              <select
                id="admin-target-opponent"
                value={targetClientId}
                onChange={(e) => setTargetClientId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
              >
                <option value="ALL">
                  All Opponents ({opponents.length})
                </option>
                {opponents.map((op) => (
                  <option key={op.clientId} value={op.clientId}>
                    {op.name} ({op.score} pts)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  pushEffect({
                    targetClientId: 'ALL',
                    lagMs: 0,
                    frozen: false,
                    stopped: false,
                    forcedPreset: null,
                    customQuestion: null,
                    note: 'All opponent effects cleared.',
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset All</span>
              </button>
            </div>
          </div>

          {opponents.length === 0 ? (
            <p className="text-xs text-slate-500">
              No opponents are currently in this room. Invite another player to control lag, play status, and questions.
            </p>
          ) : (
            <div className="space-y-4">
              {/* Lag & Freeze/Stop Row */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Gauge className="h-3.5 w-3.5 text-amber-600" />
                    <span>Opponent Lag Delay</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {LAG_OPTIONS.map((opt) => (
                      <button
                        key={opt.ms}
                        type="button"
                        onClick={() =>
                          pushEffect({
                            lagMs: opt.ms,
                            note: opt.ms === 0 ? 'Opponent lag disabled.' : `Opponent lag set to ${opt.label}.`,
                          })
                        }
                        className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold transition-colors ${
                          lagMs === opt.ms
                            ? 'bg-[#FACC15] text-slate-950 shadow-2xs'
                            : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <PauseCircle className="h-3.5 w-3.5 text-rose-600" />
                    <span>Freeze / Stop Playing</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        pushEffect({
                          frozen: !frozen,
                          note: !frozen ? 'Opponent input frozen.' : 'Opponent input resumed.',
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                        frozen
                          ? 'bg-sky-500 text-white shadow-2xs'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {frozen ? <PlayCircle className="h-3.5 w-3.5" /> : <PauseCircle className="h-3.5 w-3.5" />}
                      <span>{frozen ? 'Unfreeze Input' : 'Freeze Input'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        pushEffect({
                          stopped: !stopped,
                          note: !stopped ? 'Opponent round stopped.' : 'Opponent allowed to play again.',
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                        stopped
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <StopCircle className="h-3.5 w-3.5" />
                      <span>{stopped ? 'Resume Opponent' : 'Stop Playing'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Hard Question Presets */}
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Flame className="h-3.5 w-3.5 text-amber-600" />
                    <span>Give Opponent Hard Questions</span>
                  </div>
                  {forcedPreset && (
                    <button
                      type="button"
                      onClick={() =>
                        pushEffect({
                          forcedPreset: null,
                          customQuestion: null,
                          note: 'Restored normal room questions for opponent.',
                        })
                      }
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                    >
                      Return to Normal
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {HARD_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        pushEffect({
                          forcedPreset: preset.id,
                          customQuestion: null,
                          note: `Sent ${preset.label} questions to opponent.`,
                        })
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                        forcedPreset === preset.id
                          ? 'bg-[#FACC15] text-slate-950 shadow-2xs'
                          : 'border border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:text-slate-900'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleSendCustomQuestion} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <input
                    type="text"
                    maxLength={220}
                    value={customExpr}
                    onChange={(e) => {
                      setCustomExpr(e.target.value);
                      if (customError) setCustomError(null);
                    }}
                    placeholder="Custom question (e.g. Round to 2 decimals: What is (π × e)% of 1250?)"
                    className="sm:col-span-6 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customAnswer}
                    onChange={(e) => {
                      setCustomAnswer(e.target.value);
                      if (customError) setCustomError(null);
                    }}
                    placeholder="Exact answer (e.g. 106.75)"
                    className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:outline-none"
                  />
                  <div className="sm:col-span-3 flex gap-1.5">
                    <button
                      type="button"
                      onClick={handleFillTranscendentSample}
                      title="Fill sample transcendental percentage question"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      π% Sample
                    </button>
                    <button
                      type="submit"
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-sky-500 px-3 py-2 text-xs font-extrabold text-white hover:bg-sky-600 transition-colors whitespace-nowrap shadow-2xs"
                    >
                      <Send className="h-3 w-3" />
                      <span>Send</span>
                    </button>
                  </div>
                </form>
                {customError && <p className="text-xs font-semibold text-rose-600">{customError}</p>}
              </div>

              {onOpponentAction && (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-700">
                      Edit Opponent Live Score / Kick / Separate Bans
                    </div>
                    <span className="text-[11px] text-slate-500">
                      Account ban &amp; device ban act independently
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 items-end">
                    <label className="space-y-1">
                      <span className="block text-[10px] text-slate-500">Score</span>
                      <input
                        type="number"
                        value={oppScoreDraft}
                        onChange={(e) => setOppScoreDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[10px] text-slate-500">Correct</span>
                      <input
                        type="number"
                        min={0}
                        value={oppCorrectDraft}
                        onChange={(e) => setOppCorrectDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-emerald-600"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[10px] text-slate-500">Wrong</span>
                      <input
                        type="number"
                        min={0}
                        value={oppWrongDraft}
                        onChange={(e) => setOppWrongDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-rose-600"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[10px] text-slate-500">Streak</span>
                      <input
                        type="number"
                        min={0}
                        value={oppStreakDraft}
                        onChange={(e) => setOppStreakDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-sky-600"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const targets =
                          targetClientId === 'ALL' ? opponents : opponents.filter((o) => o.clientId === targetClientId);
                        for (const op of targets) {
                          onOpponentAction({
                            targetClientId: op.clientId,
                            action: 'update-score',
                            score: Math.round(Number(oppScoreDraft) || 0),
                            correctCount: Math.max(0, Math.round(Number(oppCorrectDraft) || 0)),
                            wrongCount: Math.max(0, Math.round(Number(oppWrongDraft) || 0)),
                            streak: Math.max(0, Math.round(Number(oppStreakDraft) || 0)),
                          });
                        }
                        setStatusNote('Opponent score updated.');
                      }}
                      className="rounded-lg bg-[#FACC15] px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-[#FDE047] h-[34px] shadow-2xs"
                    >
                      Set Opponent
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targets =
                          targetClientId === 'ALL' ? opponents : opponents.filter((o) => o.clientId === targetClientId);
                        for (const op of targets) {
                          onOpponentAction({
                            targetClientId: op.clientId,
                            action: 'kick',
                          });
                        }
                        setStatusNote('Removed target opponent(s) from room.');
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 h-[34px]"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      <span>Kick</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-3 sm:grid-cols-12 items-center">
                    <input
                      type="text"
                      maxLength={160}
                      value={liveBanReason}
                      onChange={(e) => setLiveBanReason(e.target.value)}
                      placeholder="Optional ban reason..."
                      className="sm:col-span-6 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:outline-none h-[34px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const targets =
                          targetClientId === 'ALL' ? opponents : opponents.filter((o) => o.clientId === targetClientId);
                        for (const op of targets) {
                          onOpponentAction({
                            targetClientId: op.clientId,
                            action: 'ban-account',
                            reason: liveBanReason.trim() || undefined,
                          });
                        }
                        setStatusNote('Banned target account(s) (device unchanged).');
                      }}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 h-[34px] whitespace-nowrap"
                    >
                      <UserX className="h-3.5 w-3.5" />
                      <span>Ban Account</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targets =
                          targetClientId === 'ALL' ? opponents : opponents.filter((o) => o.clientId === targetClientId);
                        for (const op of targets) {
                          onOpponentAction({
                            targetClientId: op.clientId,
                            action: 'ban-device',
                            reason: liveBanReason.trim() || undefined,
                          });
                        }
                        setStatusNote('Banned target device(s) (account unchanged).');
                      }}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-700 hover:bg-orange-100 h-[34px] whitespace-nowrap"
                    >
                      <MonitorOff className="h-3.5 w-3.5" />
                      <span>Ban Device</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
