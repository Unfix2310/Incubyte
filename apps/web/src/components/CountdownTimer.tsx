import type { ReactNode } from 'react';
import { Clock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export interface CountdownTimerProps {
  expiresAt: string;
  serverNow: string;
  onExpire?: () => void;
  onVisibilityResync?: () => void;
}

function computeInitialRemainingMs(expiresAt: string, serverNow: string): number {
  const diff = Date.parse(expiresAt) - Date.parse(serverNow);
  return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

function formatMmSs(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CountdownTimer({
  expiresAt,
  serverNow,
  onExpire,
  onVisibilityResync,
}: CountdownTimerProps): ReactNode {
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    Math.ceil(computeInitialRemainingMs(expiresAt, serverNow) / 1000),
  );
  const [announcement, setAnnouncement] = useState('');

  const onExpireRef = useRef(onExpire);
  const onResyncRef = useRef(onVisibilityResync);
  onExpireRef.current = onExpire;
  onResyncRef.current = onVisibilityResync;

  const announcedMinuteRef = useRef(false);
  const announcedExpiryRef = useRef(false);

  useEffect(() => {
    const initialMs = computeInitialRemainingMs(expiresAt, serverNow);
    const startPerfMs = performance.now();
    const initialSec = Math.ceil(initialMs / 1000);
    setRemainingSeconds(initialSec);
    announcedMinuteRef.current = initialSec <= 60;
    announcedExpiryRef.current = initialSec === 0;

    if (initialSec === 0) {
      setAnnouncement('Your reservation has expired.');
      onExpireRef.current?.();
      return;
    }

    const timer = setInterval(() => {
      // Anchor elapsed ticks monotonically to performance.now() so OS clock changes have no effect
      const elapsedMs = Math.max(0, performance.now() - startPerfMs);
      const nextSec = Math.max(0, Math.ceil((initialMs - elapsedMs) / 1000));
      setRemainingSeconds(nextSec);

      if (nextSec <= 60 && nextSec > 0 && !announcedMinuteRef.current) {
        announcedMinuteRef.current = true;
        setAnnouncement('1 minute remaining to complete your checkout.');
      }

      if (nextSec === 0 && !announcedExpiryRef.current) {
        announcedExpiryRef.current = true;
        setAnnouncement('Your reservation has expired.');
        onExpireRef.current?.();
        clearInterval(timer);
      }
    }, 250);

    return () => clearInterval(timer);
  }, [expiresAt, serverNow]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        onResyncRef.current?.();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const state: 'active' | 'warning' | 'expired' =
    remainingSeconds === 0 ? 'expired' : remainingSeconds < 60 ? 'warning' : 'active';

  const toneClass =
    state === 'expired'
      ? 'border-danger text-danger'
      : state === 'warning'
        ? 'border-warning text-warning'
        : 'border-border-strong text-ink';

  return (
    <div
      data-state={state}
      className={`inline-flex items-center gap-2 rounded-full border bg-surface px-3.5 py-1.5 text-sm font-semibold ${toneClass}`}
    >
      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="sr-only">Hold time remaining:</span>
      <span className="tabular-nums">{formatMmSs(remainingSeconds)}</span>
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}
