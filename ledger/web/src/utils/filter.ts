import { records } from '../data';
import { state } from '../state';
import type { LedgerRecord } from '../types';

interface FilterOpts {
  /** 日历 grid 需要排除时间范围过滤，避免点击某天后面板把整月其他日子过滤掉。 */
  ignoreDateRange?: boolean;
}

/**
 * 全局过滤后的记录：类型 + 搜索词 + 时间范围 三个维度合一，
 * 汇总(KPI/图表)、明细表、日历聚合共用这一个入口。
 */
export function filteredRecords(opts?: FilterOpts): LedgerRecord[] {
  let recs = records;
  if (state.typeFilter !== 'all') recs = recs.filter((r) => r.type === state.typeFilter);

  const q = state.search.trim().toLowerCase();
  if (q) {
    recs = recs.filter((r) => {
      const hay = [r.id, r.note, r.payee, (r.category || []).join(' '), (r.tags || []).join(' ')]
        .map((x) => (x || '').toLowerCase())
        .join(' ');
      return hay.indexOf(q) >= 0;
    });
  }

  if (!opts?.ignoreDateRange) {
    const { start, end } = state.dateRange;
    if (start) recs = recs.filter((r) => r.date >= start);
    if (end) recs = recs.filter((r) => r.date <= end);
  }

  return recs;
}
