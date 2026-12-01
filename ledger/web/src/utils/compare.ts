import type { CategoryNode, DateRange, LedgerRecord, NamedAmount, Summary, TripRow } from '../types';
import { computeAccounts, computeCategories, computePayers, computeSummary, computeTrips } from './aggregate';
import { addDays, fmt, monthBounds, parseDate, startOfWeek, weekBounds, yearBounds } from './date';

export type CompareSubMode = 'period' | 'trip' | 'yoy' | 'weekday';

export type PeriodPreset =
  | 'thisMonth_vs_lastMonth'
  | 'thisWeek_vs_lastWeek'
  | 'thisMonth_vs_lastYearMonth'
  | 'thisYear_vs_lastYear'
  | 'thisMonth_vs_avg6m'
  | 'custom';

export interface PeriodDef {
  label: string;
  start: string;
  end: string;
  /** 实际参与比较的天数（>=1）。 */
  days: number;
  /** 若该期为“多期均值”（如近6月均值），保存除数 > 1，计算总额/日均时按该除数归一。 */
  divisor: number;
  /** 包含的子区间说明（如 2026-05 ~ 2026-10）。 */
  subLabel?: string;
}

export interface ResolvedPeriods {
  a: PeriodDef;
  b: PeriodDef;
  /** A 期是否尚未结束（end > today 或覆盖今天），决定是否可切换“同期对齐 / 完整上期”。 */
  aInProgress: boolean;
  /** 当 A 期未结束且为“完整上期”模式时，记录完整期总天数，用于计算月底预测和进度条。 */
  aFullDays: number;
  /** 若为同期对齐，给出说明文案。 */
  alignHint: string | null;
}

export interface DeltaMetric {
  a: number;
  b: number;
  delta: number;
  pct: number | null;
}

export interface CategoryDiffSubRow {
  name: string;
  a: number;
  b: number;
  delta: number;
  pct: number | null;
}

export interface CategoryDiffRow {
  name: string;
  a: number;
  b: number;
  delta: number;
  pct: number | null;
  children: CategoryDiffSubRow[];
}

export interface NamedDiffRow {
  name: string;
  a: number;
  b: number;
  aPct: number;
  bPct: number;
  delta: number;
  pct: number | null;
}

export interface PaceSeries {
  labels: string[];
  aCum: (number | null)[];
  bCum: (number | null)[];
  aDaily: (number | null)[];
  bDaily: (number | null)[];
}

export interface PeriodComparison {
  periods: ResolvedPeriods;
  aSummary: Summary;
  bSummary: Summary;
  aCount: number;
  bCount: number;
  netExpense: DeltaMetric;
  totalIncome: DeltaMetric;
  balance: DeltaMetric;
  dailyExpense: DeltaMetric;
  /** 储蓄率（百分点变化，a - b）。 */
  savingsRate: { a: number | null; b: number | null; diffPp: number | null };
  count: DeltaMetric;
  /** 仅在 A 期进行中且 A 有天数时估算完整期支出（分）。 */
  projectedExpense: number | null;
  pace: PaceSeries;
  categoryDiffs: CategoryDiffRow[];
  payerDiffs: NamedDiffRow[];
  accountDiffs: NamedDiffRow[];
  aTopRecords: LedgerRecord[];
  bTopRecords: LedgerRecord[];
}

export interface SummaryMomComparison {
  prevLabel: string;
  alignNote: string | null;
  income: DeltaMetric;
  netExpense: DeltaMetric;
  balance: DeltaMetric;
}

export interface YearMonthlySeries {
  year: number;
  /** 12 个月净支出（分），索引 0..11；无数据为 0（未来月份为 null）。 */
  expense: (number | null)[];
  /** 12 个月总收入（分）。 */
  income: (number | null)[];
  /** 全年合计净支出（分）。 */
  totalExpense: number;
  /** 全年合计收入（分）。 */
  totalIncome: number;
  /** 有效月数（用于计算月均）。 */
  activeMonths: number;
  avgMonthlyExpense: number;
}

export interface WeekdayBucket {
  label: string;
  /** 区间内自然日天数（工作日/周末各自有多少天）。 */
  calendarDays: number;
  /** 有支出记录的天数。 */
  activeDays: number;
  totalExpense: number;
  dailyAvg: number;
  txCount: number;
  txAvg: number;
  categories: CategoryNode[];
  topRecords: LedgerRecord[];
}

export interface WeekdayComparison {
  weekday: WeekdayBucket;
  weekend: WeekdayBucket;
  /** 周末日均相对工作日日均的倍率（weekend.dailyAvg / weekday.dailyAvg）。 */
  dailyRatio: number | null;
  /** 按星期一~星期日 7 天的日均净支出（分）与总支出（分）。 */
  byDow: { label: string; total: number; days: number; dailyAvg: number; count: number }[];
  categoryDiffs: CategoryDiffRow[];
}

function r2(x: number): number {
  return Math.round(x * 100) / 100;
}

export function diffDaysInclusive(start: string, end: string): number {
  if (end < start) return 0;
  const a = parseDate(start);
  const b = parseDate(end);
  return Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
}

export function makeDelta(a: number, b: number): DeltaMetric {
  const delta = Math.round(a - b);
  const pct = b !== 0 ? r2(((a - b) / Math.abs(b)) * 100) : null;
  return { a: Math.round(a), b: Math.round(b), delta, pct };
}

function ymOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function clampEnd(end: string, max: string): string {
  return end > max ? max : end;
}

function shiftMonth(ym: string, offset: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + offset, 1);
  return ymOf(d);
}

/** 排除旅行/赛事等偶发性标签消费。 */
export function isOccasionalRecord(r: LedgerRecord): boolean {
  for (const t of r.tags ?? []) {
    if (t.startsWith('旅行:') || t.startsWith('赛事:')) return true;
  }
  return false;
}

export function filterCompareRecords(
  records: LedgerRecord[],
  opts: { excludeOccasional?: boolean } = {},
): LedgerRecord[] {
  if (!opts.excludeOccasional) return records;
  return records.filter((r) => !isOccasionalRecord(r));
}

export function filterByRange(records: LedgerRecord[], start: string, end: string): LedgerRecord[] {
  return records.filter((r) => r.date >= start && r.date <= end);
}

/**
 * 解析时间对比的 A/B 两个区间。
 * alignToDate=true 且 A 期未结束时，A 截断至 ref（今天），B 也截取同等天数（同期对齐）。
 */
export function resolvePeriods(
  preset: PeriodPreset,
  opts: {
    alignToDate?: boolean;
    customA?: DateRange;
    customB?: DateRange;
    ref?: Date;
  } = {},
): ResolvedPeriods {
  const today = opts.ref ?? new Date();
  const todayIso = fmt(today);
  const align = opts.alignToDate ?? true;

  if (preset === 'thisMonth_vs_lastMonth') {
    const curYm = ymOf(today);
    const prevYm = shiftMonth(curYm, -1);
    const curFull = monthBounds(curYm);
    const prevFull = monthBounds(prevYm);
    const aFullDays = diffDaysInclusive(curFull.start, curFull.end);
    const aInProgress = todayIso >= curFull.start && todayIso < curFull.end;
    const aEnd = aInProgress ? todayIso : curFull.end;
    const aDays = diffDaysInclusive(curFull.start, aEnd);

    let bEnd = prevFull.end;
    let alignHint: string | null = null;
    if (aInProgress && align) {
      bEnd = clampEnd(fmt(addDays(parseDate(prevFull.start), aDays - 1)), prevFull.end);
      alignHint = `已按截至 ${todayIso.slice(5)} 对齐（均取前 ${aDays} 天）`;
    } else if (aInProgress) {
      alignHint = `本月进行中（${aDays}/${aFullDays} 天），对比上月全月`;
    }

    return {
      a: { label: `本月 (${curYm})`, start: curFull.start, end: aEnd, days: aDays, divisor: 1 },
      b: {
        label: aInProgress && align ? `上月同期 (${prevYm})` : `上月 (${prevYm})`,
        start: prevFull.start,
        end: bEnd,
        days: diffDaysInclusive(prevFull.start, bEnd),
        divisor: 1,
      },
      aInProgress,
      aFullDays,
      alignHint,
    };
  }

  if (preset === 'thisWeek_vs_lastWeek') {
    const curFull = weekBounds(today);
    const prevMon = addDays(startOfWeek(today), -7);
    const prevFull = weekBounds(prevMon);
    const aFullDays = 7;
    const aInProgress = todayIso >= curFull.start && todayIso < curFull.end;
    const aEnd = aInProgress ? todayIso : curFull.end;
    const aDays = diffDaysInclusive(curFull.start, aEnd);

    let bEnd = prevFull.end;
    let alignHint: string | null = null;
    if (aInProgress && align) {
      bEnd = fmt(addDays(parseDate(prevFull.start), aDays - 1));
      alignHint = `已按本周前 ${aDays} 天对齐（周一至周${'一二三四五六日'[aDays - 1]}）`;
    } else if (aInProgress) {
      alignHint = `本周进行中（${aDays}/7 天），对比上周整周`;
    }

    return {
      a: { label: '本周', start: curFull.start, end: aEnd, days: aDays, divisor: 1 },
      b: {
        label: aInProgress && align ? '上周同期' : '上周',
        start: prevFull.start,
        end: bEnd,
        days: diffDaysInclusive(prevFull.start, bEnd),
        divisor: 1,
      },
      aInProgress,
      aFullDays,
      alignHint,
    };
  }

  if (preset === 'thisMonth_vs_lastYearMonth') {
    const curYm = ymOf(today);
    const prevYm = shiftMonth(curYm, -12);
    const curFull = monthBounds(curYm);
    const prevFull = monthBounds(prevYm);
    const aFullDays = diffDaysInclusive(curFull.start, curFull.end);
    const aInProgress = todayIso >= curFull.start && todayIso < curFull.end;
    const aEnd = aInProgress ? todayIso : curFull.end;
    const aDays = diffDaysInclusive(curFull.start, aEnd);

    let bEnd = prevFull.end;
    let alignHint: string | null = null;
    if (aInProgress && align) {
      bEnd = clampEnd(fmt(addDays(parseDate(prevFull.start), aDays - 1)), prevFull.end);
      alignHint = `已按同期前 ${aDays} 天对齐`;
    } else if (aInProgress) {
      alignHint = `本月进行中（${aDays}/${aFullDays} 天），对比去年同月全月`;
    }

    return {
      a: { label: `本月 (${curYm})`, start: curFull.start, end: aEnd, days: aDays, divisor: 1 },
      b: {
        label: aInProgress && align ? `去年同月同期 (${prevYm})` : `去年同月 (${prevYm})`,
        start: prevFull.start,
        end: bEnd,
        days: diffDaysInclusive(prevFull.start, bEnd),
        divisor: 1,
      },
      aInProgress,
      aFullDays,
      alignHint,
    };
  }

  if (preset === 'thisYear_vs_lastYear') {
    const y = today.getFullYear();
    const curFull = yearBounds(y);
    const prevFull = yearBounds(y - 1);
    const aFullDays = diffDaysInclusive(curFull.start, curFull.end);
    const aInProgress = todayIso >= curFull.start && todayIso < curFull.end;
    const aEnd = aInProgress ? todayIso : curFull.end;
    const aDays = diffDaysInclusive(curFull.start, aEnd);

    let bEnd = prevFull.end;
    let alignHint: string | null = null;
    if (aInProgress && align) {
      // 去年同月同日（注意闰年 2/29 → 2/28）
      const m = today.getMonth() + 1;
      const d = today.getDate();
      const maxD = new Date(y - 1, m, 0).getDate();
      bEnd = `${y - 1}-${String(m).padStart(2, '0')}-${String(Math.min(d, maxD)).padStart(2, '0')}`;
      alignHint = `已按年初至今对齐（截至 ${todayIso.slice(5)}）`;
    } else if (aInProgress) {
      alignHint = `今年进行中（${aDays}/${aFullDays} 天），对比去年全年`;
    }

    return {
      a: { label: `${y} 年`, start: curFull.start, end: aEnd, days: aDays, divisor: 1 },
      b: {
        label: aInProgress && align ? `${y - 1} 年同期` : `${y - 1} 年全年`,
        start: prevFull.start,
        end: bEnd,
        days: diffDaysInclusive(prevFull.start, bEnd),
        divisor: 1,
      },
      aInProgress,
      aFullDays,
      alignHint,
    };
  }

  if (preset === 'thisMonth_vs_avg6m') {
    const curYm = ymOf(today);
    const curFull = monthBounds(curYm);
    const aFullDays = diffDaysInclusive(curFull.start, curFull.end);
    const aInProgress = todayIso >= curFull.start && todayIso < curFull.end;
    const aEnd = aInProgress ? todayIso : curFull.end;
    const aDays = diffDaysInclusive(curFull.start, aEnd);

    const startYm = shiftMonth(curYm, -6);
    const endYm = shiftMonth(curYm, -1);
    const bStart = monthBounds(startYm).start;
    const bEnd = monthBounds(endYm).end;
    const totalDays = diffDaysInclusive(bStart, bEnd);
    const avgMonthDays = Math.round(totalDays / 6);

    const alignHint = aInProgress && align
      ? `近 6 月均按每月前 ${aDays} 天口径求平均（${startYm} ~ ${endYm}）`
      : `对比近 6 个完整月均值（${startYm} ~ ${endYm}）`;

    return {
      a: { label: `本月 (${curYm})`, start: curFull.start, end: aEnd, days: aDays, divisor: 1 },
      b: {
        label: aInProgress && align ? '近6月同期均值' : '近6月月均',
        start: bStart,
        end: bEnd,
        days: aInProgress && align ? aDays : avgMonthDays,
        divisor: 6,
        subLabel: `${startYm} ~ ${endYm}`,
      },
      aInProgress,
      aFullDays,
      alignHint,
    };
  }

  // custom
  const curFull = monthBounds(ymOf(today));
  const prevFull = monthBounds(shiftMonth(ymOf(today), -1));
  const aStart = opts.customA?.start || curFull.start;
  const aEnd = opts.customA?.end || curFull.end;
  const bStart = opts.customB?.start || prevFull.start;
  const bEnd = opts.customB?.end || prevFull.end;
  const aDays = Math.max(1, diffDaysInclusive(aStart, aEnd));
  const bDays = Math.max(1, diffDaysInclusive(bStart, bEnd));

  return {
    a: { label: `A 期 (${aStart} ~ ${aEnd})`, start: aStart, end: aEnd, days: aDays, divisor: 1 },
    b: { label: `B 期 (${bStart} ~ ${bEnd})`, start: bStart, end: bEnd, days: bDays, divisor: 1 },
    aInProgress: false,
    aFullDays: aDays,
    alignHint: aDays !== bDays ? `两期天数不同（A 期 ${aDays} 天 vs B 期 ${bDays} 天），建议同时参考「日均支出」` : null,
  };
}

/** 过滤 B 期记录；若为“近6月同期均值”且开启对齐，只保留每月前 N 天。 */
function sliceBRecords(
  records: LedgerRecord[],
  periods: ResolvedPeriods,
  preset: PeriodPreset,
  alignToDate: boolean,
): LedgerRecord[] {
  const base = filterByRange(records, periods.b.start, periods.b.end);
  if (preset === 'thisMonth_vs_avg6m' && periods.aInProgress && alignToDate) {
    const maxDay = periods.a.days;
    return base.filter((r) => Number(r.date.slice(8, 10)) <= maxDay);
  }
  return base;
}

function buildDailyExpenseMap(records: LedgerRecord[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of records) {
    if (r.type !== 'expense' && r.type !== 'refund') continue;
    const sign = r.type === 'expense' ? 1 : -1;
    m.set(r.date, (m.get(r.date) ?? 0) + r.amount_cents * sign);
  }
  return m;
}

function buildPaceSeries(
  aRecs: LedgerRecord[],
  bRecs: LedgerRecord[],
  periods: ResolvedPeriods,
  preset: PeriodPreset,
): PaceSeries {
  // 年维度按 1~12 月聚合，避免 365 个点太密
  if (preset === 'thisYear_vs_lastYear') {
    const aByM = new Array<number>(12).fill(0);
    const bByM = new Array<number>(12).fill(0);
    for (const r of aRecs) {
      if (r.type !== 'expense' && r.type !== 'refund') continue;
      const m = Number(r.date.slice(5, 7)) - 1;
      aByM[m] += r.type === 'expense' ? r.amount_cents : -r.amount_cents;
    }
    for (const r of bRecs) {
      if (r.type !== 'expense' && r.type !== 'refund') continue;
      const m = Number(r.date.slice(5, 7)) - 1;
      bByM[m] += r.type === 'expense' ? r.amount_cents : -r.amount_cents;
    }
    const aMaxM = Number(periods.a.end.slice(5, 7));
    const bMaxM = Number(periods.b.end.slice(5, 7));
    const len = Math.max(aMaxM, bMaxM);
    const labels: string[] = [];
    const aDaily: (number | null)[] = [];
    const bDaily: (number | null)[] = [];
    const aCum: (number | null)[] = [];
    const bCum: (number | null)[] = [];
    let sa = 0;
    let sb = 0;
    for (let i = 0; i < len; i++) {
      labels.push(`${i + 1}月`);
      if (i < aMaxM) {
        sa += aByM[i];
        aDaily.push(aByM[i]);
        aCum.push(sa);
      } else {
        aDaily.push(null);
        aCum.push(null);
      }
      if (i < bMaxM) {
        sb += bByM[i];
        bDaily.push(bByM[i]);
        bCum.push(sb);
      } else {
        bDaily.push(null);
        bCum.push(null);
      }
    }
    return { labels, aCum, bCum, aDaily, bDaily };
  }

  // 近6月均值按“每月第 1..N 日”求平均
  if (preset === 'thisMonth_vs_avg6m') {
    const aMap = buildDailyExpenseMap(aRecs);
    const bDaySum = new Array<number>(31).fill(0);
    for (const r of bRecs) {
      if (r.type !== 'expense' && r.type !== 'refund') continue;
      const dom = Number(r.date.slice(8, 10)) - 1;
      if (dom >= 0 && dom < 31) {
        bDaySum[dom] += r.type === 'expense' ? r.amount_cents : -r.amount_cents;
      }
    }
    const len = Math.max(periods.a.days, periods.b.days);
    const aStartDate = parseDate(periods.a.start);
    const labels: string[] = [];
    const aDaily: (number | null)[] = [];
    const bDaily: (number | null)[] = [];
    const aCum: (number | null)[] = [];
    const bCum: (number | null)[] = [];
    let sa = 0;
    let sb = 0;
    for (let i = 0; i < len; i++) {
      labels.push(`${i + 1}日`);
      if (i < periods.a.days) {
        const v = aMap.get(fmt(addDays(aStartDate, i))) ?? 0;
        sa += v;
        aDaily.push(v);
        aCum.push(sa);
      } else {
        aDaily.push(null);
        aCum.push(null);
      }
      if (i < periods.b.days) {
        const v = Math.round(bDaySum[i] / periods.b.divisor);
        sb += v;
        bDaily.push(v);
        bCum.push(sb);
      } else {
        bDaily.push(null);
        bCum.push(null);
      }
    }
    return { labels, aCum, bCum, aDaily, bDaily };
  }

  // 常规按天对齐（月 / 周 / 自定义）
  const aMap = buildDailyExpenseMap(aRecs);
  const bMap = buildDailyExpenseMap(bRecs);
  const len = Math.max(periods.a.days, periods.b.days);
  const aStartDate = parseDate(periods.a.start);
  const bStartDate = parseDate(periods.b.start);
  const isWeek = preset === 'thisWeek_vs_lastWeek';
  const isMonth = preset === 'thisMonth_vs_lastMonth' || preset === 'thisMonth_vs_lastYearMonth';
  const wds = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  // 超过 62 天时按每 7 天聚合，防止横轴过密
  if (len > 62) {
    const buckets = Math.ceil(len / 7);
    const labels: string[] = [];
    const aDaily: (number | null)[] = [];
    const bDaily: (number | null)[] = [];
    const aCum: (number | null)[] = [];
    const bCum: (number | null)[] = [];
    let sa = 0;
    let sb = 0;
    for (let w = 0; w < buckets; w++) {
      labels.push(`第${w + 1}周`);
      let wa = 0;
      let wb = 0;
      let hasA = false;
      let hasB = false;
      for (let d = w * 7; d < (w + 1) * 7; d++) {
        if (d < periods.a.days) {
          hasA = true;
          wa += aMap.get(fmt(addDays(aStartDate, d))) ?? 0;
        }
        if (d < periods.b.days) {
          hasB = true;
          wb += bMap.get(fmt(addDays(bStartDate, d))) ?? 0;
        }
      }
      if (hasA) {
        sa += wa;
        aDaily.push(wa);
        aCum.push(sa);
      } else {
        aDaily.push(null);
        aCum.push(null);
      }
      if (hasB) {
        sb += wb;
        bDaily.push(wb);
        bCum.push(sb);
      } else {
        bDaily.push(null);
        bCum.push(null);
      }
    }
    return { labels, aCum, bCum, aDaily, bDaily };
  }

  const labels: string[] = [];
  const aDaily: (number | null)[] = [];
  const bDaily: (number | null)[] = [];
  const aCum: (number | null)[] = [];
  const bCum: (number | null)[] = [];
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < len; i++) {
    labels.push(isWeek ? wds[i] ?? `D${i + 1}` : isMonth ? `${i + 1}日` : `D${i + 1}`);
    if (i < periods.a.days) {
      const v = aMap.get(fmt(addDays(aStartDate, i))) ?? 0;
      sa += v;
      aDaily.push(v);
      aCum.push(sa);
    } else {
      aDaily.push(null);
      aCum.push(null);
    }
    if (i < periods.b.days) {
      const v = bMap.get(fmt(addDays(bStartDate, i))) ?? 0;
      sb += v;
      bDaily.push(v);
      bCum.push(sb);
    } else {
      bDaily.push(null);
      bCum.push(null);
    }
  }
  return { labels, aCum, bCum, aDaily, bDaily };
}

export function diffCategories(
  aCats: CategoryNode[],
  bCats: CategoryNode[],
  bDivisor = 1,
): CategoryDiffRow[] {
  const aMap = new Map(aCats.map((c) => [c.name, c]));
  const bMap = new Map(bCats.map((c) => [c.name, c]));
  const names = new Set([...aMap.keys(), ...bMap.keys()]);

  const rows: CategoryDiffRow[] = [];
  for (const name of names) {
    const ac = aMap.get(name);
    const bc = bMap.get(name);
    const aAmt = ac?.amount ?? 0;
    const bAmt = Math.round((bc?.amount ?? 0) / bDivisor);
    if (aAmt === 0 && bAmt === 0) continue;

    const aSubMap = new Map((ac?.children ?? []).map((x) => [x.name, x.amount]));
    const bSubMap = new Map((bc?.children ?? []).map((x) => [x.name, Math.round(x.amount / bDivisor)]));
    const subNames = new Set([...aSubMap.keys(), ...bSubMap.keys()]);
    const children: CategoryDiffSubRow[] = [];
    for (const sn of subNames) {
      const sa = aSubMap.get(sn) ?? 0;
      const sb = bSubMap.get(sn) ?? 0;
      if (sa === 0 && sb === 0) continue;
      const dm = makeDelta(sa, sb);
      children.push({ name: sn, a: dm.a, b: dm.b, delta: dm.delta, pct: dm.pct });
    }
    children.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || y.a - x.a);

    const dm = makeDelta(aAmt, bAmt);
    rows.push({ name, a: dm.a, b: dm.b, delta: dm.delta, pct: dm.pct, children });
  }
  // 按绝对差额倒序，最显著的变化排最前
  rows.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || y.a - x.a);
  return rows;
}

function diffNamed(
  aRows: NamedAmount[],
  bRows: NamedAmount[],
  aTotal: number,
  bTotal: number,
  bDivisor = 1,
): NamedDiffRow[] {
  const aMap = new Map(aRows.map((x) => [x.name, x.amount]));
  const bMap = new Map(bRows.map((x) => [x.name, Math.round(x.amount / bDivisor)]));
  const names = new Set([...aMap.keys(), ...bMap.keys()]);
  const out: NamedDiffRow[] = [];
  for (const name of names) {
    const a = aMap.get(name) ?? 0;
    const b = bMap.get(name) ?? 0;
    if (a === 0 && b === 0) continue;
    const dm = makeDelta(a, b);
    out.push({
      name,
      a: dm.a,
      b: dm.b,
      aPct: aTotal > 0 ? r2((a / aTotal) * 100) : 0,
      bPct: bTotal > 0 ? r2((b / bTotal) * 100) : 0,
      delta: dm.delta,
      pct: dm.pct,
    });
  }
  out.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || y.a - x.a);
  return out;
}

function topExpenseRecords(records: LedgerRecord[], n = 5): LedgerRecord[] {
  return records
    .filter((r) => r.type === 'expense')
    .slice()
    .sort((a, b) => b.amount_cents - a.amount_cents || b.date.localeCompare(a.date))
    .slice(0, n);
}

function countExpenseRecords(records: LedgerRecord[]): number {
  let c = 0;
  for (const r of records) if (r.type === 'expense') c++;
  return c;
}

export function computePeriodComparison(
  allRecords: LedgerRecord[],
  preset: PeriodPreset,
  opts: {
    alignToDate?: boolean;
    excludeOccasional?: boolean;
    customA?: DateRange;
    customB?: DateRange;
    ref?: Date;
  } = {},
): PeriodComparison {
  const align = opts.alignToDate ?? true;
  const base = filterCompareRecords(allRecords, { excludeOccasional: opts.excludeOccasional });
  const periods = resolvePeriods(preset, {
    alignToDate: align,
    customA: opts.customA,
    customB: opts.customB,
    ref: opts.ref,
  });

  const aRecs = filterByRange(base, periods.a.start, periods.a.end);
  const bRecs = sliceBRecords(base, periods, preset, align);

  const aSummary = computeSummary(aRecs);
  const rawBSummary = computeSummary(bRecs);
  const div = periods.b.divisor;
  const bSummary: Summary =
    div === 1
      ? rawBSummary
      : {
          totalIncome: Math.round(rawBSummary.totalIncome / div),
          netExpense: Math.round(rawBSummary.netExpense / div),
          totalRefund: Math.round(rawBSummary.totalRefund / div),
          balance: Math.round(rawBSummary.balance / div),
          savingsRate: rawBSummary.savingsRate,
        };

  const aCount = countExpenseRecords(aRecs);
  const bCount = Math.round(countExpenseRecords(bRecs) / div);

  const aDaily = periods.a.days > 0 ? Math.round(aSummary.netExpense / periods.a.days) : 0;
  const bDaily = periods.b.days > 0 ? Math.round(bSummary.netExpense / periods.b.days) : 0;

  const projectedExpense =
    periods.aInProgress && periods.a.days > 0
      ? Math.round((aSummary.netExpense / periods.a.days) * periods.aFullDays)
      : null;

  const aCats = computeCategories(aRecs);
  const bCats = computeCategories(bRecs);
  const aPayers = computePayers(aRecs);
  const bPayers = computePayers(bRecs);
  const aAccts = computeAccounts(aRecs);
  const bAccts = computeAccounts(bRecs);

  return {
    periods,
    aSummary,
    bSummary,
    aCount,
    bCount,
    netExpense: makeDelta(aSummary.netExpense, bSummary.netExpense),
    totalIncome: makeDelta(aSummary.totalIncome, bSummary.totalIncome),
    balance: makeDelta(aSummary.balance, bSummary.balance),
    dailyExpense: makeDelta(aDaily, bDaily),
    savingsRate: {
      a: aSummary.savingsRate,
      b: bSummary.savingsRate,
      diffPp:
        aSummary.savingsRate != null && bSummary.savingsRate != null
          ? r2(aSummary.savingsRate - bSummary.savingsRate)
          : null,
    },
    count: makeDelta(aCount, bCount),
    projectedExpense,
    pace: buildPaceSeries(aRecs, bRecs, periods, preset),
    categoryDiffs: diffCategories(aCats, bCats, div),
    payerDiffs: diffNamed(aPayers, bPayers, aSummary.netExpense, bSummary.netExpense, div),
    accountDiffs: diffNamed(aAccts, bAccts, aSummary.netExpense, bSummary.netExpense, div),
    aTopRecords: topExpenseRecords(aRecs, 5),
    bTopRecords: topExpenseRecords(bRecs, 5),
  };
}

/**
 * 为汇总页 KPI 提供轻量环比/同比角标：根据当前全局 dateRange 自动推断上一个等长/相邻周期。
 * 若为“全部时间”（start=null && end=null），返回 null（不显示角标）。
 */
export function computeSummaryMom(
  allRecords: LedgerRecord[],
  range: DateRange,
  ref?: Date,
): SummaryMomComparison | null {
  if (!range.start || !range.end || range.end < range.start) return null;
  const today = ref ?? new Date();
  const todayIso = fmt(today);

  // 判断常见自然周期（本月 / 任意整月 / 本周 / 整年），否则按等长前推 N 天
  const isFullMonth =
    range.start.endsWith('-01') &&
    range.start.slice(0, 7) === range.end.slice(0, 7) &&
    range.end === monthBounds(range.start.slice(0, 7)).end;
  const isFullYear =
    range.start.endsWith('-01-01') &&
    range.end.endsWith('-12-31') &&
    range.start.slice(0, 4) === range.end.slice(0, 4);

  let aStart = range.start;
  let aEnd = range.end;
  let bStart: string;
  let bEnd: string;
  let prevLabel: string;
  let alignNote: string | null = null;

  if (isFullMonth) {
    const ym = range.start.slice(0, 7);
    const prevYm = shiftMonth(ym, -1);
    const prevFull = monthBounds(prevYm);
    const inProgress = todayIso >= range.start && todayIso < range.end;
    if (inProgress) {
      aEnd = todayIso;
      const days = diffDaysInclusive(aStart, aEnd);
      bStart = prevFull.start;
      bEnd = clampEnd(fmt(addDays(parseDate(prevFull.start), days - 1)), prevFull.end);
      prevLabel = '上月同期';
      alignNote = `截至 ${todayIso.slice(5)}`;
    } else {
      bStart = prevFull.start;
      bEnd = prevFull.end;
      prevLabel = '上月';
    }
  } else if (isFullYear) {
    const y = Number(range.start.slice(0, 4));
    const prevFull = yearBounds(y - 1);
    const inProgress = todayIso >= range.start && todayIso < range.end;
    if (inProgress) {
      aEnd = todayIso;
      const m = today.getMonth() + 1;
      const d = today.getDate();
      const maxD = new Date(y - 1, m, 0).getDate();
      bStart = prevFull.start;
      bEnd = `${y - 1}-${String(m).padStart(2, '0')}-${String(Math.min(d, maxD)).padStart(2, '0')}`;
      prevLabel = '去年同期';
      alignNote = `截至 ${todayIso.slice(5)}`;
    } else {
      bStart = prevFull.start;
      bEnd = prevFull.end;
      prevLabel = '去年';
    }
  } else {
    const inProgress = todayIso >= range.start && todayIso < range.end;
    if (inProgress) aEnd = todayIso;
    const span = diffDaysInclusive(aStart, aEnd);
    const bEndDate = addDays(parseDate(aStart), -1);
    const bStartDate = addDays(bEndDate, -(span - 1));
    bStart = fmt(bStartDate);
    bEnd = fmt(bEndDate);
    const fullSpan = diffDaysInclusive(range.start, range.end);
    prevLabel = fullSpan === 7 ? (inProgress ? '上周同期' : '上周期') : '上周期';
    if (inProgress) alignNote = `前 ${span} 天同期`;
  }

  const aSum = computeSummary(filterByRange(allRecords, aStart, aEnd));
  const bSum = computeSummary(filterByRange(allRecords, bStart, bEnd));

  return {
    prevLabel,
    alignNote,
    income: makeDelta(aSum.totalIncome, bSum.totalIncome),
    netExpense: makeDelta(aSum.netExpense, bSum.netExpense),
    balance: makeDelta(aSum.balance, bSum.balance),
  };
}

/** 多年度 1~12 月消费/收入叠加统计。 */
export function computeMultiYearMonthly(
  records: LedgerRecord[],
  opts: { excludeOccasional?: boolean; ref?: Date } = {},
): YearMonthlySeries[] {
  const base = filterCompareRecords(records, { excludeOccasional: opts.excludeOccasional });
  const today = opts.ref ?? new Date();
  const curY = today.getFullYear();
  const curM = today.getMonth(); // 0..11

  const byYear = new Map<number, { exp: number[]; inc: number[]; has: boolean[] }>();
  for (const r of base) {
    if (r.type !== 'expense' && r.type !== 'income' && r.type !== 'refund') continue;
    const y = Number(r.date.slice(0, 4));
    const m = Number(r.date.slice(5, 7)) - 1;
    if (!byYear.has(y)) {
      byYear.set(y, {
        exp: new Array<number>(12).fill(0),
        inc: new Array<number>(12).fill(0),
        has: new Array<boolean>(12).fill(false),
      });
    }
    const row = byYear.get(y)!;
    row.has[m] = true;
    if (r.type === 'expense') row.exp[m] += r.amount_cents;
    else if (r.type === 'refund') row.exp[m] -= r.amount_cents;
    else if (r.type === 'income') row.inc[m] += r.amount_cents;
  }

  const years = [...byYear.keys()].sort((a, b) => b - a);
  return years.map((year) => {
    const row = byYear.get(year)!;
    const expense: (number | null)[] = [];
    const income: (number | null)[] = [];
    let totalExpense = 0;
    let totalIncome = 0;
    let activeMonths = 0;

    for (let m = 0; m < 12; m++) {
      if (year === curY && m > curM) {
        expense.push(null);
        income.push(null);
      } else {
        expense.push(row.exp[m]);
        income.push(row.inc[m]);
        totalExpense += row.exp[m];
        totalIncome += row.inc[m];
        if (row.has[m]) activeMonths++;
      }
    }
    return {
      year,
      expense,
      income,
      totalExpense,
      totalIncome,
      activeMonths,
      avgMonthlyExpense: activeMonths > 0 ? Math.round(totalExpense / activeMonths) : 0,
    };
  });
}

/** 统计指定范围内每个星期几（0=周一..6=周日）各有多少个自然日。 */
function countDowDays(start: string, end: string): number[] {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  if (!start || !end || end < start) return counts;
  let cur = parseDate(start);
  const last = parseDate(end);
  while (cur.getTime() <= last.getTime()) {
    counts[(cur.getDay() + 6) % 7]++;
    cur = addDays(cur, 1);
  }
  return counts;
}

/** 工作日 vs 周末消费画像。 */
export function computeWeekdayComparison(
  records: LedgerRecord[],
  opts: { range?: DateRange; excludeOccasional?: boolean } = {},
): WeekdayComparison {
  let base = filterCompareRecords(records, { excludeOccasional: opts.excludeOccasional });
  if (opts.range?.start) base = base.filter((r) => r.date >= opts.range!.start!);
  if (opts.range?.end) base = base.filter((r) => r.date <= opts.range!.end!);

  // 确定自然日边界：有 range 用 range；否则用记录最早~最晚日期
  let boundStart = opts.range?.start ?? null;
  let boundEnd = opts.range?.end ?? null;
  if (!boundStart || !boundEnd) {
    let minD: string | null = null;
    let maxD: string | null = null;
    for (const r of base) {
      if (!minD || r.date < minD) minD = r.date;
      if (!maxD || r.date > maxD) maxD = r.date;
    }
    boundStart = boundStart ?? minD;
    boundEnd = boundEnd ?? maxD;
  }

  const dowDays = boundStart && boundEnd ? countDowDays(boundStart, boundEnd) : [0, 0, 0, 0, 0, 0, 0];
  const weekdayCalendarDays = dowDays[0] + dowDays[1] + dowDays[2] + dowDays[3] + dowDays[4];
  const weekendCalendarDays = dowDays[5] + dowDays[6];

  const wdRecs: LedgerRecord[] = [];
  const weRecs: LedgerRecord[] = [];
  const wdActive = new Set<string>();
  const weActive = new Set<string>();
  const dowTotals = [0, 0, 0, 0, 0, 0, 0];
  const dowCounts = [0, 0, 0, 0, 0, 0, 0];

  for (const r of base) {
    if (r.type !== 'expense' && r.type !== 'refund') continue;
    const dow = (parseDate(r.date).getDay() + 6) % 7; // 0=周一..6=周日
    const sign = r.type === 'expense' ? 1 : -1;
    dowTotals[dow] += r.amount_cents * sign;
    if (r.type === 'expense') dowCounts[dow]++;
    if (dow >= 5) {
      weRecs.push(r);
      if (r.type === 'expense') weActive.add(r.date);
    } else {
      wdRecs.push(r);
      if (r.type === 'expense') wdActive.add(r.date);
    }
  }

  const wdTotal = computeSummary(wdRecs).netExpense;
  const weTotal = computeSummary(weRecs).netExpense;
  const wdTx = countExpenseRecords(wdRecs);
  const weTx = countExpenseRecords(weRecs);
  const wdDaily = weekdayCalendarDays > 0 ? Math.round(wdTotal / weekdayCalendarDays) : 0;
  const weDaily = weekendCalendarDays > 0 ? Math.round(weTotal / weekendCalendarDays) : 0;

  const wdCats = computeCategories(wdRecs);
  const weCats = computeCategories(weRecs);

  // 分类日均对比：将总支出折算成日均支出再比较（因为工作日 5 天、周末 2 天，直接比总额不公平）
  const scaleCats = (cats: CategoryNode[], days: number): CategoryNode[] =>
    days > 0
      ? cats.map((c) => ({
          ...c,
          amount: Math.round(c.amount / days),
          children: c.children.map((ch) => ({ ...ch, amount: Math.round(ch.amount / days) })),
        }))
      : [];

  const dowLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const byDow = dowLabels.map((label, i) => ({
    label,
    total: dowTotals[i],
    days: dowDays[i],
    dailyAvg: dowDays[i] > 0 ? Math.round(dowTotals[i] / dowDays[i]) : 0,
    count: dowCounts[i],
  }));

  return {
    weekday: {
      label: '工作日 (周一~五)',
      calendarDays: weekdayCalendarDays,
      activeDays: wdActive.size,
      totalExpense: wdTotal,
      dailyAvg: wdDaily,
      txCount: wdTx,
      txAvg: wdTx > 0 ? Math.round(wdTotal / wdTx) : 0,
      categories: wdCats,
      topRecords: topExpenseRecords(wdRecs, 5),
    },
    weekend: {
      label: '周末 (周六~日)',
      calendarDays: weekendCalendarDays,
      activeDays: weActive.size,
      totalExpense: weTotal,
      dailyAvg: weDaily,
      txCount: weTx,
      txAvg: weTx > 0 ? Math.round(weTotal / weTx) : 0,
      categories: weCats,
      topRecords: topExpenseRecords(weRecs, 5),
    },
    dailyRatio: wdDaily > 0 ? r2(weDaily / wdDaily) : null,
    byDow,
    // 周末日均 vs 工作日日均（正值表示周末日均花更多）
    categoryDiffs: diffCategories(scaleCats(weCats, weekendCalendarDays), scaleCats(wdCats, weekdayCalendarDays)),
  };
}

/** 合并并筛选待对比的行程（包含 旅行:*；同时可按需扩展赛事，目前直接复用 computeTrips）。 */
export function selectTripsForCompare(records: LedgerRecord[], selectedNames?: string[]): {
  all: TripRow[];
  selected: TripRow[];
} {
  const all = computeTrips(records);
  if (!selectedNames || selectedNames.length === 0) {
    return { all, selected: all.slice(0, Math.min(4, all.length)) };
  }
  const set = new Set(selectedNames);
  const selected = all.filter((t) => set.has(t.trip));
  return { all, selected: selected.length > 0 ? selected : all.slice(0, Math.min(2, all.length)) };
}
