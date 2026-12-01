import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMultiYearMonthly,
  computePeriodComparison,
  computeSummaryMom,
  computeWeekdayComparison,
  diffCategories,
  isOccasionalRecord,
  resolvePeriods,
  selectTripsForCompare,
} from '../src/utils/compare';
import { parseDate } from '../src/utils/date';
import type { LedgerRecord } from '../src/types';

function rec(
  over: Partial<LedgerRecord> & Pick<LedgerRecord, 'id' | 'date' | 'type' | 'amount_cents'>,
): LedgerRecord {
  return {
    account: '招商银行卡',
    category: ['餐饮', '午餐'],
    tags: [],
    payer: '我',
    payee: null,
    note: null,
    ...over,
  };
}

test('resolvePeriods: 本月 vs 上月 在月中默认开启同期对齐，关闭时对比完整上月', () => {
  const ref = parseDate('2026-10-10');
  const aligned = resolvePeriods('thisMonth_vs_lastMonth', { alignToDate: true, ref });
  assert.equal(aligned.aInProgress, true);
  assert.equal(aligned.a.start, '2026-10-01');
  assert.equal(aligned.a.end, '2026-10-10');
  assert.equal(aligned.a.days, 10);
  assert.equal(aligned.b.start, '2026-09-01');
  assert.equal(aligned.b.end, '2026-09-10');
  assert.equal(aligned.b.days, 10);

  const full = resolvePeriods('thisMonth_vs_lastMonth', { alignToDate: false, ref });
  assert.equal(full.b.start, '2026-09-01');
  assert.equal(full.b.end, '2026-09-30');
  assert.equal(full.b.days, 30);
});

test('resolvePeriods: 本月最后一天视作已结束完整月', () => {
  const ref = parseDate('2026-11-30');
  const p = resolvePeriods('thisMonth_vs_lastMonth', { alignToDate: true, ref });
  assert.equal(p.aInProgress, false);
  assert.equal(p.a.start, '2026-11-01');
  assert.equal(p.a.end, '2026-11-30');
  assert.equal(p.b.start, '2026-10-01');
  assert.equal(p.b.end, '2026-10-31');
});

test('resolvePeriods: 本周 vs 上周 同期对齐到星期几', () => {
  // 2026-10-14 是周三（本周前 3 天：周一 10-12 ~ 周三 10-14）
  const ref = parseDate('2026-10-14');
  const p = resolvePeriods('thisWeek_vs_lastWeek', { alignToDate: true, ref });
  assert.equal(p.aInProgress, true);
  assert.equal(p.a.start, '2026-10-12');
  assert.equal(p.a.end, '2026-10-14');
  assert.equal(p.a.days, 3);
  assert.equal(p.b.start, '2026-10-05');
  assert.equal(p.b.end, '2026-10-07');
  assert.equal(p.b.days, 3);
});

test('resolvePeriods: 今年 vs 去年 处理闰年 2 月 29 日不越界', () => {
  const ref = parseDate('2028-02-29');
  const p = resolvePeriods('thisYear_vs_lastYear', { alignToDate: true, ref });
  assert.equal(p.a.end, '2028-02-29');
  assert.equal(p.b.end, '2027-02-28');
});

test('computePeriodComparison: 净支出/退款对冲/竞速曲线/分类涨跌/排除旅行赛事', () => {
  const rs: LedgerRecord[] = [
    // 本月（2026-10-01 ~ 2026-10-10）
    rec({ id: '1', date: '2026-10-01', type: 'expense', amount_cents: 10000, category: ['餐饮', '午餐'] }),
    rec({ id: '2', date: '2026-10-02', type: 'expense', amount_cents: 5000, category: ['餐饮', '外卖'] }),
    rec({ id: '3', date: '2026-10-03', type: 'refund', amount_cents: 2000, category: ['餐饮', '午餐'] }),
    rec({ id: '4', date: '2026-10-04', type: 'expense', amount_cents: 80000, category: ['交通', '机票'], tags: ['旅行:2026北京'] }),
    rec({ id: '5', date: '2026-10-05', type: 'income', amount_cents: 200000, category: ['收入', '工资'] }),
    // transfer 不计入收支
    rec({ id: '6', date: '2026-10-06', type: 'transfer', amount_cents: 50000, category: [], to_account: '微众银行' }),
    // 上月同期（2026-09-01 ~ 2026-09-10）
    rec({ id: '7', date: '2026-09-01', type: 'expense', amount_cents: 8000, category: ['餐饮', '午餐'] }),
    rec({ id: '8', date: '2026-09-05', type: 'expense', amount_cents: 4000, category: ['交通', '打车'] }),
    // 上月 9-20（超出同期 10 天，在对齐模式下不计入）
    rec({ id: '9', date: '2026-09-20', type: 'expense', amount_cents: 99900, category: ['数码'] }),
  ];

  const ref = parseDate('2026-10-10');
  const fullCmp = computePeriodComparison(rs, 'thisMonth_vs_lastMonth', { alignToDate: true, ref });
  // A 净支出 = 10000 + 5000 - 2000 + 80000 = 93000；B 同期 = 8000 + 4000 = 12000
  assert.equal(fullCmp.netExpense.a, 93000);
  assert.equal(fullCmp.netExpense.b, 12000);
  assert.equal(fullCmp.netExpense.delta, 81000);
  assert.equal(fullCmp.pace.labels.length, 10);
  assert.equal(fullCmp.pace.aCum[9], 93000);
  assert.equal(fullCmp.pace.bCum[9], 12000);

  // 开启“排除旅行/赛事”后，机票 80000 被剔除
  assert.equal(isOccasionalRecord(rs[3]), true);
  assert.equal(isOccasionalRecord(rs[0]), false);
  const dailyCmp = computePeriodComparison(rs, 'thisMonth_vs_lastMonth', {
    alignToDate: true,
    excludeOccasional: true,
    ref,
  });
  assert.equal(dailyCmp.netExpense.a, 13000);
  assert.equal(dailyCmp.netExpense.b, 12000);
  assert.equal(dailyCmp.netExpense.delta, 1000);

  const food = dailyCmp.categoryDiffs.find((c) => c.name === '餐饮')!;
  assert.equal(food.a, 13000);
  assert.equal(food.b, 8000);
  assert.equal(food.delta, 5000);
  const takeout = food.children.find((ch) => ch.name === '外卖')!;
  assert.equal(takeout.a, 5000);
  assert.equal(takeout.b, 0);
});

test('computePeriodComparison: 本月 vs 近6月均值 按 6 个月归一并支持同期前 N 天对齐', () => {
  const rs: LedgerRecord[] = [
    rec({ id: 'a1', date: '2026-10-05', type: 'expense', amount_cents: 6000 }),
    // 近 6 个月（2026-04..2026-09）每月 3 号各花 3000，每月 20 号各花 9000
    ...['04', '05', '06', '07', '08', '09'].flatMap((m, i) => [
      rec({ id: `b${i}a`, date: `2026-${m}-03`, type: 'expense', amount_cents: 3000 }),
      rec({ id: `b${i}b`, date: `2026-${m}-20`, type: 'expense', amount_cents: 9000 }),
    ]),
  ];
  const ref = parseDate('2026-10-10');
  const aligned = computePeriodComparison(rs, 'thisMonth_vs_avg6m', { alignToDate: true, ref });
  assert.equal(aligned.netExpense.a, 6000);
  // 每月前 10 天均值为 3000
  assert.equal(aligned.netExpense.b, 3000);
  assert.equal(aligned.netExpense.delta, 3000);

  const unaligned = computePeriodComparison(rs, 'thisMonth_vs_avg6m', { alignToDate: false, ref });
  // 完整月均值为 (3000 + 9000) = 12000
  assert.equal(unaligned.netExpense.b, 12000);
});

test('computeSummaryMom: 全部时间返回 null；整月/进行中月份自动计算环比', () => {
  const rs: LedgerRecord[] = [
    rec({ id: '1', date: '2026-09-05', type: 'expense', amount_cents: 10000 }),
    rec({ id: '2', date: '2026-09-25', type: 'expense', amount_cents: 20000 }),
    rec({ id: '3', date: '2026-10-05', type: 'expense', amount_cents: 15000 }),
  ];

  assert.equal(computeSummaryMom(rs, { start: null, end: null }), null);

  // 10 月 10 日查看本月 → 同比 9 月 1~10 日（10000），增长 +50%
  const mom = computeSummaryMom(rs, { start: '2026-10-01', end: '2026-10-31' }, parseDate('2026-10-10'))!;
  assert.equal(mom.prevLabel, '上月同期');
  assert.equal(mom.netExpense.a, 15000);
  assert.equal(mom.netExpense.b, 10000);
  assert.equal(mom.netExpense.pct, 50);
});

test('computeMultiYearMonthly: 按年拆分 1~12 月，当前年未来月份为 null', () => {
  const rs: LedgerRecord[] = [
    rec({ id: '1', date: '2025-01-10', type: 'expense', amount_cents: 10000 }),
    rec({ id: '2', date: '2025-12-10', type: 'expense', amount_cents: 20000 }),
    rec({ id: '3', date: '2026-01-10', type: 'expense', amount_cents: 15000 }),
    rec({ id: '4', date: '2026-03-10', type: 'income', amount_cents: 100000, category: ['收入', '工资'] }),
  ];
  const years = computeMultiYearMonthly(rs, { ref: parseDate('2026-03-15') });
  assert.equal(years.length, 2);
  assert.equal(years[0].year, 2026);
  assert.equal(years[0].expense[0], 15000);
  assert.equal(years[0].expense[3], null); // 4 月未来月份为 null
  assert.equal(years[1].year, 2025);
  assert.equal(years[1].totalExpense, 30000);
  assert.equal(years[1].expense[11], 20000);
});

test('computeWeekdayComparison: 工作日 vs 周末日均与倍率计算准确', () => {
  // 2026-10-05(周一) ~ 2026-10-11(周日)：5 个工作日，2 个周末日
  const rs: LedgerRecord[] = [
    rec({ id: '1', date: '2026-10-05', type: 'expense', amount_cents: 5000, category: ['餐饮', '午餐'] }), // 周一
    rec({ id: '2', date: '2026-10-07', type: 'expense', amount_cents: 5000, category: ['餐饮', '午餐'] }), // 周三
    rec({ id: '3', date: '2026-10-10', type: 'expense', amount_cents: 8000, category: ['休闲', '按摩足浴'] }), // 周六
    rec({ id: '4', date: '2026-10-11', type: 'expense', amount_cents: 4000, category: ['餐饮', '晚餐'] }), // 周日
  ];
  const cmp = computeWeekdayComparison(rs, { range: { start: '2026-10-05', end: '2026-10-11' } });
  assert.equal(cmp.weekday.calendarDays, 5);
  assert.equal(cmp.weekend.calendarDays, 2);
  assert.equal(cmp.weekday.totalExpense, 10000);
  assert.equal(cmp.weekday.dailyAvg, 2000); // 10000 / 5
  assert.equal(cmp.weekend.totalExpense, 12000);
  assert.equal(cmp.weekend.dailyAvg, 6000); // 12000 / 2
  assert.equal(cmp.dailyRatio, 3); // 6000 / 2000
  assert.equal(cmp.byDow[5].dailyAvg, 8000); // 周六
});

test('diffCategories & selectTripsForCompare 基础行为', () => {
  const diffs = diffCategories(
    [{ name: '餐饮', amount: 15000, pct: 100, children: [{ name: '外卖', amount: 15000 }] }],
    [{ name: '餐饮', amount: 10000, pct: 100, children: [{ name: '外卖', amount: 10000 }] }],
  );
  assert.equal(diffs[0].delta, 5000);
  assert.equal(diffs[0].pct, 50);

  const trips = selectTripsForCompare([
    rec({ id: '1', date: '2026-05-01', type: 'expense', amount_cents: 10000, tags: ['旅行:A'] }),
    rec({ id: '2', date: '2026-06-01', type: 'expense', amount_cents: 20000, tags: ['旅行:B'] }),
  ]);
  assert.equal(trips.all.length, 2);
  assert.equal(trips.selected[0].trip, 'B');
});
