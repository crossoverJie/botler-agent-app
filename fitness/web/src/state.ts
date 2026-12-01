import { bodyRecords, records, trainingRecords } from './data';
import type { BodyDay, DayRecord, TrainingDay } from './types';
import type { MuscleId } from './utils/muscleMap';

export type View = 'day' | 'week' | 'month' | 'year' | 'strength' | 'races' | 'prep';
export type CategoryFilter = 'all' | 'run' | 'strength' | 'cardio';
export type SurfaceFilter = 'all' | 'road' | 'trail';
export type ModeFilter = 'all' | 'training' | 'race';
export type YearMetric = 'activity' | 'run' | 'strength';
export type BodyMapMode = 'heat' | 'recovery';

export interface AppState {
  view: View;
  selectedDate: Date;
  category: CategoryFilter;
  surface: SurfaceFilter;
  mode: ModeFilter;
  yearMetric: YearMetric;
  selectedExercise: string;
  /** 人体图全局交互状态：选中的部位（用于日历反选高亮）、是否叠加跑步/楼梯、力量页热力/恢复切换 */
  selectedMuscle: MuscleId | null;
  includeCardioMuscles: boolean;
  bodyMapMode: BodyMapMode;
  records: Map<string, DayRecord>;
  training: Map<string, TrainingDay>;
  body: Map<string, BodyDay>;
}

type Listener = () => void;
const listeners: Listener[] = [];

export const state: AppState = {
  view: 'month',
  selectedDate: new Date(),
  category: 'all',
  surface: 'all',
  mode: 'all',
  yearMetric: 'activity',
  selectedExercise: '杠铃卧推',
  selectedMuscle: null,
  includeCardioMuscles: true,
  bodyMapMode: 'heat',
  records,
  training: trainingRecords,
  body: bodyRecords,
};

export function setState(patch: Partial<AppState>): void {
  Object.assign(state, patch);
  emit();
}

export function subscribe(fn: Listener): void {
  listeners.push(fn);
}

function emit(): void {
  for (const l of listeners) l();
}
