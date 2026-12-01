import type { DayRecord } from '../types';

export interface FastingStatus {
  lastIntakeAt: Date;
  nextEatAt: Date;
  canEat: boolean;
  elapsedMinutes: number;
  remainingMinutes: number;
}

function parseOffsetTimestamp(value: string): Date | null {
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

export function currentFastingStatus(
  records: DayRecord[],
  hours: number,
  now = new Date(),
): FastingStatus | null {
  const starts = records
    .map((record) => record.fasting?.lastCaloricIntakeAt)
    .filter((value): value is string => Boolean(value))
    .map(parseOffsetTimestamp)
    .filter((value): value is Date => value !== null);
  if (starts.length === 0 || !Number.isFinite(hours) || hours <= 0) return null;

  const lastIntakeAt = new Date(Math.max(...starts.map((start) => start.valueOf())));
  const nextEatAt = new Date(lastIntakeAt.valueOf() + hours * 60 * 60 * 1000);
  const elapsedMinutes = Math.max(0, Math.floor((now.valueOf() - lastIntakeAt.valueOf()) / 60_000));
  const remainingMinutes = Math.max(0, Math.ceil((nextEatAt.valueOf() - now.valueOf()) / 60_000));
  return { lastIntakeAt, nextEatAt, canEat: now >= nextEatAt, elapsedMinutes, remainingMinutes };
}

export function formatFastingDateTime(value: Date): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(value);
}

export function formatRemaining(minutes: number): string {
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}
