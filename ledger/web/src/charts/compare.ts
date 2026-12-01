import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, MarkLineComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { CategoryDiffRow, PaceSeries, WeekdayComparison, YearMonthlySeries } from '../utils/compare';
import type { TripRow } from '../types';
import { axisMoney, escHTML, money, signedMoney } from '../utils/format';

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, CanvasRenderer]);

export interface CompareChartHandle {
  resize(): void;
  dispose(): void;
}

const YEAR_PALETTE = ['#e0563a', '#6366f1', '#2a9d5f', '#f59e0b', '#06b6d4', '#8b5cf6', '#ec4899', '#64748b'];

/** 1. 累计支出竞速曲线（实线 = A 期，虚线 = B 期）。 */
export function initPaceChart(
  container: HTMLElement,
  pace: PaceSeries,
  aLabel: string,
  bLabel: string,
): CompareChartHandle {
  const chart = echarts.init(container);
  const option = {
    animation: false,
    grid: { left: 56, right: 20, top: 34, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      formatter: (ps: { dataIndex: number; axisValue: string; seriesName: string; value: number | null; color: string }[]) => {
        if (!ps.length) return '';
        const idx = ps[0].dataIndex;
        const lines = [`<strong>${escHTML(ps[0].axisValue)}</strong>`];
        const aCum = pace.aCum[idx];
        const bCum = pace.bCum[idx];
        const aDay = pace.aDaily[idx];
        const bDay = pace.bDaily[idx];
        if (aCum != null) {
          lines.push(
            `<span style="color:#e0563a">●</span> ${escHTML(aLabel)}累计：${money(aCum)}` +
              (aDay != null ? `（当日 ${signedMoney(aDay)}）` : ''),
          );
        }
        if (bCum != null) {
          lines.push(
            `<span style="color:#6366f1">●</span> ${escHTML(bLabel)}累计：${money(bCum)}` +
              (bDay != null ? `（当日 ${signedMoney(bDay)}）` : ''),
          );
        }
        if (aCum != null && bCum != null) {
          const diff = aCum - bCum;
          const sign = diff > 0 ? '+' : '';
          lines.push(`差额：${sign}${signedMoney(diff)}`);
        }
        return lines.join('<br/>');
      },
    },
    legend: { top: 0, textStyle: { color: '#64748b', fontSize: 12 } },
    xAxis: {
      type: 'category',
      data: pace.labels,
      axisLabel: { fontSize: 11, color: '#64748b' },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#eef2f7' } },
      axisLabel: { color: '#94a3b8', formatter: (v: number) => axisMoney(v) },
    },
    series: [
      {
        name: aLabel,
        type: 'line',
        data: pace.aCum,
        smooth: 0.15,
        symbolSize: 5,
        lineStyle: { width: 2.5, color: '#e0563a' },
        itemStyle: { color: '#e0563a' },
        areaStyle: { color: 'rgba(224, 86, 58, 0.08)' },
      },
      {
        name: bLabel,
        type: 'line',
        data: pace.bCum,
        smooth: 0.15,
        symbolSize: 4,
        lineStyle: { width: 2, color: '#6366f1', type: 'dashed' },
        itemStyle: { color: '#6366f1' },
      },
    ],
  };
  chart.setOption(option);
  return { resize: () => chart.resize(), dispose: () => chart.dispose() };
}

/** 2. 分类涨跌双向柱状图（右红 = 多花，左绿 = 省下）。 */
export function initCategoryDiffChart(
  container: HTMLElement,
  diffs: CategoryDiffRow[],
  aLabel: string,
  bLabel: string,
  onClickCategory?: (name: string) => void,
): CompareChartHandle {
  const chart = echarts.init(container);
  // 展示绝对差额 Top 12，从大到小（正的在上方，负的在下方）
  const top = diffs
    .slice(0, 12)
    .slice()
    .sort((a, b) => a.delta - b.delta);

  const names = top.map((d) => d.name);
  const data = top.map((d) => ({
    value: d.delta,
    itemStyle: {
      color: d.delta >= 0 ? '#e0563a' : '#2a9d5f',
      borderRadius: d.delta >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4],
    },
  }));

  const option = {
    animation: false,
    grid: { left: 78, right: 64, top: 14, bottom: 26 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (ps: { dataIndex: number }[]) => {
        if (!ps.length) return '';
        const d = top[ps[0].dataIndex];
        const sign = d.delta > 0 ? '+' : '';
        const pctStr = d.pct != null ? ` (${d.delta > 0 ? '+' : ''}${d.pct.toFixed(1)}%)` : '';
        return [
          `<strong>${escHTML(d.name)}</strong>`,
          `${escHTML(aLabel)}：${money(d.a)}`,
          `${escHTML(bLabel)}：${money(d.b)}`,
          `差额：${sign}${signedMoney(d.delta)}${pctStr}`,
        ].join('<br/>');
      },
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#eef2f7' } },
      axisLabel: { color: '#94a3b8', formatter: (v: number) => axisMoney(v) },
    },
    yAxis: {
      type: 'category',
      data: names,
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisLabel: { color: '#334155', fontSize: 12 },
    },
    series: [
      {
        type: 'bar',
        data,
        barMaxWidth: 18,
        label: {
          show: true,
          position: 'right',
          fontSize: 11,
          color: '#475569',
          formatter: (p: { value: number }) => (p.value > 0 ? '+' : '') + axisMoney(p.value),
        },
      },
    ],
  };
  chart.setOption(option);
  if (onClickCategory) {
    chart.on('click', (p: { name?: string }) => {
      if (p.name) onClickCategory(p.name);
    });
  }
  return { resize: () => chart.resize(), dispose: () => chart.dispose() };
}

/** 3. 多年度 1~12 月叠加趋势图。 */
export function initMultiYearChart(
  container: HTMLElement,
  seriesList: YearMonthlySeries[],
  metric: 'expense' | 'income',
): CompareChartHandle {
  const chart = echarts.init(container);
  const months = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

  const option = {
    animation: false,
    grid: { left: 56, right: 20, top: 38, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      formatter: (ps: { axisValue: string; seriesName: string; value: number | null; color: string }[]) => {
        if (!ps.length) return '';
        const lines = [`<strong>${escHTML(ps[0].axisValue)}</strong>`];
        for (const p of ps) {
          if (p.value == null) continue;
          lines.push(`<span style="color:${p.color}">●</span> ${escHTML(p.seriesName)}：${money(p.value)}`);
        }
        return lines.join('<br/>');
      },
    },
    legend: { top: 0, textStyle: { color: '#64748b', fontSize: 12 } },
    xAxis: {
      type: 'category',
      data: months,
      axisLabel: { fontSize: 11, color: '#64748b' },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#eef2f7' } },
      axisLabel: { color: '#94a3b8', formatter: (v: number) => axisMoney(v) },
    },
    series: seriesList.map((yr, idx) => ({
      name: `${yr.year}年`,
      type: 'line',
      data: metric === 'expense' ? yr.expense : yr.income,
      smooth: 0.15,
      symbolSize: idx === 0 ? 6 : 4,
      lineStyle: { width: idx === 0 ? 2.8 : 1.8, color: YEAR_PALETTE[idx % YEAR_PALETTE.length] },
      itemStyle: { color: YEAR_PALETTE[idx % YEAR_PALETTE.length] },
    })),
  };
  chart.setOption(option);
  return { resize: () => chart.resize(), dispose: () => chart.dispose() };
}

/** 4. 行程并排对比柱状图（各行程分类构成堆叠/分组柱状图）。 */
export function initTripCompareChart(container: HTMLElement, trips: TripRow[]): CompareChartHandle {
  const chart = echarts.init(container);
  // 收集各行程出现过的 Top 分类（最多 6 个，其余归“其他”）
  const catTotals = new Map<string, number>();
  for (const t of trips) {
    for (const c of t.categories) catTotals.set(c.name, (catTotals.get(c.name) ?? 0) + c.amount);
  }
  const topCats = [...catTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k]) => k);
  const topSet = new Set(topCats);
  const hasOther = catTotals.size > 6;
  const catOrder = hasOther ? [...topCats, '其他'] : topCats;
  const colors = ['#6366f1', '#e0563a', '#2a9d5f', '#f59e0b', '#06b6d4', '#8b5cf6', '#94a3b8'];

  const series = catOrder.map((cat, idx) => ({
    name: cat,
    type: 'bar',
    stack: 'total',
    barMaxWidth: 42,
    itemStyle: { color: colors[idx % colors.length] },
    data: trips.map((t) => {
      if (cat !== '其他') return t.categories.find((x) => x.name === cat)?.amount ?? 0;
      return t.categories.filter((x) => !topSet.has(x.name)).reduce((s, x) => s + x.amount, 0);
    }),
  }));

  const option = {
    animation: false,
    grid: { left: 56, right: 20, top: 38, bottom: 34 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (ps: { axisValue: string; seriesName: string; value: number; color: string }[]) => {
        if (!ps.length) return '';
        const tot = ps.reduce((s, p) => s + (p.value || 0), 0);
        const lines = [`<strong>${escHTML(ps[0].axisValue)}</strong>（合计 ${money(tot)}）`];
        for (const p of ps) {
          if (!p.value) continue;
          const pct = tot > 0 ? ((p.value / tot) * 100).toFixed(1) : '0.0';
          lines.push(`<span style="color:${p.color}">●</span> ${escHTML(p.seriesName)}：${money(p.value)} (${pct}%)`);
        }
        return lines.join('<br/>');
      },
    },
    legend: { top: 0, textStyle: { color: '#64748b', fontSize: 12 } },
    xAxis: {
      type: 'category',
      data: trips.map((t) => t.trip),
      axisLabel: { fontSize: 12, color: '#334155' },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#eef2f7' } },
      axisLabel: { color: '#94a3b8', formatter: (v: number) => axisMoney(v) },
    },
    series,
  };
  chart.setOption(option);
  return { resize: () => chart.resize(), dispose: () => chart.dispose() };
}

/** 5. 周一~周日 日均支出柱状图（区分工作日/周末配色）。 */
export function initDowChart(container: HTMLElement, cmp: WeekdayComparison): CompareChartHandle {
  const chart = echarts.init(container);
  const option = {
    animation: false,
    grid: { left: 56, right: 20, top: 24, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (ps: { dataIndex: number }[]) => {
        if (!ps.length) return '';
        const d = cmp.byDow[ps[0].dataIndex];
        return [
          `<strong>${escHTML(d.label)}</strong>（共 ${d.days} 天）`,
          `日均支出：${money(d.dailyAvg)}`,
          `累计支出：${money(d.total)}`,
          `消费笔数：${d.count} 笔`,
        ].join('<br/>');
      },
    },
    xAxis: {
      type: 'category',
      data: cmp.byDow.map((d) => d.label),
      axisLabel: { fontSize: 12, color: '#334155' },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#eef2f7' } },
      axisLabel: { color: '#94a3b8', formatter: (v: number) => axisMoney(v) },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 34,
        data: cmp.byDow.map((d, i) => ({
          value: d.dailyAvg,
          itemStyle: {
            color: i >= 5 ? '#e0563a' : '#6366f1',
            borderRadius: [6, 6, 0, 0],
          },
        })),
        label: {
          show: true,
          position: 'top',
          fontSize: 11,
          color: '#475569',
          formatter: (p: { value: number }) => axisMoney(p.value),
        },
      },
    ],
  };
  chart.setOption(option);
  return { resize: () => chart.resize(), dispose: () => chart.dispose() };
}
