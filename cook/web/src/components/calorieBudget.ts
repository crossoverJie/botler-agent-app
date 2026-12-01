import { zone } from '../data';
import type { DayRecord } from '../types';
import { h } from '../utils/dom';
import { ZONE_COLORS, ZONE_LABELS, zoneKey, type CutZone, type ZoneKey } from '../utils/calorie';
import { fmt } from '../utils/date';

const r = (n: number): number => Math.round(n);

/** 一段分区色带；dataset.zone 用于悬浮时高亮。 */
function band(key: ZoneKey, from: number, to: number, pnum: (v: number) => number): HTMLElement {
  return h('span', {
    class: 'bb-band',
    dataset: { zone: key },
    style: `left:${pnum(from).toFixed(2)}%;width:${(pnum(to) - pnum(from)).toFixed(2)}%;background:${ZONE_COLORS[key]}`,
  }, []);
}

/** 悬浮提示里显示的该分区热量范围。 */
function zoneRange(key: ZoneKey, z: CutZone): string {
  switch (key) {
    case 'low':
      return `<${r(z.cutMin)} kcal`;
    case 'cut':
      return `${r(z.cutMin)}–${r(z.cutMax)} kcal`;
    case 'near':
      return `${r(z.cutMax)}–${r(z.maintenance)} kcal`;
    case 'over':
      return `>${r(z.maintenance)} kcal`;
  }
}

function legendItem(color: string, text: string): HTMLElement {
  return h('span', { class: 'lg' }, [
    h('span', { class: 'swatch', style: `background:${color}` }, []),
    text,
  ]);
}

function hintText(key: ZoneKey, c: number, z: CutZone): string {
  const toCutMax = z.cutMax - c;
  const toMaint = z.maintenance - c;
  switch (key) {
    case 'low':
      return `缺口过大：至少再吃 ${r(z.cutMin - c)} kcal 才到减脂区下限 ${r(z.cutMin)}；到维持线还有 ${r(toMaint)} kcal。`;
    case 'cut':
      return `已在减脂区，还可吃 ${r(toCutMax)} kcal 到上沿 ${r(z.cutMax)}；建议落点 ${r(z.target)}，到维持线还有 ${r(toMaint)} kcal。`;
    case 'near':
      return `缺口偏小，减脂基本停滞：距维持线仅 ${r(toMaint)} kcal，别再往上吃了。`;
    case 'over':
      return `已超维持线 ${r(c - z.maintenance)} kcal，今天是热量盈余，不会减脂。`;
  }
}

/**
 * 今日摄入预算：把「减脂该吃到多少区间」和「今天还能吃多少」放在一处。
 * 日视图直接展示，周/月视图点开某天的抽屉也会复用（历史日期标题改为「当日」）。
 */
export function renderCalorieBudget(rec: DayRecord): HTMLElement {
  const z = zone;
  const c = rec.calories;
  const key = zoneKey(c, z);
  const color = ZONE_COLORS[key];
  const isToday = rec.date === fmt(new Date());

  // 留出右侧余量，避免超出维持线时进度条顶满
  const scaleMax = Math.max(z.maintenance * 1.15, c * 1.05, 1);
  const pnum = (v: number): number => Math.min(100, Math.max(0, (v / scaleMax) * 100));
  const pos = (v: number): string => `${pnum(v).toFixed(2)}%`;

  const toCutMax = z.cutMax - c;
  const remains = toCutMax >= 0;

  const head = h('div', { class: 'budget-head' }, [
    h('span', { class: 'budget-title' }, [isToday ? '今日摄入预算' : '当日摄入预算']),
    h('span', { class: 'budget-zone' }, [
      `减脂区 ${r(z.cutMin)}–${r(z.cutMax)} · 落点 ${r(z.target)} · 维持 ${r(z.maintenance)} kcal`,
    ]),
  ]);

  const kpi = h('div', { class: 'budget-kpi' }, [
    h('div', { class: 'bk-consumed' }, [
      h('span', { class: 'bk-label' }, ['已摄入']),
      h('span', { class: 'bk-value' }, [String(r(c)), h('em', {}, [' kcal'])]),
    ]),
    h('div', { class: 'bk-remain' }, [
      h('span', { class: 'bk-label' }, [remains ? '还可吃' : `超出减脂区（${ZONE_LABELS[key]}）`]),
      h('span', { class: 'bk-value', style: `color:${color}` }, [
        String(r(Math.abs(toCutMax))),
        h('em', {}, [' kcal']),
      ]),
    ]),
  ]);

  const guide = h('span', { class: 'bb-guide' }, []);
  const bar = h('div', { class: 'budget-bar' }, [
    band('low', 0, z.cutMin, pnum),
    band('cut', z.cutMin, z.cutMax, pnum),
    band('near', z.cutMax, z.maintenance, pnum),
    band('over', z.maintenance, scaleMax, pnum),
    h('span', { class: 'bb-fill', style: `width:${pos(c)};background:${color}` }, []),
    h('span', { class: 'bb-tick', style: `left:${pos(z.cutMin)}` }, []),
    h('span', { class: 'bb-target', style: `left:${pos(z.target)}` }, []),
    h('span', { class: 'bb-tick', style: `left:${pos(z.cutMax)}` }, []),
    h('span', { class: 'bb-tick', style: `left:${pos(z.maintenance)}` }, []),
    h('span', { class: 'bb-now', style: `left:${pos(c)}` }, []),
    guide,
  ]);

  const bandEls = Array.from(bar.querySelectorAll<HTMLElement>('.bb-band'));
  const tip = h('div', { class: 'budget-tip' }, []);
  const barWrap = h('div', { class: 'budget-bar-wrap' }, [bar, tip]);

  const reset = (): void => {
    tip.classList.remove('show');
    guide.classList.remove('show');
    for (const b of bandEls) b.classList.remove('bb-active');
  };

  // 鼠标（及触控）移到进度条任意位置，反查该点的热量与所属区间
  bar.addEventListener('pointermove', (e: PointerEvent) => {
    const rect = bar.getBoundingClientRect();
    if (!rect.width) return;
    const x = Math.min(Math.max(e.clientX - rect.left, 0), rect.width);
    const kcal = (x / rect.width) * scaleMax;
    const k = zoneKey(kcal, z);
    const defPct = ((z.maintenance - kcal) / z.maintenance) * 100;
    const defText = defPct >= 0 ? `缺口 ${r(defPct)}%` : `盈余 ${r(-defPct)}%`;
    const delta = kcal - c;
    const deltaText =
      delta > 0
        ? `到这里还可吃 ${r(delta)} kcal`
        : delta < 0
          ? `比当前少 ${r(-delta)} kcal`
          : '正好是当前摄入';

    tip.replaceChildren(
      h('div', { class: 'bt-val', style: `color:${ZONE_COLORS[k]}` }, [`${r(kcal)} kcal`]),
      h('div', { class: 'bt-zone' }, [
        h('span', { class: 'bt-dot', style: `background:${ZONE_COLORS[k]}` }, []),
        `${ZONE_LABELS[k]} · ${zoneRange(k, z)}`,
      ]),
      h('div', { class: 'bt-sub' }, [`${defText} · ${deltaText}`]),
    );
    tip.classList.add('show');
    const half = tip.offsetWidth / 2;
    const maxLeft = Math.max(half + 2, rect.width - half - 2);
    tip.style.left = `${Math.min(Math.max(x, half + 2), maxLeft)}px`;
    guide.style.left = `${((x / rect.width) * 100).toFixed(2)}%`;
    guide.style.background = ZONE_COLORS[k];
    guide.classList.add('show');
    for (const b of bandEls) b.classList.toggle('bb-active', b.dataset.zone === k);
  });
  bar.addEventListener('pointerleave', reset);

  const legend = h('div', { class: 'budget-legend' }, [
    legendItem(ZONE_COLORS.low, `偏低 <${r(z.cutMin)}`),
    legendItem(ZONE_COLORS.cut, `减脂区 ${r(z.cutMin)}–${r(z.cutMax)}`),
    legendItem(ZONE_COLORS.near, `接近维持 ${r(z.cutMax)}–${r(z.maintenance)}`),
    legendItem(ZONE_COLORS.over, `超标 >${r(z.maintenance)}`),
    h('span', { class: 'lg' }, [
      h('span', { class: 'swatch-tri' }, []),
      `落点 ${r(z.target)}（三角标记）`,
    ]),
  ]);

  return h('div', { class: `budget budget-${key}` }, [
    head,
    kpi,
    barWrap,
    legend,
    h('div', { class: 'budget-hint', style: `color:${color}` }, [hintText(key, c, z)]),
  ]);
}
