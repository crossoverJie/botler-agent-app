import { state } from '../state';
import { h } from '../utils/dom';
import { fmtKm, fmtShortDuration, fmtVolume } from '../utils/format';
import { CARDIO_COLOR, STRENGTH_COLOR, XUNJI_RUN_COLOR, surfaceColor } from '../utils/colors';
import { fmt, getWeekDates } from '../utils/date';
import { matches, type Filters } from '../utils/stats';
import { computeDaySummary, dayTrainingSessions } from '../utils/trainingStats';
import { openDrawer } from '../components/drawer';
import { buildScopeMusclePanel } from '../components/scopeMusclePanel';

function filters(): Filters {
  return { surface: state.surface, mode: state.mode };
}

export function renderWeek(): HTMLElement {
  const days = getWeekDates(state.selectedDate);
  const weekDates = days.map(fmt);
  const todayStr = fmt(new Date());
  const cat = state.category;
  const f = filters();

  const { el: musclePanel, highlightedDates } = buildScopeMusclePanel('本周', weekDates, 16);

  const calWrap = h('div', { class: 'cal-main' });
  calWrap.append(h('div', { class: 'view-title' }, ['本周训练']));
  calWrap.append(
    h('div', { class: 'view-hint' }, [
      '点击某天查看当日明细 · 绿=路跑 · 橙=越野 · 紫=力量 · 蓝=有氧 · 点击下方人体部位可高亮对应天',
    ]),
  );

  const grid = h('div', { class: 'week-grid' });
  for (const d of days) {
    const dateStr = fmt(d);
    const rec = state.records.get(dateStr) ?? null;
    const sum = computeDaySummary(dateStr, cat, f);
    const isToday = dateStr === todayStr;
    const isHit = highlightedDates != null && highlightedDates.has(dateStr);
    const isDim = highlightedDates != null && !isHit;

    const col = h(
      'div',
      {
        class: `week-col${isToday ? ' today' : ''}${sum.hasAny ? ' has-data' : ''}${
          isHit ? ' muscle-hit-cell' : ''
        }${isDim ? ' muscle-dim-cell' : ''}`,
      },
      [
        h('div', { class: 'week-date' }, [
          h('span', { class: 'wd' }, [['一', '二', '三', '四', '五', '六', '日'][d.getDay() === 0 ? 6 : d.getDay() - 1]]),
          h('span', { class: 'dnum' }, [String(d.getDate())]),
        ]),
      ],
    );

    if (sum.hasAny) {
      if ((cat === 'all' || cat === 'run') && rec) {
        for (const r of rec.runs.filter((x) => matches(x, f))) {
          col.append(
            h('div', { class: 'week-run' }, [
              h('span', { class: 'wr-dot', style: `background:${surfaceColor(r.surface)}` }, []),
              h('span', { class: 'wr-name' }, [r.name || (r.surface === 'road' ? '路跑' : '越野')]),
              h('span', { class: 'wr-km' }, [`${fmtKm(r.distanceKm)}km`]),
            ]),
          );
        }
      }

      const sessions = dayTrainingSessions(dateStr, false);
      for (const { session: s } of sessions) {
        if (s.kind === 'strength') {
          if (cat !== 'all' && cat !== 'strength') continue;
          const metric = s.volumeKg ? fmtVolume(s.volumeKg) : fmtShortDuration(s.durationS);
          col.append(
            h('div', { class: 'week-run' }, [
              h('span', { class: 'wr-dot', style: `background:${STRENGTH_COLOR}` }, []),
              h('span', { class: 'wr-name', title: s.title }, [s.title]),
              h('span', { class: 'wr-km' }, [metric]),
            ]),
          );
        } else {
          if (cat !== 'all' && cat !== 'cardio') continue;
          const dotColor = s.kind === 'xunji_run' ? XUNJI_RUN_COLOR : CARDIO_COLOR;
          const metric = s.distanceKm ? `${fmtKm(s.distanceKm)}km` : fmtShortDuration(s.durationS);
          col.append(
            h('div', { class: 'week-run' }, [
              h('span', { class: 'wr-dot', style: `background:${dotColor}` }, []),
              h('span', { class: 'wr-name', title: s.title }, [s.title]),
              h('span', { class: 'wr-km' }, [metric]),
            ]),
          );
        }
      }

      let footVal = '';
      let footUnit = '';
      if (cat === 'run') {
        footVal = fmtKm(sum.runKm);
        footUnit = 'km';
      } else if (cat === 'strength') {
        footVal = sum.strengthVolumeKg ? fmtVolume(sum.strengthVolumeKg) : fmtShortDuration(sum.strengthDurationS);
      } else if (cat === 'cardio') {
        footVal = fmtShortDuration(sum.cardioDurationS);
      } else {
        footVal = fmtShortDuration(sum.totalDurationS);
        footUnit = sum.totalCalories ? `${Math.round(sum.totalCalories)} kcal` : '';
      }

      col.append(
        h('div', { class: 'week-total' }, [
          h('span', { class: 'wt-kcal' }, [footVal]),
          footUnit ? h('span', { class: 'wt-unit' }, [footUnit]) : document.createTextNode(''),
        ]),
      );
      col.addEventListener('click', () => openDrawer(dateStr));
    } else {
      col.append(h('div', { class: 'week-empty' }, ['—']));
    }
    grid.append(col);
  }
  calWrap.append(grid);

  return h('div', { class: 'view week-view with-muscle-bottom' }, [calWrap, musclePanel]);
}
