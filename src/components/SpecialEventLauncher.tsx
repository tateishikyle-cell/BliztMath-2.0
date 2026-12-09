import React, { useState } from 'react';
import { Calculator, KeyRound, Sparkles } from 'lucide-react';
import { SpecialEventScope, SpecialEventType } from '../types/game';

interface SpecialEventLauncherProps {
  canLaunchGlobal: boolean;
  canLaunchRoom: boolean;
  roomId?: string | null;
  onLaunch: (opts: {
    type: SpecialEventType;
    scope: SpecialEventScope;
    durationSec: number;
    codeLength?: number;
    largeCount?: number;
  }) => void;
}

export function SpecialEventLauncher({
  canLaunchGlobal,
  canLaunchRoom,
  roomId,
  onLaunch,
}: SpecialEventLauncherProps) {
  const [eventType, setEventType] = useState<SpecialEventType>('safe_crack');
  const [scope, setScope] = useState<SpecialEventScope>(() =>
    canLaunchRoom ? 'room' : 'global'
  );
  const [durationSec, setDurationSec] = useState<number>(120);
  const [codeLength, setCodeLength] = useState<number>(4);
  const [largeCount, setLargeCount] = useState<number>(2);

  if (!canLaunchGlobal && !canLaunchRoom) return null;

  const effectiveScope: SpecialEventScope =
    scope === 'global' && canLaunchGlobal
      ? 'global'
      : canLaunchRoom
        ? 'room'
        : 'global';

  return (
    <div className="rounded-2xl border border-white/10 bg-[#131C2E] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Live Special Events</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Launch a real-time Safe Cracker or Countdown Numbers challenge for players.
          </p>
        </div>

        {canLaunchGlobal && canLaunchRoom && (
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#0B1120] p-1">
            <button
              type="button"
              onClick={() => setScope('room')}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                effectiveScope === 'room'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Room {roomId ?? ''}
            </button>
            <button
              type="button"
              onClick={() => setScope('global')}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                effectiveScope === 'global'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Global
            </button>
          </div>
        )}
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setEventType('safe_crack');
            setDurationSec(120);
          }}
          className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${
            eventType === 'safe_crack'
              ? 'border-amber-400 bg-amber-400/10 text-white'
              : 'border-white/10 bg-[#0B1120] text-slate-300 hover:bg-white/5'
          }`}
        >
          <KeyRound className="h-5 w-5 text-amber-400 shrink-0" />
          <div>
            <div className="text-sm font-bold">Safe Cracker</div>
            <div className="text-[11px] text-slate-400">
              Wordle digit feedback + math clue locks
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setEventType('countdown_numbers');
            setDurationSec(90);
          }}
          className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${
            eventType === 'countdown_numbers'
              ? 'border-amber-400 bg-amber-400/10 text-white'
              : 'border-white/10 bg-[#0B1120] text-slate-300 hover:bg-white/5'
          }`}
        >
          <Calculator className="h-5 w-5 text-sky-400 shrink-0" />
          <div>
            <div className="text-sm font-bold">Countdown Numbers</div>
            <div className="text-[11px] text-slate-400">
              Combine 6 tiles to hit a 3-digit target
            </div>
          </div>
        </button>
      </div>

      {/* Quick Configuration */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 text-slate-300 font-semibold">
            <span>Duration</span>
            <select
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="rounded-lg border border-white/15 bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
            >
              <option value={60}>60s</option>
              <option value={90}>90s</option>
              <option value={120}>120s</option>
              <option value={180}>180s</option>
            </select>
          </label>

          {eventType === 'safe_crack' ? (
            <label className="flex items-center gap-2 text-slate-300 font-semibold">
              <span>Digits</span>
              <select
                value={codeLength}
                onChange={(e) => setCodeLength(Number(e.target.value))}
                className="rounded-lg border border-white/15 bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
              >
                <option value={4}>4 digits</option>
                <option value={5}>5 digits</option>
              </select>
            </label>
          ) : (
            <label className="flex items-center gap-2 text-slate-300 font-semibold">
              <span>Large Tiles</span>
              <select
                value={largeCount}
                onChange={(e) => setLargeCount(Number(e.target.value))}
                className="rounded-lg border border-white/15 bg-[#0B1120] px-2.5 py-1.5 font-mono text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
              >
                <option value={0}>0 large + 6 small</option>
                <option value={1}>1 large + 5 small</option>
                <option value={2}>2 large + 4 small</option>
                <option value={3}>3 large + 3 small</option>
                <option value={4}>4 large + 2 small</option>
              </select>
            </label>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            onLaunch({
              type: eventType,
              scope: effectiveScope,
              durationSec,
              codeLength,
              largeCount,
            })
          }
          className="rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300 transition-colors"
        >
          Launch {effectiveScope === 'global' ? 'Global' : 'Room'} Event
        </button>
      </div>
    </div>
  );
}
