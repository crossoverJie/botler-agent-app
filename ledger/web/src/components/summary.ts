import { h, mount } from '../utils/dom';
import type { Aggregates } from '../types';
import type { IconName } from '../icons';
import { money, pct, signedMoney } from '../utils/format';
import { icon } from '../icons';
import type { DeltaMetric, SummaryMomComparison } from '../utils/compare';

function formatMomBadge(
  m: DeltaMetric,
  prevLabel: string,
  opts: { lowerIsBetter: boolean; alignNote?: string | null },
): HTMLElement {
  if (m.delta === 0) {
    return h('div', { class: 'kpi-mom delta-flat' }, [`较${prevLabel} 持平`]);
  }
  const up = m.delta > 0;
  const good = opts.lowerIsBetter ? !up : up;
  const cls = good ? 'delta-good' : 'delta-bad';
  const arrow = up ? '↑' : '↓';
  const pctStr = m.pct != null ? `${up ? '+' : ''}${m.pct.toFixed(1)}%` : `${up ? '+' : ''}${signedMoney(m.delta)}`;
  const amtStr = m.pct != null ? ` (${up ? '+' : ''}${signedMoney(m.delta)})` : '';
  const suffix = opts.alignNote ? ` · ${opts.alignNote}` : '';
  return h('div', { class: `kpi-mom ${cls}` }, [`较${prevLabel} ${arrow} ${pctStr}${amtStr}${suffix}`]);
}

function kpi(
  label: string,
  value: string,
  sub?: string,
  iconName?: IconName,
  accent?: string,
  mom?: HTMLElement | null,
): HTMLElement {
  const children: (Node | string)[] = [];
  if (iconName) children.push(h('span', { class: 'kpi-ico', html: icon(iconName) }));
  children.push(h('div', { class: 'card-label' }, [label]));
  children.push(
    h('div', { class: 'card-value', style: accent ? `color:${accent}` : '' }, [value]),
  );
  if (mom) children.push(mom);
  if (sub) children.push(h('div', { class: 'card-sub' }, [sub]));
  return h('div', { class: 'card kpi' }, children);
}

export function renderSummary(host: HTMLElement, agg: Aggregates, mom?: SummaryMomComparison | null): void {
  const s = agg.summary;
  const grossExp = s.netExpense + s.totalRefund;
  const cards: HTMLElement[] = [
    kpi(
      '总收入',
      money(s.totalIncome),
      undefined,
      'income',
      '#2a9d5f',
      mom ? formatMomBadge(mom.income, mom.prevLabel, { lowerIsBetter: false }) : null,
    ),
    kpi(
      '净支出',
      money(s.netExpense),
      `支出 ${money(grossExp)} − 退款 ${money(s.totalRefund)}`,
      'expense',
      '#e0563a',
      mom ? formatMomBadge(mom.netExpense, mom.prevLabel, { lowerIsBetter: true, alignNote: mom.alignNote }) : null,
    ),
  ];
  if (s.totalRefund > 0) cards.push(kpi('退款', money(s.totalRefund), undefined, 'refund', '#94a3b8'));
  cards.push(
    kpi(
      '结余',
      money(s.balance),
      '收入 − 净支出',
      undefined,
      '#6366f1',
      mom ? formatMomBadge(mom.balance, mom.prevLabel, { lowerIsBetter: false }) : null,
    ),
  );
  if (s.savingsRate != null) cards.push(kpi('储蓄率', pct(s.savingsRate), '结余 / 收入', undefined, '#6366f1'));

  mount(host, h('div', { class: 'cards' }, cards));
}
