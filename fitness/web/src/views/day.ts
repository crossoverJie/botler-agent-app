import { bodyRecords, racesData, trainingRecords } from '../data';
import { setState, state } from '../state';
import type { DayRecord, Run, TrainingMovement, TrainingSession, TrainingSet } from '../types';
import { h, mount } from '../utils/dom';
import {
  fmtDuration,
  fmtInt,
  fmtKg,
  fmtKm,
  fmtPace,
  fmtShortDuration,
  fmtVolume,
  fmtYuan,
} from '../utils/format';
import {
  kindColor,
  kindLabel,
  modeColor,
  modeLabel,
  splitColor,
  splitLabel,
  surfaceColor,
  surfaceLabel,
} from '../utils/colors';
import { fmt } from '../utils/date';
import { dayTrainingSessions } from '../utils/trainingStats';
import {
  ALL_MUSCLES,
  MUSCLE_META,
  computeMuscleLoads,
  movementHitsMuscle,
  runHitsMuscle,
  sessionHitsMuscle,
  type MuscleId,
} from '../utils/muscleMap';
import { renderBodyMap, renderMusclePills } from '../components/bodyMap';

function badge(text: string, color: string): HTMLElement {
  return h('span', { class: 'badge', style: `color:${color};border-color:${color}` }, [text]);
}

function mini(label: string, value: string): HTMLElement {
  return h('div', { class: 'mini-stat' }, [
    h('span', { class: 'mini-label' }, [label]),
    h('span', { class: 'mini-value' }, [value]),
  ]);
}

function feeBlock(run: Run): HTMLElement | null {
  if (run.mode !== 'race' || !run.name) return null;
  const fee = racesData.races[run.name];
  if (!fee) return null;
  const table = h('table', { class: 'fee-table' });
  table.append(
    h('tr', {}, [
      h('th', {}, ['日期']),
      h('th', {}, ['分类']),
      h('th', { class: 'num' }, ['金额']),
      h('th', {}, ['备注']),
    ]),
  );
  for (const it of fee.items) {
    const isRefund = it.amountCents < 0;
    table.append(
      h('tr', {}, [
        h('td', {}, [it.date]),
        h('td', {}, [it.category.join(' / ')]),
        h('td', { class: 'num', style: isRefund ? 'color:#10b981' : '' }, [fmtYuan(it.amountCents)]),
        h('td', {}, [it.note || '—']),
      ]),
    );
  }
  table.append(
    h('tr', { class: 'fee-total' }, [
      h('td', {}, ['合计']),
      h('td', {}, ['']),
      h('td', { class: 'num' }, [fmtYuan(fee.totalCents)]),
      h('td', {}, ['']),
    ]),
  );
  return h('div', { class: 'fee-block' }, [
    h('div', { class: 'fee-head' }, [`赛事费用 · ${run.name}`]),
    table,
  ]);
}

function runCard(run: Run, highlightMuscle: MuscleId | null, includeCardio: boolean): HTMLElement {
  const stats: HTMLElement[] = [
    mini('里程', `${fmtKm(run.distanceKm)} km`),
    mini('时长', fmtDuration(run.durationS)),
    mini('配速', fmtPace(run.distanceKm, run.durationS)),
    mini('热量', run.calories != null ? `${Math.round(run.calories)} kcal` : '—'),
    mini('平均心率', fmtInt(run.avgHr)),
    mini('最大心率', fmtInt(run.maxHr)),
    mini('步频', run.cadence != null ? `${run.cadence}` : '—'),
    mini('累计爬升', run.elevationGainM != null ? `${Math.round(run.elevationGainM)} m` : '—'),
  ];

  const head = h('div', { class: 'run-head' }, [
    badge(surfaceLabel(run.surface), surfaceColor(run.surface)),
    badge(modeLabel(run.mode), modeColor(run.mode)),
    run.name ? h('span', { class: 'run-name' }, [run.name]) : document.createTextNode(''),
  ]);

  const hit = highlightMuscle && includeCardio && runHitsMuscle(run, highlightMuscle);
  const dim = highlightMuscle && !hit;

  const block = h(
    'div',
    { class: `run-card${hit ? ' muscle-hit' : ''}${dim ? ' muscle-dim' : ''}` },
    [head, h('div', { class: 'run-stats' }, stats)],
  );
  if (run.mode === 'race' && run.race) {
    const raceParts: (Node | string)[] = [];
    if (run.race.bib) raceParts.push(h('span', {}, [`号码布 ${run.race.bib}`]));
    if (run.race.resultS != null) raceParts.push(h('span', {}, [`净成绩 ${fmtDuration(run.race.resultS)}`]));
    if (run.race.rank != null) raceParts.push(h('span', {}, [`排名 ${run.race.rank}`]));
    if (raceParts.length) block.append(h('div', { class: 'run-race' }, raceParts));
  }
  if (run.note) block.append(h('div', { class: 'run-note' }, [run.note]));
  const fee = feeBlock(run);
  if (fee) block.append(fee);
  return block;
}

function fmtSetChip(s: TrainingSet): HTMLElement {
  const parts: string[] = [];
  if (s.w != null && s.w > 0) parts.push(`${s.w}kg`);
  else if (s.r != null) parts.push('自重');
  if (s.r != null && s.r > 0) parts.push(`×${s.r}`);
  else if (s.t != null && s.t > 0) parts.push(`${s.t}s`);

  const cls = `set-chip${s.done ? ' done' : ' undone'}${s.type === '热' ? ' warmup' : ''}${s.type === '减' ? ' drop' : ''}`;
  const children: (Node | string)[] = [];
  if (s.type) children.push(h('span', { class: 'set-tag' }, [s.type]));
  children.push(parts.join(' ') || '—');
  if (s.rpe) children.push(h('span', { class: 'set-rpe' }, [`RPE ${s.rpe}`]));
  return h('span', { class: cls }, children);
}

function movementRow(m: TrainingMovement, highlightMuscle: MuscleId | null): HTMLElement {
  const doneCount = m.sets.filter((s) => s.done).length;
  const maxW = m.sets.reduce((acc, s) => (s.done && s.type !== '热' && (s.w ?? 0) > acc ? (s.w ?? 0) : acc), 0);
  const metaParts: string[] = [`${doneCount}/${m.sets.length} 组`];
  if (maxW > 0) metaParts.push(`最高 ${fmtKg(maxW)}`);
  if (m.singleSide) metaParts.push('单边');

  const hit = highlightMuscle != null && movementHitsMuscle(m.name, highlightMuscle);
  const dim = highlightMuscle != null && !hit;

  return h('div', { class: `mv-row${hit ? ' muscle-hit' : ''}${dim ? ' muscle-dim' : ''}` }, [
    h('div', { class: 'mv-head' }, [
      h('span', { class: 'mv-name' }, [m.name]),
      h('span', { class: 'mv-meta' }, [metaParts.join(' · ')]),
    ]),
    h('div', { class: 'mv-sets' }, m.sets.map(fmtSetChip)),
  ]);
}

function strengthCard(s: TrainingSession, isLight: boolean, highlightMuscle: MuscleId | null): HTMLElement {
  const head = h('div', { class: 'run-head' }, [
    badge('力量', kindColor('strength')),
    badge(splitLabel(s.split), splitColor(s.split)),
    h('span', { class: 'run-name' }, [s.title]),
    isLight ? h('span', { class: 'light-tag', title: '该日为轻量缓存，仅含已完成组' }, ['轻量']) : document.createTextNode(''),
  ]);

  const stats: HTMLElement[] = [
    mini('时长', s.durationS ? fmtShortDuration(s.durationS) : '—'),
    mini('总容量', s.volumeKg ? fmtVolume(s.volumeKg) : '—'),
    mini('完成组数', s.totalSets ? `${s.doneSets ?? 0}/${s.totalSets}` : '—'),
    mini('热量', s.calories != null ? `${s.calories} kcal` : '—'),
  ];
  if (s.avgHr != null) stats.push(mini('平均心率', fmtInt(s.avgHr)));
  if (s.maxHr != null) stats.push(mini('最大心率', fmtInt(s.maxHr)));

  const sessionHit = highlightMuscle != null && sessionHitsMuscle(s, highlightMuscle, true);
  const card = h(
    'div',
    {
      class: `run-card strength-card${sessionHit && !(s.movements && s.movements.length) ? ' muscle-hit' : ''}${
        highlightMuscle && !sessionHit ? ' muscle-dim' : ''
      }`,
    },
    [head, h('div', { class: 'run-stats' }, stats)],
  );

  if (s.movements && s.movements.length > 0) {
    const details = h('details', { class: 'mv-details', open: '' }, [
      h('summary', { class: 'mv-summary' }, [`动作明细（${s.movements.length} 个动作）`]),
      h('div', { class: 'mv-list' }, s.movements.map((m) => movementRow(m, highlightMuscle))),
    ]);
    card.append(details);
  }
  return card;
}

function cardioCard(
  s: TrainingSession,
  duplicateRun: boolean,
  highlightMuscle: MuscleId | null,
  includeCardio: boolean,
): HTMLElement {
  const head = h('div', { class: 'run-head' }, [
    badge(kindLabel(s.kind), kindColor(s.kind)),
    h('span', { class: 'run-name' }, [s.title]),
    duplicateRun
      ? h('span', { class: 'dup-tag', title: '同日已有 Keep 跑步记录，统计汇总不重复计入' }, ['已与 Keep 跑步合并'])
      : document.createTextNode(''),
  ]);

  const stats: HTMLElement[] = [
    mini('时长', s.durationS ? fmtDuration(s.durationS) : '—'),
    mini('热量', s.calories != null ? `${s.calories} kcal` : '—'),
  ];
  if (s.distanceKm != null && s.distanceKm > 0) {
    stats.push(mini('距离', `${fmtKm(s.distanceKm)} km`));
    if (s.kind === 'xunji_run') stats.push(mini('配速', fmtPace(s.distanceKm, s.durationS)));
  }
  if (s.avgHr != null) stats.push(mini('平均心率', fmtInt(s.avgHr)));
  if (s.maxHr != null) stats.push(mini('最大心率', fmtInt(s.maxHr)));

  const hit = !duplicateRun && highlightMuscle != null && includeCardio && sessionHitsMuscle(s, highlightMuscle, true);
  const dim = highlightMuscle != null && !hit;

  return h(
    'div',
    { class: `run-card cardio-card${duplicateRun ? ' is-dup' : ''}${hit ? ' muscle-hit' : ''}${dim ? ' muscle-dim' : ''}` },
    [head, h('div', { class: 'run-stats' }, stats)],
  );
}

/** 单日全量明细（含当日双面人体肌群图，点击部位可高亮对应动作；日视图与抽屉复用）。 */
export function renderDayDetailByDate(
  dateStr: string,
  initialHighlight: MuscleId | null = null,
): HTMLElement {
  const rec: DayRecord | null = state.records.get(dateStr) ?? null;
  const td = trainingRecords.get(dateStr) ?? null;
  const body = bodyRecords.get(dateStr) ?? null;

  const runs = rec?.runs ?? [];
  const sessions = dayTrainingSessions(dateStr, true);

  if (!runs.length && !sessions.length && !body) {
    return h('div', { class: 'day-empty' }, ['这一天没有训练记录。']);
  }

  let localHighlight: MuscleId | null = initialHighlight;
  let localIncludeCardio = state.includeCardioMuscles;
  const host = h('div', { class: 'day-detail' });

  function paint(): void {
    const totalCount = runs.length + sessions.filter((x) => !x.duplicateRun).length;
    const loads = computeMuscleLoads([dateStr], localIncludeCardio);
    const activeMuscles = ALL_MUSCLES.filter((m) => loads[m].score > 0);

    const children: HTMLElement[] = [
      h('div', { class: 'day-title' }, [
        h('span', { class: 'day-date' }, [dateStr]),
        totalCount
          ? h('span', { class: 'day-count' }, [`${totalCount} 项训练`])
          : h('span', { class: 'day-count' }, ['体测']),
      ]),
    ];

    if (body && (body.weight != null || body.bodyfat != null)) {
      const parts: string[] = [];
      if (body.weight != null) parts.push(`体重 ${body.weight} kg`);
      if (body.bodyfat != null) parts.push(`体脂 ${body.bodyfat}%`);
      children.push(h('div', { class: 'day-body-pill' }, [`当日体测：${parts.join(' · ')}`]));
    }

    // 当日肌群人体图卡片
    if (totalCount > 0) {
      const toggleBtn = h(
        'button',
        {
          class: `bm-cardio-toggle${localIncludeCardio ? ' on' : ''}`,
          onclick: () => {
            localIncludeCardio = !localIncludeCardio;
            setState({ includeCardioMuscles: localIncludeCardio });
            paint();
          },
        },
        [localIncludeCardio ? '✓ 含跑步/楼梯' : '仅力量训练'],
      );

      const onSelect = (m: MuscleId | null) => {
        localHighlight = m;
        paint();
      };

      const bodyCard = h('div', { class: 'day-muscle-card' }, [
        h('div', { class: 'dmc-head' }, [
          h('div', {}, [
            h('div', { class: 'dmc-title' }, ['当日训练部位']),
            h('div', { class: 'dmc-sub' }, [
              activeMuscles.length
                ? `刺激 ${activeMuscles.length} 个肌群 · 点击部位高亮对应动作`
                : '当日无显著肌群负荷',
            ]),
          ]),
          toggleBtn,
        ]),
        h('div', { class: 'dmc-body' }, [
          renderBodyMap({
            mode: 'heat',
            loads,
            selectedMuscle: localHighlight,
            onSelectMuscle: onSelect,
            size: 'compact',
            maxRefScore: 8,
          }),
          h('div', { class: 'dmc-side' }, [
            localHighlight
              ? h('div', { class: 'smp-filter-banner' }, [
                  h('span', {}, ['正在高亮：', h('b', {}, [MUSCLE_META[localHighlight].label])]),
                  h('button', { class: 'smp-clear-btn', onclick: () => onSelect(null) }, ['全部']),
                ])
              : document.createTextNode(''),
            renderMusclePills(loads, localHighlight, onSelect, 14),
          ]),
        ]),
      ]);
      children.push(bodyCard);
    }

    // 1. 跑步（Keep 轨迹记录）
    for (const r of runs) children.push(runCard(r, localHighlight, localIncludeCardio));

    // 2. 训记力量
    const isLight = td?.source === 'light';
    for (const { session } of sessions.filter((x) => x.session.kind === 'strength')) {
      children.push(strengthCard(session, isLight, localHighlight));
    }

    // 3. 训记有氧（含去重标记的 Apple Health 跑步）
    for (const { session, duplicateRun } of sessions.filter((x) => x.session.kind !== 'strength')) {
      children.push(cardioCard(session, duplicateRun, localHighlight, localIncludeCardio));
    }

    mount(host, ...children);
  }

  paint();
  return host;
}

/** 兼容旧签名。 */
export function renderDayDetail(rec: DayRecord | null): HTMLElement {
  if (!rec) return h('div', { class: 'day-empty' }, ['这一天没有训练记录。']);
  return renderDayDetailByDate(rec.date, state.selectedMuscle);
}

/** 日视图入口。 */
export function renderDay(): HTMLElement {
  const dateStr = fmt(state.selectedDate);
  return h('div', { class: 'view day-view' }, [renderDayDetailByDate(dateStr, state.selectedMuscle)]);
}
