import { allActivityDates, config } from '../data';
import { setState, state, type YearMetric } from '../state';
import { h } from '../utils/dom';
import { fmt, getMonthMatrix } from '../utils/date';
import { fmtShortDuration, fmtVolume } from '../utils/format';
import { computeDaySummary } from '../utils/trainingStats';
import { buildScopeMusclePanel } from '../components/scopeMusclePanel';

function lerpColor(t: number, start: [number, number, number], end: [number, number, number]): string {
  const c = Math.max(0, Math.min(1, t));
  const r = Math.round(start[0] + c * (end[0] - start[0]));
  const g = Math.round(start[1] + c * (end[1] - start[1]));
  const b = Math.round(start[2] + c * (end[2] - start[2]));
  return `rgb(${r},${g},${b})`;
}

function cellHeatColor(metric: YearMetric, value: number, target: number): string {
  if (value <= 0) return '#eef2f7';
  const t = Math.min(value / target, 1.5) / 1.5;
  if (metric === 'strength') return lerpColor(t, [237, 233, 254], [124, 58, 237]); // 浅紫 -> 深紫
  if (metric === 'run') return lerpColor(t, [209, 250, 229], [16, 185, 129]); // 浅绿 -> 深绿
  return lerpColor(t, [224, 231, 255], [79, 70, 229]); // 浅靛蓝 -> 深靛蓝（综合时长）
}

const METRICS: { key: YearMetric; label: string; hint: string }[] = [
  { key: 'activity', label: '综合活跃（时长）', hint: '颜色越深当日总训练时长越多（跑步+力量+有氧）' },
  { key: 'strength', label: '力量容量', hint: '颜色越深当日力量训练容量越大' },
  { key: 'run', label: '跑步里程', hint: '颜色越深当日跑步里程越多' },
];

export function renderYear(): HTMLElement {
  const year = state.selectedDate.getFullYear();
  const metric = state.yearMetric;
  const dailyRunGoal = (config.targets.weeklyKm || 30) / 7;
  const meta = METRICS.find((m) => m.key === metric) ?? METRICS[0];

  const yearDates = allActivityDates().filter((ds) => ds.startsWith(`${year}-`));
  const { el: musclePanel, highlightedDates } = buildScopeMusclePanel(`${year} 年`, yearDates);

  const calWrap = h('div', { class: 'cal-main' });

  const switcher = h('div', { class: 'seg-group' });
  for (const m of METRICS) {
    switcher.append(
      h(
        'button',
        {
          class: `seg-btn${metric === m.key ? ' active' : ''}`,
          onclick: () => setState({ yearMetric: m.key }),
        },
        [m.label],
      ),
    );
  }

  calWrap.append(
    h('div', { class: 'view-head-row' }, [
      h('div', {}, [
        h('div', { class: 'view-title' }, [`${year} 年训练热力图`]),
        h('div', { class: 'view-hint' }, [`${meta.hint} · 点击某月进入月视图 · 点击右侧部位高亮该年训练日`]),
      ]),
      switcher,
    ]),
  );

  const grid = h('div', { class: 'year-grid' });
  for (let m = 0; m < 12; m++) {
    const monthDate = new Date(year, m, 1);
    const matrix = getMonthMatrix(year, m);
    const mini = h('div', { class: 'mini-month', onclick: () => setState({ selectedDate: monthDate, view: 'month' }) }, [
      h('div', { class: 'mini-title' }, [`${m + 1}月`]),
    ]);
    const cells = h('div', { class: 'mini-grid' });
    for (const week of matrix) {
      for (const d of week) {
        const dateStr = fmt(d);
        const sum = computeDaySummary(dateStr, 'all');
        const inMonth = d.getMonth() === m;
        let val = 0;
        let target = 1;
        let tip = dateStr;
        if (metric === 'run') {
          val = sum.runKm;
          target = dailyRunGoal;
          if (val > 0) tip = `${dateStr} · 跑步 ${val.toFixed(2)} km`;
        } else if (metric === 'strength') {
          val = sum.strengthVolumeKg || (sum.strengthDurationS > 0 ? 1500 : 0);
          target = 10000;
          if (sum.strengthCount > 0) {
            tip = `${dateStr} · 力量 ${sum.strengthVolumeKg ? fmtVolume(sum.strengthVolumeKg) : fmtShortDuration(sum.strengthDurationS)}`;
          }
        } else {
          val = sum.totalDurationS / 60;
          target = 75;
          if (sum.hasAny) {
            const parts: string[] = [];
            if (sum.runKm > 0) parts.push(`跑 ${sum.runKm.toFixed(1)}km`);
            if (sum.strengthCount > 0) parts.push(`力量 ${sum.strengthVolumeKg ? fmtVolume(sum.strengthVolumeKg) : fmtShortDuration(sum.strengthDurationS)}`);
            if (sum.cardioCount > 0) parts.push(`有氧 ${fmtShortDuration(sum.cardioDurationS)}`);
            tip = `${dateStr} · ${parts.join(' / ')}`;
          }
        }

        let bg = val > 0 && inMonth ? cellHeatColor(metric, val, target) : '';
        if (highlightedDates && inMonth) {
          bg = highlightedDates.has(dateStr) ? '#7c3aed' : '#eef2f7';
        }

        const cell = h(
          'span',
          {
            class: `mini-cell${inMonth ? '' : ' out'}`,
            title: tip,
            style: bg ? `background:${bg}` : '',
          },
          [],
        );
        cells.append(cell);
      }
    }
    mini.append(cells);
    grid.append(mini);
  }
  calWrap.append(grid);

  return h('div', { class: 'view year-view with-muscle-side' }, [calWrap, musclePanel]);
}
