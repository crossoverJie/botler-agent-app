import { records } from '../data';
import { setState, state } from '../state';
import type { DateRange, LedgerRecord } from '../types';
import {
  computeMultiYearMonthly,
  computePeriodComparison,
  computeWeekdayComparison,
  selectTripsForCompare,
  type CategoryDiffRow,
  type CompareSubMode,
  type DeltaMetric,
  type NamedDiffRow,
  type PeriodComparison,
  type PeriodPreset,
} from '../utils/compare';
import {
  initCategoryDiffChart,
  initDowChart,
  initMultiYearChart,
  initPaceChart,
  initTripCompareChart,
  type CompareChartHandle,
} from '../charts/compare';
import { clear, h } from '../utils/dom';
import { money, pct, signedMoney } from '../utils/format';
import { openDrawer } from '../components/drawer';
import { addMonths, fmt, lastNDaysBounds, monthBounds, yearBounds } from '../utils/date';

const SUB_MODES: { key: CompareSubMode; label: string }[] = [
  { key: 'period', label: '时间对比' },
  { key: 'trip', label: '行程对比' },
  { key: 'yoy', label: '多年度叠加' },
  { key: 'weekday', label: '工作日 vs 周末' },
];

const PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: 'thisMonth_vs_lastMonth', label: '本月 vs 上月' },
  { key: 'thisWeek_vs_lastWeek', label: '本周 vs 上周' },
  { key: 'thisMonth_vs_lastYearMonth', label: '本月 vs 去年同月' },
  { key: 'thisYear_vs_lastYear', label: '今年 vs 去年' },
  { key: 'thisMonth_vs_avg6m', label: '本月 vs 近6月均值' },
  { key: 'custom', label: '自定义双区间' },
];

type WeekdayRangeKey = 'all' | 'last30' | 'last90' | 'last365' | 'thisYear' | 'lastYear';

const WEEKDAY_RANGES: { key: WeekdayRangeKey; label: string; resolve: () => DateRange }[] = [
  { key: 'last365', label: '近一年', resolve: () => lastNDaysBounds(365) },
  { key: 'last90', label: '近90天', resolve: () => lastNDaysBounds(90) },
  { key: 'last30', label: '近30天', resolve: () => lastNDaysBounds(30) },
  { key: 'thisYear', label: '今年', resolve: () => yearBounds(new Date().getFullYear()) },
  { key: 'lastYear', label: '去年', resolve: () => yearBounds(new Date().getFullYear() - 1) },
  { key: 'all', label: '全部时间', resolve: () => ({ start: null, end: null }) },
];

function defaultCustomRanges(): { a: DateRange; b: DateRange } {
  const now = new Date();
  const ymA = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prev = addMonths(now, -1);
  const ymB = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
  return { a: monthBounds(ymA), b: monthBounds(ymB) };
}

/** 对比视图内部状态（与全局 dateRange 解耦，避免污染其他 Tab）。 */
let subMode: CompareSubMode = 'period';
let preset: PeriodPreset = 'thisMonth_vs_lastMonth';
let alignToDate = true;
let excludeOccasional = false;
const defaults = defaultCustomRanges();
let customA: DateRange = defaults.a;
let customB: DateRange = defaults.b;

// 分类涨跌表展开状态
const expandedCats = new Set<string>();
// 行程对比：选中的行程名称集合（空数组表示默认前 4 个）
let selectedTrips: string[] = [];
// 多年度叠加：选中的年份集合（空数组表示默认近 3 年）与指标类型
let selectedYears: number[] = [];
let yoyMetric: 'expense' | 'income' = 'expense';
// 工作日 vs 周末时间范围
let weekdayRange: WeekdayRangeKey = 'last365';

let hostEl: HTMLElement | null = null;
let chartHandles: CompareChartHandle[] = [];

export function disposeCompareCharts(): void {
  for (const c of chartHandles) c.dispose();
  chartHandles = [];
}

export function resizeCompareCharts(): void {
  for (const c of chartHandles) c.resize();
}

export function setCompareSubMode(m: CompareSubMode): void {
  subMode = m;
}

export function setComparePreset(p: PeriodPreset): void {
  preset = p;
}

export function setCompareExcludeOccasional(v: boolean): void {
  excludeOccasional = v;
}

export function setCompareAlign(v: boolean): void {
  alignToDate = v;
}

function rerender(): void {
  if (hostEl) renderCompare(hostEl);
}

/** 格式化差额文本与语义色类（lowerIsBetter=true 表示下降是好事，如支出）。 */
function deltaView(
  m: DeltaMetric,
  opts: { lowerIsBetter: boolean; unit?: 'money' | 'count' },
): { text: string; cls: string } {
  const unit = opts.unit ?? 'money';
  if (m.delta === 0) return { text: '持平 (0%)', cls: 'delta-flat' };
  const up = m.delta > 0;
  const good = opts.lowerIsBetter ? !up : up;
  const cls = good ? 'delta-good' : 'delta-bad';
  const arrow = up ? '↑' : '↓';
  const valStr = unit === 'money' ? (up ? '+' : '') + signedMoney(m.delta) : `${up ? '+' : ''}${m.delta} 笔`;
  const pctStr = m.pct != null ? ` (${up ? '+' : ''}${m.pct.toFixed(1)}%)` : '';
  return { text: `${arrow} ${valStr}${pctStr}`, cls };
}

/** 渲染顶部公共切换条（4 个子模式 + “排除旅行/赛事”日常口径开关）。 */
function renderHeaderBar(): HTMLElement {
  const modeSwitch = h(
    'div',
    { class: 'cmp-mode-switch' },
    SUB_MODES.map((m) =>
      h(
        'button',
        {
          class: 'cmp-mode-btn' + (subMode === m.key ? ' active' : ''),
          type: 'button',
          onclick: () => {
            subMode = m.key;
            rerender();
          },
        },
        [m.label],
      ),
    ),
  );

  const controls: (Node | string)[] = [modeSwitch];

  if (subMode !== 'trip') {
    const chk = h('input', {
      type: 'checkbox',
      ...(excludeOccasional ? { checked: 'checked' } : {}),
    }) as HTMLInputElement;
    chk.checked = excludeOccasional;
    chk.addEventListener('change', () => {
      excludeOccasional = chk.checked;
      rerender();
    });
    controls.push(
      h(
        'label',
        {
          class: 'cmp-toggle' + (excludeOccasional ? ' active' : ''),
          title: '过滤掉带 旅行:* 或 赛事:* 标签的偶发大额开销，专注日常消费对比',
        },
        [chk, '排除旅行/赛事（日常口径）'],
      ),
    );
  }

  return h('div', { class: 'cmp-head' }, controls);
}

/** ======================== 子模式 1：时间对比 ======================== */

function renderPeriodControls(cmp: PeriodComparison): HTMLElement {
  const presetBar = h(
    'div',
    { class: 'cmp-presets' },
    PRESETS.map((p) =>
      h(
        'button',
        {
          class: 'cmp-pill' + (preset === p.key ? ' active' : ''),
          type: 'button',
          onclick: () => {
            preset = p.key;
            rerender();
          },
        },
        [p.label],
      ),
    ),
  );

  const rows: HTMLElement[] = [presetBar];

  if (preset === 'custom') {
    const mkDate = (val: string | null, onChange: (v: string) => void): HTMLInputElement => {
      const inp = h('input', { type: 'date', class: 'range-date' }) as HTMLInputElement;
      inp.value = val ?? '';
      inp.addEventListener('change', () => {
        if (inp.value) {
          onChange(inp.value);
          rerender();
        }
      });
      return inp;
    };
    rows.push(
      h('div', { class: 'cmp-custom-row' }, [
        h('span', { class: 'cmp-period-tag tag-a' }, ['A 期']),
        mkDate(customA.start, (v) => (customA = { ...customA, start: v })),
        h('span', { class: 'range-sep' }, ['~']),
        mkDate(customA.end, (v) => (customA = { ...customA, end: v })),
        h('span', { class: 'cmp-vs' }, ['vs']),
        h('span', { class: 'cmp-period-tag tag-b' }, ['B 期']),
        mkDate(customB.start, (v) => (customB = { ...customB, start: v })),
        h('span', { class: 'range-sep' }, ['~']),
        mkDate(customB.end, (v) => (customB = { ...customB, end: v })),
      ]),
    );
  }

  const infoItems: (Node | string)[] = [
    h('span', { class: 'cmp-period-badge' }, [
      h('span', { class: 'dot dot-a' }),
      `${cmp.periods.a.label}：${cmp.periods.a.start} ~ ${cmp.periods.a.end}（${cmp.periods.a.days}天）`,
    ]),
    h('span', { class: 'cmp-vs' }, ['vs']),
    h('span', { class: 'cmp-period-badge' }, [
      h('span', { class: 'dot dot-b' }),
      cmp.periods.b.subLabel
        ? `${cmp.periods.b.label}：${cmp.periods.b.subLabel}（日均按 ${cmp.periods.b.days} 天）`
        : `${cmp.periods.b.label}：${cmp.periods.b.start} ~ ${cmp.periods.b.end}（${cmp.periods.b.days}天）`,
    ]),
  ];

  if (cmp.periods.aInProgress) {
    infoItems.push(
      h('div', { class: 'cmp-align-switch' }, [
        h(
          'button',
          {
            class: 'cmp-align-btn' + (alignToDate ? ' active' : ''),
            type: 'button',
            onclick: () => {
              alignToDate = true;
              rerender();
            },
          },
          ['同期对齐'],
        ),
        h(
          'button',
          {
            class: 'cmp-align-btn' + (!alignToDate ? ' active' : ''),
            type: 'button',
            onclick: () => {
              alignToDate = false;
              rerender();
            },
          },
          ['对比完整上期'],
        ),
      ]),
    );
  }

  rows.push(h('div', { class: 'cmp-meta-row' }, infoItems));

  if (cmp.periods.alignHint) {
    const hintParts: string[] = [cmp.periods.alignHint];
    if (cmp.projectedExpense != null && !alignToDate) {
      const pctTime = Math.round((cmp.periods.a.days / cmp.periods.aFullDays) * 100);
      const pctSpend = cmp.bSummary.netExpense > 0
        ? Math.round((cmp.aSummary.netExpense / cmp.bSummary.netExpense) * 100)
        : null;
      hintParts.push(`时间进度 ${pctTime}%`);
      if (pctSpend != null) hintParts.push(`已花上期 ${pctSpend}%`);
      hintParts.push(`按当前日均预计本期共花 ${money(cmp.projectedExpense)}`);
    } else if (cmp.projectedExpense != null) {
      hintParts.push(`按当前日均预计完整期共花 ${money(cmp.projectedExpense)}`);
    }
    rows.push(h('div', { class: 'cmp-hint' }, [hintParts.join(' · ')]));
  }

  return h('div', { class: 'cmp-control-card' }, rows);
}

function renderKpiCard(
  label: string,
  aStr: string,
  bStr: string,
  deltaText: string,
  deltaCls: string,
  bLabel: string,
  extra?: string,
): HTMLElement {
  const children: (Node | string)[] = [
    h('div', { class: 'card-label' }, [label]),
    h('div', { class: 'card-value cmp-kpi-val' }, [aStr]),
    h('div', { class: `cmp-delta-pill ${deltaCls}` }, [deltaText]),
    h('div', { class: 'card-sub' }, [`${bLabel}：${bStr}`]),
  ];
  if (extra) children.push(h('div', { class: 'card-sub' }, [extra]));
  return h('div', { class: 'card kpi cmp-kpi' }, children);
}

function renderPeriodKpis(cmp: PeriodComparison): HTMLElement {
  const bName = cmp.periods.b.label;
  const expD = deltaView(cmp.netExpense, { lowerIsBetter: true });
  const dailyD = deltaView(cmp.dailyExpense, { lowerIsBetter: true });
  const incD = deltaView(cmp.totalIncome, { lowerIsBetter: false });
  const balD = deltaView(cmp.balance, { lowerIsBetter: false });
  const cntD = deltaView(cmp.count, { lowerIsBetter: true, unit: 'count' });

  const sr = cmp.savingsRate;
  let srDelta = '—';
  let srCls = 'delta-flat';
  if (sr.diffPp != null) {
    if (sr.diffPp === 0) srDelta = '持平';
    else {
      const up = sr.diffPp > 0;
      srDelta = `${up ? '↑ +' : '↓ '}${sr.diffPp.toFixed(1)} pct`;
      srCls = up ? 'delta-good' : 'delta-bad';
    }
  }

  return h('div', { class: 'cards cmp-cards' }, [
    renderKpiCard('净支出', money(cmp.netExpense.a), money(cmp.netExpense.b), expD.text, expD.cls, bName),
    renderKpiCard('日均支出', money(cmp.dailyExpense.a), money(cmp.dailyExpense.b), dailyD.text, dailyD.cls, bName),
    renderKpiCard('总收入', money(cmp.totalIncome.a), money(cmp.totalIncome.b), incD.text, incD.cls, bName),
    renderKpiCard('结余', signedMoney(cmp.balance.a), signedMoney(cmp.balance.b), balD.text, balD.cls, bName),
    renderKpiCard(
      '储蓄率',
      sr.a != null ? pct(sr.a) : '—',
      sr.b != null ? pct(sr.b) : '—',
      srDelta,
      srCls,
      bName,
    ),
    renderKpiCard('支出笔数', `${cmp.count.a} 笔`, `${cmp.count.b} 笔`, cntD.text, cntD.cls, bName),
  ]);
}

function jumpToCategory(catName: string, range?: { start: string; end: string }): void {
  setState({
    view: 'all',
    search: catName,
    typeFilter: 'expense',
    ...(range ? { dateRange: { start: range.start, end: range.end } } : {}),
  });
}

function renderCategoryDiffTable(
  diffs: CategoryDiffRow[],
  aLabel: string,
  bLabel: string,
  jumpRange?: { start: string; end: string },
): HTMLElement {
  if (!diffs.length) return h('div', { class: 'cmp-empty' }, ['暂无支出分类数据']);

  const table = h('table', { class: 'cmp-table' });
  table.append(
    h('thead', {}, [
      h('tr', {}, [
        h('th', {}, ['分类（点击展开二级）']),
        h('th', { class: 'num' }, [aLabel]),
        h('th', { class: 'num' }, [bLabel]),
        h('th', { class: 'num' }, ['差额']),
        h('th', { class: 'num' }, ['变化率']),
        h('th', { class: 'num' }, ['']),
      ]),
    ]),
  );

  const tb = h('tbody');
  for (const row of diffs) {
    const hasKids = row.children.length > 0;
    const isOpen = expandedCats.has(row.name);
    const dCls = row.delta === 0 ? 'delta-flat' : row.delta > 0 ? 'delta-bad' : 'delta-good';
    const sign = row.delta > 0 ? '+' : '';
    const pctStr = row.pct != null ? `${row.delta > 0 ? '+' : ''}${row.pct.toFixed(1)}%` : row.a > 0 ? '新增' : '—';

    const tr = h('tr', {
      class: 'cmp-cat-row' + (hasKids ? ' expandable' : ''),
      onclick: () => {
        if (!hasKids) return;
        if (expandedCats.has(row.name)) expandedCats.delete(row.name);
        else expandedCats.add(row.name);
        rerender();
      },
    }, [
      h('td', {}, [
        h('span', { class: 'cmp-caret' }, [hasKids ? (isOpen ? '▾' : '▸') : '·']),
        h('strong', {}, [row.name]),
      ]),
      h('td', { class: 'num' }, [money(row.a)]),
      h('td', { class: 'num muted' }, [money(row.b)]),
      h('td', { class: `num ${dCls}` }, [`${sign}${signedMoney(row.delta)}`]),
      h('td', { class: `num ${dCls}` }, [pctStr]),
      h('td', { class: 'num' }, [
        h(
          'button',
          {
            class: 'cmp-link-btn',
            type: 'button',
            title: '在全部流水中查看该分类明细',
            onclick: (e: Event) => {
              e.stopPropagation();
              jumpToCategory(row.name, jumpRange);
            },
          },
          ['明细 →'],
        ),
      ]),
    ]);
    tb.append(tr);

    if (hasKids && isOpen) {
      for (const ch of row.children) {
        const cdCls = ch.delta === 0 ? 'delta-flat' : ch.delta > 0 ? 'delta-bad' : 'delta-good';
        const cSign = ch.delta > 0 ? '+' : '';
        const cPct = ch.pct != null ? `${ch.delta > 0 ? '+' : ''}${ch.pct.toFixed(1)}%` : ch.a > 0 ? '新增' : '—';
        tb.append(
          h('tr', { class: 'cmp-sub-row' }, [
            h('td', {}, [h('span', { class: 'cmp-sub-indent' }, ['└ ']), ch.name]),
            h('td', { class: 'num' }, [money(ch.a)]),
            h('td', { class: 'num muted' }, [money(ch.b)]),
            h('td', { class: `num ${cdCls}` }, [`${cSign}${signedMoney(ch.delta)}`]),
            h('td', { class: `num ${cdCls}` }, [cPct]),
            h('td', { class: 'num' }, ['']),
          ]),
        );
      }
    }
  }
  table.append(tb);
  return h('div', { class: 'cmp-table-wrap' }, [table]);
}

function renderNamedDiffCard(title: string, rows: NamedDiffRow[], aLabel: string, bLabel: string): HTMLElement {
  if (!rows.length) {
    return h('div', { class: 'chart-card' }, [h('h3', {}, [title]), h('div', { class: 'cmp-empty' }, ['暂无数据'])]);
  }
  const table = h('table', { class: 'cmp-table compact' });
  table.append(
    h('thead', {}, [
      h('tr', {}, [
        h('th', {}, ['名称']),
        h('th', { class: 'num' }, [aLabel]),
        h('th', { class: 'num' }, [bLabel]),
        h('th', { class: 'num' }, ['差额']),
      ]),
    ]),
  );
  const tb = h('tbody');
  for (const r of rows.slice(0, 8)) {
    const cls = r.delta === 0 ? 'delta-flat' : r.delta > 0 ? 'delta-bad' : 'delta-good';
    const sign = r.delta > 0 ? '+' : '';
    tb.append(
      h('tr', {}, [
        h('td', {}, [r.name]),
        h('td', { class: 'num' }, [`${money(r.a)} `, h('span', { class: 'muted-xs' }, [`(${r.aPct.toFixed(0)}%)`])]),
        h('td', { class: 'num muted' }, [`${money(r.b)} `, h('span', { class: 'muted-xs' }, [`(${r.bPct.toFixed(0)}%)`])]),
        h('td', { class: `num ${cls}` }, [`${sign}${signedMoney(r.delta)}`]),
      ]),
    );
  }
  table.append(tb);
  return h('div', { class: 'chart-card' }, [h('h3', {}, [title]), h('div', { class: 'cmp-table-wrap' }, [table])]);
}

function renderTopRecordsList(title: string, recs: LedgerRecord[], badgeCls: string): HTMLElement {
  const list = h('div', { class: 'cmp-top-list' });
  if (!recs.length) {
    list.append(h('div', { class: 'cmp-empty' }, ['该期间无支出记录']));
  } else {
    for (const r of recs) {
      const cat = (r.category || []).join(' / ') || '未分类';
      const desc = [r.payee, r.note].filter(Boolean).join(' · ') || r.account;
      list.append(
        h(
          'button',
          {
            class: 'cmp-top-item',
            type: 'button',
            onclick: () => openDrawer(r),
          },
          [
            h('span', { class: 'cmp-top-left' }, [
              h('span', { class: 'cmp-top-cat' }, [cat]),
              h('span', { class: 'cmp-top-sub' }, [`${r.date} · ${desc}`]),
            ]),
            h('span', { class: `cmp-top-amt ${badgeCls}` }, [money(r.amount_cents)]),
          ],
        ),
      );
    }
  }
  return h('div', { class: 'chart-card' }, [h('h3', {}, [title]), list]);
}

function renderPeriodMode(root: HTMLElement): void {
  const cmp = computePeriodComparison(records, preset, {
    alignToDate,
    excludeOccasional,
    customA,
    customB,
  });

  root.append(renderPeriodControls(cmp), renderPeriodKpis(cmp));

  // 图表行：累计竞速曲线 + 分类涨跌双向图
  const paceBody = h('div', { class: 'chart-body' });
  const diffBody = h('div', { class: 'chart-body' });
  const chartsGrid = h('div', { class: 'charts-grid cmp-charts' }, [
    h('div', { class: 'chart-card' }, [
      h('h3', {}, ['累计支出竞速曲线']),
      paceBody,
    ]),
    h('div', { class: 'chart-card' }, [
      h('h3', {}, ['分类支出涨跌 Top（红=多花 · 绿=省下）']),
      diffBody,
    ]),
  ]);
  root.append(chartsGrid);

  chartHandles.push(initPaceChart(paceBody, cmp.pace, cmp.periods.a.label, cmp.periods.b.label));
  chartHandles.push(
    initCategoryDiffChart(diffBody, cmp.categoryDiffs, cmp.periods.a.label, cmp.periods.b.label, (catName) => {
      if (expandedCats.has(catName)) expandedCats.delete(catName);
      else expandedCats.add(catName);
      rerender();
    }),
  );

  // 一/二级分类明细对比表
  root.append(
    h('div', { class: 'chart-card cmp-section' }, [
      h('h3', {}, ['分类明细对比（按变化幅度排序）']),
      renderCategoryDiffTable(cmp.categoryDiffs, cmp.periods.a.label, cmp.periods.b.label, {
        start: cmp.periods.a.start,
        end: cmp.periods.a.end,
      }),
    ]),
  );

  // 大额异动 Top 5（A 期 vs B 期）
  root.append(
    h('div', { class: 'charts-grid cmp-section' }, [
      renderTopRecordsList(`${cmp.periods.a.label} 大额支出 Top 5`, cmp.aTopRecords, 'amt-a'),
      renderTopRecordsList(`${cmp.periods.b.label} 大额支出 Top 5`, cmp.bTopRecords, 'amt-b'),
    ]),
  );

  // 付款人 & 账户结构变化
  root.append(
    h('div', { class: 'charts-grid cmp-section' }, [
      renderNamedDiffCard('付款人支出结构对比', cmp.payerDiffs, cmp.periods.a.label, cmp.periods.b.label),
      renderNamedDiffCard('支付账户分布对比', cmp.accountDiffs, cmp.periods.a.label, cmp.periods.b.label),
    ]),
  );
}

/** ======================== 子模式 2：行程对比 ======================== */

function renderTripMode(root: HTMLElement): void {
  const { all, selected } = selectTripsForCompare(records, selectedTrips.length ? selectedTrips : undefined);
  if (all.length === 0) {
    root.append(h('div', { class: 'chart-card cmp-empty' }, ['暂无旅行记录（带 旅行:<行程名> 标签）']));
    return;
  }

  const selSet = new Set(selected.map((t) => t.trip));
  const chips = h(
    'div',
    { class: 'cmp-presets' },
    all.map((t) =>
      h(
        'button',
        {
          class: 'cmp-pill' + (selSet.has(t.trip) ? ' active' : ''),
          type: 'button',
          onclick: () => {
            const next = new Set(selSet);
            if (next.has(t.trip)) {
              if (next.size > 1) next.delete(t.trip);
            } else {
              next.add(t.trip);
            }
            selectedTrips = [...next];
            rerender();
          },
        },
        [`${t.trip} (${money(t.total)})`],
      ),
    ),
  );

  root.append(
    h('div', { class: 'cmp-control-card' }, [
      h('div', { class: 'cmp-hint', style: 'margin-top:0;margin-bottom:8px' }, [
        `选择要并排对比的行程（已选 ${selected.length}/${all.length} 趟）：`,
      ]),
      chips,
    ]),
  );

  // 并排核心指标卡片
  const maxTotal = Math.max(...selected.map((t) => t.total), 1);
  const maxAvg = Math.max(...selected.map((t) => t.avg), 1);
  const cards = h(
    'div',
    { class: 'cmp-trip-grid' },
    selected.map((t) => {
      const payersStr = t.payers.map((p) => `${p.name} ${money(p.amount)} (${p.pct?.toFixed(0) ?? 0}%)`).join(' · ');
      const topCat = t.categories[0];
      return h('div', { class: 'card cmp-trip-card' }, [
        h('div', { class: 'cmp-trip-head' }, [
          h('strong', {}, [t.trip]),
          h('span', { class: 'muted-xs' }, [t.firstDate && t.lastDate ? `${t.firstDate} ~ ${t.lastDate}` : '']),
        ]),
        h('div', { class: 'cmp-trip-metrics' }, [
          h('div', {}, [
            h('div', { class: 'card-label' }, ['总花费']),
            h('div', { class: 'cmp-trip-val' }, [money(t.total)]),
            h('div', { class: 'cmp-bar-track' }, [
              h('div', { class: 'cmp-bar-fill', style: `width:${Math.round((t.total / maxTotal) * 100)}%` }),
            ]),
          ]),
          h('div', {}, [
            h('div', { class: 'card-label' }, [`日均（共 ${t.days} 天）`]),
            h('div', { class: 'cmp-trip-val' }, [money(Math.round(t.avg))]),
            h('div', { class: 'cmp-bar-track' }, [
              h('div', { class: 'cmp-bar-fill alt', style: `width:${Math.round((t.avg / maxAvg) * 100)}%` }),
            ]),
          ]),
        ]),
        topCat
          ? h('div', { class: 'card-sub' }, [`最大支出项：${topCat.name} ${money(topCat.amount)} (${topCat.pct?.toFixed(0)}%)`])
          : document.createTextNode(''),
        payersStr ? h('div', { class: 'card-sub' }, [`付款分摊：${payersStr}`]) : document.createTextNode(''),
      ]);
    }),
  );
  root.append(cards);

  // 分类堆叠对比图
  const chartBody = h('div', { class: 'chart-body' });
  root.append(h('div', { class: 'chart-card cmp-section' }, [h('h3', {}, ['行程分类构成对比']), chartBody]));
  chartHandles.push(initTripCompareChart(chartBody, selected));

  // 全维度对比矩阵表
  const allCats = new Set<string>();
  for (const t of selected) for (const c of t.categories) allCats.add(c.name);
  const catList = [...allCats].sort((a, b) => {
    const sa = selected.reduce((s, t) => s + (t.categories.find((c) => c.name === a)?.amount ?? 0), 0);
    const sb = selected.reduce((s, t) => s + (t.categories.find((c) => c.name === b)?.amount ?? 0), 0);
    return sb - sa;
  });

  const table = h('table', { class: 'cmp-table' });
  table.append(
    h('thead', {}, [
      h('tr', {}, [h('th', {}, ['指标 / 分类']), ...selected.map((t) => h('th', { class: 'num' }, [t.trip]))]),
    ]),
  );
  const tb = h('tbody');
  const addRow = (label: string, vals: string[], bold = false) => {
    tb.append(
      h('tr', { class: bold ? 'cmp-summary-row' : '' }, [
        h('td', {}, [bold ? h('strong', {}, [label]) : label]),
        ...vals.map((v) => h('td', { class: 'num' }, [v])),
      ]),
    );
  };
  addRow('总花费', selected.map((t) => money(t.total)), true);
  addRow('消费天数', selected.map((t) => `${t.days} 天`));
  addRow('日均花费', selected.map((t) => money(Math.round(t.avg))), true);
  for (const cat of catList) {
    addRow(
      cat,
      selected.map((t) => {
        const hit = t.categories.find((c) => c.name === cat);
        return hit ? `${money(hit.amount)} (${hit.pct?.toFixed(0)}%)` : '—';
      }),
    );
  }
  table.append(tb);
  root.append(
    h('div', { class: 'chart-card cmp-section' }, [
      h('h3', {}, ['行程分类明细矩阵']),
      h('div', { class: 'cmp-table-wrap' }, [table]),
    ]),
  );
}

/** ======================== 子模式 3：多年度叠加 ======================== */

function renderMultiYearMode(root: HTMLElement): void {
  const allYears = computeMultiYearMonthly(records, { excludeOccasional });
  if (!allYears.length) {
    root.append(h('div', { class: 'chart-card cmp-empty' }, ['暂无年度数据']));
    return;
  }

  const activeYears =
    selectedYears.length > 0
      ? allYears.filter((y) => selectedYears.includes(y.year))
      : allYears.slice(0, Math.min(3, allYears.length));
  const picked = activeYears.length ? activeYears : allYears.slice(0, 1);
  const pickedSet = new Set(picked.map((y) => y.year));

  const yearChips = h(
    'div',
    { class: 'cmp-presets' },
    allYears.map((y) =>
      h(
        'button',
        {
          class: 'cmp-pill' + (pickedSet.has(y.year) ? ' active' : ''),
          type: 'button',
          onclick: () => {
            const next = new Set(pickedSet);
            if (next.has(y.year)) {
              if (next.size > 1) next.delete(y.year);
            } else {
              next.add(y.year);
            }
            selectedYears = [...next];
            rerender();
          },
        },
        [`${y.year}年`],
      ),
    ),
  );

  const metricSwitch = h('div', { class: 'cmp-align-switch' }, [
    h(
      'button',
      {
        class: 'cmp-align-btn' + (yoyMetric === 'expense' ? ' active' : ''),
        type: 'button',
        onclick: () => {
          yoyMetric = 'expense';
          rerender();
        },
      },
      ['净支出'],
    ),
    h(
      'button',
      {
        class: 'cmp-align-btn' + (yoyMetric === 'income' ? ' active' : ''),
        type: 'button',
        onclick: () => {
          yoyMetric = 'income';
          rerender();
        },
      },
      ['总收入'],
    ),
  ]);

  root.append(
    h('div', { class: 'cmp-control-card' }, [
      h('div', { class: 'cmp-meta-row', style: 'justify-content:space-between;margin-top:0' }, [yearChips, metricSwitch]),
    ]),
  );

  // 各年份年度摘要 KPI
  root.append(
    h(
      'div',
      { class: 'cards cmp-cards' },
      picked.map((y) =>
        h('div', { class: 'card kpi' }, [
          h('div', { class: 'card-label' }, [`${y.year} 年${yoyMetric === 'expense' ? '净支出' : '总收入'}`]),
          h('div', { class: 'card-value cmp-kpi-val' }, [
            money(yoyMetric === 'expense' ? y.totalExpense : y.totalIncome),
          ]),
          h('div', { class: 'card-sub' }, [
            yoyMetric === 'expense'
              ? `月均 ${money(y.avgMonthlyExpense)}（${y.activeMonths} 个有账月）`
              : `全年净结余 ${signedMoney(y.totalIncome - y.totalExpense)}`,
          ]),
        ]),
      ),
    ),
  );

  // 1~12 月叠加折线图
  const chartBody = h('div', { class: 'chart-body', style: 'height:320px' });
  root.append(
    h('div', { class: 'chart-card cmp-section' }, [
      h('h3', {}, [`多年度 1~12 月${yoyMetric === 'expense' ? '净支出' : '总收入'}叠加对比`]),
      chartBody,
    ]),
  );
  chartHandles.push(initMultiYearChart(chartBody, picked, yoyMetric));

  // 1~12 月明细对照表
  const table = h('table', { class: 'cmp-table' });
  table.append(
    h('thead', {}, [
      h('tr', {}, [h('th', {}, ['月份']), ...picked.map((y) => h('th', { class: 'num' }, [`${y.year}年`]))]),
    ]),
  );
  const tb = h('tbody');
  for (let m = 0; m < 12; m++) {
    tb.append(
      h('tr', {}, [
        h('td', {}, [`${m + 1} 月`]),
        ...picked.map((y) => {
          const val = yoyMetric === 'expense' ? y.expense[m] : y.income[m];
          return h('td', { class: 'num' + (val == null ? ' muted' : '') }, [val == null ? '—' : money(val)]);
        }),
      ]),
    );
  }
  tb.append(
    h('tr', { class: 'cmp-summary-row' }, [
      h('td', {}, [h('strong', {}, ['全年合计'])]),
      ...picked.map((y) =>
        h('td', { class: 'num' }, [h('strong', {}, [money(yoyMetric === 'expense' ? y.totalExpense : y.totalIncome)])]),
      ),
    ]),
  );
  table.append(tb);
  root.append(
    h('div', { class: 'chart-card cmp-section' }, [
      h('h3', {}, ['月度对照表']),
      h('div', { class: 'cmp-table-wrap' }, [table]),
    ]),
  );
}

/** ======================== 子模式 4：工作日 vs 周末 ======================== */

function renderWeekdayMode(root: HTMLElement): void {
  const rangeDef = WEEKDAY_RANGES.find((r) => r.key === weekdayRange) ?? WEEKDAY_RANGES[0];
  const range = rangeDef.resolve();
  const cmp = computeWeekdayComparison(records, { range, excludeOccasional });

  const pills = h(
    'div',
    { class: 'cmp-presets' },
    WEEKDAY_RANGES.map((r) =>
      h(
        'button',
        {
          class: 'cmp-pill' + (weekdayRange === r.key ? ' active' : ''),
          type: 'button',
          onclick: () => {
            weekdayRange = r.key;
            rerender();
          },
        },
        [r.label],
      ),
    ),
  );
  const rangeDesc = range.start && range.end ? `${range.start} ~ ${range.end}` : '全部历史记录';
  root.append(
    h('div', { class: 'cmp-control-card' }, [
      pills,
      h('div', { class: 'cmp-hint' }, [
        `统计区间：${rangeDesc}（工作日 ${cmp.weekday.calendarDays} 天 · 周末 ${cmp.weekend.calendarDays} 天；分类差额已折算为日均对比）`,
      ]),
    ]),
  );

  // KPI 卡片
  const ratioStr = cmp.dailyRatio != null ? `${cmp.dailyRatio.toFixed(2)}×` : '—';
  const ratioHint =
    cmp.dailyRatio != null
      ? cmp.dailyRatio > 1
        ? `周末日均比工作日多花 ${Math.round((cmp.dailyRatio - 1) * 100)}%`
        : `周末日均比工作日少花 ${Math.round((1 - cmp.dailyRatio) * 100)}%`
      : '';

  root.append(
    h('div', { class: 'cards cmp-cards' }, [
      h('div', { class: 'card kpi' }, [
        h('div', { class: 'card-label' }, ['工作日日均支出']),
        h('div', { class: 'card-value cmp-kpi-val', style: 'color:#6366f1' }, [money(cmp.weekday.dailyAvg)]),
        h('div', { class: 'card-sub' }, [`总支出 ${money(cmp.weekday.totalExpense)} · ${cmp.weekday.txCount} 笔`]),
      ]),
      h('div', { class: 'card kpi' }, [
        h('div', { class: 'card-label' }, ['周末日均支出']),
        h('div', { class: 'card-value cmp-kpi-val', style: 'color:#e0563a' }, [money(cmp.weekend.dailyAvg)]),
        h('div', { class: 'card-sub' }, [`总支出 ${money(cmp.weekend.totalExpense)} · ${cmp.weekend.txCount} 笔`]),
      ]),
      h('div', { class: 'card kpi' }, [
        h('div', { class: 'card-label' }, ['周末 / 工作日日均倍率']),
        h('div', { class: 'card-value cmp-kpi-val' }, [ratioStr]),
        h('div', { class: 'card-sub' }, [ratioHint || '—']),
      ]),
      h('div', { class: 'card kpi' }, [
        h('div', { class: 'card-label' }, ['单笔均价对比']),
        h('div', { class: 'card-value cmp-kpi-val' }, [money(cmp.weekend.txAvg)]),
        h('div', { class: 'card-sub' }, [`周末笔均 vs 工作日 ${money(cmp.weekday.txAvg)}`]),
      ]),
    ]),
  );

  // 图表行：周一~周日日均柱状图 + 分类日均差异图
  const dowBody = h('div', { class: 'chart-body' });
  const catDiffBody = h('div', { class: 'chart-body' });
  root.append(
    h('div', { class: 'charts-grid cmp-charts' }, [
      h('div', { class: 'chart-card' }, [h('h3', {}, ['星期一 ~ 星期日 日均支出分布']), dowBody]),
      h('div', { class: 'chart-card' }, [h('h3', {}, ['分类日均差异（红=周末更高 · 绿=工作日更高）']), catDiffBody]),
    ]),
  );
  chartHandles.push(initDowChart(dowBody, cmp));
  chartHandles.push(initCategoryDiffChart(catDiffBody, cmp.categoryDiffs, '周末日均', '工作日日均'));

  // 分类日均明细表
  root.append(
    h('div', { class: 'chart-card cmp-section' }, [
      h('h3', {}, ['分类日均支出对比（周末日均 − 工作日日均）']),
      renderCategoryDiffTable(cmp.categoryDiffs, '周末日均', '工作日日均'),
    ]),
  );

  // 大额 Top 5
  root.append(
    h('div', { class: 'charts-grid cmp-section' }, [
      renderTopRecordsList('周末单笔大额 Top 5', cmp.weekend.topRecords, 'amt-a'),
      renderTopRecordsList('工作日单笔大额 Top 5', cmp.weekday.topRecords, 'amt-b'),
    ]),
  );
}

/** 入口渲染函数。 */
export function renderCompare(host: HTMLElement): void {
  hostEl = host;
  disposeCompareCharts();
  clear(host);

  const root = h('div', { class: 'cmp-root' });
  root.append(renderHeaderBar());

  // 提醒：如果全局搜索或类型筛选激活，说明当前视图基于全部记录（避免用户困惑）
  if (state.search.trim() || state.typeFilter !== 'all') {
    root.append(
      h('div', { class: 'cmp-notice' }, [
        '提示：对比视图独立统计全量账本，不受顶部关键词/类型筛选限制；金额屏蔽设置已同步生效。',
      ]),
    );
  }

  // 把 root 先挂进 DOM，确保 ECharts 初始化时能拿到准确容器宽度
  host.append(root);

  if (subMode === 'period') renderPeriodMode(root);
  else if (subMode === 'trip') renderTripMode(root);
  else if (subMode === 'yoy') renderMultiYearMode(root);
  else renderWeekdayMode(root);
}

/** 仅用于测试或外部读取当前子模式。 */
export function getCompareState(): {
  subMode: CompareSubMode;
  preset: PeriodPreset;
  alignToDate: boolean;
  excludeOccasional: boolean;
  today: string;
} {
  return { subMode, preset, alignToDate, excludeOccasional, today: fmt(new Date()) };
}
