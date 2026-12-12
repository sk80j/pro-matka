import { useEffect, useMemo, useState } from 'react';
import type { MarketItem } from './api';

export interface MarketCountdownState {
  label: string;
  remaining: string;
  totalSeconds: number | null;
  isUrgent: boolean;
  isClosed: boolean;
  hasSchedule: boolean;
}

function getIstNowSeconds(): number {
  const now = new Date();
  const utcSeconds =
    now.getUTCHours() * 3600 +
    now.getUTCMinutes() * 60 +
    now.getUTCSeconds();
  // IST is UTC+05:30 (19800 seconds)
  return (utcSeconds + 19800) % 86400;
}

function parseHHMMToSeconds(value?: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3]?.toUpperCase();
  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) return null;
  if (period) {
    if (hours < 1 || hours > 12) return null;
    if (period === 'PM' && hours !== 12) hours += 12;
    if (period === 'AM' && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return hours * 3600 + minutes * 60;
}

function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function useMarketCountdown(options: {
  openTime?: string | null;
  closeTime?: string | null;
  activeSession?: 'OPEN' | 'CLOSE' | 'FULL';
  availability?: MarketItem['availability'] | null;
  mode?: 'MAIN' | 'GALI_DISAWAR';
}): MarketCountdownState {
  const { openTime, closeTime, activeSession = 'OPEN', availability, mode = 'MAIN' } = options;
  const [istSeconds, setIstSeconds] = useState<number>(() => getIstNowSeconds());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIstSeconds(getIstNowSeconds());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return useMemo(() => {
    const statusLabel = availability?.statusLabel;
    const timingMissing = statusLabel === 'TIMING_NOT_SET' || statusLabel === 'TIMING_UNAVAILABLE';

    if (availability && !availability.isOpenForBetting) {
      return {
        label:
          statusLabel === 'TIMING_NOT_SET'
            ? 'Timing not set'
            : statusLabel === 'TIMING_UNAVAILABLE'
              ? 'Timing unavailable'
              : 'Betting closed',
        remaining: '--:--:--',
        totalSeconds: null,
        isUrgent: false,
        isClosed: true,
        hasSchedule: !timingMissing,
      };
    }

    const openSec = parseHHMMToSeconds(openTime);
    const closeSec = parseHHMMToSeconds(closeTime);

    const targetIsClose =
      mode === 'GALI_DISAWAR' ||
      activeSession === 'CLOSE' ||
      (availability != null && !availability.openSessionAvailable && availability.closeSessionAvailable);

    const targetSec = targetIsClose ? closeSec : openSec;
    const label =
      mode === 'GALI_DISAWAR'
        ? 'Closes in'
        : targetIsClose
          ? 'Close cutoff in'
          : 'Open cutoff in';

    if (targetSec === null || timingMissing) {
      return {
        label: statusLabel === 'TIMING_NOT_SET' ? 'Timing not set' : 'Timing unavailable',
        remaining: '--:--:--',
        totalSeconds: null,
        isUrgent: false,
        isClosed: false,
        hasSchedule: false,
      };
    }

    let diff = targetSec - istSeconds;
    // Handle overnight markets where closeTime < openTime (e.g., 22:00 -> 04:00)
    if (diff < 0 && openSec !== null && closeSec !== null && closeSec < openSec) {
      diff += 86400;
    }

    if (diff <= 0) {
      return {
        label: targetIsClose ? 'Close cutoff reached' : 'Open cutoff reached',
        remaining: '00:00:00',
        totalSeconds: 0,
        isUrgent: true,
        isClosed: true,
        hasSchedule: true,
      };
    }

    return {
      label,
      remaining: formatDuration(diff),
      totalSeconds: diff,
      isUrgent: diff <= 900, // 15 minutes or less
      isClosed: false,
      hasSchedule: true,
    };
  }, [openTime, closeTime, activeSession, availability, mode, istSeconds]);
}
