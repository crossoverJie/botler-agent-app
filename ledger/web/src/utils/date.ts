/**
 * 日期工具（与 cook 项目同源，仅保留记账日历需要的部分）。
 * 全部为纯函数，便于单元测试。
 */

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function fmt(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayStr(): string {
  return fmt(new Date());
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() + n);
  return r;
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** 周一作为一周的第一天。 */
export function startOfWeek(d: Date): Date {
  const diff = (d.getDay() + 6) % 7; // 距本周一的天数
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -diff);
}

export function getWeekDates(d: Date): Date[] {
  const start = startOfWeek(d);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** 6x7 月网格（含相邻月补白），行首为周一。 */
export function getMonthMatrix(year: number, month: number): Date[][] {
  const first = new Date(year, month, 1);
  let cur = startOfWeek(first);
  const weeks: Date[][] = [];
  for (let w = 0; w < 6; w++) {
    const row: Date[] = [];
    for (let i = 0; i < 7; i++) {
      row.push(new Date(cur.getFullYear(), cur.getMonth(), cur.getDate()));
      cur = addDays(cur, 1);
    }
    weeks.push(row);
  }
  return weeks;
}

export function isSameMonth(d: Date, year: number, month: number): boolean {
  return d.getFullYear() === year && d.getMonth() === month;
}

export function monthLabel(d: Date): string {
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

const WEEKDAY_CN = ['一', '二', '三', '四', '五', '六', '日'];
export function weekdayHeaders(): string[] {
  return WEEKDAY_CN;
}

// ============================ 时间范围（dateRange 预设的纯函数） ============================

/** 某自然月 [首日, 末日]（含端点）。ym 形如 "2026-09"。 */
export function monthBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0).getDate(); // 下月 0 日 = 本月末日
  return { start: `${ym}-01`, end: `${ym}-${String(last).padStart(2, '0')}` };
}

/** 最近 N 天（含今天），如 最近7天 → [今天-6, 今天]。ref 仅测试注入用。 */
export function lastNDaysBounds(n: number, ref?: Date): { start: string; end: string } {
  const today = ref ?? new Date();
  return { start: fmt(addDays(today, -(n - 1))), end: fmt(today) };
}

/** 某年范围 [01-01, 12-31]。 */
export function yearBounds(year: number): { start: string; end: string } {
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

/** 某自然周 [周一, 周日]（含端点）。 */
export function weekBounds(d: Date): { start: string; end: string } {
  const start = startOfWeek(d);
  const end = addDays(start, 6);
  return { start: fmt(start), end: fmt(end) };
}

