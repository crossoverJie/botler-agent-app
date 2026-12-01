import { h, mount } from '../utils/dom';
import { assets } from '../data';
import { money, signedMoney } from '../utils/format';
import type { CashAccountRow, NonCashAsset } from '../types';

function kpi(label: string, value: string, sub?: string, accent?: string): HTMLElement {
  return h('div', { class: 'card kpi' }, [
    h('div', { class: 'card-label' }, [label]),
    h('div', { class: 'card-value', style: accent ? `color:${accent}` : '' }, [value]),
    sub ? h('div', { class: 'card-sub' }, [sub]) : document.createTextNode(''),
  ]);
}

function cashTable(rows: CashAccountRow[]): HTMLElement {
  const table = h('table');
  table.append(h('thead', {}, [h('tr', {}, [
    h('th', {}, ['账户']),
    h('th', {}, ['期初余额']),
    h('th', {}, ['净流入']),
    h('th', {}, ['当前余额']),
  ])]));
  const tb = h('tbody');
  for (const r of rows) {
    tb.append(h('tr', {}, [
      h('td', {}, [r.name]),
      h('td', { class: 'c-amt' }, [r.opening ? money(r.opening) : '—']),
      h('td', { class: 'c-amt' }, [r.flow ? signedMoney(r.flow) : '—']),
      h('td', { class: 'c-amt' }, [money(r.balance)]),
    ]));
  }
  table.append(tb);
  return h('div', { class: 'chart-card' }, [h('h3', {}, ['现金分户余额']), table]);
}

function nonCashTable(rows: NonCashAsset[]): HTMLElement {
  const table = h('table');
  table.append(h('thead', {}, [h('tr', {}, [
    h('th', {}, ['类别']),
    h('th', {}, ['名称']),
    h('th', {}, ['购入']),
    h('th', {}, ['成本价']),
  ])]));
  const tb = h('tbody');
  for (const a of rows) {
    tb.append(h('tr', {}, [
      h('td', {}, [a.kind]),
      h('td', {}, [a.name + (a.note ? `（${a.note}）` : '')]),
      h('td', {}, [a.acquiredAt || '—']),
      h('td', { class: 'c-amt' }, [money(a.basisCents)]),
    ]));
  }
  table.append(tb);
  return h('div', { class: 'chart-card' }, [h('h3', {}, ['非现金资产（成本价）']), table]);
}

export function renderAssets(host: HTMLElement): void {
  if (!assets) {
    mount(host, h('div', { class: 'empty' }, ['暂无资产快照（data/assets.json）']));
    return;
  }
  const cards: HTMLElement[] = [
    kpi('净资产', money(assets.netWorth), '现金 + 非现金资产', '#6366f1'),
    kpi('现金总额', money(assets.cash.total), '期初余额 + 快照后净流入', '#2a9d5f'),
    kpi('非现金资产', money(assets.nonCashTotal), `${assets.nonCash.length} 项`, '#e0563a'),
  ];
  if (assets.snapshotDate) {
    cards.push(kpi('快照日', assets.snapshotDate, '该日及之前已折算进期初'));
  }
  mount(
    host,
    h('div', { class: 'cards' }, cards),
    h('div', { class: 'charts-grid' }, [cashTable(assets.cash.accounts), nonCashTable(assets.nonCash)]),
  );
}
