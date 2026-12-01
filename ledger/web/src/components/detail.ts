import { state, type View, type TypeFilter } from '../state';
import { h, clear } from '../utils/dom';
import { money } from '../utils/format';
import { openDrawer } from './drawer';
import { filteredRecords } from '../utils/filter';
import { computeTrips } from '../utils/aggregate';
import { assets } from '../data';
import { initTripSubcatDonut } from '../charts/tripSubcatDonut';
import type { LedgerRecord, TripRow } from '../types';

const TYPEMAP: Record<string, string> = { expense: '支', income: '收', refund: '退', transfer: '转', asset: '资' };

/** transfer/asset 的目标(转入账户 / 资产名),用于在流水里显示资金去向。 */
function moveTarget(r: LedgerRecord): string {
  if (r.type === 'transfer') return r.to_account ? '→ ' + r.to_account : '';
  if (r.type === 'asset') {
    const a = assets?.nonCash.find((x) => x.id === r.to_asset);
    return r.to_asset ? '→ ' + (a ? a.name : r.to_asset) : '';
  }
  return '';
}
export const LABEL: Record<string, string> = {
  date: '日期', type: '类型', category: '分类', payer: '付款人', account: '账户', payee: '交易对象', amount: '金额', note: '备注·标签',
};
const COLS: Record<string, string[]> = {
  all: ['date', 'type', 'category', 'payer', 'account', 'payee', 'amount', 'note'],
  day: ['type', 'category', 'payer', 'account', 'payee', 'amount', 'note'],
  category: ['date', 'type', 'payer', 'account', 'payee', 'amount', 'note'],
  payer: ['date', 'type', 'category', 'account', 'payee', 'amount', 'note'],
  account: ['date', 'type', 'category', 'payer', 'payee', 'amount', 'note'],
  trip: ['date', 'type', 'category', 'payer', 'account', 'payee', 'amount', 'note'],
  payee: ['date', 'type', 'category', 'payer', 'account', 'amount', 'note'],
};
const TYPES: Record<string, string[]> = {
  all: ['expense', 'income', 'refund', 'transfer', 'asset'],
  day: ['expense', 'income', 'refund', 'transfer', 'asset'], category: ['expense', 'refund'], payer: ['expense', 'refund'],
  account: ['expense', 'refund'], trip: ['expense', 'refund'], payee: ['expense', 'refund'],
};
const GROUPLABEL: Record<string, string> = { day: '', category: '分类', payer: '付款人', account: '账户', trip: '行程', payee: '交易对象' };

// 行程卡片内的 echarts donut 实例池:每次重渲染先 dispose,避免内存泄漏
let tripCharts: ReturnType<typeof initTripSubcatDonut>[] = [];
let tripResizeBound = false;
function resizeTripCharts(): void {
  for (const c of tripCharts) c.resize();
}

let sortCol = 'date';
let sortDir: 'asc' | 'desc' = 'desc';

// 分组视图(按分类 / 按天 / 按付款人 / 按账户 / 按交易对象)默认折叠,点分组标题展开。
// key 带上视图前缀,切换维度时各自保留展开状态,互不干扰。
const expandedGroups = new Set<string>();
function groupStateKey(view: string, k: string): string {
  return view + '\u0000' + k;
}
function isGroupExpanded(view: string, k: string): boolean {
  return expandedGroups.has(groupStateKey(view, k));
}
function setGroupExpanded(view: string, k: string, expanded: boolean): void {
  const key = groupStateKey(view, k);
  if (expanded) expandedGroups.add(key);
  else expandedGroups.delete(key);
}
function setAllGroupsExpanded(view: string, keys: string[], expanded: boolean): void {
  keys.forEach((k) => setGroupExpanded(view, k, expanded));
}
function rerenderDetail(): void {
  const host = document.getElementById('detail');
  if (host) renderDetail(host);
}

export function cell(col: string, r: LedgerRecord): HTMLElement {
  switch (col) {
    case 'date':
      return h('td', {}, [r.date]);
    case 'type':
      return h('td', { class: `c-type t-${r.type}` }, [TYPEMAP[r.type]]);
    case 'category':
      if (r.type === 'transfer' || r.type === 'asset') return h('td', { class: 'c-target' }, [moveTarget(r) || '—']);
      return h('td', {}, [(r.category || []).join(' / ')]);
    case 'payer': {
      const p = r.payer || '我';
      return h('td', {}, [p !== '我' ? '@' + p : p]);
    }
    case 'account':
      return h('td', { class: 'c-acct' }, [r.account]);
    case 'payee':
      return h('td', {}, [r.payee || '—']);
    case 'amount': {
      const txt = (r.type === 'refund' ? '−' : '') + money(r.amount_cents) + (r.type === 'refund' ? ' (退)' : '');
      return h('td', { class: `num c-amt t-${r.type}` }, [txt]);
    }
    case 'note': {
      const tags = (r.tags || []).map((t) => '#' + t).join(' ');
      const txt = [r.note || '', tags].filter(Boolean).join('  ');
      return h('td', { class: 'c-note' }, [txt || '—']);
    }
  }
  return h('td', {}, ['']);
}

function sortRecords(recs: LedgerRecord[]): LedgerRecord[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  const col = sortCol;
  return recs.slice().sort((a, b) => {
    let cmp: number;
    if (col === 'amount') cmp = a.amount_cents - b.amount_cents;
    else cmp = a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    return cmp * dir;
  });
}

function buildTable(view: string, rows: LedgerRecord[]): HTMLElement {
  const cols = COLS[view];
  const table = h('table', { class: 'dt' });
  const tr = h('tr');
  cols.forEach((c) => {
    if (c === 'date' || c === 'amount') {
      const active = sortCol === c;
      const arrow = active ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';
      tr.append(
        h('th', { class: 'sortable' + (active ? ' active' : ''), onclick: () => toggleSort(c) }, [LABEL[c] + arrow]),
      );
    } else {
      tr.append(h('th', {}, [LABEL[c]]));
    }
  });
  table.append(h('thead', {}, [tr]));
  const tb = h('tbody');
  rows.forEach((r) =>
    tb.append(h('tr', { class: 'row-clickable', onclick: () => openDrawer(r) }, cols.map((c) => cell(c, r)))),
  );
  table.append(tb);
  return table;
}

function groupKey(view: string, r: LedgerRecord): string {
  switch (view) {
    case 'day':
      return r.date;
    case 'category':
      return (r.category || []).join(' / ');
    case 'payer':
      return r.payer || '我';
    case 'account':
      return r.account;
    case 'trip': {
      const t = (r.tags || []).find((x) => x.startsWith('旅行:'));
      return t ? t.slice(3) : '未归类';
    }
    case 'payee':
      return r.payee || '无';
  }
  return '其他';
}

function groupHeader(view: string, g: { k: string; rs: LedgerRecord[]; net: number; inc: number; exp: number; ref: number; move: number }): HTMLElement {
  const expanded = isGroupExpanded(view, g.k);
  const titleText = (GROUPLABEL[view] ? GROUPLABEL[view] + ' ' : '') + g.k;
  const subs: string[] = [];
  if (view === 'trip') {
    const days = new Set(g.rs.filter((r) => r.type === 'expense').map((r) => r.date)).size;
    const avg = days ? g.net / days : 0;
    const payerTot: Record<string, number> = {};
    g.rs.forEach((r) => {
      const s = r.type === 'refund' ? -1 : 1;
      const pk = r.payer || '我';
      payerTot[pk] = (payerTot[pk] || 0) + r.amount_cents * s;
    });
    const ps = Object.keys(payerTot)
      .sort((a, b) => payerTot[b] - payerTot[a])
      .map((p) => p + ' ' + money(payerTot[p]))
      .join('、');
    subs.push('总花费 ' + money(g.net));
    subs.push(days + ' 天');
    subs.push('日均 ' + money(avg));
    subs.push('按付款人: ' + ps);
  } else if (view === 'day') {
    if (g.inc) subs.push('收入 ' + money(g.inc));
    if (g.exp || g.ref) subs.push('净支出 ' + money(g.net));
    if (g.move) subs.push('转移 ' + money(g.move));
  } else {
    subs.push('净支出 ' + money(g.net));
  }
  subs.push(g.rs.length + ' 笔');
  return h('div', { class: 'grp-head clickable', onclick: () => { setGroupExpanded(view, g.k, !expanded); rerenderDetail(); } }, [
    h('span', { class: 'grp-caret' }, [expanded ? '▾' : '▸']),
    h('span', { class: 'grp-title' }, [titleText]),
    h('span', { class: 'grp-sub' }, [subs.join(' · ')]),
    h('span', { class: 'grp-toggle' }, [expanded ? '收起' : '展开']),
  ]);
}

function renderGroupControls(view: string, keys: string[], allExpanded: boolean): HTMLElement {
  const bar = h('div', { class: 'grp-controls' });
  bar.append(
    h('button', {
      class: 'grp-btn',
      onclick: () => { setAllGroupsExpanded(view, keys, !allExpanded); rerenderDetail(); },
    }, [allExpanded ? '收起全部' : '展开全部']),
    h('span', { class: 'grp-count' }, [`${keys.length} 组`]),
  );
  return bar;
}

function renderGrouped(view: string, recs: LedgerRecord[]): HTMLElement {
  const map: Record<string, LedgerRecord[]> = {};
  recs.forEach((r) => {
    const k = groupKey(view, r);
    (map[k] = map[k] || []).push(r);
  });
  const gs = Object.keys(map).map((k) => {
    const rs = map[k];
    let exp = 0;
    let inc = 0;
    let ref = 0;
    let move = 0;
    rs.forEach((r) => {
      if (r.type === 'expense') exp += r.amount_cents;
      else if (r.type === 'income') inc += r.amount_cents;
      else if (r.type === 'refund') ref += r.amount_cents;
      else if (r.type === 'transfer' || r.type === 'asset') move += r.amount_cents;
    });
    return { k, rs, exp, inc, ref, move, net: exp - ref };
  });
  if (view === 'day') gs.sort((a, b) => b.k.localeCompare(a.k));
  else gs.sort((a, b) => b.net - a.net);

  const frag = document.createDocumentFragment();
  const keys = gs.map((g) => g.k);
  frag.append(renderGroupControls(view, keys, keys.length > 0 && keys.every((k) => isGroupExpanded(view, k))));
  gs.forEach((g) => {
    const expanded = isGroupExpanded(view, g.k);
    const sec = h('div', { class: 'grp' + (expanded ? ' expanded' : '') });
    sec.append(groupHeader(view, g));
    if (expanded) sec.append(buildTable(view, sortRecords(g.rs)));
    frag.append(sec);
  });
  return frag as unknown as HTMLElement;
}

/** 全部流水表 + 合计条（日历内嵌面板复用）。 */
export function renderAll(recs: LedgerRecord[]): HTMLElement {
  const wrap = document.createDocumentFragment();
  wrap.append(buildTable('all', sortRecords(recs)));
  let inc = 0;
  let exp = 0;
  let ref = 0;
  recs.forEach((r) => {
    if (r.type === 'income') inc += r.amount_cents;
    else if (r.type === 'expense') exp += r.amount_cents;
    else if (r.type === 'refund') ref += r.amount_cents;
  });
  const net = inc - exp + ref;
  const totals = h('div', { class: 'totals' });
  const add = (label: string, val: string) =>
    totals.append(h('div', { class: 'tot' }, [h('div', { class: 'tot-label' }, [label]), h('div', { class: 'tot-value' }, [val])]));
  add('收入合计', money(inc));
  add('支出合计', money(exp));
  add('退款合计', money(ref));
  add('净额(结余)', money(net));
  wrap.append(totals);
  return wrap as unknown as HTMLElement;
}

/** 全局过滤（类型 + 搜索 + 时间范围），再叠加各视图的类型口径限制。 */
export function applyFilter(): LedgerRecord[] {
  const view = state.view;
  const cfgTypes = TYPES[view] || ['expense', 'income', 'refund'];
  let recs = filteredRecords();
  recs = recs.filter((r) => cfgTypes.indexOf(r.type) >= 0);
  if (state.typeFilter !== 'all' && cfgTypes.indexOf(state.typeFilter) < 0) recs = [];
  return recs;
}

export function toggleSort(c: string): void {
  if (sortCol === c) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
  else {
    sortCol = c;
    sortDir = 'desc';
  }
  const host = document.getElementById('detail');
  if (host) renderDetail(host);
}

export function renderDetail(host: HTMLElement): void {
  clear(host);
  const recs = applyFilter();
  if (!recs.length) {
    host.append(h('div', { class: 'empty' }, ['无匹配记录']));
    return;
  }
  if (state.view === 'all') host.append(renderAll(recs));
  else if (state.view === 'trip') {
    host.append(renderTripView(recs));
    resizeTripCharts();
  } else host.append(renderGrouped(state.view, recs));
}

/* ---------- Trip view (card grid + leaderboard) ---------- */

let expandedTrip: string | null = null;
let hideUncategorized = true;

function sortTripsByDate(trips: TripRow[]): TripRow[] {
  return trips.slice().sort((a, b) => {
    if (a.lastDate && b.lastDate) {
      const d = b.lastDate.localeCompare(a.lastDate);
      if (d !== 0) return d;
    }
    if (a.lastDate && !b.lastDate) return -1;
    if (!a.lastDate && b.lastDate) return 1;
    return b.total - a.total || a.trip.localeCompare(b.trip);
  });
}

function formatTripDateRange(first: string | null, last: string | null): string {
  if (!first || !last) return '—';
  if (first === last) return first;
  return `${first} ~ ${last}`;
}

function renderTripLeaderboard(trips: TripRow[]): HTMLElement {
  const total = trips.reduce((s, t) => s + t.total, 0);
  const max = Math.max(...trips.map((t) => t.total), 0);
  const wrap = h('div', { class: 'trip-leaderboard' });
  wrap.append(h('div', { class: 'trip-section-title' }, ['行程开销排行']));
  trips.forEach((t) => {
    const pct = total ? (t.total / total) * 100 : 0;
    const width = max ? (t.total / max) * 100 : 0;
    const row = h('div', { class: 'trip-bar-row' });
    row.append(
      h('div', { class: 'trip-bar-meta' }, [
        h('span', { class: 'trip-bar-name' }, [t.trip]),
        h('span', { class: 'trip-bar-pct' }, [`${pct.toFixed(1)}%`]),
      ]),
      h('div', { class: 'trip-bar-track' }, [
        h('div', { class: 'trip-bar-fill', style: `width:${width}%` }, []),
      ]),
      h('div', { class: 'trip-bar-value' }, [money(t.total)]),
    );
    wrap.append(row);
  });
  return wrap;
}

function renderTripCard(t: TripRow, recs: LedgerRecord[]): HTMLElement {
  const isExpanded = expandedTrip === t.trip;
  const card = h('div', { class: 'trip-card' + (isExpanded ? ' expanded' : '') });

  card.append(
    h('div', { class: 'trip-card-head' }, [
      h('div', { class: 'trip-card-title' }, [t.trip]),
      h('div', { class: 'trip-card-date' }, [formatTripDateRange(t.firstDate, t.lastDate)]),
    ]),
  );

  const stats = h('div', { class: 'trip-card-stats' });
  const stat = (label: string, value: string) =>
    h('div', { class: 'trip-stat' }, [
      h('div', { class: 'trip-stat-label' }, [label]),
      h('div', { class: 'trip-stat-value' }, [value]),
    ]);
  stats.append(stat('总花费', money(t.total)), stat('天数', String(t.days)), stat('日均', money(t.avg)));
  card.append(stats);

  if (t.categories.length) {
    const bars = h('div', { class: 'trip-card-bars' });
    t.categories.slice(0, 5).forEach((c) => {
      bars.append(
        h('div', { class: 'trip-mini-bar' }, [
          h('span', { class: 'trip-mini-label' }, [c.name]),
          h('div', { class: 'trip-mini-track' }, [
            h('div', { class: 'trip-mini-fill', style: `width:${c.pct ?? 0}%` }, []),
          ]),
          h('span', { class: 'trip-mini-value' }, [money(c.amount)]),
        ]),
      );
    });
    card.append(bars);
  }

  if (t.payers.length) {
    const payers = h('div', { class: 'trip-card-payers' });
    t.payers.slice(0, 4).forEach((p) => {
      payers.append(
        h('span', { class: 'trip-payer', title: `${p.name} ${money(p.amount)}` }, [
          h('span', { class: 'trip-payer-name' }, [p.name]),
          h('span', { class: 'trip-payer-amt' }, [money(p.amount)]),
        ]),
      );
    });
    card.append(payers);
  }

  const subTitle = (txt: string) =>
    h('div', { class: 'trip-sub-title' }, [txt]);

  // 三个分析维度改多栏网格:按天趋势 | 二级分类饼图 | 交易对象,卡片通栏后横向铺开
  const dimsGrid = h('div', { class: 'trip-dims' });
  let hasDims = false;

  // 按天趋势：每日净额条形(退款日可为负,用红条)
  if (t.daily.length) {
    const maxDaily = Math.max(...t.daily.map((d) => Math.abs(d.amount)), 1);
    const wrap = h('div', { class: 'trip-daily' });
    wrap.append(subTitle('按天趋势'));
    t.daily.forEach((d) => {
      const w = (Math.abs(d.amount) / maxDaily) * 100;
      const neg = d.amount < 0;
      wrap.append(
        h('div', { class: 'trip-daily-row' }, [
          h('span', { class: 'trip-daily-date' }, [d.date.slice(5)]),
          h('div', { class: 'trip-daily-track' }, [
            h('div', { class: 'trip-daily-fill' + (neg ? ' neg' : ''), style: `width:${w}%` }, []),
          ]),
          h('span', { class: 'trip-daily-value' }, [money(d.amount)]),
        ]),
      );
    });
    dimsGrid.append(wrap);
    hasDims = true;
  }

  // 按二级分类：donut 环形饼图（比横向条更直观看占比）
  if (t.subCategories.length) {
    const wrap = h('div', { class: 'trip-subcat' });
    wrap.append(subTitle('按二级分类'));
    const donut = h('div', { class: 'trip-donut' });
    wrap.append(donut);
    dimsGrid.append(wrap);
    hasDims = true;
    tripCharts.push(initTripSubcatDonut(donut, t));
  }

  // 按交易对象：Top 商户
  if (t.payees.length) {
    const wrap = h('div', { class: 'trip-payees' });
    wrap.append(subTitle('按交易对象'));
    const chips = h('div', { class: 'trip-card-payers' });
    t.payees.forEach((p) => {
      chips.append(
        h('span', { class: 'trip-payer', title: `${p.name} ${money(p.amount)}` }, [
          h('span', { class: 'trip-payer-name' }, [p.name]),
          h('span', { class: 'trip-payer-amt' }, [money(p.amount)]),
        ]),
      );
    });
    wrap.append(chips);
    dimsGrid.append(wrap);
    hasDims = true;
  }

  if (hasDims) card.append(dimsGrid);

  const toggle = h('button', { class: 'trip-card-toggle' }, [isExpanded ? '收起明细' : '查看明细']);
  toggle.addEventListener('click', () => {
    expandedTrip = isExpanded ? null : t.trip;
    const host = document.getElementById('detail');
    if (host) renderDetail(host);
  });
  card.append(toggle);

  if (isExpanded) {
    const tripRecs = recs.filter((r) => (r.tags || []).some((tag) => tag === `旅行:${t.trip}`));
    const tableWrap = h('div', { class: 'trip-table-wrap' }, [buildTable('trip', sortRecords(tripRecs))]);
    card.append(tableWrap);
  }

  return card;
}

function renderTripGrid(trips: TripRow[], recs: LedgerRecord[]): HTMLElement {
  const grid = h('div', { class: 'trip-grid' });
  trips.forEach((t) => grid.append(renderTripCard(t, recs)));
  return grid;
}

function renderUncategorized(recs: LedgerRecord[]): HTMLElement {
  const wrap = h('div', { class: 'trip-uncategorized' });
  const count = recs.length;
  const total = recs.reduce((s, r) => {
    if (r.type === 'expense') return s + r.amount_cents;
    if (r.type === 'refund') return s - r.amount_cents;
    return s;
  }, 0);

  const head = h('div', { class: 'trip-uncat-head' });
  head.append(
    h('span', { class: 'trip-section-title' }, ['未归类']),
    h('span', { class: 'trip-uncat-sub' }, [`${count} 笔 · 净支出 ${money(total)}`]),
  );
  const toggle = h('button', { class: 'trip-uncat-toggle' }, [hideUncategorized ? '展开' : '收起']);
  toggle.addEventListener('click', () => {
    hideUncategorized = !hideUncategorized;
    const host = document.getElementById('detail');
    if (host) renderDetail(host);
  });
  head.append(toggle);
  wrap.append(head);

  if (!hideUncategorized && count > 0) {
    const tableWrap = h('div', { class: 'trip-table-wrap' }, [buildTable('trip', sortRecords(recs))]);
    wrap.append(tableWrap);
  }
  return wrap;
}

function renderTripView(recs: LedgerRecord[]): HTMLElement {
  for (const c of tripCharts) c.dispose();
  tripCharts = [];
  if (!tripResizeBound) {
    window.addEventListener('resize', resizeTripCharts);
    tripResizeBound = true;
  }
  const tripRecs: LedgerRecord[] = [];
  const otherRecs: LedgerRecord[] = [];
  recs.forEach((r) => {
    const hasTrip = (r.tags || []).some((t) => t.startsWith('旅行:'));
    if (hasTrip) tripRecs.push(r);
    else otherRecs.push(r);
  });

  const frag = document.createDocumentFragment();
  if (tripRecs.length) {
    const trips = sortTripsByDate(computeTrips(tripRecs));
    frag.append(renderTripLeaderboard(trips));
    frag.append(h('div', { class: 'trip-section-title trip-grid-title' }, ['行程卡片']));
    frag.append(renderTripGrid(trips, tripRecs));
  } else {
    frag.append(h('div', { class: 'empty' }, ['当前筛选下没有行程记录']));
  }
  frag.append(renderUncategorized(otherRecs));
  return frag as unknown as HTMLElement;
}

export type { View, TypeFilter };
