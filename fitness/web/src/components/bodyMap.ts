import { h } from '../utils/dom';
import {
  ALL_MUSCLES,
  MUSCLE_META,
  type MuscleId,
  type MuscleLoadMap,
  type MuscleRecoveryMap,
  type RecoveryStatus,
} from '../utils/muscleMap';
import { fmtVolume } from '../utils/format';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag: string, attrs: Record<string, string | number> = {}): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/** 根据 0..1 强度插值：浅灰(0) -> 淡紫 -> 紫罗兰 -> 深紫 -> 洋红。 */
function heatColor(ratio: number): string {
  if (ratio <= 0) return '#e9eef6';
  const stops: [number, [number, number, number]][] = [
    [0.01, [237, 233, 254]], // #ede9fe
    [0.28, [196, 181, 253]], // #c4b5fd
    [0.58, [139, 92, 246]], // #8b5cf6
    [0.82, [124, 58, 237]], // #7c3aed
    [1.0, [192, 38, 211]], // #c026d3
  ];
  const r = Math.max(0.01, Math.min(1, ratio));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (r >= t0 && r <= t1) {
      const k = (r - t0) / (t1 - t0);
      const R = Math.round(c0[0] + k * (c1[0] - c0[0]));
      const G = Math.round(c0[1] + k * (c1[1] - c0[1]));
      const B = Math.round(c0[2] + k * (c1[2] - c0[2]));
      return `rgb(${R},${G},${B})`;
    }
  }
  return '#c026d3';
}

function recoveryColor(status: RecoveryStatus): string {
  switch (status) {
    case 'fatigued':
      return '#ef4444';
    case 'recovering':
      return '#f59e0b';
    case 'ready':
      return '#10b981';
    case 'stale':
      return '#cbd5e1';
  }
}

export function recoveryLabel(status: RecoveryStatus): string {
  switch (status) {
    case 'fatigued':
      return '疲劳修复中';
    case 'recovering':
      return '恢复中';
    case 'ready':
      return '满血可练';
    case 'stale':
      return '超7天未练';
  }
}

interface MuscleShape {
  muscle: MuscleId;
  paths: string[];
}

/**
 * 正面解剖矢量路径（viewBox 0 0 180 330，中心 x = 90）。
 * 左右对称平滑路径，清晰区分胸、肩前/中、二头、前臂、核心、股四、内收肌、小腿前侧辅助轮廓。
 */
const FRONT_SILHOUETTE = [
  // 头与颈
  'M 90 14 C 101 14 107 23 107 34 C 107 45 100 54 90 54 C 80 54 73 45 73 34 C 73 23 79 14 90 14 Z',
  'M 81 52 L 99 52 L 103 66 L 77 66 Z',
  // 躯干与骨盆底座
  'M 64 66 Q 90 61 116 66 L 122 104 L 114 152 L 117 175 L 90 186 L 63 175 L 66 152 L 58 104 Z',
  // 左/右双手与双脚中性底座
  'M 32 162 C 29 170 30 181 36 184 C 41 185 45 177 44 166 Z',
  'M 148 162 C 151 170 150 181 144 184 C 139 185 135 177 136 166 Z',
  'M 62 308 L 76 308 L 78 320 Q 67 324 59 318 Z',
  'M 118 308 L 104 308 L 102 320 Q 113 324 121 318 Z',
  // 膝盖中性关节
  'M 64 236 Q 73 232 82 236 L 80 250 Q 73 253 66 250 Z',
  'M 116 236 Q 107 232 98 236 L 100 250 Q 107 253 114 250 Z',
];

const FRONT_MUSCLES: MuscleShape[] = [
  {
    muscle: 'shoulders_front',
    paths: [
      'M 65 66 C 53 67 45 77 45 90 C 46 98 52 101 58 97 L 64 79 Z',
      'M 115 66 C 127 67 135 77 135 90 C 134 98 128 101 122 97 L 116 79 Z',
    ],
  },
  {
    muscle: 'chest',
    paths: [
      'M 89 72 L 66 72 C 62 80 61 95 66 104 C 73 108 84 106 89 101 Z',
      'M 91 72 L 114 72 C 118 80 119 95 114 104 C 107 108 96 106 91 101 Z',
    ],
  },
  {
    muscle: 'biceps',
    paths: [
      'M 46 94 C 42 106 41 121 44 132 L 54 132 C 58 120 58 106 56 97 Z',
      'M 134 94 C 138 106 139 121 136 132 L 126 132 C 122 120 122 106 124 97 Z',
    ],
  },
  {
    muscle: 'forearms',
    paths: [
      'M 43 134 L 54 134 L 46 164 L 35 162 C 36 151 39 141 43 134 Z',
      'M 137 134 L 126 134 L 134 164 L 145 162 C 144 151 141 141 137 134 Z',
    ],
  },
  {
    muscle: 'core',
    paths: [
      // 腹直肌 6 块分区 + 侧腹腹斜肌
      'M 75 108 L 89 108 L 89 124 L 75 124 Z',
      'M 91 108 L 105 108 L 105 124 L 91 124 Z',
      'M 76 126 L 89 126 L 89 142 L 76 142 Z',
      'M 91 126 L 104 126 L 104 142 L 91 142 Z',
      'M 77 144 L 89 144 L 89 164 L 79 162 Z',
      'M 91 144 L 103 144 L 101 162 L 91 164 Z',
      'M 64 108 L 73 110 L 74 154 L 66 150 Z',
      'M 116 108 L 107 110 L 106 154 L 114 150 Z',
    ],
  },
  {
    muscle: 'adductors',
    paths: [
      'M 88 184 L 79 180 L 76 226 L 83 230 C 87 215 88 198 88 184 Z',
      'M 92 184 L 101 180 L 104 226 L 97 230 C 93 215 92 198 92 184 Z',
    ],
  },
  {
    muscle: 'quads',
    paths: [
      'M 63 175 L 78 180 L 75 232 L 64 233 C 57 214 57 192 63 175 Z',
      'M 117 175 L 102 180 L 105 232 L 116 233 C 123 214 123 192 117 175 Z',
    ],
  },
  {
    muscle: 'calves',
    paths: [
      'M 65 252 L 80 252 C 82 271 79 292 75 307 L 64 307 C 61 289 61 268 65 252 Z',
      'M 115 252 L 100 252 C 98 271 101 292 105 307 L 116 307 C 119 289 119 268 115 252 Z',
    ],
  },
];

/**
 * 背面解剖矢量路径（viewBox 0 0 180 330，中心 x = 90）。
 * 清晰区分肩后束/斜方、背阔/上背、三头、前臂、下背、臀肌、腘绳肌、小腿。
 */
const BACK_SILHOUETTE = [
  'M 90 14 C 101 14 107 23 107 34 C 107 45 100 54 90 54 C 80 54 73 45 73 34 C 73 23 79 14 90 14 Z',
  'M 81 52 L 99 52 L 103 65 L 77 65 Z',
  'M 64 66 Q 90 61 116 66 L 122 104 L 114 156 L 118 182 L 62 182 L 66 156 L 58 104 Z',
  'M 32 162 C 29 170 30 181 36 184 C 41 185 45 177 44 166 Z',
  'M 148 162 C 151 170 150 181 144 184 C 139 185 135 177 136 166 Z',
  'M 62 308 L 76 308 L 78 320 Q 67 324 59 318 Z',
  'M 118 308 L 104 308 L 102 320 Q 113 324 121 318 Z',
  // 腘窝中性关节
  'M 64 238 L 82 238 L 80 250 L 66 250 Z',
  'M 116 238 L 98 238 L 100 250 L 114 250 Z',
];

const BACK_MUSCLES: MuscleShape[] = [
  {
    muscle: 'shoulders_rear',
    paths: [
      // 上斜方 + 左右肩后束
      'M 80 60 L 100 60 L 112 73 L 90 83 L 68 73 Z',
      'M 66 67 C 53 68 45 78 46 91 C 47 98 53 100 59 95 L 66 78 Z',
      'M 114 67 C 127 68 135 78 134 91 C 133 98 127 100 121 95 L 114 78 Z',
    ],
  },
  {
    muscle: 'back',
    paths: [
      // 左/右背阔与中背
      'M 67 76 L 89 85 L 89 133 L 71 131 C 62 115 60 95 67 76 Z',
      'M 113 76 L 91 85 L 91 133 L 109 131 C 118 115 120 95 113 76 Z',
    ],
  },
  {
    muscle: 'triceps',
    paths: [
      'M 46 94 C 42 106 41 121 44 132 L 55 132 C 59 120 59 106 57 96 Z',
      'M 134 94 C 138 106 139 121 136 132 L 125 132 C 121 120 121 106 123 96 Z',
    ],
  },
  {
    muscle: 'forearms',
    paths: [
      'M 43 134 L 54 134 L 46 164 L 35 162 C 36 151 39 141 43 134 Z',
      'M 137 134 L 126 134 L 134 164 L 145 162 C 144 151 141 141 137 134 Z',
    ],
  },
  {
    muscle: 'lower_back',
    paths: [
      'M 72 135 L 89 135 L 89 158 L 70 156 Z',
      'M 91 135 L 108 135 L 110 156 L 91 158 Z',
    ],
  },
  {
    muscle: 'glutes',
    paths: [
      'M 68 159 L 89 160 L 89 191 C 78 193 65 188 61 178 C 60 170 63 163 68 159 Z',
      'M 112 159 L 91 160 L 91 191 C 102 193 115 188 119 178 C 120 170 117 163 112 159 Z',
    ],
  },
  {
    muscle: 'hamstrings',
    paths: [
      'M 62 184 C 70 193 80 194 87 192 L 83 236 L 64 236 C 58 218 58 199 62 184 Z',
      'M 118 184 C 110 193 100 194 93 192 L 97 236 L 116 236 C 122 218 122 199 118 184 Z',
    ],
  },
  {
    muscle: 'calves',
    paths: [
      'M 65 251 L 81 251 C 85 268 82 287 76 307 L 64 307 C 58 286 59 266 65 251 Z',
      'M 115 251 L 99 251 C 95 268 98 287 104 307 L 116 307 C 122 286 121 266 115 251 Z',
    ],
  },
];

export interface BodyMapOptions {
  mode: 'heat' | 'recovery';
  loads: MuscleLoadMap;
  recovery?: MuscleRecoveryMap;
  selectedMuscle?: MuscleId | null;
  onSelectMuscle?: (muscle: MuscleId | null) => void;
  size?: 'compact' | 'standard' | 'large';
  maxRefScore?: number; // 热力归一化上限（缺省自动取当前最大或合理下限）
}

function buildFigure(
  label: string,
  silhouette: string[],
  shapes: MuscleShape[],
  opts: BodyMapOptions,
  maxScore: number,
  onHover: (id: MuscleId | null) => void,
): HTMLElement {
  const svg = svgEl('svg', {
    viewBox: '0 0 180 330',
    class: `bm-svg bm-${opts.size ?? 'standard'}`,
    role: 'img',
    'aria-label': `${label}肌群图`,
  });

  // 底座剪影
  const baseG = svgEl('g', { class: 'bm-base' });
  for (const d of silhouette) {
    baseG.appendChild(
      svgEl('path', {
        d,
        fill: '#f1f5f9',
        stroke: '#cbd5e1',
        'stroke-width': 1.2,
      }),
    );
  }
  svg.appendChild(baseG);

  // 肌群交互区域
  for (const shape of shapes) {
    const id = shape.muscle;
    const isSel = opts.selectedMuscle === id;
    let fill = '#e9eef6';
    if (opts.mode === 'recovery' && opts.recovery) {
      fill = recoveryColor(opts.recovery[id].status);
    } else {
      const score = opts.loads[id]?.score ?? 0;
      fill = score > 0 ? heatColor(score / maxScore) : '#e9eef6';
    }

    const g = svgEl('g', {
      class: `bm-region${isSel ? ' selected' : ''}`,
      'data-muscle': id,
    });

    const titleEl = svgEl('title');
    if (opts.mode === 'recovery' && opts.recovery) {
      const info = opts.recovery[id];
      titleEl.textContent = `${MUSCLE_META[id].label}：${recoveryLabel(info.status)}${
        info.lastDate ? `（上次 ${info.lastDate}，${info.daysAgo}天前）` : ''
      }`;
    } else {
      const load = opts.loads[id];
      titleEl.textContent = `${MUSCLE_META[id].label}：${load.score > 0 ? `${load.score} 组/当量` : '未训练'}`;
    }
    g.appendChild(titleEl);

    for (const d of shape.paths) {
      g.appendChild(
        svgEl('path', {
          d,
          fill,
          stroke: isSel ? '#4338ca' : '#ffffff',
          'stroke-width': isSel ? 2.2 : 1.15,
          'stroke-linejoin': 'round',
        }),
      );
    }

    g.addEventListener('mouseenter', () => onHover(id));
    g.addEventListener('mouseleave', () => onHover(null));
    g.addEventListener('click', (e) => {
      e.stopPropagation();
      if (opts.onSelectMuscle) {
        opts.onSelectMuscle(opts.selectedMuscle === id ? null : id);
      }
    });
    svg.appendChild(g);
  }

  return h('div', { class: 'bm-figure' }, [
    svg,
    h('div', { class: 'bm-fig-label' }, [label]),
  ]);
}

function renderFocusBanner(
  id: MuscleId | null,
  opts: BodyMapOptions,
): HTMLElement {
  if (!id) {
    const msg =
      opts.mode === 'recovery'
        ? '悬停查看部位恢复进度 · 点击高亮或查看详情'
        : '悬停查看动作明细 · 点击部位可反选高亮';
    return h('div', { class: 'bm-info muted' }, [msg]);
  }
  const meta = MUSCLE_META[id];
  if (opts.mode === 'recovery' && opts.recovery) {
    const info = opts.recovery[id];
    const dot = h('span', { class: 'wr-dot', style: `background:${recoveryColor(info.status)}` }, []);
    const detail = info.lastDate
      ? `上次 ${info.lastDate}（${info.daysAgo === 0 ? '今天' : `${info.daysAgo} 天前`} · ${info.lastSources.join('、')}）`
      : '近期无训练记录';
    return h('div', { class: 'bm-info' }, [
      dot,
      h('b', {}, [meta.label]),
      h('span', { class: 'bm-info-tag' }, [`${recoveryLabel(info.status)} ${info.recoveryPct}%`]),
      h('span', { class: 'bm-info-detail' }, [detail]),
    ]);
  }

  const load = opts.loads[id];
  if (!load || load.score <= 0) {
    return h('div', { class: 'bm-info' }, [
      h('b', {}, [meta.label]),
      h('span', { class: 'bm-info-detail' }, ['当前范围内未训练']),
    ]);
  }
  const parts: string[] = [];
  if (load.strengthSets > 0) parts.push(`力量 ${load.strengthSets} 组`);
  if (load.cardioLoad > 0) parts.push(`跑步/有氧 +${load.cardioLoad}`);
  if (load.volumeKg > 0) parts.push(`容量 ${fmtVolume(load.volumeKg)}`);
  const topNames = load.contributions.slice(0, 4).map((c) => c.name).join('、');
  return h('div', { class: 'bm-info' }, [
    h('b', {}, [meta.label]),
    h('span', { class: 'bm-info-tag' }, [parts.join(' · ')]),
    topNames ? h('span', { class: 'bm-info-detail' }, [topNames]) : document.createTextNode(''),
  ]);
}

/** 渲染双面人体 SVG + 图例 + 悬停信息条。 */
export function renderBodyMap(opts: BodyMapOptions): HTMLElement {
  const maxActual = Math.max(...ALL_MUSCLES.map((m) => opts.loads[m]?.score ?? 0), 0);
  const maxScore = opts.maxRefScore ? Math.max(opts.maxRefScore, maxActual) : Math.max(maxActual, 4);

  const infoHost = h('div', { class: 'bm-info-host' });
  const updateInfo = (hoverId: MuscleId | null) => {
    infoHost.innerHTML = '';
    infoHost.append(renderFocusBanner(hoverId ?? opts.selectedMuscle ?? null, opts));
  };
  updateInfo(null);

  const figures = h('div', { class: 'bm-figures' }, [
    buildFigure('正面', FRONT_SILHOUETTE, FRONT_MUSCLES, opts, maxScore, updateInfo),
    buildFigure('背面', BACK_SILHOUETTE, BACK_MUSCLES, opts, maxScore, updateInfo),
  ]);

  const legend =
    opts.mode === 'recovery'
      ? h('div', { class: 'bm-legend' }, [
          h('span', { class: 'bm-leg-item' }, [h('i', { style: 'background:#ef4444' }, []), '疲劳(刚练)']),
          h('span', { class: 'bm-leg-item' }, [h('i', { style: 'background:#f59e0b' }, []), '恢复中']),
          h('span', { class: 'bm-leg-item' }, [h('i', { style: 'background:#10b981' }, []), '满血可练']),
          h('span', { class: 'bm-leg-item' }, [h('i', { style: 'background:#cbd5e1' }, []), '>7天未练']),
        ])
      : h('div', { class: 'bm-legend' }, [
          h('span', { class: 'bm-leg-txt' }, ['未练']),
          h('span', { class: 'bm-leg-bar' }, []),
          h('span', { class: 'bm-leg-txt' }, ['高刺激']),
        ]);

  return h('div', { class: `body-map bm-wrap-${opts.size ?? 'standard'}` }, [
    figures,
    legend,
    infoHost,
  ]);
}

/** 渲染某周期肌群标签胶囊列表（按刺激量降序），支持点击选中反选。 */
export function renderMusclePills(
  loads: MuscleLoadMap,
  selectedMuscle: MuscleId | null,
  onSelect: (m: MuscleId | null) => void,
  limit = 14,
): HTMLElement {
  const active = ALL_MUSCLES.map((id) => loads[id])
    .filter((l) => l.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  if (!active.length) {
    return h('div', { class: 'bm-pills-empty' }, ['暂无肌群训练记录']);
  }

  const maxScore = Math.max(active[0].score, 1);
  return h(
    'div',
    { class: 'bm-pills' },
    active.map((l) => {
      const isSel = selectedMuscle === l.id;
      const dotColor = heatColor(l.score / maxScore);
      const valText =
        l.strengthSets > 0 && l.cardioLoad > 0
          ? `${l.strengthSets}组+有氧`
          : l.strengthSets > 0
            ? `${l.strengthSets}组`
            : `有氧 ${l.cardioLoad}`;
      return h(
        'button',
        {
          class: `bm-pill${isSel ? ' active' : ''}`,
          onclick: () => onSelect(isSel ? null : l.id),
          title: `点击${isSel ? '取消' : ''}筛选 ${MUSCLE_META[l.id].label}`,
        },
        [
          h('span', { class: 'wr-dot', style: `background:${dotColor}` }, []),
          h('span', { class: 'bm-pill-name' }, [MUSCLE_META[l.id].short]),
          h('span', { class: 'bm-pill-val' }, [valText]),
        ],
      );
    }),
  );
}
