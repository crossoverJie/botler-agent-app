import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellColor, cellStyle, groupByDate, maxFlow, mixHex } from '../src/utils/calendar';
import type { LedgerRecord } from '../src/types';

function rec(
  over: Partial<LedgerRecord> & Pick<LedgerRecord, 'id' | 'date' | 'type' | 'amount_cents'>,
): LedgerRecord {
  return { account: '现金', category: ['餐饮'], tags: [], ...over };
}

test('groupByDate 按日聚合：refund 冲减净支出、income 单列、count 不含收入', () => {
  const rs = [
    rec({ id: '1', date: '2026-09-01', type: 'expense', amount_cents: 1000, category: ['餐饮'] }),
    rec({ id: '2', date: '2026-09-01', type: 'expense', amount_cents: 500, category: ['交通'] }),
    rec({ id: '3', date: '2026-09-01', type: 'refund', amount_cents: 200, category: ['餐饮'] }),
    rec({ id: '4', date: '2026-09-01', type: 'income', amount_cents: 999999, category: ['工资'] }),
    rec({ id: '5', date: '2026-09-02', type: 'expense', amount_cents: 800, category: ['餐饮'] }),
  ];
  const days = groupByDate(rs);
  assert.equal(days.size, 2);

  const d1 = days.get('2026-09-01')!;
  assert.equal(d1.expense, 1500);
  assert.equal(d1.refund, 200);
  assert.equal(d1.income, 999999);
  assert.equal(d1.net, 1300); // 1500 − 200
  assert.equal(d1.count, 3); // 2 笔支出 + 1 笔退款，收入不计
  assert.deepEqual(d1.topCat.map((t) => t.name), ['餐饮', '交通']); // 餐饮净 800 > 交通 500
  assert.equal(d1.topCat[0].amount, 800);

  const d2 = days.get('2026-09-02')!;
  assert.equal(d2.net, 800);
  assert.equal(d2.count, 1);
  assert.equal(days.has('2026-09-01'), true);
});

test('maxFlow 净流出 / 净流入两侧独立取最大值', () => {
  const days = groupByDate([
    rec({ id: '1', date: '2026-09-01', type: 'income', amount_cents: 100000, category: ['工资'] }),
    rec({ id: '2', date: '2026-09-02', type: 'expense', amount_cents: 3000, category: ['餐饮'] }),
    rec({ id: '3', date: '2026-09-02', type: 'expense', amount_cents: 500, category: ['交通'] }),
  ]);
  assert.deepEqual(maxFlow(days.values()), { out: 3500, inc: 100000 });
  assert.deepEqual(maxFlow([]), { out: 0, inc: 0 });
});

test('mixHex 端点与中点插值', () => {
  assert.equal(mixHex('#000000', '#ffffff', 0), 'rgb(0,0,0)');
  assert.equal(mixHex('#000000', '#ffffff', 1), 'rgb(255,255,255)');
  assert.equal(mixHex('#000000', '#ffffff', 0.5), 'rgb(128,128,128)');
});

test('cellStyle 分桶：无记录灰 / 净流出暖色 / 净流入绿色，sqrt 色阶且文字自适应', () => {
  assert.deepEqual(cellStyle(0, 0, 0, 0), { bg: '#f1f5f9', text: '#64748b' });
  // 最大净流出 → 深红白字
  assert.deepEqual(cellStyle(1000, 0, 1000, 0), { bg: mixHex('#ffedd5', '#b91c1c', 1), text: '#ffffff' });
  // 中间值 → sqrt 压缩，深色字
  assert.deepEqual(cellStyle(250, 0, 1000, 0), {
    bg: mixHex('#ffedd5', '#b91c1c', Math.sqrt(0.25)),
    text: '#7c2d12',
  });
  // 纯收入 → 深绿白字
  assert.deepEqual(cellStyle(0, 1000, 0, 1000), { bg: mixHex('#dcfce7', '#15803d', 1), text: '#ffffff' });
  // 有支出但收入更高 → 净流入仍走绿色
  assert.deepEqual(cellStyle(500, 1000, 1000, 1000), {
    bg: mixHex('#dcfce7', '#15803d', Math.sqrt(0.5)),
    text: '#ffffff',
  });
});

test('cellColor 返回 cellStyle 的底色', () => {
  assert.equal(cellColor(1000, 0, 1000, 0), cellStyle(1000, 0, 1000, 0).bg);
});
