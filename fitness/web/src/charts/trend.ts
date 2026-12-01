import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  LegendComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { allActivityDates, sortedRecords } from '../data';
import { state } from '../state';
import { CARDIO_COLOR, STRENGTH_COLOR } from '../utils/colors';
import { matches } from '../utils/stats';
import { computeDaySummary } from '../utils/trainingStats';

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  LegendComponent,
  CanvasRenderer,
]);

let chart: echarts.ECharts | null = null;

export function initTrend(container: HTMLElement): void {
  chart = echarts.init(container);
  window.addEventListener('resize', () => chart?.resize());
}

export function updateTrend(): void {
  if (!chart) return;

  const f = { surface: state.surface, mode: state.mode };
  const cat = state.view === 'races' ? 'run' : state.category;

  if (cat === 'run') {
    const recs = sortedRecords();
    const dates: string[] = [];
    const roadKm: number[] = [];
    const trailKm: number[] = [];
    const pace: (number | null)[] = [];

    for (const rec of recs) {
      dates.push(rec.date);
      let road = 0;
      let trail = 0;
      let dist = 0;
      let dur = 0;
      for (const r of rec.runs) {
        if (!matches(r, f)) continue;
        if (r.surface === 'road') road += r.distanceKm;
        else trail += r.distanceKm;
        dist += r.distanceKm;
        dur += r.durationS;
      }
      roadKm.push(Number(road.toFixed(2)));
      trailKm.push(Number(trail.toFixed(2)));
      pace.push(dist > 0 && dur > 0 ? Number((dur / dist / 60).toFixed(2)) : null);
    }

    const n = dates.length;
    const startPct = n > 90 ? ((n - 90) / n) * 100 : 0;

    chart.setOption(
      {
        animation: false,
        grid: { left: 52, right: 52, top: 40, bottom: 64 },
        legend: { top: 4, textStyle: { fontSize: 11, color: '#64748b' } },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        xAxis: {
          type: 'category',
          data: dates,
          axisLabel: { fontSize: 11, color: '#64748b' },
          axisLine: { lineStyle: { color: '#cbd5e1' } },
        },
        yAxis: [
          {
            type: 'value',
            name: 'km',
            nameTextStyle: { color: '#94a3b8' },
            splitLine: { lineStyle: { color: '#eef2f7' } },
            axisLabel: { color: '#94a3b8' },
          },
          {
            type: 'value',
            name: '配速',
            nameTextStyle: { color: '#94a3b8' },
            splitLine: { show: false },
            axisLabel: { color: '#94a3b8', formatter: (v: number) => `${v}'` },
          },
        ],
        dataZoom: [
          { type: 'inside', start: startPct, end: 100 },
          {
            type: 'slider',
            start: startPct,
            end: 100,
            height: 20,
            bottom: 12,
            borderColor: '#e2e8f0',
            fillerColor: 'rgba(99,102,241,0.12)',
            handleStyle: { color: '#6366f1' },
            textStyle: { color: '#94a3b8' },
          },
        ],
        series: [
          { name: '路跑', type: 'bar', stack: 'km', data: roadKm, barMaxWidth: 18, itemStyle: { color: '#10b981' } },
          { name: '越野', type: 'bar', stack: 'km', data: trailKm, barMaxWidth: 18, itemStyle: { color: '#f59e0b' } },
          {
            name: '配速',
            type: 'line',
            yAxisIndex: 1,
            data: pace,
            connectNulls: false,
            symbolSize: 4,
            lineStyle: { width: 1.5, color: '#6366f1' },
            itemStyle: { color: '#6366f1' },
          },
        ],
      },
      true,
    );
    return;
  }

  if (cat === 'strength') {
    const dates: string[] = [];
    const volT: number[] = [];
    const sets: number[] = [];

    for (const ds of allActivityDates()) {
      const sum = computeDaySummary(ds, 'strength', f);
      if (sum.strengthCount <= 0) continue;
      dates.push(ds);
      volT.push(Number((sum.strengthVolumeKg / 1000).toFixed(2)));
      sets.push(sum.strengthSets);
    }

    const n = dates.length;
    const startPct = n > 45 ? ((n - 45) / n) * 100 : 0;

    chart.setOption(
      {
        animation: false,
        grid: { left: 52, right: 52, top: 40, bottom: 64 },
        legend: { top: 4, textStyle: { fontSize: 11, color: '#64748b' } },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        xAxis: {
          type: 'category',
          data: dates,
          axisLabel: { fontSize: 11, color: '#64748b' },
          axisLine: { lineStyle: { color: '#cbd5e1' } },
        },
        yAxis: [
          {
            type: 'value',
            name: '容量(吨)',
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
        dataZoom: [
          { type: 'inside', start: startPct, end: 100 },
          {
            type: 'slider',
            start: startPct,
            end: 100,
            height: 20,
            bottom: 12,
            borderColor: '#e2e8f0',
            fillerColor: 'rgba(139,92,246,0.14)',
            handleStyle: { color: STRENGTH_COLOR },
            textStyle: { color: '#94a3b8' },
          },
        ],
        series: [
          {
            name: '总容量(t)',
            type: 'bar',
            data: volT,
            barMaxWidth: 18,
            itemStyle: { color: STRENGTH_COLOR, borderRadius: [3, 3, 0, 0] },
          },
          {
            name: '完成组数',
            type: 'line',
            yAxisIndex: 1,
            data: sets,
            symbolSize: 4,
            lineStyle: { width: 1.5, color: '#f97316' },
            itemStyle: { color: '#f97316' },
          },
        ],
      },
      true,
    );
    return;
  }

  // 'all' 或 'cardio'：每日训练时长堆叠柱（分钟）+ 热量折线
  const dates: string[] = [];
  const runMin: number[] = [];
  const strengthMin: number[] = [];
  const cardioMin: number[] = [];
  const calories: (number | null)[] = [];

  for (const ds of allActivityDates()) {
    const sum = computeDaySummary(ds, cat, f);
    if (!sum.hasAny) continue;
    dates.push(ds);
    runMin.push(Math.round(sum.runDurationS / 60));
    strengthMin.push(Math.round(sum.strengthDurationS / 60));
    cardioMin.push(Math.round(sum.cardioDurationS / 60));
    calories.push(sum.totalCalories > 0 ? Math.round(sum.totalCalories) : null);
  }

  const n = dates.length;
  const startPct = n > 60 ? ((n - 60) / n) * 100 : 0;

  const series: Record<string, unknown>[] = [];
  if (cat === 'all') {
    series.push(
      { name: '跑步(分)', type: 'bar', stack: 'min', data: runMin, barMaxWidth: 16, itemStyle: { color: '#10b981' } },
      { name: '力量(分)', type: 'bar', stack: 'min', data: strengthMin, barMaxWidth: 16, itemStyle: { color: STRENGTH_COLOR } },
    );
  }
  series.push(
    { name: '有氧(分)', type: 'bar', stack: 'min', data: cardioMin, barMaxWidth: 16, itemStyle: { color: CARDIO_COLOR } },
    {
      name: '运动消耗(kcal)',
      type: 'line',
      yAxisIndex: 1,
      data: calories,
      connectNulls: true,
      symbolSize: 3,
      lineStyle: { width: 1.5, color: '#f59e0b' },
      itemStyle: { color: '#f59e0b' },
    },
  );

  chart.setOption(
    {
      animation: false,
      grid: { left: 52, right: 56, top: 40, bottom: 64 },
      legend: { top: 4, textStyle: { fontSize: 11, color: '#64748b' } },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: {
        type: 'category',
        data: dates,
        axisLabel: { fontSize: 11, color: '#64748b' },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
      },
      yAxis: [
        {
          type: 'value',
          name: '时长(分)',
          nameTextStyle: { color: '#94a3b8' },
          splitLine: { lineStyle: { color: '#eef2f7' } },
          axisLabel: { color: '#94a3b8' },
        },
        {
          type: 'value',
          name: 'kcal',
          nameTextStyle: { color: '#94a3b8' },
          splitLine: { show: false },
          axisLabel: { color: '#94a3b8' },
        },
      ],
      dataZoom: [
        { type: 'inside', start: startPct, end: 100 },
        {
          type: 'slider',
          start: startPct,
          end: 100,
          height: 20,
          bottom: 12,
          borderColor: '#e2e8f0',
          fillerColor: 'rgba(99,102,241,0.12)',
          handleStyle: { color: '#6366f1' },
          textStyle: { color: '#94a3b8' },
        },
      ],
      series,
    },
    true,
  );
}
