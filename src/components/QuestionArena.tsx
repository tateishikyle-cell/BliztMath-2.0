import React, { memo, useEffect, useRef, useState } from 'react';
import { Loader2, PauseCircle, SkipForward, StopCircle } from 'lucide-react';
import { MathQuestion } from '../types/game';

interface QuestionArenaProps {
  question: MathQuestion;
  topicLabel: string;
  lastResult: {
    type: 'correct' | 'wrong' | 'skipped';
    message: string;
  } | null;
  focusSignal: number;
  isAdmin?: boolean;
  lagMs?: number;
  isFrozen?: boolean;
  isStopped?: boolean;
  onSubmitAnswer: (value: number) => void;
  onSkip: () => void;
}

export const QuestionArena = memo(function QuestionArena({
  question,
  topicLabel,
  lastResult,
  focusSignal,
  isAdmin = false,
  lagMs = 0,
  isFrozen = false,
  isStopped = false,
  onSubmitAnswer,
  onSkip,
}: QuestionArenaProps) {
  const [inputAnswer, setInputAnswer] = useState('');
  const [isPendingLag, setIsPendingLag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const lagTimerRef = useRef<number | null>(null);
  const questionAnswerRef = useRef<number>(question.answer);
  questionAnswerRef.current = question.answer;
  const submitAnswerRef = useRef(onSubmitAnswer);
  submitAnswerRef.current = onSubmitAnswer;

  const clearPendingLag = () => {
    if (lagTimerRef.current !== null) {
      window.clearTimeout(lagTimerRef.current);
      lagTimerRef.current = null;
    }
    setIsPendingLag(false);
  };

  useEffect(() => {
    clearPendingLag();
    setInputAnswer('');
    if (!isFrozen && !isStopped) {
      const rafId = window.requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [question.id, focusSignal, isFrozen, isStopped]);

  useEffect(() => {
    if (isFrozen || isStopped) {
      clearPendingLag();
    }
  }, [isFrozen, isStopped]);

  useEffect(() => {
    return () => {
      if (lagTimerRef.current !== null) {
        window.clearTimeout(lagTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isFrozen || isStopped || isPendingLag) return;
      if (e.code !== 'Space' && e.key !== ' ') return;
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') &&
        target !== inputRef.current
      ) {
        return;
      }
      e.preventDefault();
      submitAnswerRef.current(questionAnswerRef.current);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAdmin, isFrozen, isStopped, isPendingLag]);

  const handleInputChange = (val: string) => {
    if (isFrozen || isStopped || isPendingLag) return;
    if (!/^-?\d*(\.\d*)?$/.test(val)) return;
    setInputAnswer(val);
  };

  const dispatchWithLag = (fn: () => void) => {
    if (isFrozen || isStopped || isPendingLag) return;
    if (lagMs > 0) {
      setIsPendingLag(true);
      lagTimerRef.current = window.setTimeout(() => {
        lagTimerRef.current = null;
        setIsPendingLag(false);
        fn();
      }, lagMs);
      return;
    }
    fn();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isFrozen || isStopped || isPendingLag) return;
    const trimmed = inputAnswer.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    dispatchWithLag(() => onSubmitAnswer(parsed));
  };

  const handleSkipClick = () => {
    if (isFrozen || isStopped || isPendingLag) return;
    dispatchWithLag(() => onSkip());
  };

  const borderAccent =
    lastResult?.type === 'correct'
      ? 'border-emerald-300'
      : lastResult?.type === 'wrong'
        ? 'border-rose-300'
        : 'border-slate-200/90';

  if (isStopped) {
    return (
      <section className="rounded-2xl border border-rose-200 bg-white p-8 sm:p-12 text-center shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)] space-y-3">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600">
          <StopCircle className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-extrabold text-slate-900">Round Stopped</h2>
        <p className="mx-auto max-w-md text-sm text-slate-500">
          Your active play for this round has ended. Wait for the round timer to finish to view the final room standings.
        </p>
      </section>
    );
  }

  return (
    <section
      className={`rounded-2xl border ${borderAccent} bg-white p-6 sm:p-10 text-center shadow-[0_12px_36px_-12px_rgba(15,23,42,0.08)] transition-colors duration-150`}
    >
      <div className="text-xs font-bold tracking-wider uppercase text-amber-600">
        {topicLabel}
      </div>

      <div key={question.id} className="animate-question-pop">
        {question.promptType === 'word' ? (
          <p className="mx-auto mt-4 max-w-2xl text-lg font-semibold leading-relaxed text-slate-800 sm:text-xl">
            {question.expression}
          </p>
        ) : (
          <div className="mt-4 font-mono text-4xl font-extrabold tracking-tight text-slate-900 sm:text-6xl tabular-nums">
            {question.expression}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="mx-auto mt-8 flex max-w-md flex-col gap-3 sm:flex-row"
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          disabled={isFrozen || isPendingLag}
          value={inputAnswer}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder={isFrozen ? 'Paused…' : 'Final answer'}
          aria-label="Enter final answer"
          className="flex-1 rounded-xl border-2 border-slate-200 bg-[#F8FAFC] px-4 py-3.5 text-center font-mono text-3xl font-extrabold text-slate-900 placeholder-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={isFrozen || isPendingLag}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FACC15] to-[#F59E0B] hover:from-[#FDE047] hover:to-[#FACC15] px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-xs active:scale-[0.98] transition-all duration-100 whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          {isPendingLag ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Syncing…</span>
            </>
          ) : (
            <span>Check</span>
          )}
        </button>
        <button
          type="button"
          disabled={isFrozen || isPendingLag}
          onClick={handleSkipClick}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-bold text-slate-600 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98] transition-all duration-100 whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <SkipForward className="h-4 w-4" />
          <span>Skip</span>
        </button>
      </form>

      {isFrozen && (
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <PauseCircle className="h-3.5 w-3.5" />
          <span>Input temporarily paused — syncing with room…</span>
        </p>
      )}

      {!isFrozen && isPendingLag && (
        <p className="mt-3 text-xs font-semibold text-amber-700">
          Connection slow — waiting for server response…
        </p>
      )}

      {question.unit && (
        <p className="mt-3 text-xs font-medium text-slate-500">
          Enter number in <span className="font-semibold text-slate-800">{question.unit}</span>
        </p>
      )}

      <p className="mt-2 text-xs text-slate-500">
        Press Check or Enter to lock in your final answer (+1 pt right, −1 pt wrong).
      </p>

      {isAdmin && (
        <p className="mt-1.5 text-xs font-semibold text-amber-600">
          Admin Instant Answer active — press Space to submit the exact answer.
        </p>
      )}

      {lastResult && (
        <p
          className={`mt-3 text-xs font-semibold ${
            lastResult.type === 'correct'
              ? 'text-emerald-600'
              : lastResult.type === 'wrong'
                ? 'text-rose-600'
                : 'text-amber-600'
          }`}
        >
          {lastResult.message}
        </p>
      )}
    </section>
  );
});
