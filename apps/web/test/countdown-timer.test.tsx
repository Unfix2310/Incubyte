import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CountdownTimer } from '../src/components/CountdownTimer.js';

describe('CountdownTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-18T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('CountdownTimer: renders mm:ss from expiresAt - serverNow, ticks with fake timers, and resists device clock changes', () => {
    render(
      <CountdownTimer serverNow="2026-10-18T12:00:00.000Z" expiresAt="2026-10-18T12:02:05.000Z" />,
    );

    expect(screen.getByText('02:05')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText('02:00')).toBeInTheDocument();

    // Simulate user jumping device wall clock +1 hour forward -> monotonic timer stays at 02:00!
    vi.setSystemTime(new Date('2026-10-18T13:00:00.000Z'));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('01:59')).toBeInTheDocument();
  });

  it('CountdownTimer: applies warning styling under 60 s, announces only at 1:00 and 0:00, and triggers onExpire', () => {
    const onExpire = vi.fn();
    render(
      <CountdownTimer
        serverNow="2026-10-18T12:00:00.000Z"
        expiresAt="2026-10-18T12:01:02.000Z"
        onExpire={onExpire}
      />,
    );

    const liveRegion = screen.getByRole('status');
    expect(liveRegion).toHaveTextContent('');
    expect(screen.getByText('01:02').closest('[data-state]')).toHaveAttribute(
      'data-state',
      'active',
    );

    // At 01:01 -> still no announcement
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(liveRegion).toHaveTextContent('');

    // Crossing 01:00 -> announces once
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('01:00')).toBeInTheDocument();
    expect(liveRegion).toHaveTextContent(/1 minute|one minute/i);

    // 00:59 -> warning state, live region does NOT change for 00:59
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('00:59').closest('[data-state]')).toHaveAttribute(
      'data-state',
      'warning',
    );
    expect(liveRegion).toHaveTextContent(/1 minute|one minute/i);

    // Reach 00:00 -> expired state + announcement + onExpire callback
    act(() => {
      vi.advanceTimersByTime(59_000);
    });
    expect(screen.getByText('00:00').closest('[data-state]')).toHaveAttribute(
      'data-state',
      'expired',
    );
    expect(liveRegion).toHaveTextContent(/expired/i);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('CountdownTimer: calls onVisibilityResync when tab becomes visible', () => {
    const onVisibilityResync = vi.fn();
    render(
      <CountdownTimer
        serverNow="2026-10-18T12:00:00.000Z"
        expiresAt="2026-10-18T12:08:00.000Z"
        onVisibilityResync={onVisibilityResync}
      />,
    );

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(onVisibilityResync).toHaveBeenCalledTimes(1);
  });
});
