import { memo, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { DifficultyPreset, MathOperation, MathQuestion, RoomSettings } from '../types/game';
import {
  buildRoomSettingsFromLevel,
  generateQuestion,
  getDifficultyMeta,
  MAX_DIFFICULTY_LEVEL,
  OPERATION_CATALOG,
  PRESET_TO_LEVEL,
} from '../utils/mathGenerator';

interface DifficultyAndTopicsPanelProps {
  settings: RoomSettings;
  onChange: (next: RoomSettings) => void;
  disabled?: boolean;
}

const PRESET_LIST: DifficultyPreset[] = ['easy', 'medium', 'hard', 'extreme', 'insane', 'custom'];
const DURATION_OPTIONS = [30, 60, 90, 120];
const LEVEL_SLOTS = Array.from({ length: MAX_DIFFICULTY_LEVEL }, (_, idx) => {
  const lv = idx + 1;
  return { level: lv, label: getDifficultyMeta(lv).label };
});

const TOPIC_CARD_STYLES: Record<
  MathOperation,
  { card: string; badge: string; title: string; example: string }
> = {
  add: {
    card: 'border-amber-200 bg-amber-50/90 hover:border-amber-300',
    badge: 'bg-amber-400 text-slate-950',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
  subtract: {
    card: 'border-rose-200 bg-rose-50/85 hover:border-rose-300',
    badge: 'bg-rose-400 text-white',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
  multiply: {
    card: 'border-yellow-200 bg-yellow-50/90 hover:border-yellow-300',
    badge: 'bg-yellow-400 text-slate-950',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
  divide: {
    card: 'border-emerald-200 bg-emerald-50/85 hover:border-emerald-300',
    badge: 'bg-emerald-400 text-emerald-950',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
  square: {
    card: 'border-indigo-200 bg-indigo-50/85 hover:border-indigo-300',
    badge: 'bg-indigo-300 text-indigo-950',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
  mixed: {
    card: 'border-sky-200 bg-sky-50/90 hover:border-sky-300',
    badge: 'bg-sky-300 text-sky-950',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
  percent: {
    card: 'border-amber-200 bg-amber-50/85 hover:border-amber-300',
    badge: 'bg-amber-400 text-slate-950',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
  algebra: {
    card: 'border-violet-200 bg-violet-50/85 hover:border-violet-300',
    badge: 'bg-indigo-300 text-indigo-950',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
  word: {
    card: 'border-pink-200 bg-pink-50/85 hover:border-pink-300',
    badge: 'bg-pink-400 text-white',
    title: 'text-slate-900',
    example: 'text-slate-600',
  },
};

export const DifficultyAndTopicsPanel = memo(function DifficultyAndTopicsPanel({
  settings,
  onChange,
  disabled = false,
}: DifficultyAndTopicsPanelProps) {
  const [sampleQuestion, setSampleQuestion] = useState<MathQuestion>(() =>
    generateQuestion(settings)
  );
  const opsKey = settings.operations.join(',');

  useEffect(() => {
    setSampleQuestion(generateQuestion(settings));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.level, settings.minNumber, settings.maxNumber, settings.allowNegatives, opsKey]);

  const levelMeta = getDifficultyMeta(settings.level);

  const barColor =
    settings.level >= 16
      ? 'bg-fuchsia-500'
      : settings.level >= 11
        ? 'bg-violet-500'
        : settings.level >= 9
          ? 'bg-rose-500'
          : settings.level >= 7
            ? 'bg-orange-500'
            : settings.level >= 4
              ? 'bg-amber-400'
              : 'bg-emerald-500';

  const levelTextColor =
    settings.level >= 16
      ? 'text-fuchsia-600'
      : settings.level >= 11
        ? 'text-violet-600'
        : settings.level >= 9
          ? 'text-rose-600'
          : settings.level >= 7
            ? 'text-orange-600'
            : settings.level >= 4
              ? 'text-amber-600'
              : 'text-emerald-600';

  const handlePresetClick = (preset: DifficultyPreset) => {
    if (disabled) return;
    if (preset === 'custom') {
      onChange({ ...settings, preset: 'custom' });
      return;
    }
    const targetLevel = PRESET_TO_LEVEL[preset];
    const meta = getDifficultyMeta(targetLevel);
    onChange({
      ...settings,
      level: meta.level,
      preset,
      operations: [...meta.operations],
      minNumber: meta.minNumber,
      maxNumber: meta.maxNumber,
      allowNegatives: meta.allowNegatives,
    });
  };

  const handleLevelChange = (level: number) => {
    if (disabled) return;
    const next = buildRoomSettingsFromLevel(level, { durationSec: settings.durationSec });
    onChange(next);
  };

  const toggleOperation = (op: MathOperation) => {
    if (disabled) return;
    const exists = settings.operations.includes(op);
    if (exists && settings.operations.length === 1) return;
    const nextOps = exists
      ? settings.operations.filter((item) => item !== op)
      : [...settings.operations, op];
    onChange({
      ...settings,
      preset: 'custom',
      operations: nextOps,
    });
  };

  const selectAllTopics = () => {
    if (disabled) return;
    onChange({
      ...settings,
      preset: 'custom',
      operations: OPERATION_CATALOG.map((item) => item.id),
    });
  };

  const selectBasicsOnly = () => {
    if (disabled) return;
    onChange({
      ...settings,
      preset: 'custom',
      operations: ['add', 'subtract', 'multiply', 'divide'],
    });
  };

  return (
    <div className="space-y-6">
      {/* Difficulty Level Bar */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)]">
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Difficulty Level Bar</h2>
            <p className="text-xs text-slate-500">
              Slide from Level 1 (Warmup) to Level {MAX_DIFFICULTY_LEVEL} (Transcendent)
            </p>
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/90 p-1"
            role="group"
            aria-label="Difficulty presets"
          >
            {PRESET_LIST.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={disabled}
                onClick={() => handlePresetClick(preset)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition-colors whitespace-nowrap shrink-0 ${
                  settings.preset === preset
                    ? preset === 'insane'
                      ? 'bg-fuchsia-500 text-white shadow-xs'
                      : preset === 'extreme'
                        ? 'bg-rose-500 text-white shadow-xs'
                        : 'bg-[#FACC15] text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                } disabled:opacity-60`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-amber-200/80 bg-[#FFFCF4] p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className={`font-mono text-base font-extrabold tabular-nums ${levelTextColor}`}>
                Level {settings.level} / {MAX_DIFFICULTY_LEVEL}
              </span>
              <span className="text-sm font-bold text-amber-600">· {levelMeta.label}</span>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              Range: {settings.minNumber}–{settings.maxNumber}
            </span>
          </div>

          {/* Segmented 20-step visual bar */}
          <div
            className="mt-3 grid grid-cols-10 sm:grid-cols-[repeat(20,minmax(0,1fr))] gap-1.5"
            role="group"
            aria-label="Difficulty level segments"
          >
            {LEVEL_SLOTS.map(({ level: lv, label }) => {
              const active = lv <= settings.level;
              return (
                <button
                  key={lv}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleLevelChange(lv)}
                  aria-label={`Difficulty level ${lv}`}
                  title={`Level ${lv}: ${label}`}
                  className="group flex flex-col items-center gap-1 focus-visible:outline-none disabled:cursor-not-allowed"
                >
                  <span
                    className={`h-3.5 w-full rounded-sm transition-colors ${
                      active ? barColor : 'bg-slate-200/90 group-hover:bg-slate-300'
                    }`}
                  />
                  <span
                    className={`font-mono text-[10px] font-bold tabular-nums ${
                      lv === settings.level
                        ? 'text-slate-900'
                        : 'text-slate-400 group-hover:text-slate-600'
                    }`}
                  >
                    {lv}
                  </span>
                </button>
              );
            })}
          </div>

          <input
            type="range"
            min={1}
            max={MAX_DIFFICULTY_LEVEL}
            step={1}
            disabled={disabled}
            aria-label="Difficulty level slider"
            value={settings.level}
            onChange={(e) => handleLevelChange(Number(e.target.value))}
            className="mt-2.5 w-full accent-amber-400 cursor-pointer disabled:cursor-not-allowed"
          />

          <p className="mt-1 text-xs text-slate-500">{levelMeta.description}</p>
        </div>
      </section>

      {/* Choose What to Review */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)]">
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Choose What to Review</h2>
            <p className="text-xs text-slate-500">
              Select the main topics you want to practice and race on
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled}
              aria-pressed={settings.operations.includes('word')}
              onClick={() => {
                const hasWord = settings.operations.includes('word');
                if (hasWord) {
                  const remaining = settings.operations.filter((op) => op !== 'word');
                  onChange({
                    ...settings,
                    preset: 'custom',
                    operations:
                      remaining.length > 0 ? remaining : ['add', 'subtract', 'multiply', 'divide'],
                  });
                } else {
                  onChange({
                    ...settings,
                    preset: 'custom',
                    operations: [...settings.operations, 'word'],
                  });
                }
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                settings.operations.includes('word')
                  ? 'border-amber-300 bg-[#FACC15] text-slate-950 shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950'
              }`}
            >
              Word Problems: {settings.operations.includes('word') ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={selectBasicsOnly}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap"
            >
              Basics Only
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={selectAllTopics}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap"
            >
              Select All
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {OPERATION_CATALOG.map((topic) => {
            const active = settings.operations.includes(topic.id);
            const palette = TOPIC_CARD_STYLES[topic.id];
            return (
              <button
                key={topic.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => toggleOperation(topic.id)}
                className={`flex items-center justify-between rounded-xl border px-4 py-3.5 text-left transition-all ${
                  active
                    ? `${palette.card} shadow-[0_2px_8px_-4px_rgba(15,23,42,0.08)]`
                    : 'border-slate-200 bg-slate-50/70 text-slate-400 hover:border-slate-300 hover:bg-white'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div
                    className={`text-sm font-bold truncate ${
                      active ? palette.title : 'text-slate-500'
                    }`}
                  >
                    {topic.label}
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-xs ${
                      active ? palette.example : 'text-slate-400'
                    }`}
                  >
                    {topic.example}
                  </div>
                </div>
                <span
                  className={`flex h-9 w-10 shrink-0 items-center justify-center rounded-lg font-mono text-sm font-extrabold shadow-2xs ${
                    active ? palette.badge : 'bg-slate-200/80 text-slate-500'
                  }`}
                >
                  {topic.symbol}
                </span>
              </button>
            );
          })}
        </div>

        {/* Duration & Negatives */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200/80 pt-5 sm:grid-cols-2">
          <div>
            <span className="block text-xs font-semibold text-slate-600 mb-2">Match Duration</span>
            <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1">
              {DURATION_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ ...settings, durationSec: sec })}
                  className={`rounded-lg py-1.5 font-mono text-xs font-bold transition-colors ${
                    settings.durationSec === sec
                      ? 'bg-[#FACC15] text-slate-950 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
            <div>
              <span className="block text-sm font-bold text-slate-900">Include Negatives</span>
              <span className="text-xs text-slate-500">Allow negative numbers</span>
            </div>
            <input
              type="checkbox"
              disabled={disabled}
              checked={settings.allowNegatives}
              onChange={(e) =>
                onChange({
                  ...settings,
                  preset: 'custom',
                  allowNegatives: e.target.checked,
                })
              }
              className="h-5 w-5 accent-amber-400 rounded cursor-pointer"
            />
          </div>
        </div>

        {/* Sample Preview */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
          <div className="min-w-0 flex-1">
            <span className="block text-xs text-slate-500">
              Live Question Preview ·{' '}
              {OPERATION_CATALOG.find((o) => o.id === sampleQuestion.operation)?.label}
            </span>
            {sampleQuestion.promptType === 'word' ? (
              <div className="mt-1 space-y-1">
                <p className="text-xs leading-relaxed text-slate-700">
                  {sampleQuestion.expression}
                </p>
                <p className="font-mono text-xs font-bold text-emerald-600 tabular-nums">
                  ANSWER: {sampleQuestion.answer} {sampleQuestion.unit ?? ''}
                </p>
              </div>
            ) : (
              <span className="font-mono text-lg font-extrabold text-slate-900 tabular-nums">
                {sampleQuestion.expression} = {sampleQuestion.answer}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSampleQuestion(generateQuestion(settings))}
            className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 shadow-2xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>New Sample</span>
          </button>
        </div>
      </section>
    </div>
  );
});
