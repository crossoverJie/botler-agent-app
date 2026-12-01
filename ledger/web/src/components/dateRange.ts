import { state, setState } from '../state';
import { h } from '../utils/dom';
import { addDays, lastNDaysBounds, monthBounds, startOfWeek, weekBounds, yearBounds } from '../utils/date';
import type { DateRange } from '../types';

interface Preset {
  key: string;
  label: string;
  resolve: () => DateRange;
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const PRESETS: Preset[] = [
  { key: 'all', label: '全部时间', resolve: () => ({ start: null, end: null }) },
  { key: 'last7', label: '最近一周', resolve: () => lastNDaysBounds(7) },
  { key: 'last30', label: '最近30天', resolve: () => lastNDaysBounds(30) },
  { key: 'last365', label: '最近一年', resolve: () => lastNDaysBounds(365) },
  { key: 'thisWeek', label: '本周', resolve: () => weekBounds(new Date()) },
  {
    key: 'lastWeek',
    label: '上周',
    resolve: () => {
      const monday = startOfWeek(new Date());
      return weekBounds(addDays(monday, -7));
    },
  },
  { key: 'thisMonth', label: '本月', resolve: () => monthBounds(monthKey(new Date())) },
  {
    key: 'lastMonth',
    label: '上月',
    resolve: () => {
      const d = new Date();
      return monthBounds(monthKey(new Date(d.getFullYear(), d.getMonth() - 1, 1)));
    },
  },
  { key: 'thisYear', label: '今年', resolve: () => yearBounds(new Date().getFullYear()) },
  { key: 'lastYear', label: '去年', resolve: () => yearBounds(new Date().getFullYear() - 1) },
];

let selectEl: HTMLSelectElement;
let startEl: HTMLInputElement;
let endEl: HTMLInputElement;
let clearEl: HTMLButtonElement;

function matchPreset(r: DateRange): string {
  for (const p of PRESETS) {
    const rr = p.resolve();
    if ((rr.start ?? null) === r.start && (rr.end ?? null) === r.end) return p.key;
  }
  return 'custom';
}

/**
 * 工具栏时间范围选择器：预设下拉 + 自定义起止日期。
 * 与日历共用 state.dateRange —— 日历点击也是写同一个字段。
 */
export function initRangeFilter(container: HTMLElement): void {
  selectEl = h('select', { class: 'range-select', title: '时间范围' }, [
    ...PRESETS.map((p) => h('option', { value: p.key }, [p.label])),
    h('option', { value: 'custom' }, ['自定义']),
  ]);
  startEl = h('input', { type: 'date', class: 'range-date', title: '起始日期' });
  endEl = h('input', { type: 'date', class: 'range-date', title: '结束日期' });
  clearEl = h('button', { class: 'range-clear', title: '清除日期筛选', type: 'button' }, ['清除']);

  selectEl.addEventListener('change', () => {
    const p = PRESETS.find((x) => x.key === selectEl.value);
    if (p) setState({ dateRange: p.resolve() });
  });
  startEl.addEventListener('change', () => {
    setState({ dateRange: { start: startEl.value || null, end: state.dateRange.end } });
  });
  endEl.addEventListener('change', () => {
    setState({ dateRange: { start: state.dateRange.start, end: endEl.value || null } });
  });
  clearEl.addEventListener('click', () => setState({ dateRange: { start: null, end: null } }));

  container.append(
    h('div', { class: 'range-filter' }, [
      selectEl,
      startEl,
      h('span', { class: 'range-sep' }, ['~']),
      endEl,
      clearEl,
    ]),
  );
}

/** 每次全局渲染时把控件同步到 state.dateRange（日历点击/预设都会改它）。 */
export function syncRangeFilter(): void {
  if (!selectEl) return;
  startEl.value = state.dateRange.start ?? '';
  endEl.value = state.dateRange.end ?? '';
  selectEl.value = matchPreset(state.dateRange);
  clearEl.style.display = state.dateRange.start || state.dateRange.end ? '' : 'none';
}
