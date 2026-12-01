import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTrips, computeSummary, computeMonthly } from '../src/utils/aggregate';
import type { LedgerRecord } from '../src/types';

function rec(
  over: Partial<LedgerRecord> & Pick<LedgerRecord, 'id' | 'date' | 'type' | 'amount_cents'>,
): LedgerRecord {
  return {
    account: '现金',
    category: ['餐饮'],
    tags: [],
    payer: '我',
    payee: null,
    note: null,
    ...over,
  };
}

test('computeTrips 聚合行程：时间范围、分类占比、付款人占比', () => {
  const rs = [
    rec({
      id: '1',
      date: '2026-05-01',
      type: 'expense',
      amount_cents: 10000,
      category: ['交通'],
      tags: ['旅行:重庆'],
      payer: '我',
    }),
    rec({
      id: '2',
      date: '2026-05-03',
      type: 'expense',
      amount_cents: 5000,
      category: ['餐饮'],
      tags: ['旅行:重庆'],
      payer: 'A',
    }),
    rec({
      id: '3',
      date: '2026-05-02',
      type: 'refund',
      amount_cents: 500,
      category: ['交通'],
      tags: ['旅行:重庆'],
      payer: '我',
    }),
    rec({
      id: '4',
      date: '2026-06-10',
      type: 'expense',
      amount_cents: 3000,
      category: ['住宿'],
      tags: ['旅行:成都'],
      payer: 'B',
    }),
  ];

  const trips = computeTrips(rs);
  assert.equal(trips.length, 2);

  // 按总金额倒序：重庆 14500 > 成都 3000
  const cq = trips.find((t) => t.trip === '重庆')!;
  assert.equal(cq.total, 14500);
  assert.equal(cq.days, 2); // 5-01, 5-03 两笔支出日
  assert.equal(cq.avg, 7250); // 14500 / 2 (单位：分，显示层用 money() 转换)
  assert.equal(cq.firstDate, '2026-05-01');
  assert.equal(cq.lastDate, '2026-05-03');

  // 分类占比
  assert.deepEqual(
    cq.categories.map((c) => ({ name: c.name, amount: c.amount, pct: c.pct })),
    [
      { name: '交通', amount: 9500, pct: 65.52 },
      { name: '餐饮', amount: 5000, pct: 34.48 },
    ],
  );

  // 付款人占比
  assert.deepEqual(
    cq.payers.map((p) => ({ name: p.name, amount: p.amount, pct: p.pct })),
    [
      { name: '我', amount: 9500, pct: 65.52 },
      { name: 'A', amount: 5000, pct: 34.48 },
    ],
  );

  const cd = trips.find((t) => t.trip === '成都')!;
  assert.equal(cd.total, 3000);
  assert.equal(cd.days, 1);
  assert.equal(cd.firstDate, '2026-06-10');
  assert.equal(cd.lastDate, '2026-06-10');
});

test('computeTrips 只统计 expense/refund，income 不计入', () => {
  const rs = [
    rec({
      id: '1',
      date: '2026-05-01',
      type: 'income',
      amount_cents: 100000,
      category: ['工资'],
      tags: ['旅行:重庆'],
    }),
    rec({
      id: '2',
      date: '2026-05-01',
      type: 'expense',
      amount_cents: 3000,
      category: ['餐饮'],
      tags: ['旅行:重庆'],
    }),
  ];
  const trips = computeTrips(rs);
  assert.equal(trips.length, 1);
  assert.equal(trips[0].total, 3000);
  assert.equal(trips[0].days, 1);
});

test('computeTrips 没有旅行标签时返回空数组', () => {
  const rs = [
    rec({ id: '1', date: '2026-05-01', type: 'expense', amount_cents: 3000, tags: ['日常'] }),
  ];
  assert.deepEqual(computeTrips(rs), []);
});

test('transfer/asset 不计入收支与月度趋势(净资产不变,只影响现金余额)', () => {
  const rs = [
    rec({ id: '1', date: '2026-05-01', type: 'expense', amount_cents: 10000, category: ['餐饮'] }),
    rec({ id: '2', date: '2026-05-02', type: 'income', amount_cents: 50000, category: ['收入'] }),
    rec({ id: '3', date: '2026-05-03', type: 'transfer', amount_cents: 20000, category: [], to_account: '微众银行' }),
    rec({ id: '4', date: '2026-05-04', type: 'asset', amount_cents: 300000, category: [], to_asset: 'A1' }),
  ];

  const s = computeSummary(rs);
  assert.equal(s.totalIncome, 50000);
  assert.equal(s.netExpense, 10000);
  assert.equal(s.balance, 40000);

  const monthly = computeMonthly(rs);
  assert.equal(monthly.length, 1);
  assert.equal(monthly[0].income, 50000);
  assert.equal(monthly[0].expense, 10000);
});
