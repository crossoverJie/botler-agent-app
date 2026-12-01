import { h, clear, mount } from '../utils/dom';
import { money } from '../utils/format';
import { state, type TypeFilter } from '../state';
import { cell, LABEL, applyFilter } from './detail';
import { icon } from '../icons';
import type { LedgerRecord } from '../types';

const SHARE_COLS = ['date', 'type', 'category', 'payer', 'account', 'payee', 'amount', 'note'];

const TYPE_LABEL: Record<TypeFilter, string> = {
  all: '全部', expense: '支出', income: '收入', refund: '退款', transfer: '转账',
};

let backdrop: HTMLElement | null = null;
let card: HTMLElement | null = null;

function ensureDom(): void {
  if (card) return;
  backdrop = h('div', { class: 'share-backdrop', onclick: closeShare });
  const close = h('button', { class: 'share-close', onclick: closeShare, title: '关闭' }, ['×']);
  const head = h('div', { class: 'share-head', id: 'share-head' }, [
    h('div', { class: 'share-title' }, ['流水快照']),
    close,
  ]);
  const stats = h('div', { class: 'share-stats', id: 'share-stats' });
  const body = h('div', { class: 'share-body', id: 'share-body' });
  const footer = h('div', { class: 'share-foot' }, ['记账仪表盘 · single source of truth: data/days/']);
  const actions = h('div', { class: 'share-actions' }, [
    h('button', { class: 'share-btn', onclick: () => copyAs('text') }, [
      h('span', { class: 'share-ico', html: icon('copy') }), '复制文本',
    ]),
    h('button', { class: 'share-btn', onclick: () => copyAs('md') }, [
      h('span', { class: 'share-ico', html: icon('copy') }), '复制 Markdown',
    ]),
    h('button', { class: 'share-btn primary', id: 'share-shot', onclick: screenshotShare }, [
      h('span', { class: 'share-ico', html: icon('camera') }), '截图分享',
    ]),
  ]);
  card = h('div', { class: 'share-card' }, [head, stats, body, footer, actions, h('div', { class: 'share-flash', id: 'share-flash' })]);
  document.body.append(backdrop, card);
}

function filterSummary(): string {
  const parts: string[] = [];
  const q = state.search.trim();
  if (q) parts.push(`关键词 "${q}"`);
  if (state.typeFilter !== 'all') parts.push(TYPE_LABEL[state.typeFilter]);
  const { start, end } = state.dateRange;
  if (start || end) {
    const range = [start ?? '…', end ?? '…'].join('~');
    parts.push(range);
  }
  return parts.length ? parts.join(' · ') : '全部记录';
}

function sortByDateDesc(recs: LedgerRecord[]): LedgerRecord[] {
  return recs.slice().sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

function buildTable(recs: LedgerRecord[]): HTMLElement {
  const table = h('table', { class: 'dt share-table' });
  const tr = h('tr');
  for (const c of SHARE_COLS) tr.append(h('th', {}, [LABEL[c] ?? c]));
  table.append(h('thead', {}, [tr]));
  const tb = h('tbody');
  for (const r of recs) {
    const row = h('tr');
    for (const c of SHARE_COLS) row.append(cell(c, r));
    tb.append(row);
  }
  table.append(tb);
  return table;
}

function buildCard(): void {
  if (!backdrop || !card) return;
  const recs = sortByDateDesc(applyFilter());

  // 头部：生成时间 + 筛选摘要
  const head = document.getElementById('share-head')!;
  mount(
    head,
    h('div', { class: 'share-head-main' }, [
      h('div', { class: 'share-title' }, ['流水快照']),
      h('div', { class: 'share-meta' }, [
        `生成于 ${new Date().toLocaleString('zh-CN')}`,
        h('span', { class: 'share-cond' }, [' · ' + filterSummary()]),
      ]),
    ]),
    h('button', { class: 'share-close', onclick: closeShare, title: '关闭' }, ['×']),
  );

  // 汇总条（口径同 renderAll：transfer/asset 不计入收支）
  let inc = 0;
  let exp = 0;
  let ref = 0;
  for (const r of recs) {
    if (r.type === 'income') inc += r.amount_cents;
    else if (r.type === 'expense') exp += r.amount_cents;
    else if (r.type === 'refund') ref += r.amount_cents;
  }
  const net = inc - exp + ref;
  const stat = (label: string, val: string, cls = '') =>
    h('div', { class: 'share-stat ' + cls }, [
      h('div', { class: 'share-stat-label' }, [label]),
      h('div', { class: 'share-stat-value' }, [val]),
    ]);
  mount(
    document.getElementById('share-stats')!,
    stat('笔数', String(recs.length)),
    stat('收入', money(inc), 'inc'),
    stat('支出', money(exp), 'exp'),
    stat('退款', money(ref), 'ref'),
    stat('净额', money(net), 'net'),
  );

  // 明细表（打开即定格，不订阅 render）
  const body = document.getElementById('share-body')!;
  clear(body);
  if (!recs.length) {
    body.append(h('div', { class: 'empty' }, ['无匹配记录']));
  } else {
    body.append(buildTable(recs));
  }
}

export function openShare(): void {
  ensureDom();
  buildCard();
  requestAnimationFrame(() => {
    backdrop?.classList.add('show');
    card?.classList.add('show');
  });
}

export function closeShare(): void {
  backdrop?.classList.remove('show');
  card?.classList.remove('show');
}

export function isShareOpen(): boolean {
  return !!card?.classList.contains('show');
}

/* ---------- 复制（带 file:// 兜底） ---------- */

function clipText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text);
  }
  // file:// 或非安全上下文：用隐藏 textarea + execCommand 兜底
  return new Promise<void>((resolve, reject) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.focus();
    ta.select();
    try {
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error('execCommand copy failed'));
    } catch (e) {
      document.body.removeChild(ta);
      reject(e as Error);
    }
  });
}

function rowToText(r: LedgerRecord, md: boolean): string {
  const cols = SHARE_COLS.map((c) => {
    const el = cell(c, r);
    return (el.textContent || '').trim();
  });
  if (md) return '| ' + cols.join(' | ') + ' |';
  return cols.join('\t');
}

function snapshotText(md: boolean): string {
  const recs = sortByDateDesc(applyFilter());
  const head = filterSummary();
  const lines: string[] = [];
  lines.push('流水快照' + (head !== '全部记录' ? '（' + head + '）' : ''));
  lines.push('生成于 ' + new Date().toLocaleString('zh-CN'));
  if (md) {
    lines.push('');
    lines.push('| ' + SHARE_COLS.map((c) => LABEL[c] ?? c).join(' | ') + ' |');
    lines.push('| ' + SHARE_COLS.map(() => '---').join(' | ') + ' |');
  } else {
    lines.push(SHARE_COLS.map((c) => LABEL[c] ?? c).join('\t'));
  }
  for (const r of recs) lines.push(rowToText(r, md));
  return lines.join('\n');
}

async function copyAs(kind: 'text' | 'md'): Promise<void> {
  const text = snapshotText(kind === 'md');
  try {
    await clipText(text);
    flash(kind === 'md' ? '已复制 Markdown' : '已复制文本');
  } catch {
    // 兜底失败：把内容放进可选中 textarea 提示手动复制
    fallbackSelect(text);
  }
}

let flashTimer: number | undefined;
function flash(msg: string): void {
  const el = document.getElementById('share-flash');
  if (el) {
    el.textContent = msg;
    el.classList.add('show');
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => el.classList.remove('show'), 1800);
  }
}

function fallbackSelect(text: string): void {
  const ta = h('textarea', { class: 'share-fallback', readonly: 'readonly', onclick: (e: Event) => (e.target as HTMLTextAreaElement).select() }, [text]) as HTMLTextAreaElement;
  const wrap = h('div', { class: 'share-fallback-wrap' }, [
    h('div', { class: 'share-fallback-tip' }, ['复制失败，已选中下方内容，请手动 Ctrl/Cmd+C']),
    ta,
  ]);
  document.getElementById('share-body')?.append(wrap);
  ta.focus();
  ta.select();
}

/* ---------- 截图分享（DOM → PNG → 系统分享/下载） ---------- */

function dateStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

async function renderCardPng(): Promise<Blob> {
  if (!card) throw new Error('分享卡未就绪');
  const { toPng } = await import('html-to-image');

  // html-to-image 按卡片"屏幕实际尺寸"决定画布大小，而卡片被 max-height/overflow 裁切过，
  // 直接用 style 覆盖克隆体无法撑大画布。因此先在真实 DOM 里把卡片与滚动区展开到完整高度，
  // 截完再还原，确保滚动区域后面的内容也被截全。
  const body = document.getElementById('share-body');
  const saved = {
    cardMaxH: card.style.maxHeight,
    cardOverflow: card.style.overflow,
    cardPos: card.style.position,
    cardTop: card.style.top,
    cardLeft: card.style.left,
    cardTransform: card.style.transform,
    bodyOverflow: body?.style.overflow ?? '',
    bodyMaxH: body?.style.maxHeight ?? '',
  };
  const origTransition = card.style.transition;
  card.style.transition = 'none'; // 避免展开动画造成的中间帧
  // 展开高度 + 临时钉到左上角(fixed top:0 left:0),避免卡片高于视口时顶部被负偏移裁掉
  card.style.maxHeight = 'none';
  card.style.overflow = 'visible';
  card.style.position = 'fixed';
  card.style.top = '0';
  card.style.left = '0';
  card.style.transform = 'none';
  if (body) {
    body.style.overflow = 'visible';
    body.style.maxHeight = 'none';
  }

  try {
    const dataUrl = await toPng(card, {
      backgroundColor: '#ffffff',
      pixelRatio: 2,
      // 截图时排除操作栏/关闭按钮/提示，干净出图
      filter: (el) =>
        !(el instanceof HTMLElement && (
          el.classList.contains('share-actions') ||
          el.classList.contains('share-close') ||
          el.classList.contains('share-flash') ||
          el.classList.contains('share-fallback-wrap')
        )),
    });
    const res = await fetch(dataUrl);
    return res.blob();
  } finally {
    card.style.transition = origTransition;
    card.style.position = saved.cardPos;
    card.style.top = saved.cardTop;
    card.style.left = saved.cardLeft;
    card.style.transform = saved.cardTransform;
    card.style.maxHeight = saved.cardMaxH;
    card.style.overflow = saved.cardOverflow;
    if (body) {
      body.style.overflow = saved.bodyOverflow;
      body.style.maxHeight = saved.bodyMaxH;
    }
  }
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// navigator.canShare({files}) 类型在部分 lib 下缺失，做窄化
function canShareFile(file: File): boolean {
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  return typeof nav.canShare === 'function' && nav.canShare({ files: [file] });
}

async function screenshotShare(): Promise<void> {
  // 行数过多会超出浏览器 canvas 上限(≈16384px @2x)导致白图/卡死，先拦截提示缩小筛选
  if (applyFilter().length > 200) {
    flash('记录过多，请缩小筛选范围后再截图');
    return;
  }
  const btn = document.getElementById('share-shot') as HTMLButtonElement | null;
  const original = btn?.textContent;
  if (btn) {
    btn.setAttribute('disabled', 'true');
    btn.textContent = '生成中…';
  }
  try {
    const blob = await renderCardPng();
    const name = `流水快照_${dateStamp()}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    if (canShareFile(file)) {
      try {
        await navigator.share({ files: [file], title: '流水快照' });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return; // 用户取消分享
      }
    }
    // 桌面/不支持文件分享：下载图片，用户再手动分享
    downloadBlob(blob, name);
    flash('已保存为图片，可手动分享');
  } catch (e) {
    console.error(e);
    flash('截图失败，请重试');
  } finally {
    if (btn) {
      btn.removeAttribute('disabled');
      btn.textContent = original ?? '截图分享';
    }
  }
}
