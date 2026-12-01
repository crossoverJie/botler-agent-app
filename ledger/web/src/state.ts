import type { DateRange } from './types';

export type View =
  | 'summary'
  | 'calendar'
  | 'compare'
  | 'all'
  | 'day'
  | 'category'
  | 'payer'
  | 'account'
  | 'trip'
  | 'payee'
  | 'insurance'
  | 'assets';

export type TypeFilter = 'all' | 'expense' | 'income' | 'refund' | 'transfer';

export interface AppState {
  view: View;
  search: string;
  typeFilter: TypeFilter;
  /** 一键屏蔽金额(视觉脱敏,非加密)。 */
  masked: boolean;
  /** 全局时间范围过滤(YYYY-MM-DD,null=不限)。日历与时间搜索共用,单一状态。 */
  dateRange: DateRange;
}

type Listener = () => void;
const listeners: Listener[] = [];

const MASK_KEY = 'ledger.masked';
const FILTER_KEY = 'ledger.filters';

interface PersistedFilters {
  view?: View;
  search?: string;
  typeFilter?: TypeFilter;
  start?: string | null;
  end?: string | null;
}

function loadMasked(): boolean {
  try {
    return localStorage.getItem(MASK_KEY) === '1';
  } catch {
    return false;
  }
}

export const state: AppState = {
  view: 'summary',
  search: '',
  typeFilter: 'all',
  masked: loadMasked(),
  dateRange: { start: null, end: null },
};

/**
 * 启动时从 localStorage 恢复筛选状态。URL 参数(main.applyUrlParams)在其后执行,
 * 优先级更高,可覆盖 localStorage,实现"分享链接 > 本机上次状态"。
 */
export function hydrateFilters(): void {
  try {
    const raw = localStorage.getItem(FILTER_KEY);
    if (!raw) return;
    const f = JSON.parse(raw) as PersistedFilters;
    if (f.view) state.view = f.view;
    if (typeof f.search === 'string') state.search = f.search;
    if (f.typeFilter) state.typeFilter = f.typeFilter;
    if ('start' in f) state.dateRange.start = f.start ?? null;
    if ('end' in f) state.dateRange.end = f.end ?? null;
  } catch {
    /* 损坏则忽略,回退到默认 */
  }
}

/** 每次筛选状态变化后调用:写 localStorage(file:// 双击可用) + 回写 URL(部署版可分享)。 */
function persist(): void {
  try {
    const f: PersistedFilters = {
      view: state.view,
      search: state.search,
      typeFilter: state.typeFilter,
      start: state.dateRange.start,
      end: state.dateRange.end,
    };
    localStorage.setItem(FILTER_KEY, JSON.stringify(f));
  } catch {
    /* 忽略 */
  }
  syncUrl();
}

/** 把当前筛选条件同步到地址栏(shareable),file:// 等不支持的环境静默降级。 */
function syncUrl(): void {
  try {
    const params = new URLSearchParams();
    if (state.view !== 'summary') params.set('view', state.view);
    if (state.search.trim()) params.set('q', state.search);
    if (state.typeFilter !== 'all') params.set('type', state.typeFilter);
    if (state.dateRange.start) params.set('start', state.dateRange.start);
    if (state.dateRange.end) params.set('end', state.dateRange.end);
    const qs = params.toString();
    const url = qs ? `${location.pathname}?${qs}` : location.pathname;
    history.replaceState(null, '', url);
  } catch {
    /* file:// 可能抛错,忽略 */
  }
}

export function setState(patch: Partial<AppState>): void {
  Object.assign(state, patch);
  persist();
  emit();
}

/** 切换金额屏蔽并持久化到 localStorage,刷新后保持。 */
export function setMasked(v: boolean): void {
  state.masked = v;
  try {
    localStorage.setItem(MASK_KEY, v ? '1' : '0');
  } catch {
    /* localStorage 不可用时静默降级为仅本次会话 */
  }
  emit();
}

export function subscribe(fn: Listener): void {
  listeners.push(fn);
}

function emit(): void {
  for (const l of listeners) l();
}
