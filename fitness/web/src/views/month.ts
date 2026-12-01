import { state, setState } from '../state';
import { h } from '../utils/dom';
import { fmtKm, fmtShortDuration, fmtVolume } from '../utils/format';
import { CARDIO_COLOR, STRENGTH_COLOR } from '../utils/colors';
import { fmt, getMonthMatrix, isSameMonth, monthLabel, weekdayHeaders } from '../utils/date';
import { computeDaySummary } from '../utils/trainingStats';
import { openDrawer } from '../components/drawer';
import { buildScopeMusclePanel } from '../components/scopeMusclePanel';

function onCellClick(d: Date, inMonth: boolean): void {
  if (!inMonth) {
    setState({ selectedDate: d });
    return;
  }
  openDrawer(fmt(d));
}

export function renderMonth(): HTMLElement {
  const d = state.selectedDate;
  const year = d.getFullYear();
  const month = d.getMonth();
  const matrix = getMonthMatrix(year, month);
  const cat = state.category;
  const f = { surface: state.surface, mode: state.mode };

  // 本月所有日期（用于聚合本月肌群热力图）
  const monthDates: string[] = [];
  for (const week of matrix) {
    for (const cellDate of week) {
      if (isSameMonth(cellDate, year, month)) monthDates.push(fmt(cellDate));
    }
  }
  const { el: musclePanel, highlightedDates } = buildScopeMusclePanel(monthLabel(d), monthDates);

  const calWrap = h('div', { class: 'cal-main' });
  calWrap.append(h('div', { class: 'view-title' }, [`${monthLabel(d)}`]));
  calWrap.append(
    h('div', { class: 'view-hint' }, [
      '点击日期查看当日明细 · 绿=路跑 · 橙=越野 · 红=参赛 · 紫=力量 · 蓝=有氧 · 点击右侧人体部位可反选日期',
    ]),
  );

  const grid = h('div', { class: 'month-grid' });
  for (const w of weekdayHeaders()) {
    grid.append(h('div', { class: 'wd' }, [w]));
  }

  const todayStr = fmt(new Date());
  for (const week of matrix) {
    for (const cellDate of week) {
      const dateStr = fmt(cellDate);
      const sum = computeDaySummary(dateStr, cat, f);
      const inMonth = isSameMonth(cellDate, year, month);
      const isToday = dateStr === todayStr;
      const isHit = highlightedDates != null && inMonth && highlightedDates.has(dateStr);
      const isDim = highlightedDates != null && inMonth && !isHit;
      const cls = `cell${inMonth ? '' : ' muted'}${sum.hasAny ? ' has-data' : ''}${isToday ? ' today' : ''}${
        isHit ? ' muscle-hit-cell' : ''
      }${isDim ? ' muscle-dim-cell' : ''}`;
      const cell = h('div', { class: cls, onclick: () => onCellClick(cellDate, inMonth) }, [
        h('div', { class: 'date-num' }, [String(cellDate.getDate())]),
      ]);

      if (sum.hasAny) {
        const lines: HTMLElement[] = [];
        if (sum.runCount > 0) {
          const runTxt = sum.runKm > 0 ? `${fmtKm(sum.runKm)} km` : `跑 ${fmtShortDuration(sum.runDurationS)}`;
          lines.push(h('div', { class: 'cell-metric run' }, [runTxt]));
        }
        if (sum.strengthCount > 0) {
          const txt = sum.strengthVolumeKg > 0 ? fmtVolume(sum.strengthVolumeKg) : fmtShortDuration(sum.strengthDurationS);
          lines.push(h('div', { class: 'cell-metric strength' }, [`力量 ${txt}`]));
        }
        if (sum.cardioCount > 0 && lines.length < 2) {
          lines.push(h('div', { class: 'cell-metric cardio' }, [`有氧 ${fmtShortDuration(sum.cardioDurationS)}`]));
        }
        cell.append(h('div', { class: 'cell-metrics' }, lines));

        const dots = h('div', { class: 'dots' });
        if (sum.hasRoad) dots.append(h('span', { class: 'dot', title: '路跑', style: 'background:#10b981' }, []));
        if (sum.hasTrail) dots.append(h('span', { class: 'dot', title: '越野', style: 'background:#f59e0b' }, []));
        if (sum.hasRace) dots.append(h('span', { class: 'dot', title: '参赛', style: 'background:#ef4444' }, []));
        if (sum.strengthCount > 0) dots.append(h('span', { class: 'dot', title: '力量', style: `background:${STRENGTH_COLOR}` }, []));
        if (sum.cardioCount > 0) dots.append(h('span', { class: 'dot', title: '有氧', style: `background:${CARDIO_COLOR}` }, []));
        cell.append(dots);
      } else {
        cell.append(h('div', { class: 'km empty' }, ['—']));
      }
      grid.append(cell);
    }
  }
  calWrap.append(grid);

  return h('div', { class: 'view month-view with-muscle-side' }, [calWrap, musclePanel]);
}
