import { memo, useMemo, useState } from 'react';
import { Check, RotateCcw, SkipForward, X } from 'lucide-react';
import { MathOperation, QuestionReviewItem } from '../types/game';
import { OPERATION_CATALOG } from '../utils/mathGenerator';

interface PostMatchReviewProps {
  items: QuestionReviewItem[];
  onPracticeMissedTopics: (ops: MathOperation[]) => void;
}

type StatusFilter = 'all' | 'needs-review' | 'correct';

export const PostMatchReview = memo(function PostMatchReview({ items, onPracticeMissedTopics }: PostMatchReviewProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [topicFilter, setTopicFilter] = useState<MathOperation | 'all'>('all');

  const counts = useMemo(() => {
    const correct = items.filter((i) => i.status === 'correct').length;
    const needsReview = items.filter((i) => i.status !== 'correct').length;
    return { all: items.length, correct, needsReview };
  }, [items]);

  const encounteredTopics = useMemo(() => {
    const seen = new Set(items.map((i) => i.operation));
    return OPERATION_CATALOG.filter((op) => seen.has(op.id));
  }, [items]);

  const missedTopics = useMemo(() => {
    const seen = new Set(items.filter((i) => i.status !== 'correct').map((i) => i.operation));
    return Array.from(seen);
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === 'needs-review' && item.status === 'correct') return false;
      if (statusFilter === 'correct' && item.status !== 'correct') return false;
      if (topicFilter !== 'all' && item.operation !== topicFilter) return false;
      return true;
    });
  }, [items, statusFilter, topicFilter]);

  if (items.length === 0) {
    return (
      <section className="rounded-2xl border border-white/10 bg-[#131C2E] p-6 text-center text-sm text-slate-400">
        No questions were answered in this round.
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-[#131C2E] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Review Your Questions</h2>
          <p className="text-xs text-slate-400">
            Filter by result or topic to choose exactly what you want to review
          </p>
        </div>

        {missedTopics.length > 0 && (
          <button
            type="button"
            onClick={() => onPracticeMissedTopics(missedTopics)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Review Missed Topics ({missedTopics.length})</span>
          </button>
        )}
      </div>

      {/* Filter Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div
          className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0B1120] p-1"
          role="group"
          aria-label="Filter review by status"
        >
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
              statusFilter === 'all'
                ? 'bg-white text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            All ({counts.all})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('needs-review')}
            className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
              statusFilter === 'needs-review'
                ? 'bg-rose-500 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Missed & Skipped ({counts.needsReview})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('correct')}
            className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
              statusFilter === 'correct'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Correct ({counts.correct})
          </button>
        </div>

        {encounteredTopics.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTopicFilter('all')}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                topicFilter === 'all'
                  ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                  : 'border-white/10 bg-[#0B1120] text-slate-400 hover:text-white'
              }`}
            >
              All Topics
            </button>
            {encounteredTopics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => setTopicFilter(topic.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  topicFilter === topic.id
                    ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                    : 'border-white/10 bg-[#0B1120] text-slate-400 hover:text-white'
                }`}
              >
                {topic.shortLabel}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Filtered Question List */}
      {filteredItems.length === 0 ? (
        <div className="py-8 text-center text-sm text-slate-400">
          No questions match the selected review filter.
        </div>
      ) : (
        <div className="mt-3 divide-y divide-white/10 max-h-80 overflow-y-auto pr-1">
          {filteredItems.map((item) => {
            const topicMeta = OPERATION_CATALOG.find((t) => t.id === item.operation);
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      item.status === 'correct'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : item.status === 'skipped'
                          ? 'bg-amber-400/15 text-amber-300'
                          : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {item.status === 'correct' ? (
                      <Check className="h-4 w-4" />
                    ) : item.status === 'skipped' ? (
                      <SkipForward className="h-4 w-4" />
                    ) : (
                      <X className="h-4 w-4" />
                    )}
                  </span>

                  <div className="min-w-0">
                    <div className="font-mono font-bold text-white tabular-nums">
                      {item.shortSummary ?? item.expression} ={' '}
                      <span className="text-emerald-400">
                        {item.correctAnswer}
                        {item.unit ? ` ${item.unit}` : ''}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400">
                      Q{item.questionNumber} · {topicMeta?.label ?? item.operation} ·{' '}
                      <span className="font-mono tabular-nums">
                        {(item.timeMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-right text-xs font-semibold shrink-0">
                  {item.status === 'correct' ? (
                    <span className="text-emerald-400">Answered correctly</span>
                  ) : item.status === 'skipped' ? (
                    <span className="text-amber-300">Skipped</span>
                  ) : (
                    <span className="text-rose-400">
                      You entered {item.userAnswer !== null ? item.userAnswer : '—'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});
