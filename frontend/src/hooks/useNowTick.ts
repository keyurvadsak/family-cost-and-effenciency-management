import { useEffect, useState } from 'react';

/**
 * Lightweight clock tick for live relative timestamps ("Updated just now" -> "1m ago").
 */
export function useNowTick(intervalMs = 30_000): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return nowMs;
}
