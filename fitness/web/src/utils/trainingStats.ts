import { records, sortedBody, sortedTraining, trainingRecords } from '../data';
import type { CategoryFilter } from '../state';
import type {
  BodyDay,
  DayRecord,
  StrengthSplit,
  TrainingDay,
  TrainingSession,
} from '../types';
import { matches, type Filters } from './stats';

/** 估算 1RM（Epley 公式，reps=1 时返回重量本身，reps>15 截断防止虚高）。 */
export function estimate1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  const effReps = Math.min(reps, 15);
  return weight * (1 + effReps / 30);
}

/** 某天 Keep 跑步记录是否存在（用于判断训记 Running 是否重复）。 */
export function hasKeepRun(dateStr: string): boolean {
  const r = records.get(dateStr);
  return !!r && r.runs.length > 0;
}

/** 获取某天去重后的训记 sessions（keep 已有跑步的日期，xunji_run 标记 duplicate）。 */
export function dayTrainingSessions(
  dateStr: string,
  includeDuplicateRun = false,
): { session: TrainingSession; duplicateRun: boolean }[] {
  const td = trainingRecords.get(dateStr);
  if (!td) return [];
  const hasKeep = hasKeepRun(dateStr);
  const out: { session: TrainingSession; duplicateRun: boolean }[] = [];
  for (const s of td.sessions) {
    const dup = s.kind === 'xunji_run' && hasKeep;
    if (dup && !includeDuplicateRun) continue;
    out.push({ session: s, duplicateRun: dup });
  }
  return out;
}

export interface DayCombinedSummary {
  date: string;
  runKm: number;
  runCount: number;
  runDurationS: number;
  hasRoad: boolean;
  hasTrail: boolean;
  hasRace: boolean;
  strengthCount: number;
  strengthVolumeKg: number;
  strengthSets: number;
  strengthDurationS: number;
  strengthSplits: StrengthSplit[];
  cardioCount: number;
  cardioDurationS: number;
  cardioTitles: string[];
  totalDurationS: number;
  totalCalories: number;
  hasAny: boolean;
}

/** 计算单日综合汇总（支持按当前筛选过滤）。 */
export function computeDaySummary(
  dateStr: string,
  category: CategoryFilter = 'all',
  runFilter: Filters = { surface: 'all', mode: 'all' },
): DayCombinedSummary {
  const runRec: DayRecord | undefined = records.get(dateStr);
  const td: TrainingDay | undefined = trainingRecords.get(dateStr);
  const keepRunExists = !!runRec && runRec.runs.length > 0;

  let runKm = 0;
  let runCount = 0;
  let runDurationS = 0;
  let hasRoad = false;
  let hasTrail = false;
  let hasRace = false;
  let totalCalories = 0;

  if ((category === 'all' || category === 'run') && runRec) {
    for (const r of runRec.runs) {
      if (!matches(r, runFilter)) continue;
      runKm += r.distanceKm;
      runCount += 1;
      runDurationS += r.durationS;
      totalCalories += r.calories ?? 0;
      if (r.surface === 'road') hasRoad = true;
      if (r.surface === 'trail') hasTrail = true;
      if (r.mode === 'race') hasRace = true;
    }
  }

  let strengthCount = 0;
  let strengthVolumeKg = 0;
  let strengthSets = 0;
  let strengthDurationS = 0;
  const splitSet = new Set<StrengthSplit>();

  let cardioCount = 0;
  let cardioDurationS = 0;
  const cardioTitles: string[] = [];

  if (td) {
    for (const s of td.sessions) {
      if (s.kind === 'strength') {
        if (category !== 'all' && category !== 'strength') continue;
        strengthCount += 1;
        strengthVolumeKg += s.volumeKg ?? 0;
        strengthSets += s.doneSets ?? 0;
        strengthDurationS += s.durationS;
        totalCalories += s.calories ?? 0;
        if (s.split) splitSet.add(s.split);
      } else if (s.kind === 'xunji_run') {
        if (keepRunExists) continue; // Keep 已有跑步，避免重复统计
        if (category === 'all' || category === 'cardio') {
          cardioCount += 1;
          cardioDurationS += s.durationS;
          totalCalories += s.calories ?? 0;
          cardioTitles.push(s.title);
        }
      } else {
        // cardio: 楼梯/步行/自行车/椭圆机/远足 等全展示
        if (category !== 'all' && category !== 'cardio') continue;
        cardioCount += 1;
        cardioDurationS += s.durationS;
        totalCalories += s.calories ?? 0;
        cardioTitles.push(s.title);
      }
    }
  }

  const totalDurationS = runDurationS + strengthDurationS + cardioDurationS;
  const hasAny = runCount > 0 || strengthCount > 0 || cardioCount > 0;

  return {
    date: dateStr,
    runKm,
    runCount,
    runDurationS,
    hasRoad,
    hasTrail,
    hasRace,
    strengthCount,
    strengthVolumeKg,
    strengthSets,
    strengthDurationS,
    strengthSplits: [...splitSet],
    cardioCount,
    cardioDurationS,
    cardioTitles,
    totalDurationS,
    totalCalories,
    hasAny,
  };
}

export interface ScopeTrainingStats {
  activeDays: number;
  strengthSessions: number;
  strengthVolumeKg: number;
  strengthSets: number;
  strengthDurationS: number;
  strengthCalories: number;
  cardioSessions: number;
  cardioDurationS: number;
  cardioCalories: number;
  stairsCount: number;
  walkCount: number;
  totalDurationS: number;
  totalCalories: number;
}

export function computeTrainingScope(
  dates: string[],
  category: CategoryFilter,
  runFilter: Filters,
): ScopeTrainingStats {
  let activeDays = 0;
  let strengthSessions = 0;
  let strengthVolumeKg = 0;
  let strengthSets = 0;
  let strengthDurationS = 0;
  let strengthCalories = 0;
  let cardioSessions = 0;
  let cardioDurationS = 0;
  let cardioCalories = 0;
  let stairsCount = 0;
  let walkCount = 0;
  let totalDurationS = 0;
  let totalCalories = 0;

  for (const ds of dates) {
    const sum = computeDaySummary(ds, category, runFilter);
    if (sum.hasAny) activeDays += 1;
    strengthSessions += sum.strengthCount;
    strengthVolumeKg += sum.strengthVolumeKg;
    strengthSets += sum.strengthSets;
    strengthDurationS += sum.strengthDurationS;
    cardioSessions += sum.cardioCount;
    cardioDurationS += sum.cardioDurationS;
    totalDurationS += sum.totalDurationS;
    totalCalories += sum.totalCalories;

    const td = trainingRecords.get(ds);
    const keepRunExists = hasKeepRun(ds);
    if (td) {
      for (const s of td.sessions) {
        if (s.kind === 'strength') {
          strengthCalories += s.calories ?? 0;
        } else if (s.kind === 'cardio' || (s.kind === 'xunji_run' && !keepRunExists)) {
          cardioCalories += s.calories ?? 0;
          if (s.title.includes('楼梯')) stairsCount += 1;
          else if (s.title.includes('步行')) walkCount += 1;
        }
      }
    }
  }

  return {
    activeDays,
    strengthSessions,
    strengthVolumeKg,
    strengthSets,
    strengthDurationS,
    strengthCalories,
    cardioSessions,
    cardioDurationS,
    cardioCalories,
    stairsCount,
    walkCount,
    totalDurationS,
    totalCalories,
  };
}

/* ==================== 力量分析专用指标 ==================== */

export interface StrengthSessionPoint {
  date: string;
  title: string;
  split: StrengthSplit;
  volumeKg: number;
  doneSets: number;
  durationS: number;
  calories: number;
  movementCount: number;
}

export function allStrengthSessions(): StrengthSessionPoint[] {
  const out: StrengthSessionPoint[] = [];
  for (const td of sortedTraining()) {
    for (const s of td.sessions) {
      if (s.kind !== 'strength') continue;
      out.push({
        date: td.date,
        title: s.title,
        split: s.split ?? 'other',
        volumeKg: s.volumeKg ?? 0,
        doneSets: s.doneSets ?? 0,
        durationS: s.durationS,
        calories: s.calories ?? 0,
        movementCount: s.movements?.length ?? 0,
      });
    }
  }
  return out;
}

export interface ExerciseSessionStat {
  date: string;
  maxWeight: number;
  best1RM: number;
  bestReps: number;
  bestWeightAtReps: number;
  volumeKg: number;
  workSets: number;
  totalReps: number;
  isBodyweight: boolean;
}

export interface ExerciseSummary {
  name: string;
  sessionsCount: number;
  totalSets: number;
  totalVolumeKg: number;
  prWeight: number;
  prWeightDate: string;
  pr1RM: number;
  pr1RMDate: string;
  prReps: number;
  prRepsDate: string;
  prVolume: number;
  prVolumeDate: string;
  isBodyweightOnly: boolean;
  lastDate: string;
  history: ExerciseSessionStat[];
}

let cachedExercises: ExerciseSummary[] | null = null;

export function allExerciseSummaries(): ExerciseSummary[] {
  if (cachedExercises) return cachedExercises;
  const map = new Map<string, ExerciseSessionStat[]>();

  for (const td of sortedTraining()) {
    for (const s of td.sessions) {
      if (s.kind !== 'strength' || !s.movements) continue;
      for (const m of s.movements) {
        const sets = m.sets || [];
        const mult = m.singleSide ? 2 : 1;
        let maxW = 0;
        let best1RM = 0;
        let bestReps = 0;
        let bestWAtReps = 0;
        let vol = 0;
        let workSets = 0;
        let totalReps = 0;

        for (const st of sets) {
          if (!st.done) continue;
          const isWarmup = st.type === '热';
          const w = st.w ?? 0;
          const r = st.r ?? 0;
          if (!isWarmup) {
            workSets += 1;
            totalReps += r;
            if (w > 0 && r > 0) {
              vol += w * r * mult;
              if (w > maxW) maxW = w;
              const e1rm = estimate1RM(w, r);
              if (e1rm > best1RM) {
                best1RM = e1rm;
                bestWAtReps = w;
              }
            }
            if (r > bestReps) bestReps = r;
          }
        }
        if (workSets === 0) continue;

        const list = map.get(m.name) ?? [];
        const existing = list.find((x) => x.date === td.date);
        if (existing) {
          existing.maxWeight = Math.max(existing.maxWeight, maxW);
          if (best1RM > existing.best1RM) {
            existing.best1RM = best1RM;
            existing.bestWeightAtReps = bestWAtReps;
          }
          existing.bestReps = Math.max(existing.bestReps, bestReps);
          existing.volumeKg += vol;
          existing.workSets += workSets;
          existing.totalReps += totalReps;
          existing.isBodyweight = existing.maxWeight <= 0;
        } else {
          list.push({
            date: td.date,
            maxWeight: maxW,
            best1RM: Math.round(best1RM * 10) / 10,
            bestReps,
            bestWeightAtReps: bestWAtReps,
            volumeKg: Math.round(vol),
            workSets,
            totalReps,
            isBodyweight: maxW <= 0,
          });
          map.set(m.name, list);
        }
      }
    }
  }

  const summaries: ExerciseSummary[] = [];
  for (const [name, history] of map.entries()) {
    history.sort((a, b) => (a.date < b.date ? -1 : 1));
    let totalSets = 0;
    let totalVolumeKg = 0;
    let prWeight = 0;
    let prWeightDate = '';
    let pr1RM = 0;
    let pr1RMDate = '';
    let prReps = 0;
    let prRepsDate = '';
    let prVolume = 0;
    let prVolumeDate = '';
    for (const h of history) {
      totalSets += h.workSets;
      totalVolumeKg += h.volumeKg;
      if (h.maxWeight > prWeight) {
        prWeight = h.maxWeight;
        prWeightDate = h.date;
      }
      if (h.best1RM > pr1RM) {
        pr1RM = h.best1RM;
        pr1RMDate = h.date;
      }
      if (h.bestReps > prReps) {
        prReps = h.bestReps;
        prRepsDate = h.date;
      }
      if (h.volumeKg > prVolume) {
        prVolume = h.volumeKg;
        prVolumeDate = h.date;
      }
    }
    summaries.push({
      name,
      sessionsCount: history.length,
      totalSets,
      totalVolumeKg: Math.round(totalVolumeKg),
      prWeight,
      prWeightDate,
      pr1RM: Math.round(pr1RM * 10) / 10,
      pr1RMDate,
      prReps,
      prRepsDate,
      prVolume: Math.round(prVolume),
      prVolumeDate,
      isBodyweightOnly: prWeight <= 0,
      lastDate: history[history.length - 1].date,
      history,
    });
  }
  summaries.sort((a, b) => b.sessionsCount - a.sessionsCount || b.totalVolumeKg - a.totalVolumeKg);
  cachedExercises = summaries;
  return summaries;
}

/** 找到某日期最近一次有效体重（<= 该日期优先，否则取全库最近值）。 */
export function nearestBodyWeight(dateStr: string): number | null {
  const all: BodyDay[] = sortedBody().filter((b) => b.weight != null);
  if (!all.length) return null;
  let best: BodyDay | null = null;
  for (const b of all) {
    if (b.date <= dateStr) best = b;
    else break;
  }
  return (best ?? all[0]).weight ?? null;
}
