import { allActivityDates, config, racesData, sortedBody, sortedRecords } from '../data';
import { state } from '../state';
import type { DayRecord } from '../types';
import { h, mount } from '../utils/dom';
import { fmtDuration, fmtKm, fmtPaceSec, fmtShortDuration, fmtVolume, fmtYuan } from '../utils/format';
import { computeStats, runsOf, type Filters } from '../utils/stats';
import { computeTrainingScope } from '../utils/trainingStats';
import { fmt, getWeekDates, monthLabel } from '../utils/date';
import { CARDIO_COLOR, STRENGTH_COLOR } from '../utils/colors';

function currentFilters(): Filters {
  return { surface: state.surface, mode: state.mode };
}

function inCurrentScope(dateStr: string): boolean {
  const d = state.selectedDate;
  if (state.view === 'races' || state.view === 'prep' || state.view === 'strength') return true;
  const dt = new Date(`${dateStr}T00:00:00`);
  switch (state.view) {
    case 'day':
      return dateStr === fmt(d);
    case 'week': {
      const wk = getWeekDates(d);
      return wk.some((w) => fmt(w) === dateStr);
    }
    case 'month':
      return dt.getFullYear() === d.getFullYear() && dt.getMonth() === d.getMonth();
    case 'year':
      return dt.getFullYear() === d.getFullYear();
  }
}

function scopeRecords(): DayRecord[] {
  return sortedRecords().filter((r) => inCurrentScope(r.date));
}

function scopeDates(): string[] {
  return allActivityDates().filter(inCurrentScope);
}

function scopeLabel(): string {
  const d = state.selectedDate;
  switch (state.view) {
    case 'day':
      return fmt(d);
    case 'week': {
      const wk = getWeekDates(d);
      return `${fmt(wk[0])} ~ ${fmt(wk[6])}`;
    }
    case 'month':
      return monthLabel(d);
    case 'year':
      return `${d.getFullYear()} 年`;
    case 'strength':
    case 'races':
    case 'prep':
      return '全部历史';
  }
}

/** 该范围内参赛记录对应的报名费用合计（按比赛名匹配 races.json）。 */
function raceFeeCents(recs: DayRecord[], f: Filters): number {
  let sum = 0;
  for (const r of runsOf(recs, f)) {
    if (r.mode === 'race' && r.name) {
      const fee = racesData.races[r.name];
      if (fee) sum += fee.totalCents;
    }
  }
  return sum;
}

function card(label: string, value: string, sub?: string, accent?: string): HTMLElement {
  return h('div', { class: 'card' }, [
    h('div', { class: 'card-label' }, [label]),
    h('div', { class: 'card-value', style: accent ? `color:${accent}` : '' }, [value]),
    sub ? h('div', { class: 'card-sub' }, [sub]) : document.createTextNode(''),
  ]);
}

function latestBodyInScope(): { weight?: number; bodyfat?: number; date?: string } {
  const all = sortedBody();
  const inScope = all.filter((b) => inCurrentScope(b.date));
  const list = inScope.length ? inScope : all;
  let weight: number | undefined;
  let bodyfat: number | undefined;
  let date: string | undefined;
  for (const b of list) {
    if (b.weight != null) {
      weight = b.weight;
      date = b.date;
    }
    if (b.bodyfat != null) {
      bodyfat = b.bodyfat;
      if (!date) date = b.date;
    }
  }
  return { weight, bodyfat, date };
}

export function renderSummary(): void {
  const host = document.getElementById('summary')!;
  const recs = scopeRecords();
  const dates = scopeDates();
  const f = currentFilters();
  const runStats = computeStats(recs, f);
  const trStats = computeTrainingScope(dates, state.category, f);
  const fee = raceFeeCents(recs, f);
  const weekGoal = config.targets.weeklyKm;
  const cat = state.view === 'races' ? 'run' : state.category;

  let cards: HTMLElement[];
  let subtitle: string;

  if (cat === 'run') {
    cards = [
      card('总里程', runStats.count ? `${fmtKm(runStats.totalKm)}` : '—', `km · 周目标 ${weekGoal}`),
      card('跑步次数', runStats.count ? `${runStats.count}` : '—', '次'),
      card('总时长', runStats.count ? `${fmtDuration(runStats.totalDurationS)}` : '—'),
      card('平均配速', runStats.avgPace ? `${fmtPaceSec(runStats.avgPace)}` : '—'),
      card('总热量', runStats.totalCalories ? `${Math.round(runStats.totalCalories)}` : '—', 'kcal'),
      card('累计爬升', runStats.totalElevation ? `${Math.round(runStats.totalElevation)}` : '—', 'm'),
      card(
        '参赛场次',
        runStats.raceCount ? `${runStats.raceCount}` : '—',
        fee ? `报名费合计 ${fmtYuan(fee)}` : '场',
        runStats.raceCount ? '#ef4444' : undefined,
      ),
    ];
    const filterLabel = `${state.surface === 'all' ? '全部场地' : state.surface === 'road' ? '路跑' : '越野'} · ${
      state.mode === 'all' ? '训练+参赛' : state.mode === 'training' ? '训练' : '参赛'
    }`;
    subtitle = `汇总范围：${scopeLabel()}（${runStats.count} 次跑步 · ${filterLabel}）`;
  } else if (cat === 'strength') {
    const avgVol = trStats.strengthSessions ? trStats.strengthVolumeKg / trStats.strengthSessions : 0;
    const body = latestBodyInScope();
    cards = [
      card('力量次数', trStats.strengthSessions ? `${trStats.strengthSessions}` : '—', '次', STRENGTH_COLOR),
      card('总容量', trStats.strengthVolumeKg ? fmtVolume(trStats.strengthVolumeKg) : '—', avgVol ? `场均 ${fmtVolume(avgVol)}` : 'kg', STRENGTH_COLOR),
      card('有效组数', trStats.strengthSets ? `${trStats.strengthSets}` : '—', '组'),
      card('总时长', trStats.strengthDurationS ? fmtShortDuration(trStats.strengthDurationS) : '—'),
      card('总热量', trStats.strengthCalories ? `${Math.round(trStats.strengthCalories)}` : '—', 'kcal'),
      card(
        '最新体重',
        body.weight != null ? `${body.weight}` : '—',
        body.bodyfat != null ? `kg · 体脂 ${body.bodyfat}% (${body.date?.slice(5) ?? ''})` : body.date ? `kg · ${body.date.slice(5)}` : 'kg',
      ),
    ];
    subtitle = `汇总范围：${scopeLabel()}（${trStats.strengthSessions} 次力量训练 · 训记）`;
  } else if (cat === 'cardio') {
    cards = [
      card('有氧次数', trStats.cardioSessions ? `${trStats.cardioSessions}` : '—', `楼梯 ${trStats.stairsCount} · 步行 ${trStats.walkCount}`, CARDIO_COLOR),
      card('总时长', trStats.cardioDurationS ? fmtShortDuration(trStats.cardioDurationS) : '—'),
      card('总热量', trStats.cardioCalories ? `${Math.round(trStats.cardioCalories)}` : '—', 'kcal'),
      card('活跃天数', trStats.activeDays ? `${trStats.activeDays}` : '—', '天'),
    ];
    subtitle = `汇总范围：${scopeLabel()}（${trStats.cardioSessions} 次训记有氧）`;
  } else {
    // 全部（融合跑步 + 力量 + 有氧）
    const body = latestBodyInScope();
    cards = [
      card('活跃天数', trStats.activeDays ? `${trStats.activeDays}` : '—', '天'),
      card(
        '跑步里程',
        runStats.count ? `${fmtKm(runStats.totalKm)} km` : '—',
        runStats.count ? `${runStats.count} 次 · 爬升 ${Math.round(runStats.totalElevation)}m` : `周目标 ${weekGoal}km`,
        runStats.count ? '#10b981' : undefined,
      ),
      card(
        '力量训练',
        trStats.strengthSessions ? `${trStats.strengthSessions} 次` : '—',
        trStats.strengthVolumeKg ? `容量 ${fmtVolume(trStats.strengthVolumeKg)} · ${trStats.strengthSets} 组` : '训记力量',
        trStats.strengthSessions ? STRENGTH_COLOR : undefined,
      ),
      card(
        '训记有氧',
        trStats.cardioSessions ? `${trStats.cardioSessions} 次` : '—',
        trStats.cardioDurationS ? `${fmtShortDuration(trStats.cardioDurationS)} · 楼梯 ${trStats.stairsCount}` : '楼梯/步行/其他',
        trStats.cardioSessions ? CARDIO_COLOR : undefined,
      ),
      card('总训练时长', trStats.totalDurationS ? fmtShortDuration(trStats.totalDurationS) : '—', '跑步+力量+有氧'),
      card('总消耗热量', trStats.totalCalories ? `${Math.round(trStats.totalCalories)}` : '—', 'kcal'),
      card(
        '身体指标',
        body.weight != null ? `${body.weight} kg` : '—',
        body.bodyfat != null ? `体脂 ${body.bodyfat}% · ${body.date?.slice(5) ?? ''}` : body.date ?? '暂无体测',
      ),
    ];
    subtitle = `汇总范围：${scopeLabel()}（活跃 ${trStats.activeDays} 天 · 跑步 ${runStats.count} / 力量 ${trStats.strengthSessions} / 有氧 ${trStats.cardioSessions}）`;
  }

  mount(
    host,
    h('div', { class: 'summary-label' }, [subtitle]),
    h('div', { class: 'cards' }, cards),
  );
}
