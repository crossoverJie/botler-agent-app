/** 距离：保留合适小数（整数不显示 .0）。 */
export function fmtKm(km: number): string {
  const v = Math.round(km * 100) / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, '');
}

/** 时长（秒）→ "H:MM:SS" 或 "MM:SS"。 */
export function fmtDuration(s: number): string {
  const total = Math.round(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 时长（秒）→ 简洁中文（如 "1h22m" / "45m" / "<1m"）。 */
export function fmtShortDuration(s: number): string {
  if (s <= 0) return '0m';
  const mins = Math.round(s / 60);
  if (mins <= 0) return `${Math.round(s)}s`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h${m}m`;
}

/** 容量（kg）→ "8.4t" 或 "650kg"。 */
export function fmtVolume(kg: number): string {
  if (kg >= 1000) {
    return `${(kg / 1000).toFixed(1).replace(/\.0$/, '')}t`;
  }
  return `${Math.round(kg)}kg`;
}

/** 重量格式化。 */
export function fmtKg(w: number | undefined | null): string {
  if (w == null) return '—';
  const v = Math.round(w * 10) / 10;
  return Number.isInteger(v) ? `${v}kg` : `${v.toFixed(1)}kg`;
}

/** 平均配速（秒/公里），无效时返回 null。 */
export function paceSecondsPerKm(km: number, durationS: number): number | null {
  if (!km || km <= 0 || durationS <= 0) return null;
  return durationS / km;
}

/** 配速（秒/公里）→ "5:41 /km"。 */
export function fmtPaceSec(p: number | null): string {
  if (p == null) return '—';
  const m = Math.floor(p / 60);
  const s = Math.round(p % 60);
  return `${m}:${String(s).padStart(2, '0')} /km`;
}

/** 配速 → "5:41 /km"。 */
export function fmtPace(km: number, durationS: number): string {
  return fmtPaceSec(paceSecondsPerKm(km, durationS));
}

/** 金额（分）→ "¥520.00"。 */
export function fmtYuan(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  return `${sign}¥${(Math.abs(cents) / 100).toFixed(2)}`;
}

/** 整数（可空）格式化。 */
export function fmtInt(v: number | undefined | null): string {
  return v == null ? '—' : String(Math.round(v));
}
