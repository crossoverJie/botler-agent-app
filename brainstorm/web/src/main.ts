import './style.css';
import { h, clear } from './utils/dom';
import { brain, type Filters } from './data';
import { ChartController } from './charts';
import { fmtDateTime, relativeLabel } from './utils/date';
import { CATEGORIES, STATUSES, categoryColor, categoryLabel, statusColor, statusLabel, tagColor } from './types';
import type { Brainstorm } from './types';

function statCard(label: string, value: string | number, color?: string): HTMLElement {
  return h('div', { class: 'stat-card' }, [
    h('div', { class: 'stat-label' }, [label]),
    h('div', { class: 'stat-value', style: color ? `color:${color}` : '' }, [String(value)]),
  ]);
}

function badge(text: string, color: string): HTMLElement {
  return h('span', { class: 'badge-pill', style: `--c:${color}` }, [text]);
}

function tagPill(t: string): HTMLElement {
  return h('span', { class: 'tag-pill', style: `--c:${tagColor(t)}` }, ['#' + t]);
}

function ideaCard(b: Brainstorm): HTMLElement {
  const children: (Node | string)[] = [
    h('div', { class: 'idea-top' }, [
      badge(statusLabel(b.status), statusColor(b.status)),
      b.category ? badge(categoryLabel(b.category), categoryColor(b.category)) : document.createTextNode(''),
      h('span', { class: 'idea-time' }, [`${fmtDateTime(b.createdAt)} · ${relativeLabel(b.createdAt)}`]),
    ]),
    h('div', { class: 'idea-text' }, [b.text || '(空)']),
  ];
  if (b.tags.length) {
    children.push(h('div', { class: 'idea-tags' }, b.tags.map(tagPill)));
  }
  if (b.note) {
    children.push(h('div', { class: 'idea-note' }, ['📝 ' + b.note]));
  }
  return h('div', { class: 'idea-card', dataset: { status: b.status } }, children);
}

function buildFilters(): { wrap: HTMLElement; get: () => Filters } {
  const statusSel = h('select', {}, [
    h('option', { value: 'all' }, ['全部状态']),
    ...STATUSES.map((s) => h('option', { value: s.value }, [s.label])),
  ]) as HTMLSelectElement;
  const catSel = h('select', {}, [
    h('option', { value: 'all' }, ['全部分类']),
    ...CATEGORIES.map((c) => h('option', { value: c.value }, [c.label])),
  ]) as HTMLSelectElement;

  const allTags = [...new Set(brain.all().flatMap((b) => b.tags))].sort();
  const tagSel = h('select', {}, [
    h('option', { value: 'all' }, ['全部标签']),
    ...allTags.map((t) => h('option', { value: t }, ['#' + t])),
  ]) as HTMLSelectElement;

  const search = h('input', { type: 'text', placeholder: '搜索灵感内容 / 标签…' }) as HTMLInputElement;

  const wrap = h('div', { class: 'detail-filters' }, [statusSel, catSel, tagSel, search]);
  const get = (): Filters => ({
    status: statusSel.value as Filters['status'],
    category: catSel.value as Filters['category'],
    tag: tagSel.value as Filters['tag'],
    q: search.value,
  });
  return { wrap, get };
}

function main(): void {
  const app = document.getElementById('app')!;

  const header = h('header', { class: 'topbar' }, [
    h('a', { class: 'back-link', href: '../' }, ['← 返回看板']),
    h('h1', { class: 'brand' }, ['💡 灵感罐头']),
    h('span', { class: 'brand-sub' }, ['闪念胶囊 · 灵光一现']),
  ]);

  const summary = h('section', { class: 'summary' }, [
    statCard('灵感总数', brain.total()),
    statCard('待实现', brain.countByStatus('pending'), statusColor('pending')),
    statCard('挂起', brain.countByStatus('hold'), statusColor('hold')),
    statCard('已实现', brain.countByStatus('done'), statusColor('done')),
    statCard('已放弃', brain.countByStatus('abandoned'), statusColor('abandoned')),
  ]);

  const statusEl = h('div', { class: 'chart' });
  const categoryEl = h('div', { class: 'chart' });
  const trendEl = h('div', { class: 'chart trend-chart' });

  const chartsGrid = h('div', { class: 'charts-grid' }, [
    h('section', { class: 'card' }, [h('h2', {}, ['状态分布']), statusEl]),
    h('section', { class: 'card' }, [h('h2', {}, ['分类分布']), categoryEl]),
    h('section', { class: 'card trend-card' }, [h('h2', {}, ['近 12 月趋势']), trendEl]),
  ]);

  const { wrap: filterWrap, get: getFilters } = buildFilters();
  const listTitle = h('h2', { class: 'list-title' }, ['灵感流']);
  const list = h('div', { class: 'idea-list' });

  function renderList(): void {
    const items = brain.apply(getFilters());
    clear(list);
    listTitle.textContent = `灵感流（${items.length}）`;
    if (items.length === 0) {
      list.append(h('div', { class: 'detail-empty' }, ['没有匹配的灵感。换个筛选条件，或去发给 botler 记一条吧。']));
      return;
    }
    for (const b of items) list.append(ideaCard(b));
  }

  filterWrap.addEventListener('change', renderList);
  filterWrap.querySelector('input')?.addEventListener('input', renderList);

  const emptyBanner =
    brain.total() === 0
      ? h('div', { class: 'empty-banner' }, ['还没有灵感 —— 灵光一现时发给 botler：「记个灵感：…」'])
      : null;

  const content = h('div', { class: 'content' }, [
    ...(emptyBanner ? [emptyBanner] : []),
    summary,
    chartsGrid,
    h('section', { class: 'card' }, [listTitle, filterWrap, list]),
  ]);

  app.append(header, content);

  const controller = new ChartController({ status: statusEl, category: categoryEl, trend: trendEl });
  controller.ensureInit();
  controller.renderAll();
  renderList();
}

main();
