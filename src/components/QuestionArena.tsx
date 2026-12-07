import React, { memo, useEffect, useRef, useState } from 'react';
import { SkipForward } from 'lucide-react';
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
  onSubmitAnswer: (value: number) => void;
  onSkip: () => void;
}

export const QuestionArena = memo(function QuestionArena({
  question,
  topicLabel,
  lastResult,
  focusSignal,
  isAdmin = false,
  onSubmitAnswer,
  onSkip,
}: QuestionArenaProps) {
  const [inputAnswer, setInputAnswer] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const questionAnswerRef = useRef<number>(question.answer);
  questionAnswerRef.current = question.answer;
  const submitAnswerRef = useRef(onSubmitAnswer);
  submitAnswerRef.current = onSubmitAnswer;

  useEffect(() => {
    setInputAnswer('');
    const rafId = window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [question.id, focusSignal]);

  useEffect(() => {
    if (!isAdmin) return;
    const handleKeyDown = (e: KeyboardEvent) => {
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
  }, [isAdmin]);

  const handleInputChange = (val: string) => {
    if (!/^-?\d*$/.test(val)) return;
    setInputAnswer(val);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputAnswer.trim();
    if (trimmed === '' || trimmed === '-') return;
    const parsed = Number(trimmed);
    if (Number.isNaN(parsed)) return;
    onSubmitAnswer(parsed);
  };

  const borderAccent =
    lastResult?.type === 'correct'
      ? 'border-emerald-500/35'
      : lastResult?.type === 'wrong'
        ? 'border-rose-500/35'
        : 'border-white/10';

  return (
    <section
      className={`rounded-2xl border ${borderAccent} bg-[#131C2E] p-6 sm:p-10 text-center transition-colors duration-150`}
    >
      <div className="text-xs font-bold tracking-wider uppercase text-amber-400">
        {topicLabel}
      </div>

      <div key={question.id} className="animate-question-pop">
        {question.promptType === 'word' ? (
          <p className="mx-auto mt-4 max-w-2xl text-lg font-semibold leading-relaxed text-slate-100 sm:text-xl">
            {question.expression}
          </p>
        ) : (
          <div className="mt-4 font-mono text-4xl font-extrabold tracking-tight text-white sm:text-6xl tabular-nums">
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
          inputMode="numeric"
          autoComplete="off"
          value={inputAnswer}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder="Final answer"
          aria-label="Enter final answer"
          className="flex-1 rounded-xl border-2 border-white/20 bg-[#0B1120] px-4 py-3.5 text-center font-mono text-3xl font-extrabold text-white placeholder-slate-600 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-xl bg-amber-400 px-6 py-3.5 text-sm font-extrabold text-slate-950 hover:bg-amber-300 active:scale-[0.98] transition-all duration-100 whitespace-nowrap shrink-0"
        >
          Check
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#0B1120] px-4 py-3.5 text-sm font-bold text-slate-300 hover:bg-white/10 hover:text-white active:scale-[0.98] transition-all duration-100 whitespace-nowrap shrink-0"
        >
          <SkipForward className="h-4 w-4" />
          <span>Skip</span>
        </button>
      </form>

      {question.unit && (
        <p className="mt-3 text-xs font-medium text-slate-400">
          Enter number in <span className="font-semibold text-slate-200">{question.unit}</span>
        </p>
      )}

      <p className="mt-2 text-xs text-slate-500">
        Press Check or Enter to lock in your final answer (+1 pt right, −1 pt wrong).
      </p>

      {isAdmin && (
        <p className="mt-1.5 text-xs font-semibold text-amber-400">
          Admin Instant Answer active — press Space to submit the exact answer.
        </p>
      )}

      {lastResult && (
        <p
          className={`mt-3 text-xs font-semibold ${
            lastResult.type === 'correct'
              ? 'text-emerald-400'
              : lastResult.type === 'wrong'
                ? 'text-rose-400'
                : 'text-amber-300'
          }`}
        >
          {lastResult.message}
        </p>
      )}
    </section>
  );
});
