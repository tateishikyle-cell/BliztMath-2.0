import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  AccountUser,
  MatchSummary,
  MathOperation,
  MathQuestion,
  RoomSettings,
  TopicStats,
} from '../types/game';
import { AdminAccountsManager } from './AdminAccountsManager';
import {
  buildRoomSettingsFromLevel,
  generateQuestion,
  getDifficultyMeta,
  MAX_DIFFICULTY_LEVEL,
  OPERATION_CATALOG,
} from '../utils/mathGenerator';
import { getOrCreateDeviceId } from '../utils/deviceId';
import { analyzeUserTopics, buildPersonalQuestionSet } from '../utils/personalPractice';

interface StatsAndPracticeViewProps {
  user: AccountUser;
  authToken?: string | null;
  currentLevel: number;
  currentDurationSec: number;
  onStartPersonalSet: (
    settings: RoomSettings,
    topicWeights: Partial<Record<MathOperation, number>>
  ) => void;
  onStartTopicDrill: (op: MathOperation) => void;
  onBackToLobby: () => void;
  onSignOut: () => void;
  onUserUpdated?: (user: AccountUser) => void;
}

type TopicDraftMap = Record<
  MathOperation,
  {
    correct: string;
    wrong: string;
    skipped: string;
    timeSec: string;
  }
>;

function buildTopicDraftMap(topics: Partial<Record<MathOperation, TopicStats>>): TopicDraftMap {
  const result = {} as TopicDraftMap;
  for (const opMeta of OPERATION_CATALOG) {
    const existing = topics[opMeta.id];
    result[opMeta.id] = {
      correct: String(existing?.correct ?? 0),
      wrong: String(existing?.wrong ?? 0),
      skipped: String(existing?.skipped ?? 0),
      timeSec: String(Math.round((existing?.totalTimeMs ?? 0) / 100) / 10),
    };
  }
  return result;
}

export const StatsAndPracticeView = memo(function StatsAndPracticeView({
  user,
  authToken,
  currentLevel,
  currentDurationSec,
  onStartPersonalSet,
  onStartTopicDrill,
  onBackToLobby,
  onSignOut,
  onUserUpdated,
}: StatsAndPracticeViewProps) {
  const { stats } = user;

  const [selectedLevel, setSelectedLevel] = useState<number>(() =>
    stats.recentMatches[0]?.level ?? currentLevel
  );
  const [selectedDuration, setSelectedDuration] = useState<number>(currentDurationSec || 60);

  const [adminDraft, setAdminDraft] = useState({
    totalCorrect: String(stats.totalCorrect),
    totalWrong: String(stats.totalWrong),
    totalSkipped: String(stats.totalSkipped),
    totalTimeSec: String(Math.round((stats.totalTimeMs || 0) / 100) / 10),
    matchesPlayed: String(stats.matchesPlayed),
    soloMatches: String(stats.soloMatches),
    multiplayerMatches: String(stats.multiplayerMatches),
    bestScore: String(stats.bestScore),
    bestStreak: String(stats.bestStreak),
  });
  const [topicDrafts, setTopicDrafts] = useState<TopicDraftMap>(() =>
    buildTopicDraftMap(stats.topics || {})
  );
  const [matchDrafts, setMatchDrafts] = useState<MatchSummary[]>(() => stats.recentMatches || []);
  const [showDetailedAdminSections, setShowDetailedAdminSections] = useState(true);
  const [savingAdminStats, setSavingAdminStats] = useState(false);
  const [adminStatusMsg, setAdminStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setAdminDraft({
      totalCorrect: String(stats.totalCorrect),
      totalWrong: String(stats.totalWrong),
      totalSkipped: String(stats.totalSkipped),
      totalTimeSec: String(Math.round((stats.totalTimeMs || 0) / 100) / 10),
      matchesPlayed: String(stats.matchesPlayed),
      soloMatches: String(stats.soloMatches),
      multiplayerMatches: String(stats.multiplayerMatches),
      bestScore: String(stats.bestScore),
      bestStreak: String(stats.bestStreak),
    });
    setTopicDrafts(buildTopicDraftMap(stats.topics || {}));
    setMatchDrafts(stats.recentMatches || []);
  }, [stats]);

  const postAdminStatsUpdate = async (payload: Record<string, unknown>, successText: string) => {
    setSavingAdminStats(true);
    setAdminStatusMsg(null);
    try {
      const res = await fetch('/api/admin/update-stats', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': getOrCreateDeviceId(),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAdminStatusMsg({
          type: 'error',
          text: data?.message || 'Unable to save stats.',
        });
        return;
      }
      if (data?.user && onUserUpdated) {
        onUserUpdated(data.user as AccountUser);
      }
      setAdminStatusMsg({ type: 'success', text: successText });
    } catch {
      setAdminStatusMsg({ type: 'error', text: 'Network error updating stats.' });
    } finally {
      setSavingAdminStats(false);
    }
  };

  const handleSaveAdminStats = async (e: React.FormEvent) => {
    e.preventDefault();
    const topicsPayload: Record<string, TopicStats> = {};
    for (const opMeta of OPERATION_CATALOG) {
      const row = topicDrafts[opMeta.id];
      topicsPayload[opMeta.id] = {
        correct: Math.max(0, Math.round(Number(row.correct || 0))),
        wrong: Math.max(0, Math.round(Number(row.wrong || 0))),
        skipped: Math.max(0, Math.round(Number(row.skipped || 0))),
        totalTimeMs: Math.max(0, Math.round((Number(row.timeSec || 0) || 0) * 1000)),
      };
    }

    const payload = {
      totalCorrect: Math.max(0, Math.round(Number(adminDraft.totalCorrect || 0))),
      totalWrong: Math.max(0, Math.round(Number(adminDraft.totalWrong || 0))),
      totalSkipped: Math.max(0, Math.round(Number(adminDraft.totalSkipped || 0))),
      totalTimeMs: Math.max(0, Math.round((Number(adminDraft.totalTimeSec || 0) || 0) * 1000)),
      matchesPlayed: Math.max(0, Math.round(Number(adminDraft.matchesPlayed || 0))),
      soloMatches: Math.max(0, Math.round(Number(adminDraft.soloMatches || 0))),
      multiplayerMatches: Math.max(0, Math.round(Number(adminDraft.multiplayerMatches || 0))),
      bestScore: Math.max(0, Math.round(Number(adminDraft.bestScore || 0))),
      bestStreak: Math.max(0, Math.round(Number(adminDraft.bestStreak || 0))),
      topics: topicsPayload,
      recentMatches: matchDrafts,
    };
    await postAdminStatsUpdate(payload, 'All account stats, topics, and match history updated.');
  };

  const handleSyncTotalsFromTopics = () => {
    let sumCorrect = 0;
    let sumWrong = 0;
    let sumSkipped = 0;
    let sumTimeSec = 0;
    for (const opMeta of OPERATION_CATALOG) {
      const row = topicDrafts[opMeta.id];
      sumCorrect += Math.max(0, Math.round(Number(row.correct || 0)));
      sumWrong += Math.max(0, Math.round(Number(row.wrong || 0)));
      sumSkipped += Math.max(0, Math.round(Number(row.skipped || 0)));
      sumTimeSec += Math.max(0, Number(row.timeSec || 0) || 0);
    }
    setAdminDraft((prev) => ({
      ...prev,
      totalCorrect: String(sumCorrect),
      totalWrong: String(sumWrong),
      totalSkipped: String(sumSkipped),
      totalTimeSec: String(Math.round(sumTimeSec * 10) / 10),
    }));
    setAdminStatusMsg({
      type: 'success',
      text: 'Totals synced from topic breakdown — click Save All Stats to persist.',
    });
  };

  const handleResetAllStats = async () => {
    await postAdminStatsUpdate({ resetAll: true }, 'All stats and match history reset to zero.');
  };

  const handleDeactivateAdmin = async () => {
    setSavingAdminStats(true);
    setAdminStatusMsg(null);
    try {
      const res = await fetch('/api/admin/deactivate', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Device-Id': getOrCreateDeviceId(),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.user && onUserUpdated) {
        onUserUpdated(data.user as AccountUser);
      }
    } catch {
      setAdminStatusMsg({ type: 'error', text: 'Unable to deactivate admin mode.' });
    } finally {
      setSavingAdminStats(false);
    }
  };

  const handleAddMatchDraft = () => {
    const newMatch: MatchSummary = {
      id: `admin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mode: 'multiplayer',
      playedAt: Date.now(),
      score: 20,
      correct: 20,
      wrong: 0,
      skipped: 0,
      level: 8,
      durationSec: 60,
      operations: ['add', 'multiply'],
    };
    setMatchDrafts((prev) => [newMatch, ...prev].slice(0, 20));
    if (adminStatusMsg) setAdminStatusMsg(null);
  };

  const personalSet = useMemo(
    () => buildPersonalQuestionSet(stats, selectedLevel, selectedDuration),
    [stats, selectedLevel, selectedDuration]
  );

  const topicAnalyses = useMemo(() => analyzeUserTopics(stats), [stats]);

  const [previewQuestion, setPreviewQuestion] = useState<MathQuestion>(() =>
    generateQuestion(personalSet.settings, personalSet.topicWeights)
  );

  useEffect(() => {
    setPreviewQuestion(generateQuestion(personalSet.settings, personalSet.topicWeights));
  }, [personalSet]);

  const totalAttempts = stats.totalCorrect + stats.totalWrong + stats.totalSkipped;
  const overallAccuracy =
    totalAttempts > 0 ? Math.round((stats.totalCorrect / totalAttempts) * 100) : null;
  const avgAnswerSec =
    totalAttempts > 0 && stats.totalTimeMs > 0
      ? (stats.totalTimeMs / totalAttempts / 1000).toFixed(1)
      : null;

  const levelMeta = getDifficultyMeta(selectedLevel);

  return (
    <main className="mx-auto max-w-6xl px-6 py-8 space-y-8">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Logged-in Account · Online Matches Display <span className="font-bold text-amber-600">{user.username}</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            {user.username}&apos;s Stats &amp; Personal Question Set
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToLobby}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shadow-2xs"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Lobby</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" />
            <span>Log Out</span>
          </button>
        </div>
      </div>

      {/* Top 4 KPI Summary */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)]">
          <div className="text-xs font-medium text-slate-500">Total Correct Answers</div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-emerald-600 tabular-nums">
            {stats.totalCorrect}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.totalWrong} wrong · {stats.totalSkipped} skipped
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)]">
          <div className="text-xs font-medium text-slate-500">Overall Accuracy</div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-amber-600 tabular-nums">
            {overallAccuracy !== null ? `${overallAccuracy}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {totalAttempts} total questions · {avgAnswerSec ? `${avgAnswerSec}s avg` : 'No answers yet'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)]">
          <div className="text-xs font-medium text-slate-500">Matches Completed</div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-slate-900 tabular-nums">
            {stats.matchesPlayed}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.soloMatches} solo · {stats.multiplayerMatches} online
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)]">
          <div className="text-xs font-medium text-slate-500">Personal Bests</div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-sky-600 tabular-nums">
            {stats.matchesPlayed > 0 ? `${stats.bestScore}` : '—'}
            {stats.matchesPlayed > 0 && (
              <span className="ml-1 text-sm font-semibold text-slate-500">pts</span>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Best streak: {stats.bestStreak}
          </div>
        </div>
      </section>

      {user.isAdmin && (
        <section
          id="admin-stats-editor"
          className="rounded-2xl border border-amber-200 bg-white p-6 shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)] space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600">
                <ShieldCheck className="h-4 w-4" />
                <span>Admin Full Stats Editor</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Edit every lifetime stat, topic correct/wrong/skipped counts, and match history for{' '}
                <span className="font-semibold text-slate-900">{user.username}</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {adminStatusMsg && (
                <span
                  className={`text-xs font-semibold ${
                    adminStatusMsg.type === 'success' ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {adminStatusMsg.text}
                </span>
              )}
              <button
                type="button"
                disabled={savingAdminStats}
                onClick={handleResetAllStats}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset All</span>
              </button>
              <button
                type="button"
                disabled={savingAdminStats}
                onClick={handleDeactivateAdmin}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-60 transition-colors"
              >
                <ShieldOff className="h-3.5 w-3.5" />
                <span>Exit Admin Mode</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveAdminStats} className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {(
                [
                  ['totalCorrect', 'Correct Answers', '1'],
                  ['totalWrong', 'Wrong Answers', '1'],
                  ['totalSkipped', 'Skipped', '1'],
                  ['totalTimeSec', 'Total Time (sec)', '0.1'],
                  ['matchesPlayed', 'Matches Played', '1'],
                  ['soloMatches', 'Solo Matches', '1'],
                  ['multiplayerMatches', 'Online Matches', '1'],
                  ['bestScore', 'Best Score', '1'],
                  ['bestStreak', 'Best Streak', '1'],
                ] as const
              ).map(([field, label, stepVal]) => (
                <label key={field} className="block space-y-1">
                  <span className="block text-xs font-medium text-slate-600">{label}</span>
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    step={stepVal}
                    value={adminDraft[field]}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAdminDraft((prev) => ({ ...prev, [field]: val }));
                      if (adminStatusMsg) setAdminStatusMsg(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-sm font-bold text-slate-900 focus:border-amber-400 focus:bg-white focus:outline-none"
                  />
                </label>
              ))}
            </div>

            <div className="border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <button
                  type="button"
                  onClick={() => setShowDetailedAdminSections((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 hover:text-slate-900"
                >
                  {showDetailedAdminSections ? (
                    <ChevronUp className="h-4 w-4 text-amber-600" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-amber-600" />
                  )}
                  <span>Edit Per-Topic Stats &amp; Match History</span>
                </button>
                <button
                  type="button"
                  onClick={handleSyncTotalsFromTopics}
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 transition-colors"
                >
                  Sync Totals from Topics
                </button>
              </div>

              {showDetailedAdminSections && (
                <div className="space-y-5">
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-[#F8FAFC] p-3">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3 font-semibold">Topic</th>
                          <th className="py-2 px-2 font-semibold">Correct</th>
                          <th className="py-2 px-2 font-semibold">Wrong</th>
                          <th className="py-2 px-2 font-semibold">Skipped</th>
                          <th className="py-2 pl-2 font-semibold">Time (sec)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {OPERATION_CATALOG.map((op) => {
                          const row = topicDrafts[op.id];
                          return (
                            <tr key={op.id}>
                              <td className="py-2 pr-3 font-semibold text-slate-900 whitespace-nowrap">
                                {op.label}
                              </td>
                              {(
                                [
                                  ['correct', '1'],
                                  ['wrong', '1'],
                                  ['skipped', '1'],
                                  ['timeSec', '0.1'],
                                ] as const
                              ).map(([subField, stepVal]) => (
                                <td key={subField} className="py-1.5 px-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    step={stepVal}
                                    aria-label={`${op.label} ${subField}`}
                                    value={row[subField]}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setTopicDrafts((prev) => ({
                                        ...prev,
                                        [op.id]: { ...prev[op.id], [subField]: val },
                                      }));
                                      if (adminStatusMsg) setAdminStatusMsg(null);
                                    }}
                                    className="w-24 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 focus:border-amber-400 focus:outline-none"
                                  />
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Match History Editor */}
                  <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-700">
                        Match History Entries ({matchDrafts.length})
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleAddMatchDraft}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Add Match</span>
                        </button>
                        {matchDrafts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setMatchDrafts([])}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Clear History
                          </button>
                        )}
                      </div>
                    </div>

                    {matchDrafts.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No match history entries. Click Add Match to create a custom entry or Save All Stats to keep empty.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {matchDrafts.map((m, idx) => (
                          <div
                            key={m.id}
                            className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-8 items-end"
                          >
                            <label className="space-y-0.5 sm:col-span-2">
                              <span className="block text-[10px] text-slate-500">Mode</span>
                              <select
                                value={m.mode}
                                onChange={(e) => {
                                  const nextMode = e.target.value as MatchSummary['mode'];
                                  setMatchDrafts((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, mode: nextMode } : item
                                    )
                                  );
                                }}
                                className="w-full rounded border border-slate-200 bg-[#F8FAFC] px-2 py-1 text-xs font-semibold text-slate-900"
                              >
                                <option value="multiplayer">Online Multiplayer</option>
                                <option value="solo">Solo Practice</option>
                                <option value="personal">Personal Set</option>
                              </select>
                            </label>
                            {(
                              [
                                ['score', 'Score', -1000000],
                                ['correct', 'Correct', 0],
                                ['wrong', 'Wrong', 0],
                                ['level', 'Level', 1],
                                ['durationSec', 'Sec', 15],
                              ] as const
                            ).map(([field, label, minVal]) => (
                              <label key={field} className="space-y-0.5">
                                <span className="block text-[10px] text-slate-500">{label}</span>
                                <input
                                  type="number"
                                  min={minVal}
                                  max={field === 'level' ? 20 : field === 'durationSec' ? 300 : 1000000}
                                  value={m[field]}
                                  onChange={(e) => {
                                    const num = Math.round(Number(e.target.value) || 0);
                                    setMatchDrafts((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, [field]: num } : item
                                      )
                                    );
                                  }}
                                  className="w-full rounded border border-slate-200 bg-[#F8FAFC] px-2 py-1 font-mono text-xs font-bold text-slate-900"
                                />
                              </label>
                            ))}
                            <button
                              type="button"
                              aria-label="Remove match entry"
                              onClick={() =>
                                setMatchDrafts((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="inline-flex items-center justify-center rounded border border-slate-200 bg-[#F8FAFC] py-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingAdminStats}
                className="rounded-xl bg-[#FACC15] px-5 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-[#FDE047] disabled:opacity-60 transition-colors shadow-xs"
              >
                {savingAdminStats ? 'Saving…' : 'Save All Stats'}
              </button>
            </div>
          </form>
        </section>
      )}

      {user.isAdmin && (
        <AdminAccountsManager
          currentUser={user}
          authToken={authToken}
          onCurrentUserUpdated={onUserUpdated}
        />
      )}

      {/* Personal Question Set Builder */}
      <section className="rounded-2xl border border-amber-200 bg-white p-6 shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-600">
              <Target className="h-4 w-4" />
              <span>Personalized Practice Generator</span>
            </div>
            <h2 className="mt-1.5 text-xl font-extrabold text-slate-900">{personalSet.headline}</h2>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">{personalSet.rationale}</p>
          </div>

          <button
            type="button"
            onClick={() => onStartPersonalSet(personalSet.settings, personalSet.topicWeights)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FACC15] to-[#F59E0B] hover:from-[#FDE047] hover:to-[#FACC15] px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-xs transition-all whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Start Personal Question Set</span>
          </button>
        </div>

        {/* Targeted Topics */}
        <div>
          <div className="text-xs font-semibold text-slate-500 mb-2.5">
            Topics Included in Your Personal Set (Weighted by Need)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {personalSet.focusTopics.map((topic) => {
              const weight = personalSet.topicWeights[topic.operation] ?? 1;
              return (
                <div
                  key={topic.operation}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 truncate">{topic.label}</span>
                    <span className="font-mono text-xs font-extrabold text-amber-600 shrink-0">
                      {topic.symbol}
                    </span>
                  </div>
                  <div className="mt-2 font-mono text-xs text-slate-600 tabular-nums">
                    {topic.attempts > 0
                      ? `${topic.accuracyPct}% accuracy · ${topic.correct}/${topic.attempts} right`
                      : 'Not practiced yet'}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    {topic.status} · {weight.toFixed(1)}× frequency
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Difficulty, Duration & Live Sample */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 lg:grid-cols-12 items-center">
          <div className="lg:col-span-4 rounded-xl border border-amber-200 bg-[#FFFCF4] p-4">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-slate-700">
                Difficulty: Lv. {selectedLevel}/{MAX_DIFFICULTY_LEVEL}
              </span>
              <span className="font-bold text-amber-600">{levelMeta.label}</span>
            </div>
            <input
              type="range"
              min={1}
              max={MAX_DIFFICULTY_LEVEL}
              step={1}
              aria-label="Personal set difficulty level"
              value={selectedLevel}
              onChange={(e) => setSelectedLevel(Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>

          <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
            <span className="block text-xs font-semibold text-slate-700 mb-2">Round Duration</span>
            <div className="grid grid-cols-4 gap-1">
              {[30, 60, 90, 120].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSelectedDuration(sec)}
                  className={`rounded-md py-1.5 font-mono text-xs font-bold transition-colors ${
                    selectedDuration === sec
                      ? 'bg-[#FACC15] text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-slate-500">
                Sample Question ·{' '}
                {OPERATION_CATALOG.find((o) => o.id === previewQuestion.operation)?.label}
              </div>
              <div className="mt-1 truncate font-mono text-base font-extrabold text-slate-900 tabular-nums">
                {previewQuestion.promptType === 'word'
                  ? previewQuestion.shortSummary ?? previewQuestion.expression
                  : `${previewQuestion.expression} = ${previewQuestion.answer}`}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setPreviewQuestion(
                  generateQuestion(
                    buildRoomSettingsFromLevel(selectedLevel, {
                      durationSec: selectedDuration,
                      operations: personalSet.settings.operations,
                    }),
                    personalSet.topicWeights
                  )
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sample</span>
            </button>
          </div>
        </div>
      </section>

      {/* Topic-by-Topic Breakdown */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Performance by Math Topic</h2>
            <p className="text-xs text-slate-500">
              See how many questions you got right and where you are lacking across all topics
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2.5 pr-4">Topic</th>
                <th className="py-2.5 px-3 text-right">Correct</th>
                <th className="py-2.5 px-3 text-right">Wrong / Skipped</th>
                <th className="py-2.5 px-3 text-right">Accuracy</th>
                <th className="py-2.5 px-3 text-right">Avg Speed</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 text-right">Practice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {topicAnalyses.map((row) => (
                <tr key={row.operation} className="hover:bg-slate-50/80">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-8 shrink-0 items-center justify-center rounded-md border border-amber-200 bg-[#FFF9E6] font-mono text-xs font-bold text-amber-700">
                        {row.symbol}
                      </span>
                      <span className="font-semibold text-slate-900 whitespace-nowrap">{row.label}</span>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600 tabular-nums">
                    {row.correct}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-600 tabular-nums">
                    {row.wrong} / {row.skipped}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                    {row.accuracyPct !== null ? `${row.accuracyPct}%` : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-500 tabular-nums">
                    {row.avgTimeSec !== null ? `${row.avgTimeSec}s` : '—'}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {row.status === 'Needs Work' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Needs Work</span>
                      </span>
                    ) : row.status === 'Improving' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600">
                        <TrendingUp className="h-3.5 w-3.5" />
                        <span>Improving</span>
                      </span>
                    ) : row.status === 'Strong' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Strong</span>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Not Practiced</span>
                    )}
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => onStartTopicDrill(row.operation)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-amber-300 hover:bg-amber-50 hover:text-slate-900 transition-colors whitespace-nowrap"
                    >
                      Drill Topic
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Matches */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)]">
        <h2 className="text-lg font-bold text-slate-900">Recent Matches</h2>
        {stats.recentMatches.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No saved matches yet. Play a solo round, personal question set, or online match to record your history.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200">
            {stats.recentMatches.slice(0, 8).map((match) => (
              <div
                key={match.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {match.mode === 'multiplayer'
                      ? 'Online Multiplayer'
                      : match.mode === 'personal'
                        ? 'Personal Question Set'
                        : 'Solo Practice'}
                    <span className="mx-2 text-slate-400">·</span>
                    <span className="text-slate-600">Lv. {match.level}</span>
                    <span className="mx-2 text-slate-400">·</span>
                    <span className="text-slate-500 font-mono text-xs tabular-nums">
                      {match.durationSec}s
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {new Date(match.playedAt).toLocaleString()}
                  </div>
                </div>

                <div className="text-right font-mono tabular-nums">
                  <div className="text-sm font-extrabold text-amber-600">{match.score} pts</div>
                  <div className="text-xs text-slate-500">
                    <span className="text-emerald-600">{match.correct} right</span> ·{' '}
                    <span className="text-rose-600">{match.wrong} wrong</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
});
