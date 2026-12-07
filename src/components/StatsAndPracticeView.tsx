import { memo, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  LogOut,
  Play,
  RefreshCw,
  ShieldCheck,
  Target,
  TrendingUp,
} from 'lucide-react';
import { AccountUser, MathOperation, MathQuestion, RoomSettings } from '../types/game';
import {
  buildRoomSettingsFromLevel,
  generateQuestion,
  getDifficultyMeta,
  MAX_DIFFICULTY_LEVEL,
  OPERATION_CATALOG,
} from '../utils/mathGenerator';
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
    matchesPlayed: String(stats.matchesPlayed),
    soloMatches: String(stats.soloMatches),
    multiplayerMatches: String(stats.multiplayerMatches),
    bestScore: String(stats.bestScore),
    bestStreak: String(stats.bestStreak),
  });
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
      matchesPlayed: String(stats.matchesPlayed),
      soloMatches: String(stats.soloMatches),
      multiplayerMatches: String(stats.multiplayerMatches),
      bestScore: String(stats.bestScore),
      bestStreak: String(stats.bestStreak),
    });
  }, [
    stats.totalCorrect,
    stats.totalWrong,
    stats.totalSkipped,
    stats.matchesPlayed,
    stats.soloMatches,
    stats.multiplayerMatches,
    stats.bestScore,
    stats.bestStreak,
  ]);

  const handleSaveAdminStats = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdminStats(true);
    setAdminStatusMsg(null);
    try {
      const payload = {
        totalCorrect: Number(adminDraft.totalCorrect || 0),
        totalWrong: Number(adminDraft.totalWrong || 0),
        totalSkipped: Number(adminDraft.totalSkipped || 0),
        matchesPlayed: Number(adminDraft.matchesPlayed || 0),
        soloMatches: Number(adminDraft.soloMatches || 0),
        multiplayerMatches: Number(adminDraft.multiplayerMatches || 0),
        bestScore: Number(adminDraft.bestScore || 0),
        bestStreak: Number(adminDraft.bestStreak || 0),
      };
      const res = await fetch('/api/admin/update-stats', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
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
      setAdminStatusMsg({ type: 'success', text: 'Account stats updated.' });
    } catch {
      setAdminStatusMsg({ type: 'error', text: 'Network error updating stats.' });
    } finally {
      setSavingAdminStats(false);
    }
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
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <div className="text-xs font-medium text-slate-400">
            Logged-in Account · Online Matches Display <span className="font-bold text-amber-400">{user.username}</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-white sm:text-3xl">
            {user.username}&apos;s Stats &amp; Personal Question Set
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToLobby}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#131C2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Lobby</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0B1120] px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" />
            <span>Log Out</span>
          </button>
        </div>
      </div>

      {/* Top 4 KPI Summary */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#131C2E] p-5">
          <div className="text-xs font-medium text-slate-400">Total Correct Answers</div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-emerald-400 tabular-nums">
            {stats.totalCorrect}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {stats.totalWrong} wrong · {stats.totalSkipped} skipped
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#131C2E] p-5">
          <div className="text-xs font-medium text-slate-400">Overall Accuracy</div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-amber-400 tabular-nums">
            {overallAccuracy !== null ? `${overallAccuracy}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {totalAttempts} total questions · {avgAnswerSec ? `${avgAnswerSec}s avg` : 'No answers yet'}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#131C2E] p-5">
          <div className="text-xs font-medium text-slate-400">Matches Completed</div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-white tabular-nums">
            {stats.matchesPlayed}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            {stats.soloMatches} solo · {stats.multiplayerMatches} online
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#131C2E] p-5">
          <div className="text-xs font-medium text-slate-400">Personal Bests</div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-sky-400 tabular-nums">
            {stats.matchesPlayed > 0 ? `${stats.bestScore}` : '—'}
            {stats.matchesPlayed > 0 && (
              <span className="ml-1 text-sm font-semibold text-slate-400">pts</span>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-400 tabular-nums">
            Best streak: {stats.bestStreak}
          </div>
        </div>
      </section>

      {user.isAdmin && (
        <section
          id="admin-stats-editor"
          className="rounded-2xl border border-amber-400/40 bg-[#131C2E] p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
                <ShieldCheck className="h-4 w-4" />
                <span>Admin Stats Editor</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Modify saved lifetime stats for <span className="font-semibold text-white">{user.username}</span>.
              </p>
            </div>
            {adminStatusMsg && (
              <span
                className={`text-xs font-semibold ${
                  adminStatusMsg.type === 'success' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {adminStatusMsg.text}
              </span>
            )}
          </div>

          <form onSubmit={handleSaveAdminStats} className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['totalCorrect', 'Correct Answers'],
                  ['totalWrong', 'Wrong Answers'],
                  ['totalSkipped', 'Skipped'],
                  ['matchesPlayed', 'Matches Played'],
                  ['soloMatches', 'Solo Matches'],
                  ['multiplayerMatches', 'Online Matches'],
                  ['bestScore', 'Best Score'],
                  ['bestStreak', 'Best Streak'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="block space-y-1">
                  <span className="block text-xs font-medium text-slate-300">{label}</span>
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    step={1}
                    value={adminDraft[field]}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAdminDraft((prev) => ({ ...prev, [field]: val }));
                      if (adminStatusMsg) setAdminStatusMsg(null);
                    }}
                    className="w-full rounded-lg border border-white/15 bg-[#0B1120] px-3 py-2 font-mono text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                  />
                </label>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingAdminStats}
                className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-60 transition-colors"
              >
                {savingAdminStats ? 'Saving…' : 'Save Stats'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Personal Question Set Builder */}
      <section className="rounded-2xl border border-amber-400/35 bg-[#131C2E] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
              <Target className="h-4 w-4" />
              <span>Personalized Practice Generator</span>
            </div>
            <h2 className="mt-1.5 text-xl font-extrabold text-white">{personalSet.headline}</h2>
            <p className="mt-1 text-sm text-slate-300 leading-relaxed">{personalSet.rationale}</p>
          </div>

          <button
            type="button"
            onClick={() => onStartPersonalSet(personalSet.settings, personalSet.topicWeights)}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-6 py-3.5 text-sm font-extrabold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Start Personal Question Set</span>
          </button>
        </div>

        {/* Targeted Topics */}
        <div>
          <div className="text-xs font-semibold text-slate-400 mb-2.5">
            Topics Included in Your Personal Set (Weighted by Need)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {personalSet.focusTopics.map((topic) => {
              const weight = personalSet.topicWeights[topic.operation] ?? 1;
              return (
                <div
                  key={topic.operation}
                  className="rounded-xl border border-white/10 bg-[#0B1120] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white truncate">{topic.label}</span>
                    <span className="font-mono text-xs font-extrabold text-amber-400 shrink-0">
                      {topic.symbol}
                    </span>
                  </div>
                  <div className="mt-2 font-mono text-xs text-slate-300 tabular-nums">
                    {topic.attempts > 0
                      ? `${topic.accuracyPct}% accuracy · ${topic.correct}/${topic.attempts} right`
                      : 'Not practiced yet'}
                  </div>
                  <div className="mt-1 text-xs text-slate-400 tabular-nums">
                    {topic.status} · {weight.toFixed(1)}× frequency
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Difficulty, Duration & Live Sample */}
        <div className="grid grid-cols-1 gap-4 border-t border-white/10 pt-5 lg:grid-cols-12 items-center">
          <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#0B1120] p-4">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-slate-300">
                Difficulty: Lv. {selectedLevel}/{MAX_DIFFICULTY_LEVEL}
              </span>
              <span className="font-bold text-amber-400">{levelMeta.label}</span>
            </div>
            <input
              type="range"
              min={1}
              max={MAX_DIFFICULTY_LEVEL}
              step={1}
              aria-label="Personal set difficulty level"
              value={selectedLevel}
              onChange={(e) => setSelectedLevel(Number(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          <div className="lg:col-span-3 rounded-xl border border-white/10 bg-[#0B1120] p-4">
            <span className="block text-xs font-semibold text-slate-300 mb-2">Round Duration</span>
            <div className="grid grid-cols-4 gap-1">
              {[30, 60, 90, 120].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSelectedDuration(sec)}
                  className={`rounded-md py-1.5 font-mono text-xs font-bold transition-colors ${
                    selectedDuration === sec
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B1120] px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-slate-400">
                Sample Question ·{' '}
                {OPERATION_CATALOG.find((o) => o.id === previewQuestion.operation)?.label}
              </div>
              <div className="mt-1 truncate font-mono text-base font-extrabold text-white tabular-nums">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sample</span>
            </button>
          </div>
        </div>
      </section>

      {/* Topic-by-Topic Breakdown */}
      <section className="rounded-2xl border border-white/10 bg-[#131C2E] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Performance by Math Topic</h2>
            <p className="text-xs text-slate-400">
              See how many questions you got right and where you are lacking across all topics
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs font-semibold text-slate-400">
                <th className="py-2.5 pr-4">Topic</th>
                <th className="py-2.5 px-3 text-right">Correct</th>
                <th className="py-2.5 px-3 text-right">Wrong / Skipped</th>
                <th className="py-2.5 px-3 text-right">Accuracy</th>
                <th className="py-2.5 px-3 text-right">Avg Speed</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 text-right">Practice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {topicAnalyses.map((row) => (
                <tr key={row.operation} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#0B1120] font-mono text-xs font-bold text-amber-400">
                        {row.symbol}
                      </span>
                      <span className="font-semibold text-white whitespace-nowrap">{row.label}</span>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-emerald-400 tabular-nums">
                    {row.correct}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300 tabular-nums">
                    {row.wrong} / {row.skipped}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-white tabular-nums">
                    {row.accuracyPct !== null ? `${row.accuracyPct}%` : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-400 tabular-nums">
                    {row.avgTimeSec !== null ? `${row.avgTimeSec}s` : '—'}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {row.status === 'Needs Work' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Needs Work</span>
                      </span>
                    ) : row.status === 'Improving' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                        <TrendingUp className="h-3.5 w-3.5" />
                        <span>Improving</span>
                      </span>
                    ) : row.status === 'Strong' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Strong</span>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">Not Practiced</span>
                    )}
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => onStartTopicDrill(row.operation)}
                      className="rounded-lg border border-white/15 bg-[#0B1120] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400/50 hover:text-white transition-colors whitespace-nowrap"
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
      <section className="rounded-2xl border border-white/10 bg-[#131C2E] p-6">
        <h2 className="text-lg font-bold text-white">Recent Matches</h2>
        {stats.recentMatches.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">
            No saved matches yet. Play a solo round, personal question set, or online match to record your history.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-white/10">
            {stats.recentMatches.slice(0, 8).map((match) => (
              <div
                key={match.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <div className="font-semibold text-white">
                    {match.mode === 'multiplayer'
                      ? 'Online Multiplayer'
                      : match.mode === 'personal'
                        ? 'Personal Question Set'
                        : 'Solo Practice'}
                    <span className="mx-2 text-slate-500">·</span>
                    <span className="text-slate-300">Lv. {match.level}</span>
                    <span className="mx-2 text-slate-500">·</span>
                    <span className="text-slate-400 font-mono text-xs tabular-nums">
                      {match.durationSec}s
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {new Date(match.playedAt).toLocaleString()}
                  </div>
                </div>

                <div className="text-right font-mono tabular-nums">
                  <div className="text-sm font-extrabold text-amber-400">{match.score} pts</div>
                  <div className="text-xs text-slate-400">
                    <span className="text-emerald-400">{match.correct} right</span> ·{' '}
                    <span className="text-rose-400">{match.wrong} wrong</span>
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
