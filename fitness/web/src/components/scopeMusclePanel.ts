import { setState, state } from '../state';
import { h } from '../utils/dom';
import {
  ALL_MUSCLES,
  MUSCLE_META,
  computeMuscleLoads,
  type MuscleId,
  type MuscleLoadMap,
} from '../utils/muscleMap';
import { renderBodyMap, renderMusclePills } from './bodyMap';

export interface ScopeMusclePanelResult {
  el: HTMLElement;
  loads: MuscleLoadMap;
  highlightedDates: Set<string> | null;
}

/**
 * 周期肌群热力侧栏（用于月视图 / 周视图 / 年视图）。
 * - 展示该周期内练到的所有肌群热力人体图（含跑步/楼梯开关）
 * - 点击任意部位，返回 highlightedDates 供日历反选高亮对应日期
 */
export function buildScopeMusclePanel(
  scopeTitle: string,
  dates: string[],
  maxRefScore?: number,
): ScopeMusclePanelResult {
  const includeCardio = state.includeCardioMuscles;
  const loads = computeMuscleLoads(dates, includeCardio);
  const sel: MuscleId | null = state.selectedMuscle;
  const coveredCount = ALL_MUSCLES.filter((m) => loads[m].score > 0).length;

  const highlightedDates = sel ? loads[sel].dates : null;

  const toggleBtn = h(
    'button',
    {
      class: `bm-cardio-toggle${includeCardio ? ' on' : ''}`,
      title: '切换是否叠加跑步/楼梯等有氧对下肢肌群的刺激',
      onclick: () => setState({ includeCardioMuscles: !includeCardio }),
    },
    [includeCardio ? '✓ 含跑步/楼梯' : '仅力量训练'],
  );

  const head = h('div', { class: 'smp-head' }, [
    h('div', {}, [
      h('div', { class: 'smp-title' }, [`${scopeTitle} · 肌群覆盖`]),
      h('div', { class: 'smp-sub' }, [`已覆盖 ${coveredCount}/${ALL_MUSCLES.length} 个肌群`]),
    ]),
    toggleBtn,
  ]);

  const bodyMapEl = renderBodyMap({
    mode: 'heat',
    loads,
    selectedMuscle: sel,
    onSelectMuscle: (m) => setState({ selectedMuscle: m }),
    size: 'standard',
    maxRefScore,
  });

  const filterBar = sel
    ? h('div', { class: 'smp-filter-banner' }, [
        h('span', {}, [
          `已筛选：`,
          h('b', {}, [MUSCLE_META[sel].label]),
          `（${loads[sel].dates.size} 天）`,
        ]),
        h(
          'button',
          {
            class: 'smp-clear-btn',
            onclick: () => setState({ selectedMuscle: null }),
          },
          ['清除'],
        ),
      ])
    : document.createTextNode('');

  const pills = renderMusclePills(
    loads,
    sel,
    (m) => setState({ selectedMuscle: m }),
    14,
  );

  const el = h('aside', { class: 'scope-muscle-panel' }, [
    head,
    bodyMapEl,
    filterBar,
    pills,
  ]);

  return { el, loads, highlightedDates };
}
