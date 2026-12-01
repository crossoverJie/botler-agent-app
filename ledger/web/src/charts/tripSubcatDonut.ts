import * as echarts from 'echarts/core';
import { PieChart } from 'echarts/charts';
import { TooltipComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { TripRow } from '../types';
import { money, escHTML } from '../utils/format';

echarts.use([PieChart, TooltipComponent, LegendComponent, CanvasRenderer]);

export interface TripDonutCtl {
  resize(): void;
  render(): void;
  dispose(): void;
}

/** 行程二级分类占比环形图(扁平化所有一级下的二级分类)。 */
export function initTripSubcatDonut(container: HTMLElement, t: TripRow): TripDonutCtl {
  const chart = echarts.init(container);
  const data = t.subCategories
    .flatMap((g) => g.children.map((c) => ({ name: c.name, value: Math.max(c.amount, 0) })))
    .filter((d) => d.value > 0);
  const option = {
    tooltip: {
      trigger: 'item',
      formatter: (p: { name: string; value: number; percent: number }) =>
        `${escHTML(p.name)}<br/>${money(p.value)} (${p.percent}%)`,
    },
    legend: { type: 'scroll', bottom: 0, textStyle: { color: '#64748b', fontSize: 11 } },
    series: [
      {
        type: 'pie',
        radius: ['40%', '64%'],
        center: ['50%', '42%'],
        data,
        label: {
          show: true,
          formatter: (p: { name: string; value: number; percent: number }) =>
            `${p.name} ${p.percent}%`,
          color: '#334155',
          fontSize: 11,
        },
        labelLine: { show: true, length: 12, length2: 10 },
        labelLayout: { hideOverlap: false },
        itemStyle: { borderColor: '#fff', borderWidth: 2 },
      },
    ],
  };
  chart.setOption(option);
  return {
    resize: () => chart.resize(),
    render: () => chart.setOption(option),
    dispose: () => chart.dispose(),
  };
}
