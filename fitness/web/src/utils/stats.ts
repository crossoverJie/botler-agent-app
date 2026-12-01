import type { DayRecord, Mode, Run, Surface } from '../types';

export interface Filters {
  surface: 'all' | Surface;
  mode: 'all' | Mode;
}

export function matches(run: Run, f: Filters): boolean {
  if (f.surface !== 'all' && run.surface !== f.surface) return false;
  if (f.mode !== 'all' && run.mode !== f.mode) return false;
  return true;
}

/** 从一批 day records 中筛出符合条件的 run（扁平化）。 */
export function runsOf(recs: DayRecord[], f: Filters): Run[] {
  const out: Run[] = [];
  for (const d of recs) for (const r of d.runs) if (matches(r, f)) out.push(r);
  return out;
}

export interface ScopeStats {
  count: number; // 跑步次数
  totalKm: number;
  totalDurationS: number;
  totalCalories: number;
  totalElevation: number;
  avgPace: number | null; // seconds per km
  raceCount: number;
}

export function computeStats(recs: DayRecord[], f: Filters): ScopeStats {
  const runs = runsOf(recs, f);
  let totalKm = 0;
  let totalDur = 0;
  let cal = 0;
  let elev = 0;
  let raceCount = 0;
  for (const r of runs) {
    totalKm += r.distanceKm;
    totalDur += r.durationS;
    cal += r.calories ?? 0;
    elev += r.elevationGainM ?? 0;
    if (r.mode === 'race') raceCount++;
  }
  return {
    count: runs.length,
    totalKm,
    totalDurationS: totalDur,
    totalCalories: cal,
    totalElevation: elev,
    avgPace: totalKm > 0 ? totalDur / totalKm : null,
    raceCount,
  };
}

/** 单日总计（不区分 surface/mode，用于日历格子）。 */
export function dayTotals(rec: DayRecord): { km: number; calories: number; hasRoad: boolean; hasTrail: boolean; hasRace: boolean } {
  let km = 0;
  let calories = 0;
  let hasRoad = false;
  let hasTrail = false;
  let hasRace = false;
  for (const r of rec.runs) {
    km += r.distanceKm;
    calories += r.calories ?? 0;
    if (r.surface === 'road') hasRoad = true;
    if (r.surface === 'trail') hasTrail = true;
    if (r.mode === 'race') hasRace = true;
  }
  return { km, calories, hasRoad, hasTrail, hasRace };
}
