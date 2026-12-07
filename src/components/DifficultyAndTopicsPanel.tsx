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
              : 'bg-emerald-400';

  const levelTextColor =
    settings.level >= 16
      ? 'text-fuchsia-400'
      : settings.level >= 11
        ? 'text-violet-400'
        : settings.level >= 9
          ? 'text-rose-400'
          : settings.level >= 7
            ? 'text-orange-400'
            : settings.level >= 4
              ? 'text-amber-400'
              : 'text-emerald-400';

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
      <section className="rounded-2xl border border-white/10 bg-[#131C2E] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Difficulty Level Bar</h2>
            <p className="text-xs text-slate-400">
              Slide from Level 1 (Warmup) to Level {MAX_DIFFICULTY_LEVEL} (Transcendent)
            </p>
          </div>

          <div
            className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0B1120] p-1"
            role="group"
            aria-label="Difficulty presets"
          >
            {PRESET_LIST.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={disabled}
                onClick={() => handlePresetClick(preset)}
                className={`rounded-md px-2.5 py-1 text-xs font-bold capitalize transition-colors whitespace-nowrap shrink-0 ${
                  settings.preset === preset
                    ? preset === 'insane'
                      ? 'bg-fuchsia-500 text-white'
                      : preset === 'extreme'
                        ? 'bg-rose-500 text-white'
                        : 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                } disabled:opacity-60`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-[#0B1120] p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className={`font-mono text-base font-extrabold tabular-nums ${levelTextColor}`}>
                Level {settings.level} / {MAX_DIFFICULTY_LEVEL}
              </span>
              <span className="text-sm font-bold text-white">· {levelMeta.label}</span>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              Range: {settings.minNumber}–{settings.maxNumber}
            </span>
          </div>

          {/* Segmented 20-step visual bar (Levels 1-10 + Levels 11-20) */}
          <div
            className="mt-3 grid grid-cols-10 sm:grid-cols-[repeat(20,minmax(0,1fr))] gap-1"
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
                      active ? barColor : 'bg-white/10 group-hover:bg-white/25'
                    }`}
                  />
                  <span
                    className={`font-mono text-[10px] font-bold tabular-nums ${
                      lv === settings.level
                        ? 'text-white'
                        : 'text-slate-500 group-hover:text-slate-300'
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
            className="mt-2 w-full accent-amber-400 cursor-pointer disabled:cursor-not-allowed"
          />

          <p className="mt-1 text-xs text-slate-400">{levelMeta.description}</p>
        </div>
      </section>

      {/* Choose What to Review */}
      <section className="rounded-2xl border border-white/10 bg-[#131C2E] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Choose What to Review</h2>
            <p className="text-xs text-slate-400">
              Select the math topics you want to practice and race on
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
                    operations: remaining.length > 0 ? remaining : ['add', 'subtract', 'multiply', 'divide'],
                  });
                } else {
                  onChange({
                    ...settings,
                    preset: 'custom',
                    operations: [...settings.operations, 'word'],
                  });
                }
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                settings.operations.includes('word')
                  ? 'border-amber-400 bg-amber-400 text-slate-950'
                  : 'border-white/10 bg-[#0B1120] text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              Word Problems: {settings.operations.includes('word') ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={selectBasicsOnly}
              className="rounded-lg border border-white/10 bg-[#0B1120] px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-white/25 hover:text-white transition-colors whitespace-nowrap"
            >
              Basics Only
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={selectAllTopics}
              className="rounded-lg border border-white/10 bg-[#0B1120] px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-white/25 hover:text-white transition-colors whitespace-nowrap"
            >
              Select All
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {OPERATION_CATALOG.map((topic) => {
            const active = settings.operations.includes(topic.id);
            return (
              <button
                key={topic.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => toggleOperation(topic.id)}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition-colors ${
                  active
                    ? 'border-amber-400/70 bg-amber-400/10 text-white'
                    : 'border-white/10 bg-[#0B1120] text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="text-sm font-bold truncate">{topic.label}</div>
                  <div className="mt-0.5 font-mono text-xs text-slate-400">{topic.example}</div>
                </div>
                <span
                  className={`flex h-8 w-10 shrink-0 items-center justify-center rounded-lg font-mono text-sm font-extrabold ${
                    active ? 'bg-amber-400 text-slate-950' : 'bg-white/5 text-slate-400'
                  }`}
                >
                  {topic.symbol}
                </span>
              </button>
            );
          })}
        </div>

        {/* Duration & Negatives */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-white/10 pt-5 sm:grid-cols-2">
          <div>
            <span className="block text-xs font-medium text-slate-400 mb-2">Match Duration</span>
            <div className="grid grid-cols-4 gap-1.5 rounded-lg border border-white/10 bg-[#0B1120] p-1">
              {DURATION_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ ...settings, durationSec: sec })}
                  className={`rounded-md py-1.5 font-mono text-xs font-bold transition-colors ${
                    settings.durationSec === sec
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0B1120] px-4 py-3">
            <div>
              <span className="block text-sm font-semibold text-white">Include Negatives</span>
              <span className="text-xs text-slate-400">Allow negative numbers</span>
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
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-white/10 bg-[#0B1120] px-4 py-3">
          <div className="min-w-0 flex-1">
            <span className="block text-xs text-slate-400">
              Live Question Preview ·{' '}
              {OPERATION_CATALOG.find((o) => o.id === sampleQuestion.operation)?.label}
            </span>
            {sampleQuestion.promptType === 'word' ? (
              <div className="mt-1 space-y-1">
                <p className="text-xs leading-relaxed text-slate-200">
                  {sampleQuestion.expression}
                </p>
                <p className="font-mono text-xs font-bold text-emerald-400 tabular-nums">
                  ANSWER: {sampleQuestion.answer} {sampleQuestion.unit ?? ''}
                </p>
              </div>
            ) : (
              <span className="font-mono text-lg font-extrabold text-white tabular-nums">
                {sampleQuestion.expression} = {sampleQuestion.answer}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSampleQuestion(generateQuestion(settings))}
            className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>New Sample</span>
          </button>
        </div>
      </section>
    </div>
  );
});
