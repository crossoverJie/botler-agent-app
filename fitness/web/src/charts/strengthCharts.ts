import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { sortedBody } from '../data';
import type { StrengthSplit } from '../types';
import { splitColor, splitLabel } from '../utils/colors';
import { startOfWeek, fmt } from '../utils/date';
import type { ExerciseSummary, StrengthSessionPoint } from '../utils/trainingStats';

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  CanvasRenderer,
]);

let weeklyChart: echarts.ECharts | null = null;
let exerciseChart: echarts.ECharts | null = null;
let bodyChart: echarts.ECharts | null = null;
let resizeHandler: (() => void) | null = null;

export function cleanupStrengthCharts(): void {
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler);
    resizeHandler = null;
  }
  weeklyChart?.dispose();
  exerciseChart?.dispose();
  bodyChart?.dispose();
  weeklyChart = null;
  exerciseChart = null;
  bodyChart = null;
}

function attachResize(): void {
  if (resizeHandler) return;
  resizeHandler = () => {
    weeklyChart?.resize();
    exerciseChart?.resize();
    bodyChart?.resize();
  };
  window.addEventListener('resize', resizeHandler);
}

/** 周维度分化容量堆叠柱 + 组数折线 */
export function renderWeeklyVolumeChart(el: HTMLElement, sessions: StrengthSessionPoint[]): void {
  weeklyChart?.dispose();
  weeklyChart = echarts.init(el);
  attachResize();

  const weekMap = new Map<
    string,
    { splits: Record<StrengthSplit, number>; sets: number; count: number }
  >();

  for (const s of sessions) {
    const dt = new Date(`${s.date}T00:00:00`);
    const wkKey = fmt(startOfWeek(dt));
    let bucket = weekMap.get(wkKey);
    if (!bucket) {
      bucket = {
        splits: { push: 0, pull: 0, legs: 0, shoulder: 0, core: 0, other: 0 },
        sets: 0,
        count: 0,
      };
      weekMap.set(wkKey, bucket);
    }
    bucket.splits[s.split] += s.volumeKg;
    bucket.sets += s.doneSets;
    bucket.count += 1;
  }

  const weeks = [...weekMap.keys()].sort();
  const labels = weeks.map((w) => w.slice(5));
  const splitKeys: StrengthSplit[] = ['push', 'pull', 'legs', 'shoulder', 'core', 'other'];
  const activeSplits = splitKeys.filter((k) =>
    weeks.some((w) => (weekMap.get(w)?.splits[k] ?? 0) > 0),
  );

  const series: Record<string, unknown>[] = activeSplits.map((k) => ({
    name: splitLabel(k),
    type: 'bar',
    stack: 'vol',
    barMaxWidth: 26,
    itemStyle: { color: splitColor(k) },
    data: weeks.map((w) => Number(((weekMap.get(w)?.splits[k] ?? 0) / 1000).toFixed(2))),
  }));

  series.push({
    name: '周完成组数',
    type: 'line',
    yAxisIndex: 1,
    symbolSize: 5,
    lineStyle: { width: 2, color: '#0f172a' },
    itemStyle: { color: '#0f172a' },
    data: weeks.map((w) => weekMap.get(w)?.sets ?? 0),
  });

  weeklyChart.setOption({
    animation: false,
    grid: { left: 48, right: 48, top: 40, bottom: 34 },
    legend: { top: 4, textStyle: { fontSize: 11, color: '#64748b' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: { fontSize: 11, color: '#64748b' },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    },
    yAxis: [
      {
        type: 'value',
        name: '容量(t)',
        nameTextStyle: { color: '#94a3b8' },
        splitLine: { lineStyle: { color: '#eef2f7' } },
        axisLabel: { color: '#94a3b8' },
      },
      {
        type: 'value',
        name: '组数',
        nameTextStyle: { color: '#94a3b8' },
        splitLine: { show: false },
        axisLabel: { color: '#94a3b8' },
      },
    ],
    series,
  });
}

/** 单动作渐进超负荷曲线（估算 1RM + 最大重量 + 动作容量；自重动作展示最高次数与总次数） */
export function renderExerciseProgressChart(el: HTMLElement, ex: ExerciseSummary | null): void {
  exerciseChart?.dispose();
  exerciseChart = echarts.init(el);
  attachResize();

  if (!ex || !ex.history.length) {
    exerciseChart.setOption({
      title: { text: '暂无训练数据', left: 'center', top: 'middle', textStyle: { color: '#94a3b8', fontSize: 13 } },
    });
    return;
  }

  const dates = ex.history.map((h) => h.date.slice(5));

  if (ex.isBodyweightOnly) {
    exerciseChart.setOption({
      animation: false,
      grid: { left: 48, right: 48, top: 40, bottom: 34 },
      legend: { top: 4, textStyle: { fontSize: 11, color: '#64748b' } },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: dates,
        axisLabel: { fontSize: 11, color: '#64748b' },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
      },
      yAxis: [
        {
          type: 'value',
          name: '单组最高(次)',
          nameTextStyle: { color: '#94a3b8' },
          splitLine: { lineStyle: { color: '#eef2f7' } },
          axisLabel: { color: '#94a3b8' },
        },
        {
          type: 'value',
          name: '总次数',
          nameTextStyle: { color: '#94a3b8' },
          splitLine: { show: false },
          axisLabel: { color: '#94a3b8' },
        },
      ],
      series: [
        {
          name: '总次数',
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: 20,
          itemStyle: { color: 'rgba(139,92,246,0.22)', borderRadius: [3, 3, 0, 0] },
          data: ex.history.map((h) => h.totalReps),
        },
        {
          name: '单组最高次数',
          type: 'line',
          symbolSize: 6,
          lineStyle: { width: 2, color: '#8b5cf6' },
          itemStyle: { color: '#8b5cf6' },
          data: ex.history.map((h) => h.bestReps),
        },
      ],
    });
    return;
  }

  exerciseChart.setOption({
    animation: false,
    grid: { left: 48, right: 52, top: 40, bottom: 34 },
    legend: { top: 4, textStyle: { fontSize: 11, color: '#64748b' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: dates,
      axisLabel: { fontSize: 11, color: '#64748b' },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    },
    yAxis: [
      {
        type: 'value',
        name: 'kg',
        scale: true,
        nameTextStyle: { color: '#94a3b8' },
        splitLine: { lineStyle: { color: '#eef2f7' } },
        axisLabel: { color: '#94a3b8' },
      },
      {
        type: 'value',
        name: '容量(kg)',
        nameTextStyle: { color: '#94a3b8' },
        splitLine: { show: false },
        axisLabel: { color: '#94a3b8' },
      },
    ],
    series: [
      {
        name: '动作容量(kg)',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 20,
        itemStyle: { color: 'rgba(99,102,241,0.18)', borderRadius: [3, 3, 0, 0] },
        data: ex.history.map((h) => h.volumeKg),
      },
      {
        name: '估算 1RM(kg)',
        type: 'line',
        symbolSize: 6,
        lineStyle: { width: 2.2, color: '#8b5cf6' },
        itemStyle: { color: '#8b5cf6' },
        data: ex.history.map((h) => h.best1RM),
      },
      {
        name: '最大重量(kg)',
        type: 'line',
        symbolSize: 5,
        lineStyle: { width: 1.6, type: 'dashed', color: '#f97316' },
        itemStyle: { color: '#f97316' },
        data: ex.history.map((h) => h.maxWeight),
      },
    ],
  });
}

/** 体重 & 体脂率趋势图 */
export function renderBodyTrendChart(el: HTMLElement): void {
  bodyChart?.dispose();
  bodyChart = echarts.init(el);
  attachResize();

  const body = sortedBody();
  if (!body.length) {
    bodyChart.setOption({
      title: { text: '暂无体测记录', left: 'center', top: 'middle', textStyle: { color: '#94a3b8', fontSize: 13 } },
    });
    return;
  }

  const dates = body.map((b) => b.date.slice(5));
  const weights = body.map((b) => b.weight ?? null);
  const fats = body.map((b) => b.bodyfat ?? null);

  bodyChart.setOption({
    animation: false,
    grid: { left: 48, right: 48, top: 40, bottom: 34 },
    legend: { top: 4, textStyle: { fontSize: 11, color: '#64748b' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: dates,
      axisLabel: { fontSize: 11, color: '#64748b' },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    },
    yAxis: [
      {
        type: 'value',
        name: '体重(kg)',
        scale: true,
        nameTextStyle: { color: '#94a3b8' },
        splitLine: { lineStyle: { color: '#eef2f7' } },
        axisLabel: { color: '#94a3b8' },
      },
      {
        type: 'value',
        name: '体脂(%)',
        scale: true,
        nameTextStyle: { color: '#94a3b8' },
        splitLine: { show: false },
        axisLabel: { color: '#94a3b8', formatter: (v: number) => `${v}%` },
      },
    ],
    series: [
      {
        name: '体重(kg)',
        type: 'line',
        smooth: true,
        connectNulls: true,
        symbolSize: 5,
        lineStyle: { width: 2, color: '#0ea5e9' },
        itemStyle: { color: '#0ea5e9' },
        data: weights,
      },
      {
        name: '体脂率(%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        connectNulls: true,
        symbolSize: 5,
        lineStyle: { width: 2, color: '#10b981' },
        itemStyle: { color: '#10b981' },
        data: fats,
      },
    ],
  });
}
