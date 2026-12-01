import * as echarts from 'echarts/core';
import { PieChart } from 'echarts/charts';
import { TooltipComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { CategoryNode } from '../types';
import { money, escHTML } from '../utils/format';

echarts.use([PieChart, TooltipComponent, LegendComponent, CanvasRenderer]);

export interface ChartCtl {
  resize(): void;
  /** 重新套用 option(切换金额屏蔽后刷新 tooltip/label)。 */
  render(): void;
}

export function initIncomeDonut(container: HTMLElement, cats: CategoryNode[]): ChartCtl {
  const chart = echarts.init(container);
  // 收入通常只有一个一级分类「收入」,真正构成在二级(工资/软件外包/…)。
  // 与「分类占比(净支出)」对应:有二级就展平到二级,否则用一级本身。
  const data = cats
    .flatMap((c) =>
      c.children.length
        ? c.children.map((ch) => ({ name: ch.name, value: Math.max(ch.amount, 0) }))
        : [{ name: c.name, value: Math.max(c.amount, 0) }],
    )
    .filter((d) => d.value > 0);
  if (!data.length) {
    chart.setOption({
      title: { text: '暂无收入', left: 'center', top: 'center', textStyle: { color: '#94a3b8', fontSize: 12, fontWeight: 'normal' } },
    });
    return { resize: () => chart.resize(), render: () => chart.setOption(chart.getOption()) };
  }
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
        radius: ['42%', '66%'],
        center: ['50%', '42%'],
        data,
        // 工资占比极大,其余收入(广告/兼职)占比不足 0.2%,若只画饼会被挤压成看不见的细缝。
        // 标注每个分类名,即便占比极小也用引导线把名字拉到外侧,保证四种收入都能被看见。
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
  return { resize: () => chart.resize(), render: () => chart.setOption(option) };
}
