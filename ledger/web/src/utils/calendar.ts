import type { LedgerRecord } from '../types';

/** 单日聚合（金额单位为分）。 */
export interface DayAgg {
  date: string;
  expense: number;
  income: number;
  refund: number;
  /** 净支出 = expense − refund（income 不计入，与全库口径一致）。 */
  net: number;
  /** 支出/退款笔数（收入不算入，避免"笔数"混入非消费）。 */
  count: number;
  /** 净支出 Top 分类（按净额降序），用于单元格 tooltip。 */
  topCat: { name: string; amount: number }[];
}

/** 按日期聚合交易：refund 作为负支出冲减；income 单列；Top 分类一次遍历完成。 */
export function groupByDate(records: LedgerRecord[]): Map<string, DayAgg> {
  const m = new Map<string, DayAgg>();
  const catTot = new Map<string, Map<string, number>>();
  for (const r of records) {
    let a = m.get(r.date);
    if (!a) {
      a = { date: r.date, expense: 0, income: 0, refund: 0, net: 0, count: 0, topCat: [] };
      m.set(r.date, a);
    }
    if (r.type === 'expense') {
      a.expense += r.amount_cents;
      a.count += 1;
    } else if (r.type === 'refund') {
      a.refund += r.amount_cents;
      a.count += 1;
    } else if (r.type === 'income') {
      a.income += r.amount_cents;
    }
    if (r.type === 'expense' || r.type === 'refund') {
      const sign = r.type === 'expense' ? 1 : -1;
      const cat = r.category[0] ?? '未分类';
      if (!catTot.has(r.date)) catTot.set(r.date, new Map());
      const cm = catTot.get(r.date)!;
      cm.set(cat, (cm.get(cat) ?? 0) + r.amount_cents * sign);
    }
  }
  for (const [date, a] of m) {
    a.net = a.expense - a.refund;
    const cm = catTot.get(date);
    if (cm) {
      a.topCat = [...cm.entries()]
        .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
        .slice(0, 2)
        .map(([name, amount]) => ({ name, amount }));
    }
  }
  return m;
}

/** 当前视图内净流出 / 净流入的最大值，两侧独立归一，避免发薪日把支出色阶压扁。 */
export function maxFlow(days: Iterable<Pick<DayAgg, 'net' | 'income'>>): { out: number; inc: number } {
  let out = 0;
  let inc = 0;
  for (const a of days) {
    const flow = a.net - a.income;
    if (flow > 0) out = Math.max(out, flow);
    else inc = Math.max(inc, -flow);
  }
  return { out, inc };
}

/** 十六进制颜色插值。t ∈ [0,1]。 */
export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t);
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t);
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

/**
 * 日历单元格样式：净流出 → 橙红系由浅入深；净流入（收入 / 净结余）→ 绿色系；
 * 两侧各自按当前视图最大值归一，并用 sqrt 压缩，让日常小额也有可见差异。
 * 深色底配白字，浅色底配深字。
 */
export function cellStyle(
  net: number,
  income: number,
  maxOut: number,
  maxInc: number,
): { bg: string; text: string } {
  const flow = net - income;
  if (flow > 0) {
    const t = maxOut > 0 ? Math.sqrt(Math.min(flow / maxOut, 1)) : 1;
    return { bg: mixHex('#ffedd5', '#b91c1c', t), text: t > 0.55 ? '#ffffff' : '#7c2d12' };
  }
  if (flow < 0) {
    const t = maxInc > 0 ? Math.sqrt(Math.min(-flow / maxInc, 1)) : 1;
    return { bg: mixHex('#dcfce7', '#15803d', t), text: t > 0.55 ? '#ffffff' : '#166534' };
  }
  return { bg: '#f1f5f9', text: '#64748b' };
}

export function cellColor(net: number, income: number, maxOut: number, maxInc: number): string {
  return cellStyle(net, income, maxOut, maxInc).bg;
}
