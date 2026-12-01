import { racePlan, sortedRecords } from '../data';
import { disposeProfileChart, estimateElapsedAtKm, renderElevationChart } from '../charts/elevation';
import {
  disposeTrackMap,
  MAP_LAYERS,
  renderTrackMap,
  resetMapBounds,
  setMapHoverKm,
  type MapLayerKey,
} from '../charts/trackMap';
import type { RaceStrategy, Run } from '../types';
import { h, mount } from '../utils/dom';
import { fmt } from '../utils/date';
import { fmtDuration, fmtKm, fmtPaceSec } from '../utils/format';

type SplitMode = '5k' | 'cp';

interface PrepUiState {
  strategyKey: RaceStrategy['key'];
  activeHazardId: string | null;
  mapLayer: MapLayerKey;
  splitMode: SplitMode;
  timelineTab: 'raceDay' | 'pickupDay';
}

const ui: PrepUiState = {
  strategyKey: 'recommended',
  activeHazardId: null,
  mapLayer: 'amap-road',
  splitMode: '5k',
  timelineTab: 'raceDay',
};

const STORAGE_PREFIX = `fitness-prep:${racePlan.id}:`;

function loadChecked(bucket: string): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + bucket);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveChecked(bucket: string, set: Set<string>): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + bucket, JSON.stringify([...set]));
  } catch {
    // ignore private mode quota errors
  }
}

function currentStrategy(): RaceStrategy {
  return racePlan.strategies.find((s) => s.key === ui.strategyKey) ?? racePlan.strategies[1];
}

function parseStartSeconds(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 3600 + m * 60;
}

function fmtClock(secFromMidnight: number): string {
  const h = Math.floor(secFromMidnight / 3600) % 24;
  const m = Math.floor((secFromMidnight % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function fmtHM(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (m === 60) return `${h + 1}:00`;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function computeStrategyTotals(strategy: RaceStrategy): {
  movingS: number;
  stopS: number;
  totalS: number;
  finishClock: string;
  avgPaceSec: number;
  avgEqPaceSec: number;
} {
  let movingS = 0;
  let stopS = 0;
  for (let i = 0; i < racePlan.splits5k.length; i++) {
    const sp = racePlan.splits5k[i];
    const eq = sp.distanceKm + sp.gainM / 100;
    movingS += Math.round(eq * strategy.eqPaceSec[i]);
    stopS += strategy.cpStopSec[i];
  }
  const totalS = movingS + stopS;
  const startSec = parseStartSeconds(racePlan.startTime);
  return {
    movingS,
    stopS,
    totalS,
    finishClock: fmtClock(startSec + totalS),
    avgPaceSec: totalS / racePlan.stats.distanceKm,
    avgEqPaceSec: movingS / racePlan.stats.eqDistanceKm,
  };
}

function countdownText(): { label: string; badge: string } {
  const now = new Date();
  const [y, mo, d] = racePlan.date.split('-').map(Number);
  const [hh, mm] = racePlan.startTime.split(':').map(Number);
  const gun = new Date(y, mo - 1, d, hh, mm, 0);
  const diffMs = gun.getTime() - now.getTime();
  if (diffMs <= 0) {
    const endMs = gun.getTime() + racePlan.cutoffHours * 3600 * 1000;
    if (now.getTime() < endMs) return { label: '比赛进行中', badge: 'LIVE' };
    return { label: '赛事已结束', badge: 'DONE' };
  }
  const totalHours = Math.floor(diffMs / 3600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return { label: `距离发枪 ${days} 天 ${hours} 小时`, badge: `D-${days}` };
  return { label: `距离发枪仅剩 ${hours} 小时`, badge: 'RACE DAY' };
}

function stars(n: number): string {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
}

function renderHero(onRefresh: () => void): HTMLElement {
  const st = currentStrategy();
  const totals = computeStrategyTotals(st);
  const cd = countdownText();

  const stratTabs = h(
    'div',
    { class: 'prep-strat-group' },
    racePlan.strategies.map((s) => {
      const t = computeStrategyTotals(s);
      const active = s.key === ui.strategyKey;
      return h(
        'button',
        {
          class: `prep-strat-btn${active ? ' active' : ''}`,
          onclick: () => {
            ui.strategyKey = s.key;
            onRefresh();
          },
        },
        [
          h('span', { class: 'psb-name' }, [s.label]),
          h('span', { class: 'psb-time' }, [`~${fmtHM(t.totalS)}`]),
        ],
      );
    }),
  );

  const metrics = h('div', { class: 'prep-kpi-grid' }, [
    h('div', { class: 'prep-kpi' }, [
      h('div', { class: 'prep-kpi-label' }, ['赛道里程 / 等强']),
      h('div', { class: 'prep-kpi-val' }, [`${racePlan.stats.distanceKm} km`]),
      h('div', { class: 'prep-kpi-sub' }, [`等强 ${racePlan.stats.eqDistanceKm} km · 闭合环线`]),
    ]),
    h('div', { class: 'prep-kpi' }, [
      h('div', { class: 'prep-kpi-label' }, ['累计爬升 / 海拔区间']),
      h('div', { class: 'prep-kpi-val', style: 'color:#d97706' }, [`+${racePlan.stats.gainM} m`]),
      h('div', { class: 'prep-kpi-sub' }, [
        `${racePlan.stats.minEleM}–${racePlan.stats.maxEleM} m · ${
          racePlan.stats.distanceKm > 0 ? (racePlan.stats.gainM / racePlan.stats.distanceKm).toFixed(1) : '0.0'
        } m/km`,
      ]),
    ]),
    h('div', { class: 'prep-kpi' }, [
      h('div', { class: 'prep-kpi-label' }, [`目标完赛（${st.label}）`]),
      h('div', { class: 'prep-kpi-val', style: 'color:#4f46e5' }, [fmtDuration(totals.totalS)]),
      h('div', { class: 'prep-kpi-sub' }, [`预计 ${totals.finishClock} 冲线 · 均配 ${fmtPaceSec(totals.avgPaceSec)}`]),
    ]),
    h('div', { class: 'prep-kpi' }, [
      h('div', { class: 'prep-kpi-label' }, ['发枪 & 关门时间']),
      h('div', { class: 'prep-kpi-val' }, [`${racePlan.startTime} / ${racePlan.cutoffTime}`]),
      h('div', { class: 'prep-kpi-sub' }, [
        `关门 ${racePlan.cutoffHours}h` +
          (racePlan.earlierWaves.length
            ? ` · ${racePlan.earlierWaves.map((w) => `${w.group} ${w.startTime} 先发`).join(' / ')}`
            : ''),
      ]),
    ]),
  ]);

  return h('section', { class: 'prep-hero' }, [
    h('div', { class: 'prep-hero-top' }, [
      h('div', { class: 'prep-hero-title-wrap' }, [
        h('div', { class: 'prep-hero-badges' }, [
          h('span', { class: 'prep-pill brand' }, [cd.badge]),
          h('span', { class: 'prep-pill amber' }, [racePlan.group]),
          h('span', { class: 'prep-pill muted' }, [racePlan.location]),
        ]),
        h('h1', { class: 'prep-hero-title' }, [racePlan.name]),
        h('div', { class: 'prep-hero-meta' }, [
          `${racePlan.date}（周日）${racePlan.startTime} 发枪 · ${cd.label} · 领物：${racePlan.pickupDate} ${racePlan.pickupWindow}`,
        ]),
      ]),
      stratTabs,
    ]),
    metrics,
    h('div', { class: 'prep-strat-note' }, [
      h('strong', {}, [`${st.label}（心率 ${st.hrRange}）：`]),
      st.summary,
    ]),
  ]);
}

function renderCourseSection(onRefresh: () => void): { el: HTMLElement; mountCharts: () => void } {
  const st = currentStrategy();
  const chartHost = h('div', { class: 'prep-ele-chart' });
  const mapHost = h('div', { class: 'prep-track-map' });

  const layerSwitch = h(
    'div',
    { class: 'seg-group' },
    MAP_LAYERS.map((ly) =>
      h(
        'button',
        {
          class: `seg-btn${ui.mapLayer === ly.key ? ' active' : ''}`,
          onclick: () => {
            ui.mapLayer = ly.key;
            onRefresh();
          },
        },
        [ly.label],
      ),
    ),
  );

  const resetBtn = h(
    'button',
    {
      class: 'prep-map-reset',
      title: '重置为全景视野',
      onclick: () => {
        if (ui.activeHazardId) {
          ui.activeHazardId = null;
          onRefresh();
        } else {
          resetMapBounds();
        }
      },
    },
    ['全景'],
  );

  const mapCard = h('div', { class: 'prep-track-card' }, [
    h('div', { class: 'prep-subhead' }, [
      h('span', {}, ['赛道真实地图（高德已做 GCJ-02 纠偏 · 支持缩放拖动与悬停联动）']),
      h('div', { class: 'prep-map-controls' }, [layerSwitch, resetBtn]),
    ]),
    mapHost,
    h('div', { class: 'prep-track-legend' }, [
      h('span', {}, [h('i', { class: 'lg-dot', style: 'background:#f59e0b' }), '主赛道']),
      h('span', {}, [h('i', { class: 'lg-dot', style: 'background:#dc2626' }), '极难赛段']),
      h('span', {}, [h('i', { class: 'lg-dot', style: 'background:#ea580c' }), '高危赛段']),
      h('span', {}, [h('i', { class: 'lg-dot', style: 'background:#4f46e5' }), '注意赛段 / 悬停定位']),
      h('span', { class: 'prep-tag-soft' }, [racePlan.gpxSource]),
    ]),
  ]);

  const cpChip =
    racePlan.checkpoints.length > 0
      ? h('span', { class: 'prep-tag-teal' }, [`已标注 ${racePlan.checkpoints.length} 个 CP 站`])
      : h('span', { class: 'prep-tag-reserved' }, ['CP 标线已预留（待领物后补入）']);

  const chartCard = h('div', { class: 'prep-chart-card' }, [
    h('div', { class: 'prep-subhead' }, [
      h('span', {}, ['赛道海拔剖面 & 埋伏点（滑动剖面图可在下方地图实时定位）']),
      cpChip,
    ]),
    chartHost,
    h('div', { class: 'prep-gpx-note' }, [racePlan.gpxNote]),
  ]);

  const hazardsGrid = h(
    'div',
    { class: 'prep-hazards-grid' },
    racePlan.hazards.map((hz) => {
      const active = ui.activeHazardId === hz.id;
      return h(
        'div',
        {
          class: `prep-hazard-card sev-${hz.severity}${active ? ' active' : ''}`,
          onclick: () => {
            ui.activeHazardId = active ? null : hz.id;
            onRefresh();
          },
        },
        [
          h('div', { class: 'phz-head' }, [
            h('span', { class: 'phz-km' }, [`${hz.startKm}–${hz.endKm} km`]),
            h('span', { class: 'phz-title' }, [hz.title]),
            h('span', { class: `phz-badge sev-${hz.severity}` }, [hz.badge]),
          ]),
          h('div', { class: 'phz-stats' }, [hz.statsText]),
          h('div', { class: 'phz-tactic' }, [h('strong', {}, ['战术：']), hz.tactic]),
        ],
      );
    }),
  );

  const section = h('section', { class: 'prep-section' }, [
    h('div', { class: 'prep-sec-head' }, [
      h('h2', { class: 'prep-sec-title' }, ['赛道体检、实景地图与 4 大埋伏点']),
      h('span', { class: 'prep-sec-hint' }, ['点击埋伏点卡片或地图彩线可自动缩放到对应路段']),
    ]),
    chartCard,
    mapCard,
    hazardsGrid,
  ]);

  return {
    el: section,
    mountCharts: () => {
      renderElevationChart(chartHost, racePlan, st, ui.activeHazardId, (km) => setMapHoverKm(km));
      renderTrackMap(mapHost, racePlan, ui.mapLayer, ui.activeHazardId, (id) => {
        ui.activeHazardId = id;
        onRefresh();
      });
    },
  };
}

function renderTaperSection(onRefresh: () => void): HTMLElement {
  const todayStr = fmt(new Date());
  const checked = loadChecked('taper');
  const doneCount = racePlan.taperDays.filter((d) => checked.has(d.date)).length;

  const cards = racePlan.taperDays.map((day) => {
    const isToday = day.date === todayStr;
    const isPast = day.date < todayStr;
    const isDone = checked.has(day.date);

    return h(
      'div',
      {
        class: `prep-taper-card type-${day.type}${isToday ? ' is-today' : ''}${isDone ? ' is-done' : ''}${isPast && !isDone ? ' is-past' : ''}`,
        onclick: () => {
          if (checked.has(day.date)) checked.delete(day.date);
          else checked.add(day.date);
          saveChecked('taper', checked);
          onRefresh();
        },
      },
      [
        h('div', { class: 'ptc-top' }, [
          h('span', { class: 'ptc-date' }, [`${day.date.slice(5)} ${day.weekday}`]),
          isToday ? h('span', { class: 'ptc-today-tag' }, ['今天']) : document.createTextNode(''),
          h('span', { class: `ptc-check${isDone ? ' checked' : ''}` }, [isDone ? '✓' : '']),
        ]),
        h('div', { class: 'ptc-phase-row' }, [
          h('span', { class: `ptc-phase type-${day.type}` }, [day.phase]),
          h('span', { class: 'ptc-hr' }, [day.hrCap]),
        ]),
        h('div', { class: 'ptc-title' }, [day.title]),
        h('div', { class: 'ptc-dist' }, [day.distanceHint]),
        h('div', { class: 'ptc-detail' }, [day.detail]),
        h('div', { class: 'ptc-focus' }, [`要点：${day.focus}`]),
      ],
    );
  });

  return h('section', { class: 'prep-section' }, [
    h('div', { class: 'prep-sec-head' }, [
      h('h2', { class: 'prep-sec-title' }, ['赛前 8 天减量日历（Taper）']),
      h('span', { class: 'prep-sec-hint' }, [
        `本周总跑量压至 12–15 km · 已打卡 ${doneCount}/${racePlan.taperDays.length}（点击卡片勾选）`,
      ]),
    ]),
    h('div', { class: 'prep-taper-grid' }, cards),
  ]);
}

function renderSplitsSection(onRefresh: () => void): HTMLElement {
  const st = currentStrategy();
  const startSec = parseStartSeconds(racePlan.startTime);
  const hasCps = racePlan.checkpoints.length > 0;

  const modeSwitch = h('div', { class: 'seg-group' }, [
    h(
      'button',
      {
        class: `seg-btn${ui.splitMode === '5k' ? ' active' : ''}`,
        onclick: () => {
          ui.splitMode = '5k';
          onRefresh();
        },
      },
      ['按 5 km 拆分'],
    ),
    h(
      'button',
      {
        class: `seg-btn${ui.splitMode === 'cp' ? ' active' : ''}`,
        onclick: () => {
          ui.splitMode = 'cp';
          onRefresh();
        },
      },
      [hasCps ? `按 CP 站 (${racePlan.checkpoints.length})` : '按 CP 站（预留）'],
    ),
  ]);

  let body: HTMLElement;

  if (ui.splitMode === 'cp' && !hasCps) {
    body = h('div', { class: 'prep-cp-placeholder' }, [
      h('div', { class: 'pcp-title' }, ['CP 补给站分段已预留']),
      h('div', { class: 'pcp-desc' }, [
        '周六领物或组委会公布正式 CP 站位置与关门时间后，只需把各站公里数、海拔、关门时间和站内补给写入 ',
        h('code', {}, ['data/race-plan.json']),
        ' 的 ',
        h('code', {}, ['checkpoints']),
        ' 字段，此处及上方海拔剖面图就会自动切换为按 CP 站对齐的精确过站卡。',
      ]),
      h('div', { class: 'pcp-schema' }, [
        '预留字段：name · km · eleM · cutoffTime · services[] · stopBudgetSec',
      ]),
    ]);
  } else if (ui.splitMode === 'cp' && hasCps) {
    // Auto-render CP aligned table once checkpoints are provided
    const rows: HTMLElement[] = [];
    let prevKm = 0;
    for (const cp of racePlan.checkpoints) {
      const elapsed = estimateElapsedAtKm(racePlan, st, cp.km);
      const clk = fmtClock(startSec + elapsed);
      const segKm = Math.max(0, cp.km - prevKm);
      rows.push(
        h('tr', {}, [
          h('td', { class: 'strong' }, [cp.name]),
          h('td', { class: 'num' }, [`${cp.km.toFixed(1)} km (+${segKm.toFixed(1)})`]),
          h('td', { class: 'num' }, [cp.eleM != null ? `${cp.eleM} m` : '—']),
          h('td', { class: 'num strong' }, [clk]),
          h('td', { class: 'num' }, [cp.cutoffTime || '—']),
          h('td', {}, [cp.services?.join(' / ') || cp.note || '补水 + 盐丸']),
        ]),
      );
      prevKm = cp.km;
    }
    body = h('div', { class: 'prep-table-wrap' }, [
      h('table', { class: 'prep-table' }, [
        h('thead', {}, [
          h('tr', {}, [
            h('th', {}, ['站点']),
            h('th', { class: 'num' }, ['里程']),
            h('th', { class: 'num' }, ['海拔']),
            h('th', { class: 'num' }, ['预计到达']),
            h('th', { class: 'num' }, ['关门时间']),
            h('th', {}, ['补给与停留']),
          ]),
        ]),
        h('tbody', {}, rows),
      ]),
    ]);
  } else {
    let cumS = 0;
    const rows = racePlan.splits5k.map((sp, i) => {
      const eq = sp.distanceKm + sp.gainM / 100;
      const movS = Math.round(eq * st.eqPaceSec[i]);
      const stopS = st.cpStopSec[i];
      cumS += movS + stopS;
      const clk = fmtClock(startSec + cumS);
      const isBoss = sp.difficulty >= 5;

      return h('tr', { class: isBoss ? 'row-boss' : '' }, [
        h('td', { class: 'strong nowrap' }, [`${sp.startKm}–${sp.endKm} km`]),
        h('td', { class: 'num nowrap' }, [`+${sp.gainM} / -${sp.lossM} m`]),
        h('td', { class: 'nowrap' }, [
          h('div', { class: 'sp-stars' }, [stars(sp.difficulty)]),
          h('div', { class: 'sp-tag' }, [sp.tag]),
        ]),
        h('td', { class: 'num nowrap' }, [
          `${Math.round(movS / 60)} 分`,
          stopS > 0 ? h('span', { class: 'sp-stop' }, [` +${(stopS / 60).toFixed(1).replace(/\.0$/, '')}m停`]) : document.createTextNode(''),
        ]),
        h('td', { class: 'num strong nowrap' }, [fmtDuration(cumS)]),
        h('td', { class: 'num strong clock nowrap' }, [clk]),
        h('td', { class: 'nowrap' }, [sp.hrLabel]),
        h('td', { class: 'sp-fuel' }, [
          h('div', {}, [sp.fuel]),
          h('div', { class: 'sp-tip' }, [sp.tip]),
        ]),
      ]);
    });

    const totals = computeStrategyTotals(st);
    rows.push(
      h('tr', { class: 'row-total' }, [
        h('td', {}, ['全程合计']),
        h('td', { class: 'num' }, [`+${racePlan.stats.gainM} / -${racePlan.stats.lossM} m`]),
        h('td', {}, [`等强 ${racePlan.stats.eqDistanceKm} km`]),
        h('td', { class: 'num' }, [`停 ${Math.round(totals.stopS / 60)} 分`]),
        h('td', { class: 'num' }, [fmtDuration(totals.totalS)]),
        h('td', { class: 'num clock' }, [totals.finishClock]),
        h('td', {}, [fmtPaceSec(totals.avgPaceSec)]),
        h('td', {}, [`领先关门线（${racePlan.cutoffTime}）约 ${fmtHM(racePlan.cutoffHours * 3600 - totals.totalS)}`]),
      ]),
    );

    body = h('div', { class: 'prep-table-wrap' }, [
      h('table', { class: 'prep-table' }, [
        h('thead', {}, [
          h('tr', {}, [
            h('th', {}, ['分段']),
            h('th', { class: 'num' }, ['爬升 / 下降']),
            h('th', {}, ['难度']),
            h('th', { class: 'num' }, ['本段耗时']),
            h('th', { class: 'num' }, ['累计用时']),
            h('th', { class: 'num' }, ['预计钟点']),
            h('th', {}, ['心率参考']),
            h('th', {}, ['补给与战术执行']),
          ]),
        ]),
        h('tbody', {}, rows),
      ]),
    ]);
  }

  return h('section', { class: 'prep-section' }, [
    h('div', { class: 'prep-sec-head' }, [
      h('div', {}, [
        h('h2', { class: 'prep-sec-title' }, [`分段配速与补给作战卡（${st.label}）`]),
        h('div', { class: 'prep-sec-hint' }, ['点击顶部策略档位可实时重算用时与预计过点钟点；右上角可「导出图片」存相册']),
      ]),
      modeSwitch,
    ]),
    body,
    !hasCps && ui.splitMode === '5k'
      ? h('div', { class: 'prep-cp-banner' }, [
          h('strong', {}, ['CP 站预留提示：']),
          '目前尚未录入官方 CP 站坐标与关门时间；拿到手册后补入 ',
          h('code', {}, ['data/race-plan.json -> checkpoints']),
          ' 即可一键切换按 CP 站展示。',
        ])
      : document.createTextNode(''),
  ]);
}

function renderTimelineSection(onRefresh: () => void): HTMLElement {
  const items =
    ui.timelineTab === 'raceDay' ? racePlan.timelines.raceDay : racePlan.timelines.pickupDay;

  const tabs = h('div', { class: 'seg-group' }, [
    h(
      'button',
      {
        class: `seg-btn${ui.timelineTab === 'raceDay' ? ' active' : ''}`,
        onclick: () => {
          ui.timelineTab = 'raceDay';
          onRefresh();
        },
      },
      [`${racePlan.date.slice(5)} 比赛日（${racePlan.startTime} 发枪）`],
    ),
    h(
      'button',
      {
        class: `seg-btn${ui.timelineTab === 'pickupDay' ? ' active' : ''}`,
        onclick: () => {
          ui.timelineTab = 'pickupDay';
          onRefresh();
        },
      },
      [`${racePlan.pickupDate.slice(5)} 领物日`],
    ),
  ]);

  const list = h(
    'div',
    { class: 'prep-timeline' },
    items.map((it) =>
      h('div', { class: 'ptl-item' }, [
        h('div', { class: 'ptl-time' }, [it.time]),
        h('div', { class: 'ptl-dot' }),
        h('div', { class: 'ptl-body' }, [
          h('div', { class: 'ptl-title' }, [it.title]),
          h('div', { class: 'ptl-desc' }, [it.desc]),
        ]),
      ]),
    ),
  );

  const notes = h(
    'div',
    { class: 'prep-wave-notes' },
    racePlan.timelines.waveNotes.map((n) =>
      h('div', { class: 'pwn-card' }, [
        h('div', { class: 'pwn-title' }, [n.title]),
        h('div', { class: 'pwn-desc' }, [n.desc]),
      ]),
    ),
  );

  return h('section', { class: 'prep-section' }, [
    h('div', { class: 'prep-sec-head' }, [
      h('h2', { class: 'prep-sec-title' }, ['赛前 24 小时执行时间轴 & 8 点发枪提醒']),
      tabs,
    ]),
    h('div', { class: 'prep-timeline-layout' }, [list, notes]),
  ]);
}

function renderChecklistSection(onRefresh: () => void): HTMLElement {
  const checked = loadChecked('gear');
  const totalItems = racePlan.checklists.reduce((s, g) => s + g.items.length, 0);
  const doneItems = racePlan.checklists.reduce(
    (s, g) => s + g.items.filter((it) => checked.has(it.id)).length,
    0,
  );
  const pct = totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;

  const groups = racePlan.checklists.map((g) => {
    const gDone = g.items.filter((it) => checked.has(it.id)).length;
    return h('div', { class: 'prep-chk-group' }, [
      h('div', { class: 'pcg-head' }, [
        h('span', { class: 'pcg-title' }, [g.title]),
        h('span', { class: 'pcg-count' }, [`${gDone}/${g.items.length}`]),
      ]),
      h(
        'div',
        { class: 'pcg-list' },
        g.items.map((it) => {
          const isDone = checked.has(it.id);
          return h(
            'label',
            {
              class: `pcg-item${isDone ? ' done' : ''}`,
              onclick: (e: Event) => {
                e.preventDefault();
                if (checked.has(it.id)) checked.delete(it.id);
                else checked.add(it.id);
                saveChecked('gear', checked);
                onRefresh();
              },
            },
            [
              h('span', { class: `pcg-box${isDone ? ' checked' : ''}` }, [isDone ? '✓' : '']),
              h('span', { class: 'pcg-label' }, [it.label]),
            ],
          );
        }),
      ),
    ]);
  });

  const resetBtn =
    doneItems > 0
      ? h(
          'button',
          {
            class: 'prep-reset-btn',
            onclick: () => {
              saveChecked('gear', new Set());
              onRefresh();
            },
          },
          ['清空勾选'],
        )
      : document.createTextNode('');

  return h('section', { class: 'prep-section' }, [
    h('div', { class: 'prep-sec-head' }, [
      h('div', {}, [
        h('h2', { class: 'prep-sec-title' }, ['装备与补给打包清单']),
        h('div', { class: 'prep-sec-hint' }, ['勾选状态自动保存在本机浏览器，周六晚打包逐项划掉']),
      ]),
      h('div', { class: 'prep-chk-progress-wrap' }, [
        h('span', { class: 'prep-chk-pct' }, [`${doneItems}/${totalItems} (${pct}%)`]),
        h('div', { class: 'prep-chk-bar' }, [
          h('div', { class: 'prep-chk-fill', style: `width:${pct}%` }),
        ]),
        resetBtn,
      ]),
    ]),
    h('div', { class: 'prep-chk-grid' }, groups),
  ]);
}

function renderConfidenceSection(): HTMLElement {
  const allRecs = sortedRecords();
  const allRuns: (Run & { date: string })[] = [];
  for (const d of allRecs) {
    for (const r of d.runs) allRuns.push({ ...r, date: d.date });
  }

  const novRuns = allRuns.slice(-10);
  const novKm = novRuns.reduce((s, r) => s + r.distanceKm, 0);
  const novElev = novRuns.reduce((s, r) => s + (r.elevationGainM ?? 0), 0);

  const b2bRuns = allRuns.slice(-3);
  const b2bKm = b2bRuns.reduce((s, r) => s + r.distanceKm, 0);
  const b2bElev = b2bRuns.reduce((s, r) => s + (r.elevationGainM ?? 0), 0);

  const benchmarks = allRuns.slice(-4).map((r) => ({
    label: r.mode === 'race' && r.name ? `正赛 · ${r.name}` : r.surface === 'trail' ? '山地拉练' : '路跑训练',
    date: r.date,
  }));

  const rows = benchmarks
    .map((bm) => {
      const r = allRuns.find((x) => x.date === bm.date);
      if (!r) return null;
      const elev = r.elevationGainM ?? 0;
      const eqDist = r.distanceKm + elev / 100;
      const eqPace = eqDist > 0 ? r.durationS / eqDist : null;
      const ef = r.avgHr && r.durationS > 0 ? ((eqDist * 1000) / (r.durationS / 60) / r.avgHr).toFixed(3) : '—';
      return h('tr', {}, [
        h('td', { class: 'strong' }, [bm.label]),
        h('td', { class: 'nowrap' }, [r.date]),
        h('td', { class: 'num nowrap' }, [`${fmtKm(r.distanceKm)} km / +${elev} m`]),
        h('td', { class: 'num nowrap' }, [fmtDuration(r.durationS)]),
        h('td', { class: 'num strong nowrap' }, [fmtPaceSec(eqPace)]),
        h('td', { class: 'num nowrap' }, [r.avgHr ? `${r.avgHr} bpm` : '—']),
        h('td', { class: 'num nowrap' }, [ef]),
      ]);
    })
    .filter((x): x is HTMLTableRowElement => x !== null);

  return h('section', { class: 'prep-section' }, [
    h('div', { class: 'prep-sec-head' }, [
      h('h2', { class: 'prep-sec-title' }, ['个人备赛底气（自动同步训练数据）']),
      h('span', { class: 'prep-sec-hint' }, ['来自 data/running.json 真实记录，等强配速按 +100m = 1km 折算']),
    ]),
    h('div', { class: 'prep-conf-cards' }, [
      h('div', { class: 'prep-conf-card' }, [
        h('div', { class: 'pcc-label' }, ['近期累计拉练']),
        h('div', { class: 'pcc-val' }, [`${fmtKm(novKm)} km · +${novElev} m`]),
        h('div', { class: 'pcc-sub' }, [`共 ${novRuns.length} 次训练记录`]),
      ]),
      h('div', { class: 'prep-conf-card accent' }, [
        h('div', { class: 'pcc-label' }, ['赛前连续拉练（近 3 次）']),
        h('div', { class: 'pcc-val' }, [`${fmtKm(b2bKm)} km · +${b2bElev} m`]),
        h('div', { class: 'pcc-sub' }, ['用于评估赛前体能储备与恢复状态']),
      ]),
      h('div', { class: 'prep-conf-card' }, [
        h('div', { class: 'pcc-label' }, ['历史跑步次数']),
        h('div', { class: 'pcc-val' }, [`${allRuns.length} 次`]),
        h('div', { class: 'pcc-sub' }, ['等强配速按 +100m 爬升 = 1km 折算']),
      ]),
    ]),
    h('div', { class: 'prep-table-wrap' }, [
      h('table', { class: 'prep-table' }, [
        h('thead', {}, [
          h('tr', {}, [
            h('th', {}, ['参考场次']),
            h('th', {}, ['日期']),
            h('th', { class: 'num' }, ['距离 / 爬升']),
            h('th', { class: 'num' }, ['用时']),
            h('th', { class: 'num' }, ['等强配速']),
            h('th', { class: 'num' }, ['平均心率']),
            h('th', { class: 'num' }, ['效率 EF']),
          ]),
        ]),
        h('tbody', {}, rows),
      ]),
    ]),
  ]);
}

export function cleanupPrep(): void {
  disposeProfileChart();
  disposeTrackMap();
}

export function renderPrep(): HTMLElement {
  const root = h('div', { class: 'view prep-view' });

  if (!racePlan || !racePlan.id || !racePlan.strategies?.length) {
    mount(
      root,
      h('div', { class: 'day-empty' }, [
        '暂无备赛计划（在 data/race-plan.json 填入赛道与策略配置后重新构建）。',
      ]),
    );
    return root;
  }

  const rerender = () => {
    const course = renderCourseSection(rerender);
    mount(
      root,
      renderHero(rerender),
      course.el,
      renderTaperSection(rerender),
      renderSplitsSection(rerender),
      renderTimelineSection(rerender),
      renderChecklistSection(rerender),
      renderConfidenceSection(),
    );
    // Defer ECharts & Leaflet init one frame so containers have layout dimensions
    requestAnimationFrame(() => course.mountCharts());
  };

  rerender();
  return root;
}
