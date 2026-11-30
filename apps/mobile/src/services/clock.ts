import { useEffect, useState } from 'react';
import { useDevSettings } from '@/dev/devSettings';

// One source of "now" for the app and MockApi, so the dev menu can move time (simulated clock)
// to demo the Unlock card, extension offers and reminders. Never call Date.now() for business
// logic; use clock.now().

export const clock = {
  now(): Date {
    return new Date(Date.now() + useDevSettings.getState().clockOffsetMs);
  },
};

/** Re-renders every `intervalMs` (and when the simulated clock changes) with the current time. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    const id = setInterval(() => setNow(clock.now()), intervalMs);
    // Re-render immediately when the dev menu moves the clock.
    const unsubscribe = useDevSettings.subscribe((s, prev) => {
      if (s.clockOffsetMs !== prev.clockOffsetMs) setNow(clock.now());
    });
    return () => {
      clearInterval(id);
      unsubscribe();
    };
  }, [intervalMs]);
  return now;
}
