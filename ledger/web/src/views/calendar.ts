import { state } from '../state';
import { filteredRecords } from '../utils/filter';
import { cellColor, cellStyle, groupByDate, maxFlow, type DayAgg } from '../utils/calendar';
import {
  addDays,
  addMonths,
  fmt,
  getMonthMatrix,
  getWeekDates,
  isSameMonth,
  monthBounds,
  monthLabel,
  parseDate,
  startOfWeek,
  todayStr,
  weekdayHeaders,
} from '../utils/date';
import { clear, h } from '../utils/dom';
import { money } from '../utils/format';
import { computeSummary } from '../utils/aggregate';
import { openDrawer } from '../components/drawer';
import type { LedgerRecord } from '../types';

type CalSubView = 'month' | 'week' | 'year';

/** 日历自身导航焦点（与全局 dateRange 解耦：dateRange 是"过滤"，这里只管"看哪个月/周/年"）。 */
let subView: CalSubView = 'month';
let focus: Date = new Date();
/** 当前选中的单日（YYYY-MM-DD），用于高亮与浮层锚点，不写入全局 dateRange。 */
let selectedDay: string | null = null;
let hostEl: HTMLElement | null = null;

/** 当日明细浮层（挂在 body 上，避免被日历网格裁剪）。 */
let popoverEl: HTMLElement | null = null;
let popoverAnchor: HTMLElement | null = null;
/** 深链 ?day= 首次渲染后自动打开浮层。 */
let pendingPopover = false;

function focusedLabel(): string {
  switch (subView) {
    case 'month':
      return monthLabel(focus);
    case 'week': {
      const start = startOfWeek(focus);
      const end = addDays(start, 6);
      return `${start.getMonth() + 1}月${start.getDate()}日 ~ ${end.getMonth() + 1}月${end.getDate()}日`;
    }
    case 'year':
      return `${focus.getFullYear()}年`;
  }
}

function navStep(dir: number): void {
  if (subView === 'month') focus = addMonths(focus, dir);
  else if (subView === 'week') focus = addDays(focus, dir * 7);
  else focus = new Date(focus.getFullYear() + dir, 0, 1);
  rerender();
}

function setSubView(v: CalSubView): void {
  subView = v;
  rerender();
}

/** 点击某天：就地打开浮层查看当日明细，不滚动、不重建日历。 */
function onDayClick(ds: string, anchor: HTMLElement): void {
  if (selectedDay === ds && popoverEl) {
    closeDayPopover();
    return;
  }
  openDayPopover(ds, anchor);
}

/** 只同步高亮 class，避免为了选中一天重建整张日历。 */
function applyHighlight(): void {
  if (!hostEl) return;
  for (const el of hostEl.querySelectorAll<HTMLElement>('[data-date]')) {
    el.classList.toggle('in-range', isHighlighted(el.dataset.date!));
  }
}

const TYPE_TEXT: Record<string, string> = {
  expense: '支出',
  income: '收入',
  refund: '退款',
  transfer: '转账',
  asset: '资产购入',
};

function signedAmount(r: LedgerRecord): string {
  if (r.type === 'income' || r.type === 'refund') return '+' + money(r.amount_cents);
  if (r.type === 'transfer') return '⇄ ' + money(r.amount_cents);
  if (r.type === 'asset') return '→ ' + money(r.amount_cents);
  return '−' + money(r.amount_cents);
}

function recordRow(r: LedgerRecord): HTMLElement {
  const cat = (r.category || []).join(' / ') || TYPE_TEXT[r.type] || r.type;
  const sub = [r.note || r.payee, r.account, r.payer && r.payer !== '我' ? r.payer : '']
    .filter(Boolean)
    .join(' · ');
  return h(
    'button',
    {
      class: 'day-pop-row',
      title: '查看完整明细',
      onclick: () => {
        closeDayPopover();
        openDrawer(r);
      },
    },
    [
      h('span', { class: 'day-pop-row-main' }, [
        h('span', { class: 'day-pop-cat' }, [cat]),
        sub ? h('span', { class: 'day-pop-row-sub' }, [sub]) : document.createTextNode(''),
      ]),
      h('span', { class: `day-pop-amt ${r.type}` }, [signedAmount(r)]),
    ],
  );
}

function statBlock(label: string, value: string, cls: string): HTMLElement {
  return h('div', { class: 'day-pop-stat' }, [
    h('div', { class: 'day-pop-stat-label' }, [label]),
    h('div', { class: `day-pop-stat-value ${cls}` }, [value]),
  ]);
}

function buildDayPopover(ds: string): HTMLElement {
  const recs = filteredRecords({ ignoreDateRange: true }).filter((r) => r.date === ds);
  const sum = (type: LedgerRecord['type']): number =>
    recs.filter((r) => r.type === type).reduce((s, r) => s + r.amount_cents, 0);
  const expense = sum('expense');
  const income = sum('income');
  const refund = sum('refund');
  const wd = weekdayHeaders()[(parseDate(ds).getDay() + 6) % 7];

  const list = h('div', { class: 'day-pop-list' });
  if (recs.length) recs.forEach((r) => list.append(recordRow(r)));
  else list.append(h('div', { class: 'day-pop-empty' }, ['当日无记录']));

  return h('div', { class: 'day-pop', role: 'dialog', 'aria-label': `${ds} 当日明细` }, [
    h('div', { class: 'day-pop-head' }, [
      h('div', {}, [
        h('div', { class: 'day-pop-title' }, [`${ds} 周${wd}`]),
        h('div', { class: 'day-pop-sub' }, [`${recs.length} 笔记录`]),
      ]),
      h('button', { class: 'day-pop-close', title: '关闭', onclick: () => closeDayPopover() }, ['×']),
    ]),
    h('div', { class: 'day-pop-stats' }, [
      statBlock('支出', money(expense), 'expense'),
      statBlock('收入', '+' + money(income), 'income'),
      statBlock('退款', '+' + money(refund), 'refund'),
    ]),
    list,
    h('div', { class: 'day-pop-foot' }, ['点击条目查看完整明细']),
  ]);
}

function positionPopover(el: HTMLElement, anchor: HTMLElement): void {
  if (window.innerWidth <= 720) {
    el.classList.add('sheet');
    el.style.left = '';
    el.style.top = '';
    return;
  }
  el.classList.remove('sheet');
  const margin = 10;
  const rect = anchor.getBoundingClientRect();
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = rect.right + margin;
  if (left + width > vw - margin) left = rect.left - width - margin;
  if (left < margin) left = Math.max(margin, Math.min(rect.left, vw - width - margin));
  let top = Math.min(rect.top, vh - height - margin);
  if (top < margin) top = margin;
  el.style.left = `${left + window.scrollX}px`;
  el.style.top = `${top + window.scrollY}px`;
}

function onDocPointerDown(e: Event): void {
  const t = e.target as HTMLElement | null;
  if (!t || popoverEl?.contains(t)) return;
  // 格子点击交给 click 处理（支持同日切换），其他区域点击关闭。
  if (t.closest('.cell[data-date], .week-col[data-date]')) return;
  closeDayPopover();
}

function onDocKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape') closeDayPopover();
}

function onWindowResize(): void {
  if (popoverEl && popoverAnchor) positionPopover(popoverEl, popoverAnchor);
}

function openDayPopover(ds: string, anchor: HTMLElement): void {
  closeDayPopover(false);
  selectedDay = ds;
  applyHighlight();
  popoverAnchor = anchor;
  popoverEl = buildDayPopover(ds);
  popoverEl.style.visibility = 'hidden';
  document.body.append(popoverEl);
  positionPopover(popoverEl, anchor);
  popoverEl.style.visibility = '';
  document.addEventListener('pointerdown', onDocPointerDown, true);
  document.addEventListener('keydown', onDocKeyDown, true);
  window.addEventListener('resize', onWindowResize);
}

export function closeDayPopover(clearSelection = true): void {
  if (popoverEl) {
    popoverEl.remove();
    popoverEl = null;
  }
  popoverAnchor = null;
  document.removeEventListener('pointerdown', onDocPointerDown, true);
  document.removeEventListener('keydown', onDocKeyDown, true);
  window.removeEventListener('resize', onWindowResize);
  if (clearSelection && selectedDay) {
    selectedDay = null;
    applyHighlight();
  }
}

function cellTitle(a: DayAgg | undefined, ds: string): string {
  if (!a) return ds;
  const parts = [`${ds}`, `支出 ${money(a.expense)}`, `收入 ${money(a.income)}`];
  if (a.count) parts.push(`${a.count}笔`);
  if (a.topCat.length) parts.push(a.topCat.map((t) => `${t.name} ${money(t.amount)}`).join(' · '));
  return parts.join(' · ');
}

function buildHeader(): HTMLElement {
  const nav = h('div', { class: 'cal-nav' }, [
    h('button', { class: 'cal-btn', title: '上一项', onclick: () => navStep(-1) }, ['‹']),
    h('span', { class: 'cal-label' }, [focusedLabel()]),
    h('button', { class: 'cal-btn', title: '下一项', onclick: () => navStep(1) }, ['›']),
    h(
      'button',
      {
        class: 'cal-btn today',
        title: '回到今天',
        onclick: () => {
          focus = new Date();
          selectedDay = todayStr();
          rerender();
        },
      },
      ['今天'],
    ),
  ]);
  const sw = h('div', { class: 'cal-switch' }, [
    h('button', { class: 'cal-btn' + (subView === 'month' ? ' active' : ''), onclick: () => setSubView('month') }, ['月']),
    h('button', { class: 'cal-btn' + (subView === 'week' ? ' active' : ''), onclick: () => setSubView('week') }, ['周']),
    h('button', { class: 'cal-btn' + (subView === 'year' ? ' active' : ''), onclick: () => setSubView('year') }, ['年']),
  ]);
  return h('div', { class: 'cal-head' }, [nav, sw]);
}

function isHighlighted(ds: string): boolean {
  if (selectedDay) return ds === selectedDay;
  const { start, end } = state.dateRange;
  if (!start && !end) return false;
  return (!start || ds >= start) && (!end || ds <= end);
}

/** 单元格金额文案：净流出 → 净支出；有收入 → 收；退款日 → 退；相抵 → 收支相抵。 */
function dayAmountLabel(a: DayAgg): string {
  const flow = a.net - a.income;
  if (flow > 0) return money(a.net);
  if (a.income > 0) return '收 ' + money(a.income);
  if (a.net < 0) return '退 ' + money(-a.net);
  return '收支相抵';
}

/** 颜色按当前视图归一：只取本月 / 本周 / 本年的有记录日，避免全库极值把色阶压扁。 */
function buildLegend(): HTMLElement {
  const item = (sw: string, label: string): HTMLElement =>
    h('span', { class: 'cal-legend-item' }, [
      h('i', { class: `sw ${sw}` }),
      h('span', {}, [label]),
    ]);
  return h('div', { class: 'cal-legend' }, [
    item('expense', '支出（越深金额越大）'),
    item('income', '收入 / 净结余'),
    item('none', '无记录'),
  ]);
}

function buildMonthGrid(): HTMLElement {
  const days = groupByDate(filteredRecords({ ignoreDateRange: true }));
  const year = focus.getFullYear();
  const month = focus.getMonth();
  const matrix = getMonthMatrix(year, month);
  const today = todayStr();
  const visible = matrix
    .flat()
    .filter((d) => isSameMonth(d, year, month))
    .map((d) => days.get(fmt(d)))
    .filter((a): a is DayAgg => !!a);
  const { out: maxOut, inc: maxInc } = maxFlow(visible);

  const grid = h('div', { class: 'cal-grid month-grid' });
  for (const w of weekdayHeaders()) grid.append(h('div', { class: 'wd' }, [w]));
  for (const week of matrix) {
    for (const d of week) {
      const ds = fmt(d);
      const a = days.get(ds);
      const inMonth = isSameMonth(d, year, month);
      const cls =
        `cell${inMonth ? '' : ' muted'}${a ? ' has-data' : ''}${ds === today ? ' today' : ''}${isHighlighted(ds) ? ' in-range' : ''}`;
      const cell = h('div', {
        class: cls,
        title: cellTitle(a, ds),
        dataset: { date: ds },
        onclick: () => onDayClick(ds, cell),
      }, [
        h('div', { class: 'date-num' }, [String(d.getDate())]),
      ]);
      if (a) {
        const flow = a.net - a.income;
        const { bg, text } = cellStyle(a.net, a.income, maxOut, maxInc);
        const cls = flow > 0 ? 'amt' : flow < 0 || a.income > 0 ? 'amt inc' : 'amt empty';
        cell.style.background = bg;
        cell.append(h('div', { class: cls, style: `color:${text}` }, [dayAmountLabel(a)]));
        if (a.count > 0) cell.append(h('div', { class: 'meta', style: `color:${text};opacity:0.8` }, [`${a.count}笔`]));
      } else {
        cell.append(h('div', { class: 'amt empty' }, ['—']));
      }
      grid.append(cell);
    }
  }
  return grid;
}

function buildWeekGrid(): HTMLElement {
  const days = groupByDate(filteredRecords({ ignoreDateRange: true }));
  const today = todayStr();
  const weekDays = getWeekDates(focus);
  const { out: maxOut, inc: maxInc } = maxFlow(
    weekDays.map((d) => days.get(fmt(d))).filter((a): a is DayAgg => !!a),
  );

  const grid = h('div', { class: 'cal-grid week-grid' });
  for (const d of weekDays) {
    const ds = fmt(d);
    const a = days.get(ds);
    const col = h('div', {
      class: `week-col${a ? ' has-data' : ''}${ds === today ? ' today' : ''}${isHighlighted(ds) ? ' in-range' : ''}`,
      title: cellTitle(a, ds),
      dataset: { date: ds },
      onclick: () => onDayClick(ds, col),
    }, [
      h('div', { class: 'week-date' }, [
        h('span', { class: 'wd' }, [weekdayHeaders()[(d.getDay() + 6) % 7]]),
        h('span', { class: 'dnum' }, [String(d.getDate())]),
      ]),
    ]);
    if (a) {
      const { bg, text } = cellStyle(a.net, a.income, maxOut, maxInc);
      col.style.background = bg;
      col.append(h('div', { class: 'week-amt', style: `color:${text}` }, [dayAmountLabel(a)]));
      col.append(h('div', { class: 'week-meta', style: `color:${text};opacity:0.8` }, [`${a.count}笔`]));
    } else {
      col.append(h('div', { class: 'week-amt empty' }, ['—']));
    }
    grid.append(col);
  }
  return grid;
}

interface MonthAgg {
  month: number;
  expense: number;
  income: number;
  refund: number;
  net: number;
  count: number;
  days: number;
}

/** 年视图改为 12 张月度汇总卡片：金额清晰可读，点击卡片进入该月月视图。 */
function buildYearGrid(): HTMLElement {
  const year = focus.getFullYear();
  const recs = filteredRecords({ ignoreDateRange: true });

  const months: MonthAgg[] = [];
  for (let m = 0; m < 12; m++) {
    const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
    const { start, end } = monthBounds(ym);
    const monthRecs = recs.filter((r) => r.date >= start && r.date <= end);
    const days = groupByDate(monthRecs);
    let expense = 0;
    let income = 0;
    let refund = 0;
    let count = 0;
    for (const a of days.values()) {
      expense += a.expense;
      income += a.income;
      refund += a.refund;
      count += a.count;
    }
    months.push({ month: m, expense, income, refund, net: expense - refund, count, days: days.size });
  }
  const { out: maxOut, inc: maxInc } = maxFlow(months);

  const grid = h('div', { class: 'cal-grid year-grid' });
  for (const m of months) {
    const hasData = m.count > 0;
    const accent = hasData ? cellColor(m.net, m.income, maxOut, maxInc) : '#e2e8f0';
    const card = h(
      'div',
      {
        class: 'year-card' + (hasData ? ' has-data' : ''),
        onclick: () => {
          subView = 'month';
          focus = new Date(year, m.month, 1);
          rerender();
        },
      },
      [
        h('div', { class: 'year-card-head' }, [
          h('span', { class: 'year-card-title' }, [`${m.month + 1}月`]),
          hasData
            ? h('span', { class: 'year-card-sub' }, [`${m.days}天有记录 · ${m.count}笔`])
            : h('span', { class: 'year-card-sub' }, ['无记录']),
        ]),
        h('div', { class: 'year-card-body' }, [
          yearCardKpi('净支出', money(m.net)),
          yearCardKpi('收入', money(m.income)),
          yearCardKpi('退款', money(m.refund)),
        ]),
      ],
    );
    card.style.setProperty('--year-accent', accent);
    grid.append(card);
  }
  return grid;
}

function yearCardKpi(label: string, value: string): HTMLElement {
  return h('div', { class: 'year-kpi' }, [
    h('div', { class: 'year-kpi-value' }, [value]),
    h('div', { class: 'year-kpi-label' }, [label]),
  ]);
}

/** 底部面板只负责时间范围汇总；单日明细改为点击后就地弹浮层。 */
function buildPanel(): HTMLElement {
  const wrap = h('div', { class: 'cal-panel' });
  if (state.dateRange.start && state.dateRange.end) {
    const s = computeSummary(filteredRecords());
    wrap.append(h('div', { class: 'cal-panel-head' }, [h('span', { class: 'cal-panel-title' }, [`${state.dateRange.start} ~ ${state.dateRange.end} 汇总`])]));
    wrap.append(
      h('div', { class: 'cards' }, [
        panelCard('净支出', money(s.netExpense)),
        panelCard('收入', money(s.totalIncome)),
        panelCard('退款', money(s.totalRefund)),
        panelCard('结余', money(s.balance)),
      ]),
    );
    wrap.append(h('div', { class: 'cal-panel-hint' }, ['点击日历中的某天查看当日明细']));
  } else {
    wrap.append(h('div', { class: 'empty' }, ['点击日历中的日期查看当日明细 · 工具栏可选择时间范围']));
  }
  return wrap;
}

function panelCard(label: string, value: string): HTMLElement {
  return h('div', { class: 'card kpi' }, [
    h('div', { class: 'card-label' }, [label]),
    h('div', { class: 'card-value' }, [value]),
  ]);
}

function rerender(): void {
  if (!hostEl) return;
  closeDayPopover(false);
  clear(hostEl);
  hostEl.append(buildHeader(), buildLegend(), buildGrid(), buildPanel());
}

function buildGrid(): HTMLElement {
  if (subView === 'month') return buildMonthGrid();
  if (subView === 'week') return buildWeekGrid();
  return buildYearGrid();
}

export function setCalendarSubView(v: CalSubView): void {
  subView = v;
}

export function setCalendarSelectedDay(ds: string | null): void {
  selectedDay = ds;
  pendingPopover = !!ds;
  if (ds) focus = parseDate(ds);
}

export function renderCalendar(host: HTMLElement): void {
  hostEl = host;
  rerender();
  if (pendingPopover && selectedDay) {
    pendingPopover = false;
    const anchor = hostEl.querySelector<HTMLElement>(`[data-date="${selectedDay}"]`);
    if (anchor) openDayPopover(selectedDay, anchor);
  }
}
