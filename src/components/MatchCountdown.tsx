import { memo, useEffect, useRef, useState } from 'react';
import { soundFX } from '../utils/sound';

interface MatchCountdownProps {
  endsAt: number | null;
  suffix?: string;
  normalClassName?: string;
  urgentClassName?: string;
  playTicks?: boolean;
  onExpire?: () => void;
}

export const MatchCountdown = memo(function MatchCountdown({
  endsAt,
  suffix = 's',
  normalClassName = 'text-amber-600',
  urgentClassName = 'text-rose-600',
  playTicks = false,
  onExpire,
}: MatchCountdownProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    endsAt ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : 0
  );
  const lastSoundSecRef = useRef<number>(-1);
  const expiredFiredRef = useRef<boolean>(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    lastSoundSecRef.current = -1;
    expiredFiredRef.current = false;
    if (!endsAt) {
      setSecondsLeft(0);
      return;
    }

    const tick = () => {
      const remainingMs = Math.max(0, endsAt - Date.now());
      const sec = Math.ceil(remainingMs / 1000);
      setSecondsLeft((prev) => (prev === sec ? prev : sec));

      if (playTicks && sec > 0 && sec <= 5 && sec !== lastSoundSecRef.current) {
        lastSoundSecRef.current = sec;
        soundFX.playTick(sec <= 2);
      }

      if (remainingMs <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpireRef.current?.();
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 120);
    return () => window.clearInterval(intervalId);
  }, [endsAt, playTicks]);

  return (
    <span className={secondsLeft <= 10 ? urgentClassName : normalClassName}>
      {secondsLeft}
      {suffix}
    </span>
  );
});
