import './style.css';
import { records } from './data';
import { state, setState, setMasked, subscribe, hydrateFilters, type View, type TypeFilter } from './state';
import { h } from './utils/dom';
import { filteredRecords } from './utils/filter';
import { renderSummary } from './components/summary';
import { renderDetail } from './components/detail';
import { renderInsurance } from './components/insurance';
import { renderAssets } from './components/assets';
import { renderEmpty } from './components/empty';
import { initRangeFilter, syncRangeFilter } from './components/dateRange';
import { closeDayPopover, renderCalendar, setCalendarSelectedDay, setCalendarSubView } from './views/calendar';
import {
  disposeCompareCharts,
  renderCompare,
  resizeCompareCharts,
  setCompareAlign,
  setCompareExcludeOccasional,
  setComparePreset,
  setCompareSubMode,
} from './views/compare';
import { computeSummaryMom, type CompareSubMode, type PeriodPreset } from './utils/compare';
import { initCharts, resizeCharts, resetCharts } from './charts';
import { computeAggregates } from './utils/aggregate';
import { closeDrawer, isDrawerOpen, refreshDrawer } from './components/drawer';
import { openShare, closeShare, isShareOpen } from './components/share';
import { icon } from './icons';

const TABS: { key: View; label: string }[] = [
  { key: 'summary', label: '汇总' },
  { key: 'calendar', label: '日历' },
  { key: 'compare', label: '对比' },
  { key: 'all', label: '全部流水' },
  { key: 'day', label: '按天' },
  { key: 'category', label: '按分类' },
  { key: 'payer', label: '按付款人' },
  { key: 'account', label: '按账户' },
  { key: 'trip', label: '按行程' },
  { key: 'payee', label: '按交易对象' },
  { key: 'insurance', label: '保险' },
  { key: 'assets', label: '资产' },
];

const TYPE_BTNS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'expense', label: '支出' },
  { key: 'income', label: '收入' },
  { key: 'refund', label: '退款' },
  { key: 'transfer', label: '转账' },
];

let summaryPanel: HTMLElement;
let kpiHost: HTMLElement;
let chartsHost: HTMLElement;
let calendarPanel: HTMLElement;
let calendarHost: HTMLElement;
let comparePanel: HTMLElement;
let compareHost: HTMLElement;
let detailPanel: HTMLElement;
let detailHost: HTMLElement;
let insurancePanel: HTMLElement;
let insuranceHost: HTMLElement;
let assetsPanel: HTMLElement;
let assetsHost: HTMLElement;
const tabButtons: Partial<Record<View, HTMLElement>> = {};
const typeButtons: Partial<Record<TypeFilter, HTMLElement>> = {};
let searchInput: HTMLInputElement;

function render(): void {
  const isSummary = state.view === 'summary';
  const isCalendar = state.view === 'calendar';
  const isCompare = state.view === 'compare';
  const isInsurance = state.view === 'insurance';
  const isAssets = state.view === 'assets';
  if (!isCalendar) closeDayPopover();
  if (!isCompare) disposeCompareCharts();
  summaryPanel.hidden = !isSummary;
  calendarPanel.hidden = !isCalendar;
  comparePanel.hidden = !isCompare;
  detailPanel.hidden = isSummary || isCalendar || isCompare || isInsurance || isAssets;
  insurancePanel.hidden = !isInsurance;
  assetsPanel.hidden = !isAssets;
  for (const t of TABS) tabButtons[t.key]?.classList.toggle('active', state.view === t.key);
  for (const b of TYPE_BTNS) typeButtons[b.key]?.classList.toggle('active', state.typeFilter === b.key);
  // 刷新后从 URL/localStorage 恢复搜索词时,把输入框同步回 state(值相等则不改 DOM,不打断输入光标)
  if (searchInput && searchInput.value !== state.search) searchInput.value = state.search;
  syncRangeFilter();

  if (isSummary) {
    // 时间范围/类型/搜索变化时重建：先重置控制器再重建图表（复用 resetCharts 钩子）
    const agg = computeAggregates(filteredRecords());
    const mom = computeSummaryMom(filteredRecords({ ignoreDateRange: true }), state.dateRange);
    renderSummary(kpiHost, agg, mom);
    resetCharts();
    initCharts(chartsHost, agg);
    resizeCharts();
  } else if (isCalendar) {
    renderCalendar(calendarHost);
  } else if (isCompare) {
    renderCompare(compareHost);
    resizeCompareCharts();
  } else if (isInsurance) {
    renderInsurance(insuranceHost);
  } else if (isAssets) {
    renderAssets(assetsHost);
  } else {
    renderDetail(detailHost);
  }
}

function buildShell(): void {
  const app = document.getElementById('app')!;

  const back = h('a', { class: 'back-link', href: 'https://crossoverjie.top/index/' }, ['← 返回首页']);
  const brand = h('div', { class: 'brand' }, ['记账仪表盘']);

  const search = h('input', {
    id: 'search',
    class: 'search',
    type: 'search',
    placeholder: '搜索账单号/备注/交易对象/分类/标签…',
  }) as HTMLInputElement;
  searchInput = search;
  search.addEventListener('input', () => {
    const q = search.value;
    if (q.trim() && state.view === 'summary') {
      setState({ search: q, view: 'all' });
    } else {
      setState({ search: q });
    }
  });

  const typeFilter = h('div', { class: 'type-filter' });
  for (const b of TYPE_BTNS) {
    const btn = h('button', {
      class: 'type-btn' + (b.key === 'all' ? ' active' : ''),
      dataset: { type: b.key },
      onclick: () => setState(state.view === 'summary' ? { typeFilter: b.key, view: 'all' } : { typeFilter: b.key }),
    }, [b.label]);
    typeButtons[b.key] = btn;
    typeFilter.append(btn);
  }

  // 时间范围选择器（预设 + 自定义起止，与日历共用 state.dateRange）
  const rangeHost = h('div', { class: 'range-host' });
  initRangeFilter(rangeHost);

  // 一键屏蔽金额按钮(视觉脱敏,持久化到 localStorage)
  const maskBtn = h('button', {
    class: 'mask-btn' + (state.masked ? ' active' : ''),
    title: state.masked ? '显示金额' : '屏蔽金额',
    dataset: { mask: '1' },
    onclick: () => toggleMask(maskBtn),
  }, [h('span', { class: 'mask-ico', html: icon(state.masked ? 'eyeOff' : 'eye') }), h('span', { class: 'mask-label' }, [state.masked ? '金额已隐藏' : '屏蔽金额'])]);

  // 分享快照按钮(把当前筛选结果导出为可截图/复制/打印的干净卡片)
  const shareBtn = h('button', {
    class: 'mask-btn share-trigger',
    title: '分享当前筛选结果',
    onclick: () => openShare(),
  }, [h('span', { class: 'mask-ico', html: icon('share') }), h('span', { class: 'mask-label' }, ['分享'])]);

  const toolbar = h('div', { class: 'toolbar' }, [search, typeFilter, rangeHost, shareBtn, maskBtn]);

  const tabs = h('div', { class: 'tabs' });
  for (const t of TABS) {
    const btn = h('button', {
      class: 'tab' + (t.key === 'summary' ? ' active' : ''),
      dataset: { view: t.key },
      onclick: () => setState({ view: t.key }),
    }, [t.label]);
    tabButtons[t.key] = btn;
    tabs.append(btn);
  }

  kpiHost = h('div', { class: 'kpi-host' });
  chartsHost = h('div', { class: 'charts-host' });
  summaryPanel = h('div', { class: 'panel', id: 'panel-summary' }, [kpiHost, chartsHost]);
  calendarHost = h('div', { id: 'calendar' });
  calendarPanel = h('div', { class: 'panel', id: 'panel-calendar', hidden: true }, [calendarHost]);
  compareHost = h('div', { id: 'compare' });
  comparePanel = h('div', { class: 'panel', id: 'panel-compare', hidden: true }, [compareHost]);
  detailHost = h('div', { id: 'detail' });
  detailPanel = h('div', { class: 'panel', id: 'panel-detail', hidden: true }, [detailHost]);
  insuranceHost = h('div', { id: 'insurance' });
  insurancePanel = h('div', { class: 'panel', id: 'panel-insurance', hidden: true }, [insuranceHost]);
  assetsHost = h('div', { id: 'assets' });
  assetsPanel = h('div', { class: 'panel', id: 'panel-assets', hidden: true }, [assetsHost]);

  const header = h('header', {}, [back, brand, h('span', { class: 'src-note' }, ['single source of truth: data/days/'])]);
  app.append(header, toolbar, tabs, summaryPanel, calendarPanel, comparePanel, detailPanel, insurancePanel, assetsPanel);
}

function toggleMask(btn: HTMLElement): void {
  const next = !state.masked;
  setMasked(next); // emit → render() 重建汇总/明细/日历
  btn.classList.toggle('active', next);
  btn.title = next ? '显示金额' : '屏蔽金额';
  (btn.querySelector('.mask-ico') as HTMLElement).innerHTML = icon(next ? 'eyeOff' : 'eye');
  (btn.querySelector('.mask-label') as HTMLElement).textContent = next ? '金额已隐藏' : '屏蔽金额';
  refreshDrawer();
}

/** 极简深链支持：?view=calendar&cal=week&q=午餐&type=expense&start=YYYY-MM-DD&end=YYYY-MM-DD（对齐 cook，便于分享/导出）。 */
function applyUrlParams(): void {
  const params = new URLSearchParams(location.search);
  const view = params.get('view') as View | null;
  if (view && TABS.some((t) => t.key === view)) state.view = view;
  const cal = params.get('cal');
  if (cal === 'month' || cal === 'week' || cal === 'year') setCalendarSubView(cal);
  const cmpMode = params.get('cmp') as CompareSubMode | null;
  if (cmpMode === 'period' || cmpMode === 'trip' || cmpMode === 'yoy' || cmpMode === 'weekday') {
    setCompareSubMode(cmpMode);
  }
  const cmpPreset = params.get('preset') as PeriodPreset | null;
  if (
    cmpPreset === 'thisMonth_vs_lastMonth' ||
    cmpPreset === 'thisWeek_vs_lastWeek' ||
    cmpPreset === 'thisMonth_vs_lastYearMonth' ||
    cmpPreset === 'thisYear_vs_lastYear' ||
    cmpPreset === 'thisMonth_vs_avg6m' ||
    cmpPreset === 'custom'
  ) {
    setComparePreset(cmpPreset);
  }
  if (params.get('daily') === '1') setCompareExcludeOccasional(true);
  if (params.get('align') === '0') setCompareAlign(false);
  const ok = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const day = params.get('day');
  if (ok(day)) setCalendarSelectedDay(day);
  const start = params.get('start');
  const end = params.get('end');
  if (ok(start)) state.dateRange.start = start;
  if (ok(end)) state.dateRange.end = end;
  const q = params.get('q');
  if (typeof q === 'string') state.search = q;
  const t = params.get('type');
  if (t === 'expense' || t === 'income' || t === 'refund' || t === 'transfer') state.typeFilter = t;
}

function main(): void {
  hydrateFilters(); // 先恢复本机上次状态(localStorage)
  applyUrlParams(); // URL 参数优先覆盖,实现分享链接 > 本机状态
  const app = document.getElementById('app')!;
  if (records.length === 0) {
    app.append(
      h('header', {}, [h('div', { class: 'brand' }, ['记账仪表盘'])]),
      h('main', { class: 'main' }, [h('div', {})]),
    );
    renderEmpty(app.querySelector('.main') as HTMLElement);
    return;
  }
  buildShell();
  subscribe(render);
  render();
  window.addEventListener('resize', () => {
    resizeCharts();
    resizeCompareCharts();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isShareOpen()) closeShare();
      else if (isDrawerOpen()) closeDrawer();
    }
  });
}

main();
