import * as echarts from 'echarts/core';
import { LineChart, ScatterChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { RaceHazard, RacePlan, RaceStrategy } from '../types';

echarts.use([
  LineChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  CanvasRenderer,
]);

let profileChart: echarts.ECharts | null = null;
let resizeBound = false;

function parseStartSeconds(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 3600 + m * 60;
}

function fmtClock(secFromMidnight: number): string {
  const h = Math.floor(secFromMidnight / 3600) % 24;
  const m = Math.floor((secFromMidnight % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Estimate elapsed seconds at any km along the course under a given strategy. */
export function estimateElapsedAtKm(plan: RacePlan, strategy: RaceStrategy, km: number): number {
  const splits = plan.splits5k;
  let cum = 0;
  for (let i = 0; i < splits.length; i++) {
    const sp = splits[i];
    const eqDist = sp.distanceKm + sp.gainM / 100;
    const segMov = eqDist * strategy.eqPaceSec[i];
    if (km <= sp.endKm) {
      const frac = sp.distanceKm > 0 ? Math.max(0, Math.min(1, (km - sp.startKm) / sp.distanceKm)) : 0;
      return Math.round(cum + segMov * frac);
    }
    cum += segMov + strategy.cpStopSec[i];
  }
  return Math.round(cum);
}

export function disposeProfileChart(): void {
  if (profileChart) {
    profileChart.dispose();
    profileChart = null;
  }
}

export function renderElevationChart(
  container: HTMLElement,
  plan: RacePlan,
  strategy: RaceStrategy,
  activeHazardId: string | null,
  onHoverKm?: (km: number | null) => void,
): void {
  disposeProfileChart();
  profileChart = echarts.init(container);
  if (!resizeBound) {
    resizeBound = true;
    window.addEventListener('resize', () => profileChart?.resize());
  }

  if (onHoverKm) {
    profileChart.on('updateAxisPointer', (evt: unknown) => {
      const e = evt as { axesInfo?: { value?: number }[] };
      const km = e?.axesInfo?.[0]?.value;
      if (typeof km === 'number' && !Number.isNaN(km)) {
        onHoverKm(km);
      }
    });
    profileChart.getZr().on('globalout', () => onHoverKm(null));
  }

  const startSec = parseStartSeconds(plan.startTime);

  const areaColor = (sev: RaceHazard['severity'], active: boolean): string => {
    if (sev === 'extreme') return active ? 'rgba(220, 38, 38, 0.28)' : 'rgba(239, 68, 68, 0.16)';
    if (sev === 'high') return active ? 'rgba(234, 88, 12, 0.24)' : 'rgba(245, 158, 11, 0.14)';
    return active ? 'rgba(99, 102, 241, 0.22)' : 'rgba(99, 102, 241, 0.10)';
  };

  const markAreas = plan.hazards.map((hz) => {
    const active = hz.id === activeHazardId;
    return [
      {
        name: hz.title,
        xAxis: hz.startKm,
        itemStyle: {
          color: areaColor(hz.severity, active),
          borderColor: active ? '#dc2626' : 'transparent',
          borderWidth: active ? 1 : 0,
        },
        label: {
          show: true,
          position: 'insideTop',
          color: hz.severity === 'extreme' ? '#b91c1c' : hz.severity === 'high' ? '#c2410c' : '#4338ca',
          fontSize: 10,
          fontWeight: active ? 700 : 600,
          distance: 4,
          formatter: hz.title,
        },
      },
      { xAxis: hz.endKm },
    ];
  });

  // Reserved CP markLines (auto-rendered once checkpoints are populated)
  const cpLines = plan.checkpoints.map((cp) => ({
    xAxis: cp.km,
    name: cp.name,
    lineStyle: { color: '#0f766e', type: 'dashed' as const, width: 1.5 },
    label: {
      formatter: `${cp.name}\n${cp.km}km`,
      color: '#0f766e',
      fontSize: 10,
      fontWeight: 600,
      backgroundColor: '#f0fdfa',
      padding: [2, 5],
      borderRadius: 4,
    },
  }));

  const seriesData = plan.profile.map(([km, ele, gain, grade]) => ({
    value: [km, ele],
    gain,
    grade,
  }));

  profileChart.setOption({
    animation: false,
    grid: { left: 48, right: 20, top: 34, bottom: 34 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderColor: '#334155',
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (params: unknown) => {
        const arr = params as { data?: { value: [number, number]; gain: number; grade: number } }[];
        const item = arr?.[0]?.data;
        if (!item) return '';
        const [km, ele] = item.value;
        const elapsed = estimateElapsedAtKm(plan, strategy, km);
        const clk = fmtClock(startSec + elapsed);
        const h = Math.floor(elapsed / 3600);
        const m = Math.floor((elapsed % 3600) / 60);
        const gradeColor =
          item.grade >= 18 ? '#fca5a5' : item.grade <= -15 ? '#93c5fd' : '#cbd5e1';
        return [
          `<div style="font-weight:700;margin-bottom:4px;">${km.toFixed(1)} km · 预计 ${clk}（+${h}h${String(m).padStart(2, '0')}m）</div>`,
          `海拔：<b>${ele.toFixed(0)} m</b>　累计爬升：<b>+${item.gain} m</b>`,
          `<br/>局部坡度：<span style="color:${gradeColor};font-weight:600;">${item.grade > 0 ? '+' : ''}${item.grade.toFixed(1)}%</span>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'value',
      min: 0,
      max: Math.ceil(plan.stats.distanceKm),
      interval: 5,
      axisLabel: { color: '#64748b', fontSize: 11, formatter: (v: number) => `${v}km` },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      splitLine: { lineStyle: { color: '#f1f5f9' } },
    },
    yAxis: {
      type: 'value',
      min: 340,
      max: 700,
      interval: 60,
      axisLabel: { color: '#94a3b8', fontSize: 11, formatter: (v: number) => `${v}m` },
      splitLine: { lineStyle: { color: '#eef2f7' } },
    },
    series: [
      {
        name: '海拔',
        type: 'line',
        data: seriesData,
        showSymbol: false,
        smooth: 0.15,
        lineStyle: { width: 2.2, color: '#d97706' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(245, 158, 11, 0.34)' },
            { offset: 1, color: 'rgba(245, 158, 11, 0.04)' },
          ]),
        },
        markArea: {
          silent: true,
          data: markAreas as never,
        },
        markLine: cpLines.length
          ? {
              silent: true,
              symbol: ['none', 'none'],
              data: cpLines as never,
            }
          : undefined,
        markPoint: {
          symbol: 'circle',
          symbolSize: 8,
          itemStyle: { color: '#dc2626', borderColor: '#fff', borderWidth: 2 },
          label: {
            show: true,
            position: 'right',
            distance: 6,
            fontSize: 10,
            fontWeight: 700,
            color: '#b91c1c',
            backgroundColor: '#fef2f2',
            borderColor: '#fecaca',
            borderWidth: 1,
            borderRadius: 4,
            padding: [2, 5],
            formatter: `${Math.round(plan.stats.maxEleM)}m`,
          },
          data: [{ coord: [plan.stats.maxEleKm, plan.stats.maxEleM] }],
        },
      },
    ],
  });
}

/** Render a clean closed-loop GPX minimap SVG with start/finish & hazard highlights. */
export function renderTrackSvg(plan: RacePlan, activeHazardId: string | null): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 260 320');
  svg.setAttribute('class', 'prep-track-svg');

  const lats = plan.track.map((p) => p[1]);
  const lons = plan.track.map((p) => p[2]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);

  // Preserve aspect ratio accounting for latitude cosine (~29.5 deg)
  const cosLat = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const spanX = (maxLon - minLon) * cosLat;
  const spanY = maxLat - minLat;
  const pad = 26;
  const innerW = 260 - pad * 2;
  const innerH = 320 - pad * 2;
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const offX = pad + (innerW - spanX * scale) / 2;
  const offY = pad + (innerH - spanY * scale) / 2;

  const project = (lat: number, lon: number): [number, number] => [
    offX + (lon - minLon) * cosLat * scale,
    offY + (maxLat - lat) * scale,
  ];

  const makeEl = (tag: string, attrs: Record<string, string | number>) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };

  // Subtle compass north indicator
  const north = makeEl('text', { x: 236, y: 22, 'font-size': 10, fill: '#94a3b8', 'text-anchor': 'middle', 'font-weight': 700 });
  north.textContent = 'N ↑';
  svg.append(north);

  // Full track base path
  const dBase = plan.track
    .map((p, i) => {
      const [x, y] = project(p[1], p[2]);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  svg.append(
    makeEl('path', {
      d: dBase,
      fill: 'none',
      stroke: '#cbd5e1',
      'stroke-width': 4,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  svg.append(
    makeEl('path', {
      d: dBase,
      fill: 'none',
      stroke: '#f59e0b',
      'stroke-width': 2.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );

  // Highlight hazard segments on the loop
  for (const hz of plan.hazards) {
    const seg = plan.track.filter((p) => p[0] >= hz.startKm && p[0] <= hz.endKm);
    if (seg.length < 2) continue;
    const active = hz.id === activeHazardId;
    const stroke = hz.severity === 'extreme' ? '#dc2626' : hz.severity === 'high' ? '#ea580c' : '#6366f1';
    const dSeg = seg
      .map((p, i) => {
        const [x, y] = project(p[1], p[2]);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    svg.append(
      makeEl('path', {
        d: dSeg,
        fill: 'none',
        stroke,
        'stroke-width': active ? 5.5 : 3.4,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: activeHazardId && !active ? 0.35 : 0.95,
      }),
    );

    // Marker dot at peakKm
    const peakPt = plan.track.reduce((best, cur) =>
      Math.abs(cur[0] - hz.peakKm) < Math.abs(best[0] - hz.peakKm) ? cur : best,
    );
    const [px, py] = project(peakPt[1], peakPt[2]);
    svg.append(
      makeEl('circle', {
        cx: px.toFixed(1),
        cy: py.toFixed(1),
        r: active ? 5.5 : 4,
        fill: stroke,
        stroke: '#fff',
        'stroke-width': 1.5,
      }),
    );
  }

  // Checkpoint markers (if populated)
  for (const cp of plan.checkpoints) {
    const pt = plan.track.reduce((best, cur) =>
      Math.abs(cur[0] - cp.km) < Math.abs(best[0] - cp.km) ? cur : best,
    );
    const [cx, cy] = project(pt[1], pt[2]);
    svg.append(makeEl('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: 4.5, fill: '#0f766e', stroke: '#fff', 'stroke-width': 1.5 }));
  }

  // Start / Finish marker
  const [sx, sy] = project(plan.track[0][1], plan.track[0][2]);
  svg.append(makeEl('circle', { cx: sx.toFixed(1), cy: sy.toFixed(1), r: 6.5, fill: '#10b981', stroke: '#fff', 'stroke-width': 2 }));
  const sfLabel = makeEl('text', {
    x: (sx + 9).toFixed(1),
    y: (sy - 6).toFixed(1),
    'font-size': 10,
    'font-weight': 700,
    fill: '#065f46',
    style: 'paint-order:stroke;stroke:#ffffff;stroke-width:3px;stroke-linejoin:round;',
  });
  sfLabel.textContent = '起/终点';
  svg.append(sfLabel);

  // Peak elevation label
  const peak = plan.track.reduce((best, cur) => (cur[3] > best[3] ? cur : best));
  const [kx, ky] = project(peak[1], peak[2]);
  const pkLabel = makeEl('text', {
    x: Math.min(200, kx + 8).toFixed(1),
    y: (ky + 4).toFixed(1),
    'font-size': 10,
    'font-weight': 700,
    fill: '#b91c1c',
    style: 'paint-order:stroke;stroke:#ffffff;stroke-width:3px;stroke-linejoin:round;',
  });
  pkLabel.textContent = `最高 ${Math.round(peak[3])}m`;
  svg.append(pkLabel);

  return svg;
}
