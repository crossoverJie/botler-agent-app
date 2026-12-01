import './style.css';
import { toPng } from 'html-to-image';
import {
  state,
  setState,
  subscribe,
  type View,
  type CategoryFilter,
  type SurfaceFilter,
  type ModeFilter,
} from './state';
import { h, mount } from './utils/dom';
import { addDays, addMonths, fmt, monthLabel } from './utils/date';
import { racePlan } from './data';
import { renderSummary } from './components/summary';
import { renderMonth } from './views/month';
import { renderWeek } from './views/week';
import { renderDay } from './views/day';
import { renderYear } from './views/year';
import { renderStrength, cleanupStrengthCharts } from './views/strength';
import { renderRaces } from './views/races';
import { renderPrep, cleanupPrep } from './views/prep';
import { initTrend, updateTrend } from './charts/trend';
import { closeDrawer, isDrawerOpen } from './components/drawer';

const VIEWS: { key: View; label: string }[] = [
  { key: 'day', label: '日' },
  { key: 'week', label: '周' },
  { key: 'month', label: '月' },
  { key: 'year', label: '年' },
  { key: 'strength', label: '力量' },
  { key: 'races', label: '赛事' },
  { key: 'prep', label: '备赛' },
];

const CATEGORIES: { key: CategoryFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'run', label: '跑步' },
  { key: 'strength', label: '力量' },
  { key: 'cardio', label: '有氧' },
];

const SURFACES: { key: SurfaceFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'road', label: '路跑' },
  { key: 'trail', label: '越野' },
];

const MODES: { key: ModeFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'training', label: '训练' },
  { key: 'race', label: '参赛' },
];

function focusedLabel(): string {
  const d = state.selectedDate;
  switch (state.view) {
    case 'day':
      return fmt(d);
    case 'week': {
      const start = addDays(d, -((d.getDay() + 6) % 7));
      const end = addDays(start, 6);
      return `${fmt(start)} ~ ${fmt(end)}`;
    }
    case 'month':
      return monthLabel(d);
    case 'year':
      return `${d.getFullYear()} 年`;
    case 'strength':
      return '力量分析';
    case 'races':
      return '参赛记录';
    case 'prep':
      return racePlan.name || '备赛计划';
  }
}

function navStep(dir: number): void {
  const d = state.selectedDate;
  switch (state.view) {
    case 'day':
      setState({ selectedDate: addDays(d, dir) });
      break;
    case 'week':
      setState({ selectedDate: addDays(d, dir * 7) });
      break;
    case 'month':
      setState({ selectedDate: addMonths(d, dir) });
      break;
    case 'year':
      setState({ selectedDate: new Date(d.getFullYear() + dir, d.getMonth(), 1) });
      break;
    case 'strength':
    case 'races':
    case 'prep':
      break;
  }
}

function renderView(): HTMLElement {
  switch (state.view) {
    case 'day':
      return renderDay();
    case 'week':
      return renderWeek();
    case 'month':
      return renderMonth();
    case 'year':
      return renderYear();
    case 'strength':
      return renderStrength();
    case 'races':
      return renderRaces();
    case 'prep':
      return renderPrep();
  }
}

let navLabel: HTMLElement;
let navEl: HTMLElement;
let categoryGroupEl: HTMLElement;
let surfaceGroupEl: HTMLElement;
let modeGroupEl: HTMLElement;
let summaryEl: HTMLElement;
let viewContainer: HTMLElement;
let trendContainer: HTMLElement;
let viewButtons: Record<View, HTMLElement> = {} as Record<View, HTMLElement>;
let categoryButtons: Record<CategoryFilter, HTMLElement> = {} as Record<CategoryFilter, HTMLElement>;
let surfaceButtons: Record<SurfaceFilter, HTMLElement> = {} as Record<SurfaceFilter, HTMLElement>;
let modeButtons: Record<ModeFilter, HTMLElement> = {} as Record<ModeFilter, HTMLElement>;

function render(): void {
  const isPrep = state.view === 'prep';
  const isStrength = state.view === 'strength';
  const isRaces = state.view === 'races';
  const isStandalone = isPrep || isStrength;

  if (!isPrep) cleanupPrep();
  if (!isStrength) cleanupStrengthCharts();

  navLabel.textContent = focusedLabel();
  navEl.style.display = isStandalone || isRaces ? 'none' : '';
  categoryGroupEl.style.display = isStandalone || isRaces ? 'none' : '';

  const showRunSubFilters = !isStandalone && (isRaces || state.category === 'run');
  surfaceGroupEl.style.display = showRunSubFilters ? '' : 'none';
  modeGroupEl.style.display = showRunSubFilters ? '' : 'none';

  summaryEl.style.display = isStandalone ? 'none' : '';
  trendContainer.style.display = isStandalone ? 'none' : '';
  viewContainer.classList.toggle('prep-host', isStandalone);

  if (!isStandalone) renderSummary();
  mount(viewContainer, renderView());
  if (!isStandalone) updateTrend();

  for (const v of VIEWS) viewButtons[v.key].classList.toggle('active', state.view === v.key);
  for (const c of CATEGORIES) categoryButtons[c.key].classList.toggle('active', state.category === c.key);
  for (const s of SURFACES) surfaceButtons[s.key].classList.toggle('active', state.surface === s.key);
  for (const m of MODES) modeButtons[m.key].classList.toggle('active', state.mode === m.key);
}

function segGroup(
  items: { key: string; label: string }[],
  onPick: (key: string) => void,
  store: Record<string, HTMLElement>,
  title: string,
): HTMLElement {
  const wrap = h('div', { class: 'seg-group', title });
  for (const it of items) {
    const btn = h('button', { class: 'seg-btn', onclick: () => onPick(it.key) }, [it.label]);
    store[it.key] = btn;
    wrap.append(btn);
  }
  return wrap;
}

function buildShell(): void {
  const app = document.getElementById('app')!;

  const viewSwitch = h('div', { class: 'view-switch' });
  for (const v of VIEWS) {
    const btn = h('button', { class: 'view-btn', onclick: () => setState({ view: v.key }) }, [v.label]);
    viewButtons[v.key] = btn;
    viewSwitch.append(btn);
  }

  categoryGroupEl = segGroup(
    CATEGORIES,
    (k) => setState({ category: k as CategoryFilter }),
    categoryButtons,
    '训练类型筛选',
  );

  surfaceGroupEl = segGroup(
    SURFACES,
    (k) => setState({ surface: k as SurfaceFilter }),
    surfaceButtons,
    '跑步场地筛选',
  );
  modeGroupEl = segGroup(
    MODES,
    (k) => setState({ mode: k as ModeFilter }),
    modeButtons,
    '跑步性质筛选',
  );

  navEl = h('div', { class: 'nav' }, [
    h('button', { class: 'nav-btn', title: '上一项', onclick: () => navStep(-1) }, ['‹']),
    (navLabel = h('span', { class: 'nav-label' }, [''])),
    h('button', { class: 'nav-btn', title: '下一项', onclick: () => navStep(1) }, ['›']),
    h('button', { class: 'nav-btn today', title: '回到今天', onclick: () => setState({ selectedDate: new Date() }) }, [
      '今天',
    ]),
  ]);

  const exportBtn = h(
    'button',
    { class: 'export-btn', title: '导出当前视图为 PNG', onclick: doExport },
    ['导出图片'],
  );

  const backLink = h('a', { class: 'back-link', href: 'https://crossoverjie.top/index/' }, ['← 返回首页']);

  const topbar = h('header', { class: 'topbar' }, [
    backLink,
    h('div', { class: 'brand' }, ['训练数据仪表盘']),
    navEl,
    viewSwitch,
    categoryGroupEl,
    surfaceGroupEl,
    modeGroupEl,
    exportBtn,
  ]);

  viewContainer = h('div', { class: 'view-container' });
  trendContainer = h('div', { class: 'trend-container' });
  summaryEl = h('div', { class: 'summary', id: 'summary' });

  const capture = h('div', { class: 'capture', id: 'capture' }, [summaryEl, viewContainer, trendContainer]);

  app.append(topbar, capture);
}

async function doExport(): Promise<void> {
  const node = document.getElementById('capture');
  if (!node) return;
  try {
    const dataUrl = await toPng(node, { backgroundColor: '#f6f8fb', pixelRatio: 2 });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `fitness-${fmt(state.selectedDate)}-${state.view}.png`;
    a.click();
  } catch (e) {
    console.error('导出失败', e);
    alert('导出失败，请查看控制台。');
  }
}

function applyUrlParams(): void {
  const params = new URLSearchParams(location.search);
  const view = params.get('view');
  if (
    view === 'day' ||
    view === 'week' ||
    view === 'month' ||
    view === 'year' ||
    view === 'strength' ||
    view === 'races' ||
    view === 'prep'
  ) {
    state.view = view;
  }
  const cat = params.get('cat');
  if (cat === 'all' || cat === 'run' || cat === 'strength' || cat === 'cardio') {
    state.category = cat;
  }
  const date = params.get('date');
  if (date) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [y, m, d] = date.split('-').map(Number);
      state.selectedDate = new Date(y, m - 1, d);
    } else if (/^\d{4}$/.test(date)) {
      state.selectedDate = new Date(Number(date), 0, 1);
    }
  }
  if (params.get('export') === '1') {
    document.body.classList.add('export-mode');
  }
}

function main(): void {
  applyUrlParams();
  buildShell();
  initTrend(trendContainer);
  subscribe(render);
  render();
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isDrawerOpen()) closeDrawer();
  });
}

main();
