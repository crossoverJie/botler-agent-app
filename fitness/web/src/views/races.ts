import { racesData, sortedRecords } from '../data';
import { h } from '../utils/dom';
import { fmtDuration, fmtKm, fmtPace, fmtYuan } from '../utils/format';
import { surfaceLabel } from '../utils/colors';
import type { Run } from '../types';

interface RaceRow {
  name: string;
  date: string;
  run: Run;
}

function collectRaces(): RaceRow[] {
  const map = new Map<string, RaceRow>();
  for (const rec of sortedRecords()) {
    for (const r of rec.runs) {
      if (r.mode === 'race' && r.name) {
        map.set(r.name, { name: r.name, date: rec.date, run: r });
      }
    }
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

function feeTable(name: string): HTMLElement {
  const fee = racesData.races[name];
  if (!fee) {
    return h('div', { class: 'fee-empty' }, ['未同步到费用（在 ledger 用 赛事: 标签记账后运行 sync-races.py）']);
  }
  const table = h('table', { class: 'fee-table' });
  table.append(
    h('tr', {}, [h('th', {}, ['日期']), h('th', {}, ['分类']), h('th', { class: 'num' }, ['金额']), h('th', {}, ['备注'])]),
  );
  for (const it of fee.items) {
    const isRefund = it.amountCents < 0;
    table.append(
      h('tr', {}, [
        h('td', {}, [it.date]),
        h('td', {}, [it.category.join(' / ')]),
        h('td', { class: 'num', style: isRefund ? 'color:#10b981' : '' }, [fmtYuan(it.amountCents)]),
        h('td', {}, [it.note || '—']),
      ]),
    );
  }
  table.append(
    h('tr', { class: 'fee-total' }, [
      h('td', {}, ['合计']),
      h('td', {}, ['']),
      h('td', { class: 'num' }, [fmtYuan(fee.totalCents)]),
      h('td', {}, ['']),
    ]),
  );
  return table;
}

export function renderRaces(): HTMLElement {
  const races = collectRaces();
  const wrap = h('div', { class: 'view races-view' });
  wrap.append(h('div', { class: 'view-title' }, ['参赛记录']));
  wrap.append(h('div', { class: 'view-hint' }, ['费用明细来自 ledger（报名费 + 交通 + 住宿等，退款已冲减）']));

  if (!races.length) {
    wrap.append(h('div', { class: 'day-empty' }, ['暂无参赛记录。']));
    return wrap;
  }

  const list = h('div', { class: 'race-list' });
  for (const row of races) {
    const r = row.run;
    const card = h('div', { class: 'race-card' }, [
      h('div', { class: 'race-head' }, [
        h('span', { class: 'race-name' }, [row.name]),
        h('span', { class: 'race-date' }, [row.date]),
        h('span', { class: 'race-surface' }, [surfaceLabel(r.surface)]),
      ]),
      h('div', { class: 'race-stats' }, [
        h('div', { class: 'mini-stat' }, [h('span', { class: 'mini-label' }, ['里程']), h('span', { class: 'mini-value' }, [`${fmtKm(r.distanceKm)} km`])]),
        h('div', { class: 'mini-stat' }, [h('span', { class: 'mini-label' }, ['用时']), h('span', { class: 'mini-value' }, [fmtDuration(r.durationS)])]),
        h('div', { class: 'mini-stat' }, [h('span', { class: 'mini-label' }, ['配速']), h('span', { class: 'mini-value' }, [fmtPace(r.distanceKm, r.durationS)])]),
        r.race?.resultS != null
          ? h('div', { class: 'mini-stat' }, [h('span', { class: 'mini-label' }, ['净成绩']), h('span', { class: 'mini-value' }, [fmtDuration(r.race.resultS)])])
          : document.createTextNode(''),
        r.race?.bib
          ? h('div', { class: 'mini-stat' }, [h('span', { class: 'mini-label' }, ['号码布']), h('span', { class: 'mini-value' }, [r.race.bib])])
          : document.createTextNode(''),
      ]),
      h('div', { class: 'race-fee' }, [feeTable(row.name)]),
    ]);
    list.append(card);
  }
  wrap.append(list);
  return wrap;
}
