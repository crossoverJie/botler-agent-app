import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  addMonths,
  fmt,
  getMonthMatrix,
  getWeekDates,
  isSameMonth,
  lastNDaysBounds,
  monthBounds,
  monthLabel,
  parseDate,
  startOfWeek,
  weekdayHeaders,
  weekBounds,
  yearBounds,
} from '../src/utils/date';

test('fmt/parseDate roundtrip', () => {
  assert.equal(fmt(parseDate('2026-09-04')), '2026-09-04');
});

test('addDays crosses month boundary', () => {
  assert.equal(fmt(addDays(parseDate('2026-08-31'), 1)), '2026-09-01');
  assert.equal(fmt(addDays(parseDate('2026-09-01'), -1)), '2026-08-31');
});

test('addMonths normalizes to first day', () => {
  assert.equal(fmt(addMonths(parseDate('2026-09-04'), 1)), '2026-10-01');
  assert.equal(fmt(addMonths(parseDate('2026-09-04'), -1)), '2026-08-01');
});

test('startOfWeek returns Monday', () => {
  // 2026-09-04 是周五；周一为 2026-08-31
  assert.equal(fmt(startOfWeek(parseDate('2026-09-04'))), '2026-08-31');
  assert.equal(fmt(startOfWeek(parseDate('2026-08-31'))), '2026-08-31'); // 本身就是周一
});

test('getWeekDates returns Mon..Sun 7 天', () => {
  const ds = getWeekDates(parseDate('2026-09-04')).map(fmt);
  assert.deepEqual(ds, [
    '2026-08-31',
    '2026-09-01',
    '2026-09-02',
    '2026-09-03',
    '2026-09-04',
    '2026-09-05',
    '2026-09-06',
  ]);
});

test('getMonthMatrix covers full month with padding', () => {
  const m = getMonthMatrix(2026, 8); // 2026-09
  assert.equal(m.length, 6);
  assert.equal(m[0].length, 7);
  const dates = m.flat().map(fmt);
  assert.ok(dates.includes('2026-09-01'));
  assert.ok(dates.includes('2026-09-30'));
  assert.ok(dates.length >= 35);
});

test('isSameMonth / monthLabel / weekdayHeaders', () => {
  assert.equal(isSameMonth(parseDate('2026-09-04'), 2026, 8), true);
  assert.equal(isSameMonth(parseDate('2026-09-04'), 2026, 7), false);
  assert.equal(monthLabel(parseDate('2026-09-04')), '2026年9月');
  assert.deepEqual(weekdayHeaders(), ['一', '二', '三', '四', '五', '六', '日']);
});

test('monthBounds 含端点，正确处理大小月/闰年/年底', () => {
  assert.deepEqual(monthBounds('2026-09'), { start: '2026-09-01', end: '2026-09-30' });
  assert.deepEqual(monthBounds('2026-02'), { start: '2026-02-01', end: '2026-02-28' });
  assert.deepEqual(monthBounds('2028-02'), { start: '2028-02-01', end: '2028-02-29' }); // 闰年
  assert.deepEqual(monthBounds('2026-12'), { start: '2026-12-01', end: '2026-12-31' });
});

test('lastNDaysBounds 含今天', () => {
  const ref = parseDate('2026-09-04');
  assert.deepEqual(lastNDaysBounds(7, ref), { start: '2026-08-29', end: '2026-09-04' });
  assert.deepEqual(lastNDaysBounds(1, ref), { start: '2026-09-04', end: '2026-09-04' });
});

test('yearBounds', () => {
  assert.deepEqual(yearBounds(2026), { start: '2026-01-01', end: '2026-12-31' });
});

test('weekBounds 返回周一到周日（含端点）', () => {
  // 2026-09-04 是周五；本周为 2026-08-31 ~ 2026-09-06
  assert.deepEqual(weekBounds(parseDate('2026-09-04')), { start: '2026-08-31', end: '2026-09-06' });
  // 周一本身
  assert.deepEqual(weekBounds(parseDate('2026-08-31')), { start: '2026-08-31', end: '2026-09-06' });
  // 周日
  assert.deepEqual(weekBounds(parseDate('2026-09-06')), { start: '2026-08-31', end: '2026-09-06' });
});

test('lastNDaysBounds 支持最近一年（365 天，含今天）', () => {
  const ref = parseDate('2026-09-04');
  assert.deepEqual(lastNDaysBounds(365, ref), { start: '2025-09-05', end: '2026-09-04' });
});
