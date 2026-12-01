import { allActivityDates, sortedBody } from '../data';
import { setState, state } from '../state';
import type { StrengthSplit } from '../types';
import {
  cleanupStrengthCharts,
  renderBodyTrendChart,
  renderExerciseProgressChart,
  renderWeeklyVolumeChart,
} from '../charts/strengthCharts';
import { openDrawer } from '../components/drawer';
import { recoveryLabel, renderBodyMap } from '../components/bodyMap';
import { splitColor, splitLabel, STRENGTH_COLOR } from '../utils/colors';
import { addDays, fmt } from '../utils/date';
import { h } from '../utils/dom';
import { fmtKg, fmtShortDuration, fmtVolume } from '../utils/format';
import {
  ALL_MUSCLES,
  MUSCLE_META,
  computeBalanceRatios,
  computeMuscleLoads,
  computeMuscleRecovery,
  type MuscleId,
} from '../utils/muscleMap';
import {
  allExerciseSummaries,
  allStrengthSessions,
  nearestBodyWeight,
  type ExerciseSummary,
} from '../utils/trainingStats';

export { cleanupStrengthCharts };

const FEATURED_LIFTS = [
  '杠铃卧推',
  '上斜哑铃卧推',
  '引体向上',
  '杠铃深蹲',
  '哑铃保加利亚蹲',
  '器械坐姿推举',
  'V-bar下拉',
  '拉杆坐姿划船(宽握)',
  '双杠臂屈伸',
  '蝴蝶机反向飞鸟',
];

function kpi(label: string, value: string, sub?: string, accent?: string): HTMLElement {
  return h('div', { class: 'card' }, [
    h('div', { class: 'card-label' }, [label]),
    h('div', { class: 'card-value', style: accent ? `color:${accent}` : '' }, [value]),
    sub ? h('div', { class: 'card-sub' }, [sub]) : document.createTextNode(''),
  ]);
}

function daysSince(dateStr: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const d = new Date(`${dateStr}T00:00:00`);
  return Math.max(0, Math.round((today.getTime() - d.getTime()) / 86400000));
}

function balanceBadge(
  ratio: number | null,
  idealLow: number,
  idealHigh: number,
  highLabel: string,
  lowLabel: string,
): { text: string; cls: string } {
  if (ratio == null) return { text: '样本不足', cls: 'muted' };
  if (ratio >= idealLow && ratio <= idealHigh) return { text: '均衡', cls: 'good' };
  if (ratio > idealHigh) return { text: highLabel, cls: 'warn' };
  return { text: lowLabel, cls: 'info' };
}

function buildStrengthMusclePanel(): HTMLElement {
  const includeCardio = state.includeCardioMuscles;
  const mode = state.bodyMapMode;
  const sel = state.selectedMuscle;

  // 近 7 天窗口（含今天）
  const today = new Date();
  const recent7Dates: string[] = [];
  for (let i = 6; i >= 0; i--) recent7Dates.push(fmt(addDays(today, -i)));
  const recent30Dates: string[] = [];
  for (let i = 29; i >= 0; i--) recent30Dates.push(fmt(addDays(today, -i)));

  const loads7 = computeMuscleLoads(recent7Dates, includeCardio);
  const loads30 = computeMuscleLoads(recent30Dates, includeCardio);
  const allDates = allActivityDates();
  const loadsAll = computeMuscleLoads(allDates, includeCardio);
  const recovery = computeMuscleRecovery(includeCardio, today);

  const modeSwitch = h('div', { class: 'seg-group' }, [
    h(
      'button',
      {
        class: `seg-btn${mode === 'heat' ? ' active' : ''}`,
        onclick: () => setState({ bodyMapMode: 'heat' }),
      },
      ['近 7 天热力'],
    ),
    h(
      'button',
      {
        class: `seg-btn${mode === 'recovery' ? ' active' : ''}`,
        onclick: () => setState({ bodyMapMode: 'recovery' }),
      },
      ['实时恢复状态'],
    ),
  ]);

  const cardioToggle = h(
    'button',
    {
      class: `bm-cardio-toggle${includeCardio ? ' on' : ''}`,
      onclick: () => setState({ includeCardioMuscles: !includeCardio }),
    },
    [includeCardio ? '✓ 含跑步/楼梯' : '仅力量训练'],
  );

  const mapEl = renderBodyMap({
    mode,
    loads: loads7,
    recovery,
    selectedMuscle: sel,
    onSelectMuscle: (m) => setState({ selectedMuscle: m }),
    size: 'large',
    maxRefScore: 16,
  });

  // 右侧：模式 A = 近7天有效组数对标增肌甜区进度条；模式 B = 各肌群恢复状态清单
  const barsHost = h('div', { class: 'muscle-bars' });
  if (mode === 'recovery') {
    const order = { fatigued: 0, recovering: 1, stale: 2, ready: 3 };
    const sorted = [...ALL_MUSCLES].sort(
      (a, b) => order[recovery[a].status] - order[recovery[b].status] || recovery[a].recoveryPct - recovery[b].recoveryPct,
    );
    for (const id of sorted) {
      const info = recovery[id];
      const meta = MUSCLE_META[id];
      const isSel = sel === id;
      barsHost.append(
        h(
          'div',
          {
            class: `mb-row clickable${isSel ? ' active' : ''}`,
            onclick: () => {
              if (info.lastDate) openDrawer(info.lastDate);
            },
            title: info.lastDate ? `点击查看上次训练明细 (${info.lastDate})` : '暂无训练记录',
          },
          [
            h('span', { class: 'mb-name' }, [meta.label]),
            h('div', { class: 'mb-track' }, [
              h('div', {
                class: `mb-fill st-${info.status}`,
                style: `width:${info.status === 'stale' ? 100 : Math.max(8, info.recoveryPct)}%`,
              }),
            ]),
            h('span', { class: `mb-stat st-${info.status}` }, [
              info.lastDate
                ? `${recoveryLabel(info.status)} · ${info.daysAgo === 0 ? '今天' : `${info.daysAgo}天前`}`
                : '暂无记录',
            ]),
          ],
        ),
      );
    }
  } else {
    const sorted = [...ALL_MUSCLES].sort((a, b) => loads7[b].score - loads7[a].score);
    for (const id of sorted) {
      const l = loads7[id];
      const meta = MUSCLE_META[id];
      const isSel = sel === id;
      const pct = Math.min(100, Math.round((l.score / meta.weeklyTargetMax) * 100));
      const inZone = l.score >= meta.weeklyTargetMin && l.score <= meta.weeklyTargetMax;
      const over = l.score > meta.weeklyTargetMax;
      const fillCls = over ? 'over' : inZone ? 'good' : l.score > 0 ? 'low' : 'zero';
      const targetHint = `${meta.weeklyTargetMin}-${meta.weeklyTargetMax}`;
      barsHost.append(
        h(
          'div',
          {
            class: `mb-row clickable${isSel ? ' active' : ''}`,
            onclick: () => setState({ selectedMuscle: isSel ? null : (id as MuscleId) }),
            title: `近 7 天 ${l.score} 组/当量（周甜区参考 ${targetHint} 组），近 30 天 ${loads30[id].score}`,
          },
          [
            h('span', { class: 'mb-name' }, [meta.label]),
            h('div', { class: 'mb-track' }, [
              h('div', { class: `mb-fill ${fillCls}`, style: `width:${pct}%` }),
            ]),
            h('span', { class: 'mb-val' }, [
              h('b', {}, [`${l.score}`]),
              ` / ${targetHint}`,
            ]),
          ],
        ),
      );
    }
  }

  // 推/拉比 & 前/后链比（近 30 天）
  const bal30 = computeBalanceRatios(loads30);
  const balAll = computeBalanceRatios(loadsAll);
  const ppTag = balanceBadge(bal30.pushPullRatio, 0.85, 1.15, '推偏多', '拉偏多');
  const fbTag = balanceBadge(bal30.frontBackRatio, 0.75, 1.15, '前链偏多', '后链充足');

  const balanceRow = h('div', { class: 'balance-grid' }, [
    h('div', { class: 'bal-card' }, [
      h('div', { class: 'bal-head' }, [
        h('span', { class: 'bal-title' }, ['近 30 天 · 推 / 拉比例']),
        h('span', { class: `bal-badge ${ppTag.cls}` }, [ppTag.text]),
      ]),
      h('div', { class: 'bal-val' }, [
        bal30.pushPullRatio != null ? `${bal30.pushPullRatio} : 1` : '—',
        h('span', { class: 'bal-sub' }, [`推 ${bal30.push} vs 拉 ${bal30.pull}（历史 ${balAll.pushPullRatio ?? '—'}:1）`]),
      ]),
      h('div', { class: 'bal-bar' }, [
        h('div', {
          class: 'bal-bar-a',
          style: `width:${bal30.push + bal30.pull > 0 ? Math.round((bal30.push / (bal30.push + bal30.pull)) * 100) : 50}%`,
        }),
      ]),
      h('div', { class: 'bal-tip' }, ['理想区间 0.85 ~ 1.15，避免长期推多拉少导致圆肩']),
    ]),
    h('div', { class: 'bal-card' }, [
      h('div', { class: 'bal-head' }, [
        h('span', { class: 'bal-title' }, ['近 30 天 · 下肢前链 / 后链比例']),
        h('span', { class: `bal-badge ${fbTag.cls}` }, [fbTag.text]),
      ]),
      h('div', { class: 'bal-val' }, [
        bal30.frontBackRatio != null ? `${bal30.frontBackRatio} : 1` : '—',
        h('span', { class: 'bal-sub' }, [`前链 ${bal30.frontLegs} vs 后链 ${bal30.backLegs}（历史 ${balAll.frontBackRatio ?? '—'}:1）`]),
      ]),
      h('div', { class: 'bal-bar' }, [
        h('div', {
          class: 'bal-bar-a legs',
          style: `width:${bal30.frontLegs + bal30.backLegs > 0 ? Math.round((bal30.frontLegs / (bal30.frontLegs + bal30.backLegs)) * 100) : 50}%`,
        }),
      ]),
      h('div', { class: 'bal-tip' }, ['越野跑爬升与下坡护膝看重臀+腘绳肌后侧链，理想 ≤ 1.15']),
    ]),
  ]);

  return h('section', { class: 'strength-panel muscle-hero-panel' }, [
    h('div', { class: 'panel-head row' }, [
      h('div', {}, [
        h('div', { class: 'view-title' }, [
          mode === 'recovery' ? '全身肌群实时恢复状态' : '全身肌群热力图（近 7 天有效组数）',
        ]),
        h('div', { class: 'view-hint' }, [
          mode === 'recovery'
            ? '大肌群 72h / 小肌群 48h 恢复窗估算，点击右侧行可直接回看上次训练明细'
            : '按主肌群 1.0 / 协同肌群 0.3~0.85 加权统计，右侧对标增肌周有效组数甜区',
        ]),
      ]),
      h('div', { class: 'panel-controls' }, [modeSwitch, cardioToggle]),
    ]),
    h('div', { class: 'muscle-hero-layout' }, [
      h('div', { class: 'muscle-hero-left' }, [mapEl]),
      h('div', { class: 'muscle-hero-right' }, [
        h('div', { class: 'mb-section-title' }, [
          mode === 'recovery' ? '恢复进度清单（按紧迫度排序）' : '近 7 天各肌群刺激量 vs 周甜区',
        ]),
        barsHost,
      ]),
    ]),
    balanceRow,
  ]);
}

export function renderStrength(): HTMLElement {
  const sessions = allStrengthSessions();
  const exercises = allExerciseSummaries();
  const body = sortedBody();

  if (!sessions.length) {
    return h('div', { class: 'view strength-view' }, [
      h('div', { class: 'day-empty' }, ['暂无训记力量训练数据。']),
    ]);
  }

  const totalVol = sessions.reduce((a, s) => a + s.volumeKg, 0);
  const totalSets = sessions.reduce((a, s) => a + s.doneSets, 0);
  const totalDur = sessions.reduce((a, s) => a + s.durationS, 0);
  const firstDate = sessions[0].date;
  const lastDate = sessions[sessions.length - 1].date;
  const spanWeeks = Math.max(
    1,
    (new Date(`${lastDate}T00:00:00`).getTime() - new Date(`${firstDate}T00:00:00`).getTime()) /
      (7 * 86400000),
  );
  const avgPerWeek = (sessions.length / spanWeeks).toFixed(1);

  const latestWeight = [...body].reverse().find((b) => b.weight != null);
  const latestFat = [...body].reverse().find((b) => b.bodyfat != null);

  // 1. 顶部 KPI
  const kpiRow = h('div', { class: 'cards' }, [
    kpi('力量总次数', `${sessions.length}`, `${firstDate.slice(5)} ~ ${lastDate.slice(5)} · 周均 ${avgPerWeek} 次`, STRENGTH_COLOR),
    kpi('累计总容量', fmtVolume(totalVol), `场均 ${fmtVolume(totalVol / sessions.length)}`, STRENGTH_COLOR),
    kpi('累计完成组数', `${totalSets}`, `共覆盖 ${exercises.length} 个动作`),
    kpi('累计力量时长', fmtShortDuration(totalDur), `场均 ${fmtShortDuration(totalDur / sessions.length)}`),
    kpi(
      '最新体重',
      latestWeight?.weight != null ? `${latestWeight.weight} kg` : '—',
      latestWeight ? `记录于 ${latestWeight.date}` : '暂无记录',
      '#0ea5e9',
    ),
    kpi(
      '最新体脂',
      latestFat?.bodyfat != null ? `${latestFat.bodyfat}%` : '—',
      latestFat ? `记录于 ${latestFat.date}` : '暂无记录',
      '#10b981',
    ),
  ]);

  // 2. 全身人体肌群热力 / 恢复状态 + 推拉/前后链平衡
  const muscleHero = buildStrengthMusclePanel();

  // 3. 分化分布 & 恢复间隔卡片
  const splitOrder: StrengthSplit[] = ['push', 'pull', 'legs', 'shoulder', 'core', 'other'];
  const splitCards: HTMLElement[] = [];
  for (const sp of splitOrder) {
    const list = sessions.filter((s) => s.split === sp);
    if (!list.length) continue;
    const spVol = list.reduce((a, s) => a + s.volumeKg, 0);
    const spSets = list.reduce((a, s) => a + s.doneSets, 0);
    const last = list[list.length - 1].date;
    const gap = daysSince(last);
    splitCards.push(
      h('div', { class: 'split-pill', onclick: () => openDrawer(last), title: `点击查看最近一次 ${splitLabel(sp)} 明细` }, [
        h('div', { class: 'split-pill-head' }, [
          h('span', { class: 'wr-dot', style: `background:${splitColor(sp)}` }, []),
          h('span', { class: 'split-pill-name' }, [splitLabel(sp)]),
          h('span', { class: 'split-pill-cnt' }, [`${list.length} 次`]),
        ]),
        h('div', { class: 'split-pill-sub' }, [
          `${spVol ? fmtVolume(spVol) : '—'} · ${spSets} 组 · 距上次 ${gap} 天 (${last.slice(5)})`,
        ]),
      ]),
    );
  }

  // 4. 周容量趋势图
  const weeklyHost = h('div', { class: 'strength-chart-box' });

  // 5. 动作 1RM & 渐进超负荷分析
  let activeEx: ExerciseSummary | null =
    exercises.find((e) => e.name === state.selectedExercise) ??
    exercises.find((e) => FEATURED_LIFTS.includes(e.name)) ??
    exercises[0] ??
    null;

  const quickNames = [
    ...FEATURED_LIFTS.filter((n) => exercises.some((e) => e.name === n)),
    ...exercises
      .filter((e) => !FEATURED_LIFTS.includes(e.name))
      .slice(0, 6)
      .map((e) => e.name),
  ].slice(0, 12);

  const chipBar = h('div', { class: 'ex-chips' });
  for (const name of quickNames) {
    chipBar.append(
      h(
        'button',
        {
          class: `ex-chip${activeEx?.name === name ? ' active' : ''}`,
          onclick: () => setState({ selectedExercise: name }),
        },
        [name],
      ),
    );
  }

  const selectEl = h(
    'select',
    {
      class: 'ex-select',
      onchange: (e: Event) => {
        const val = (e.target as HTMLSelectElement).value;
        setState({ selectedExercise: val });
      },
    },
    exercises.map((ex) => {
      const opt = h('option', { value: ex.name }, [`${ex.name}（${ex.sessionsCount}次）`]) as HTMLOptionElement;
      if (activeEx && ex.name === activeEx.name) opt.selected = true;
      return opt;
    }),
  );

  const exStatsBar = h('div', { class: 'ex-pr-bar' });
  if (activeEx) {
    const bw = nearestBodyWeight(activeEx.pr1RMDate || activeEx.lastDate);
    if (activeEx.isBodyweightOnly) {
      exStatsBar.append(
        h('span', { class: 'ex-pr-item' }, [`累计训练 `, h('b', {}, [`${activeEx.sessionsCount} 次 / ${activeEx.totalSets} 组`])]),
        h('span', { class: 'ex-pr-item' }, [`单组最高 `, h('b', {}, [`${activeEx.prReps} 次`]), ` (${activeEx.prRepsDate})`]),
      );
    } else {
      const rel = bw && activeEx.pr1RM > 0 ? `${(activeEx.pr1RM / bw).toFixed(2)}×体重` : '';
      exStatsBar.append(
        h('span', { class: 'ex-pr-item' }, [`估算 1RM PR `, h('b', {}, [`${activeEx.pr1RM} kg`]), rel ? ` (${rel} · ${activeEx.pr1RMDate})` : ` (${activeEx.pr1RMDate})`]),
        h('span', { class: 'ex-pr-item' }, [`最大重量 `, h('b', {}, [fmtKg(activeEx.prWeight)]), ` (${activeEx.prWeightDate})`]),
        h('span', { class: 'ex-pr-item' }, [`单次最高容量 `, h('b', {}, [fmtVolume(activeEx.prVolume)]), ` (${activeEx.prVolumeDate})`]),
      );
    }
  }

  const exChartHost = h('div', { class: 'strength-chart-box' });

  // 6. 体重 & 体脂率趋势图
  const bodyHost = h('div', { class: 'strength-chart-box short' });

  // 7. 动作 PR 排行榜表格
  const prTable = h('table', { class: 'pr-table' }, [
    h('thead', {}, [
      h('tr', {}, [
        h('th', {}, ['动作']),
        h('th', { class: 'num' }, ['训练次数']),
        h('th', { class: 'num' }, ['最大重量']),
        h('th', { class: 'num' }, ['估算 1RM']),
        h('th', { class: 'num' }, ['单次最高容量']),
        h('th', { class: 'num' }, ['最近训练']),
      ]),
    ]),
  ]);
  const tbody = h('tbody', {});
  for (const ex of exercises.slice(0, 20)) {
    const tr = h(
      'tr',
      {
        class: `pr-row${activeEx?.name === ex.name ? ' active' : ''}`,
        onclick: () => setState({ selectedExercise: ex.name }),
        title: '点击查看该动作进步曲线',
      },
      [
        h('td', { class: 'pr-name' }, [ex.name]),
        h('td', { class: 'num' }, [`${ex.sessionsCount} 次 / ${ex.totalSets} 组`]),
        h('td', { class: 'num' }, [ex.isBodyweightOnly ? `自重 ×${ex.prReps}` : fmtKg(ex.prWeight)]),
        h('td', { class: 'num accent' }, [ex.isBodyweightOnly ? '—' : `${ex.pr1RM} kg`]),
        h('td', { class: 'num' }, [ex.prVolume ? fmtVolume(ex.prVolume) : '—']),
        h('td', { class: 'num muted' }, [ex.lastDate]),
      ],
    );
    tbody.append(tr);
  }
  prTable.append(tbody);

  const root = h('div', { class: 'strength-view' }, [
    kpiRow,
    muscleHero,
    h('section', { class: 'strength-panel' }, [
      h('div', { class: 'panel-head' }, [
        h('div', { class: 'view-title' }, ['分化分布与恢复状态']),
        h('div', { class: 'view-hint' }, ['点击卡片查看最近一次该分化训练明细']),
      ]),
      h('div', { class: 'split-grid' }, splitCards),
    ]),
    h('section', { class: 'strength-panel' }, [
      h('div', { class: 'panel-head' }, [
        h('div', { class: 'view-title' }, ['每周训练容量（按分化堆叠）与完成组数']),
        h('div', { class: 'view-hint' }, ['统计所有已完成工作组容量（剔除热身组，单边动作 ×2）']),
      ]),
      weeklyHost,
    ]),
    h('section', { class: 'strength-panel' }, [
      h('div', { class: 'panel-head row' }, [
        h('div', {}, [
          h('div', { class: 'view-title' }, ['动作渐进超负荷曲线（估算 1RM / 最大重量 / 容量）']),
          h('div', { class: 'view-hint' }, ['Epley 公式估算 1RM，支持快捷切换或下拉查看全部动作']),
        ]),
        selectEl,
      ]),
      chipBar,
      exStatsBar,
      exChartHost,
    ]),
    h('div', { class: 'strength-two-col' }, [
      h('section', { class: 'strength-panel' }, [
        h('div', { class: 'panel-head' }, [
          h('div', { class: 'view-title' }, ['体重 & 体脂率趋势']),
          h('div', { class: 'view-hint' }, ['来自训记体测缓存（结合力量 1RM 观察相对力量变化）']),
        ]),
        bodyHost,
      ]),
      h('section', { class: 'strength-panel' }, [
        h('div', { class: 'panel-head' }, [
          h('div', { class: 'view-title' }, ['高频动作 PR 榜（Top 20）']),
          h('div', { class: 'view-hint' }, ['点击任意行切换上方曲线']),
        ]),
        h('div', { class: 'pr-table-wrap' }, [prTable]),
      ]),
    ]),
  ]);

  requestAnimationFrame(() => {
    renderWeeklyVolumeChart(weeklyHost, sessions);
    renderExerciseProgressChart(exChartHost, activeEx);
    renderBodyTrendChart(bodyHost);
  });

  return root;
}
