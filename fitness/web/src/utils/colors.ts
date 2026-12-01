import type { Mode, StrengthSplit, Surface, TrainingKind } from '../types';

export function surfaceColor(s: Surface): string {
  return s === 'road' ? '#10b981' : '#f59e0b';
}

export function surfaceLabel(s: Surface): string {
  return s === 'road' ? '路跑' : '越野';
}

export function modeLabel(m: Mode): string {
  return m === 'training' ? '训练' : '参赛';
}

/** 参赛用红色强调，训练用中性。 */
export function modeColor(m: Mode): string {
  return m === 'race' ? '#ef4444' : '#6366f1';
}

export const STRENGTH_COLOR = '#8b5cf6';
export const CARDIO_COLOR = '#0ea5e9';
export const XUNJI_RUN_COLOR = '#14b8a6';

export function kindColor(k: TrainingKind): string {
  if (k === 'strength') return STRENGTH_COLOR;
  if (k === 'xunji_run') return XUNJI_RUN_COLOR;
  return CARDIO_COLOR;
}

export function kindLabel(k: TrainingKind): string {
  if (k === 'strength') return '力量';
  if (k === 'xunji_run') return '训记跑步';
  return '有氧';
}

const SPLIT_META: Record<StrengthSplit, { label: string; color: string }> = {
  push: { label: '胸肩三头', color: '#8b5cf6' },
  pull: { label: '背后二头', color: '#3b82f6' },
  legs: { label: '臀腿后侧', color: '#f97316' },
  shoulder: { label: '肩部', color: '#ec4899' },
  core: { label: '核心', color: '#14b8a6' },
  other: { label: '综合力量', color: '#64748b' },
};

export function splitLabel(s?: StrengthSplit): string {
  return SPLIT_META[s ?? 'other'].label;
}

export function splitColor(s?: StrengthSplit): string {
  return SPLIT_META[s ?? 'other'].color;
}
