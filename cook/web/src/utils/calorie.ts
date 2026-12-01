import type { Config } from '../types';

/**
 * 减脂摄入区间，全部由 config.targets 的缺口百分比推导，不在代码里写死卡路里。
 *
 * - deficitMaxPct   = 可接受的缺口上限 → cutMin（减脂区下沿，低于此告警「缺口过大」）
 * - deficitMinPct   = 健康缺口下限     → cutMax（减脂区上沿，再往上减脂基本停滞）
 * - deficitTargetPct= 建议落点
 * - tdee            = 维持线，吃到即不减脂，超过转盈余
 */
export interface CutZone {
  cutMin: number;
  cutMax: number;
  target: number;
  maintenance: number;
}

export function cutZone(cfg: Config): CutZone {
  const maintenance = cfg.tdee;
  const at = (pct: number) => maintenance * (1 - pct / 100);
  return {
    cutMin: at(cfg.targets.deficitMaxPct),
    cutMax: at(cfg.targets.deficitMinPct),
    target: at(cfg.targets.deficitTargetPct),
    maintenance,
  };
}

export const ZONE_COLORS = {
  low: '#38bdf8', // 摄入偏低 / 缺口过大
  cut: '#22c55e', // 减脂区
  near: '#f59e0b', // 接近维持，减脂停滞
  over: '#ef4444', // 超过维持线，盈余
} as const;

export type ZoneKey = keyof typeof ZONE_COLORS;

export const ZONE_LABELS: Record<ZoneKey, string> = {
  low: '偏低',
  cut: '减脂区',
  near: '接近维持',
  over: '超标',
};

export function zoneKey(calories: number, z: CutZone): ZoneKey {
  if (calories < z.cutMin) return 'low';
  if (calories <= z.cutMax) return 'cut';
  if (calories <= z.maintenance) return 'near';
  return 'over';
}

export function zoneColor(calories: number, z: CutZone): string {
  return ZONE_COLORS[zoneKey(calories, z)];
}
