// 灵感罐头 / 闪念胶囊 —— 类型与枚举定义

/** 预设分类（带颜色）。新增分类在此处登记即可。 */
export type Category = 'product' | 'tech' | 'life' | 'writing' | 'other';

/** 灵感状态枚举。 */
export type Status = 'pending' | 'hold' | 'done' | 'abandoned';

export interface Brainstorm {
  id: string; // 稳定唯一 id，如 bs-20260904-001，用于「标记状态」引用
  createdAt: string; // 灵光乍现时刻，ISO 8601 +08:00
  text: string; // 灵感内容（必填）
  category: Category | null; // 预设分类
  tags: string[]; // 自由标签
  status: Status; // 待实现 / 挂起 / 已实现 / 已放弃
  note: string; // 后续补充想法
  updatedAt: string; // 状态变更时间（与 createdAt 同格式）
}

export interface Bucket {
  label: string;
  value: number;
  color: string;
}

export const UNRECORDED_COLOR = '#cbd5e1';
export const UNRECORDED_LABEL = '未分类';

export interface Meta {
  value: string;
  label: string;
  color: string;
}

export const CATEGORIES: Meta[] = [
  { value: 'product', label: '产品', color: '#2563eb' },
  { value: 'tech', label: '技术', color: '#0d9488' },
  { value: 'life', label: '生活', color: '#ea580c' },
  { value: 'writing', label: '写作', color: '#7c3aed' },
  { value: 'other', label: '其他', color: '#6b7280' },
];

export const STATUSES: Meta[] = [
  { value: 'pending', label: '待实现', color: '#f59e0b' },
  { value: 'hold', label: '挂起', color: '#64748b' },
  { value: 'done', label: '已实现', color: '#16a34a' },
  { value: 'abandoned', label: '已放弃', color: '#ef4444' },
];

export const CATEGORY_MAP: Record<string, Meta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.value, c]),
);
export const STATUS_MAP: Record<string, Meta> = Object.fromEntries(
  STATUSES.map((s) => [s.value, s]),
);

export const CATEGORY_SET = new Set<string>(CATEGORIES.map((c) => c.value));
export const STATUS_SET = new Set<string>(STATUSES.map((s) => s.value));

export function categoryLabel(c: string | null): string {
  if (!c) return UNRECORDED_LABEL;
  return CATEGORY_MAP[c]?.label ?? c;
}
export function categoryColor(c: string | null): string {
  if (!c) return UNRECORDED_COLOR;
  return CATEGORY_MAP[c]?.color ?? UNRECORDED_COLOR;
}
export function statusLabel(s: string): string {
  return STATUS_MAP[s]?.label ?? s;
}
export function statusColor(s: string): string {
  return STATUS_MAP[s]?.color ?? '#94a3b8';
}

// 标签配色：按标签名稳定取色，保证多次渲染一致
const TAG_PALETTE = [
  '#7c3aed', '#0ea5e9', '#10b981', '#f43f5e', '#f59e0b',
  '#6366f1', '#ec4899', '#14b8a6', '#a855f7', '#eab308',
  '#ef4444', '#3b82f6',
];

export function tagColor(tag: string): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) hash = (hash * 31 + tag.charCodeAt(i)) >>> 0;
  return TAG_PALETTE[hash % TAG_PALETTE.length];
}
