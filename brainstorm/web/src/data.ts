import brainRaw from '@data/brainstorm.json';
import type { Brainstorm, Bucket, Category, Status } from './types';
import {
  CATEGORIES,
  CATEGORY_SET,
  STATUS_SET,
  STATUSES,
  UNRECORDED_COLOR,
  UNRECORDED_LABEL,
  tagColor,
} from './types';
import { fmtDate, daysAgoStr, todayStr } from './utils/date';

// ─────────────────────────── 通用规整工具 ───────────────────────────

function normStr(v: unknown): string {
  if (typeof v === 'string') return v;
  return v == null ? '' : String(v);
}

function normNull(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = typeof v === 'string' ? v.trim() : String(v);
  if (s === '' || s.toLowerCase() === 'null') return null;
  return s;
}

function normStrArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => normStr(x)).filter((s) => s.length > 0);
}

/** 把一条原始灵感规整：createdAt 为空或非法则跳过。 */
function normalizeIdea(o: Record<string, unknown>): Brainstorm | null {
  const createdAt = normStr(o.createdAt);
  if (!createdAt || Number.isNaN(new Date(createdAt).getTime())) return null;

  const catRaw = normNull(o.category);
  const category: Category | null =
    catRaw != null && CATEGORY_SET.has(catRaw) ? (catRaw as Category) : null;

  const statusRaw = normNull(o.status) ?? 'pending';
  const status: Status = STATUS_SET.has(statusRaw) ? (statusRaw as Status) : 'pending';

  const id = normStr(o.id) || `bs-${fmtDate(createdAt).replace(/-/g, '')}-x`;
  const updatedRaw = normNull(o.updatedAt) ?? createdAt;

  return {
    id,
    createdAt,
    text: normStr(o.text),
    category,
    tags: normStrArray(o.tags),
    status,
    note: normStr(o.note),
    updatedAt: updatedRaw,
  };
}

interface RawFile {
  records?: unknown;
}

function flatten(node: unknown): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>;
    if (typeof o.createdAt === 'string') return [o];
    return Object.values(o).flatMap(flatten);
  }
  return [];
}

// ─────────────────────────── 顶层聚合 ───────────────────────────
// 只统计「截至今天（或 ?date= 锚定日）」的灵感，历史快照时排除未来记录。

const allIdeas: Brainstorm[] = (() => {
  const raw = brainRaw as RawFile;
  return flatten(raw?.records)
    .flatMap((o) => {
      const d = normalizeIdea(o);
      return d && fmtDate(d.createdAt) <= todayStr() ? [d] : [];
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)); // 倒序：最新在前
})();

export interface Filters {
  status: Status | 'all';
  category: Category | 'all';
  tag: string | 'all';
  q: string;
}

export interface BrainstormAgg {
  all(): Brainstorm[];
  apply(f: Filters): Brainstorm[];
  total(): number;
  countByStatus(status: Status): number;
  trendMonthly(months?: number): { label: string; count: number }[];
  statusCounts(): Bucket[];
  categoryCounts(): Bucket[];
  tagCounts(limit?: number): Bucket[];
}

export const brain: BrainstormAgg = {
  all() {
    return allIdeas;
  },

  apply(f: Filters) {
    const q = f.q.trim().toLowerCase();
    return allIdeas.filter((d) => {
      if (f.status !== 'all' && d.status !== f.status) return false;
      if (f.category !== 'all' && d.category !== f.category) return false;
      if (f.tag !== 'all' && !d.tags.includes(f.tag)) return false;
      if (q && !(`${d.text} ${d.note} ${d.tags.join(' ')}`.toLowerCase().includes(q))) return false;
      return true;
    });
  },

  total() {
    return allIdeas.length;
  },

  countByStatus(status: Status) {
    return allIdeas.filter((d) => d.status === status).length;
  },

  trendMonthly(months = 12) {
    const map = new Map<string, number>();
    for (const d of allIdeas) {
      const key = fmtDate(d.createdAt).slice(0, 7); // YYYY-MM
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    const out: { label: string; count: number }[] = [];
    const now = new Date();
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      out.push({ label: key, count: map.get(key) ?? 0 });
    }
    return out;
  },

  statusCounts() {
    const map = new Map<string, number>();
    for (const d of allIdeas) map.set(d.status, (map.get(d.status) ?? 0) + 1);
    const out: Bucket[] = [];
    for (const s of STATUSES) {
      const c = map.get(s.value) ?? 0;
      if (c > 0) out.push({ label: s.label, value: c, color: s.color });
    }
    if (out.length === 0) out.push({ label: UNRECORDED_LABEL, value: 0, color: UNRECORDED_COLOR });
    return out;
  },

  categoryCounts() {
    const map = new Map<string, number>();
    for (const d of allIdeas) {
      const key = d.category ?? UNRECORDED_LABEL;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    const out: Bucket[] = [];
    for (const c of CATEGORIES) {
      const cnt = map.get(c.value) ?? 0;
      if (cnt > 0) out.push({ label: c.label, value: cnt, color: c.color });
    }
    const unrecorded = map.get(UNRECORDED_LABEL) ?? 0;
    if (unrecorded > 0) out.push({ label: UNRECORDED_LABEL, value: unrecorded, color: UNRECORDED_COLOR });
    return out;
  },

  tagCounts(limit = 15) {
    const map = new Map<string, number>();
    for (const d of allIdeas) for (const t of d.tags) map.set(t, (map.get(t) ?? 0) + 1);
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([label, value]) => ({ label, value, color: tagColor(label) }));
  },
};

export function daysAgo(n: number): string {
  return daysAgoStr(n);
}
