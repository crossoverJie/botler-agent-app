import type { Config, DayRecord } from '../types';
import type { CutZone } from './calorie';
import { ZONE_COLORS, ZONE_LABELS, zoneColor, zoneKey } from './calorie';

export const KCAL = { protein: 4, fat: 9, carb: 4 };

/** Energy supplied by each macro (kcal). */
export function proteinKcal(r: DayRecord): number {
  return r.protein * KCAL.protein;
}
export function fatKcal(r: DayRecord): number {
  return r.fat * KCAL.fat;
}
export function carbKcal(r: DayRecord): number {
  return r.carb * KCAL.carb;
}

export function deficit(calories: number, tdee: number): number {
  return tdee - calories;
}
export function deficitPct(calories: number, tdee: number): number {
  return ((tdee - calories) / tdee) * 100;
}
export function proteinPerKg(protein: number, weightKg: number): number {
  return protein / weightKg;
}

/**
 * 热量分区着色（边界来自 config.targets 的缺口百分比）：
 * 低于 cutMin 偏低(蓝) / cutMin~cutMax 减脂区(绿) /
 * cutMax~maintenance 接近维持(琥珀) / 超过 maintenance 超标(红)。
 */
export function calColor(calories: number, z: CutZone): string {
  return zoneColor(calories, z);
}

/** Warning result for a single metric: optional color + optional small-text hint. */
export interface Warn {
  color?: string;
  hint?: string;
}

export function calorieWarn(calories: number, z: CutZone): Warn {
  const key = zoneKey(calories, z);
  if (key === 'cut') return { color: ZONE_COLORS.cut };
  return { color: ZONE_COLORS[key], hint: ZONE_LABELS[key] };
}

/** Deficit % vs allowed max: over the cap -> red. */
export function deficitWarn(pct: number, max: number): Warn {
  if (pct > max) return { color: '#ef4444', hint: '缺口过大' };
  return {};
}

/** Generic bounded metric: below min -> red low hint, above max -> red high hint. */
export function rangeWarn(
  v: number,
  min: number,
  max: number,
  low: string,
  high: string,
): Warn {
  if (v < min) return { color: '#ef4444', hint: low };
  if (v > max) return { color: '#ef4444', hint: high };
  return {};
}

/** Water (ml): only flagged when recorded; below min / above max -> red. */
export function waterWarn(v: number | undefined, min: number, max: number): Warn {
  if (v == null) return {};
  return rangeWarn(v, min, max, '饮水不足', '过量');
}

/** Three-segment stacked bar proportions (0..1) for P/F/C energy. */
export function macroSegments(r: DayRecord): { p: number; f: number; c: number } {
  const pe = proteinKcal(r);
  const fe = fatKcal(r);
  const ce = carbKcal(r);
  const sum = pe + fe + ce;
  if (sum <= 0) return { p: 0, f: 0, c: 0 };
  return { p: pe / sum, f: fe / sum, c: ce / sum };
}

export interface ScopeStats {
  count: number;
  totalCalories: number;
  avgCalories: number;
  avgDeficitPct: number;
  avgProteinPerKg: number;
  avgFiber: number;
  avgProtein: number;
  avgCarb: number;
  avgWater: number; // ml，仅统计有 water 记录的天；无记录天数为 0
}

export function computeStats(recs: DayRecord[], cfg: Config): ScopeStats {
  const count = recs.length;
  if (count === 0) {
    return {
      count: 0,
      totalCalories: 0,
      avgCalories: 0,
      avgDeficitPct: 0,
      avgProteinPerKg: 0,
      avgFiber: 0,
      avgProtein: 0,
      avgCarb: 0,
      avgWater: 0,
    };
  }
  const totalCalories = recs.reduce((s, r) => s + r.calories, 0);
  const avgCalories = totalCalories / count;
  const avgDeficitPrc = recs.reduce((s, r) => s + deficitPct(r.calories, cfg.tdee), 0) / count;
  const avgProtein = recs.reduce((s, r) => s + r.protein, 0) / count;
  const avgCarb = recs.reduce((s, r) => s + r.carb, 0) / count;
  const avgFiber = recs.reduce((s, r) => s + r.fiber, 0) / count;
  const waterDays = recs.filter((r) => r.water != null);
  const avgWater =
    waterDays.length > 0 ? waterDays.reduce((s, r) => s + (r.water as number), 0) / waterDays.length : 0;
  return {
    count,
    totalCalories,
    avgCalories,
    avgDeficitPct: avgDeficitPrc,
    avgProteinPerKg: proteinPerKg(avgProtein, cfg.weightKg),
    avgFiber,
    avgProtein,
    avgCarb,
    avgWater,
  };
}
