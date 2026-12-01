import * as echarts from 'echarts';
import type { Bucket } from './types';
import { brain } from './data';

type El = HTMLElement;

export class ChartController {
  private statusEl: El;
  private categoryEl: El;
  private trendEl: El;
  private statusChart?: echarts.ECharts;
  private categoryChart?: echarts.ECharts;
  private trendChart?: echarts.ECharts;

  constructor(targets: { status: El; category: El; trend: El }) {
    this.statusEl = targets.status;
    this.categoryEl = targets.category;
    this.trendEl = targets.trend;
  }

  ensureInit(): void {
    this.statusChart = echarts.init(this.statusEl);
    this.categoryChart = echarts.init(this.categoryEl);
    this.trendChart = echarts.init(this.trendEl);
    window.addEventListener('resize', () => {
      this.statusChart?.resize();
      this.categoryChart?.resize();
      this.trendChart?.resize();
    });
  }

  renderAll(): void {
    this.renderStatus();
    this.renderCategory();
    this.renderTrend();
  }

  private renderStatus(): void {
    const data = brain.statusCounts();
    this.statusChart?.setOption({
      tooltip: { trigger: 'item' },
      legend: { bottom: 0, type: 'scroll', textStyle: { fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['42%', '70%'],
          center: ['50%', '44%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: '#fff', borderWidth: 2 },
          label: { show: false },
          data: data.map((b: Bucket) => ({ name: b.label, value: b.value, itemStyle: { color: b.color } })),
        },
      ],
    });
  }

  private renderCategory(): void {
    const data = brain.categoryCounts().slice().sort((a, b) => a.value - b.value);
    this.categoryChart?.setOption({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 8, right: 16, top: 10, bottom: 6, containLabel: true },
      xAxis: { type: 'value', minInterval: 1 },
      yAxis: {
        type: 'category',
        data: data.map((b) => b.label),
        axisTick: { show: false },
        axisLine: { show: false },
      },
      series: [
        {
          type: 'bar',
          data: data.map((b) => ({ value: b.value, itemStyle: { color: b.color, borderRadius: [0, 4, 4, 0] } })),
          barWidth: '58%',
        },
      ],
    });
  }

  private renderTrend(): void {
    const data = brain.trendMonthly(12);
    this.trendChart?.setOption({
      tooltip: { trigger: 'axis' },
      grid: { left: 8, right: 16, top: 16, bottom: 6, containLabel: true },
      xAxis: {
        type: 'category',
        data: data.map((d) => d.label.slice(2)), // YY-MM
        boundaryGap: false,
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { fontSize: 10, color: '#94a3b8' },
      },
      yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#eef2f7' } } },
      series: [
        {
          type: 'line',
          smooth: true,
          symbol: 'circle',
          symbolSize: 6,
          data: data.map((d) => d.count),
          lineStyle: { width: 2, color: '#7c3aed' },
          itemStyle: { color: '#7c3aed' },
          areaStyle: { color: 'rgba(124,58,237,0.10)' },
        },
      ],
    });
  }
}
