import { h, mount } from '../utils/dom';
import { money } from '../utils/format';
import { filteredRecords } from '../utils/filter';
import { addDays, fmt, parseDate, todayStr } from '../utils/date';
import { openDrawer } from './drawer';
import type { LedgerRecord } from '../types';

/** 保单维度的聚合结果(按 policy_no 去重,净已缴 = 支出 − 退款)。 */
interface Policy {
  policyNo: string;
  product: string;
  insurer: string;
  holder: string;
  insured: string;
  beneficiary: string;
  totalCents: number;
  installment: string;
  firstDate: string;
  lastDate: string;
  /** 该保单号下的每一笔原始缴费(含退款),供卡片展开明细用。 */
  records: LedgerRecord[];
}

/** 车险按「缴费日」分年,每个缴费日视为一张年单;保障期按年推算,用于判断是否在保。 */
interface CarCover {
  start: string;
  end: string;
  totalCents: number;
  records: LedgerRecord[];
  product: string;
  insurer: string;
  policyNo: string;
  holder: string;
  insured: string;
  beneficiary: string;
  active: boolean;
}

interface InsData {
  policies: Policy[]; // 已登记保单号、仍在展示的保单
  unnumbered: LedgerRecord[]; // 未登记保单号(归档)
  covers: CarCover[]; // 车险年单
}

/** 保障期 = 缴费日 ~ 次年同日的前一天(跨闰年也准确)。 */
function coverEnd(start: string): string {
  const d = parseDate(start);
  return fmt(addDays(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()), -1));
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function parseInstallment(s: string): { n: number; m: number } | null {
  const m = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!m) return null;
  return { n: parseInt(m[1], 10), m: parseInt(m[2], 10) };
}

function isCar(r: LedgerRecord): boolean {
  return (r.category || []).includes('车险');
}

function insuranceRecords(): LedgerRecord[] {
  return filteredRecords().filter(
    (r: LedgerRecord) => (r.category?.[0] === '保险') && (r.type === 'expense' || r.type === 'refund'),
  );
}

/** 按保单号聚合;没有保单号的单独收集,交给归档区。 */
function collectPolicies(recs: LedgerRecord[]): { policies: Policy[]; unnumbered: LedgerRecord[] } {
  const map = new Map<string, Policy>();
  const order: string[] = [];
  const unnumbered: LedgerRecord[] = [];
  for (const r of recs) {
    const d = r.details ?? {};
    const no = str(d.policy_no);
    if (!no) {
      unnumbered.push(r);
      continue;
    }
    if (!map.has(no)) {
      order.push(no);
      map.set(no, {
        policyNo: no,
        product: str(d.product),
        insurer: r.payee ?? '',
        holder: str(d.holder),
        insured: str(d.insured),
        beneficiary: str(d.beneficiary),
        totalCents: 0,
        installment: str(d.installment),
        firstDate: r.date,
        lastDate: r.date,
        records: [],
      });
    }
    const p = map.get(no)!;
    p.records.push(r);
    const sign = r.type === 'expense' ? 1 : -1;
    p.totalCents += r.amount_cents * sign;
    // 元数据取最新一条非空值(期数可能逐步递增)。
    if (str(d.product)) p.product = str(d.product);
    if (str(d.holder)) p.holder = str(d.holder);
    if (str(d.insured)) p.insured = str(d.insured);
    if (str(d.beneficiary)) p.beneficiary = str(d.beneficiary);
    if (str(d.installment)) p.installment = str(d.installment);
    if (r.payee) p.insurer = r.payee;
    if (r.date < p.firstDate) p.firstDate = r.date;
    if (r.date > p.lastDate) p.lastDate = r.date;
  }
  const policies = order
    .map((no) => map.get(no)!)
    .sort((a, b) => b.totalCents - a.totalCents || a.policyNo.localeCompare(b.policyNo));
  return { policies, unnumbered };
}

/** 车险按缴费日分年,保障期 = 缴费日 ~ 缴费日+1年-1天;未覆盖今天即为已过期。 */
function collectCovers(recs: LedgerRecord[]): CarCover[] {
  const map = new Map<string, CarCover>();
  const today = todayStr();
  for (const r of recs.filter(isCar)) {
    let c = map.get(r.date);
    if (!c) {
      const end = coverEnd(r.date);
      c = {
        start: r.date,
        end,
        totalCents: 0,
        records: [],
        product: '',
        insurer: '',
        policyNo: '',
        holder: '',
        insured: '',
        beneficiary: '',
        active: r.date <= today && today <= end,
      };
      map.set(r.date, c);
    }
    c.records.push(r);
    c.totalCents += r.type === 'expense' ? r.amount_cents : -r.amount_cents;
    const d = r.details ?? {};
    if (str(d.product)) c.product = str(d.product);
    if (str(d.policy_no)) c.policyNo = str(d.policy_no);
    if (str(d.holder)) c.holder = str(d.holder);
    if (str(d.insured)) c.insured = str(d.insured);
    if (str(d.beneficiary)) c.beneficiary = str(d.beneficiary);
    if (r.payee) c.insurer = r.payee;
  }
  return [...map.values()].sort((a, b) => b.start.localeCompare(a.start));
}

function load(): InsData {
  const recs = insuranceRecords();
  const car = recs.filter(isCar);
  const others = recs.filter((r) => !isCar(r));
  const { policies, unnumbered } = collectPolicies(others);
  return { policies, unnumbered, covers: collectCovers(car) };
}

function kpi(label: string, value: string, sub?: string): HTMLElement {
  return h('div', { class: 'card kpi' }, [
    h('div', { class: 'card-label' }, [label]),
    h('div', { class: 'card-value' }, [value]),
    sub ? h('div', { class: 'card-sub' }, [sub]) : document.createTextNode(''),
  ]);
}

function metaRow(k: string, v: string | HTMLElement): HTMLElement {
  return h('div', { class: 'policy-row' }, [
    h('span', { class: 'policy-k' }, [k]),
    h('span', { class: 'policy-v' }, [v]),
  ]);
}

function badge(text: string): HTMLElement {
  return h('span', { class: 'policy-badge active' }, [text]);
}

/** 保单内每笔缴费的可折叠明细:日期 / 金额(退款为负) / 备注 / 记录 ID。 */
function policyPayments(p: Policy): HTMLElement {
  const rows = [...p.records].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const table = h('table', { class: 'archive-table' });
  const head = h('tr', {}, ['日期', '金额', '备注', '记录 ID'].map((c) => h('th', {}, [c])));
  table.append(h('thead', {}, [head]));
  const tb = h('tbody');
  for (const r of rows) {
    tb.append(
      h('tr', { class: 'row-clickable', onclick: () => openDrawer(r) }, [
        h('td', {}, [r.date]),
        h('td', { class: 'num c-amt' }, [(r.type === 'refund' ? '−' : '') + money(r.amount_cents)]),
        h('td', {}, [r.note || '—']),
        h('td', {}, [h('span', { class: 'mono' }, [r.id])]),
      ]),
    );
  }
  table.append(tb);
  return h('details', { class: 'archive-group policy-payments' }, [
    h('summary', { class: 'archive-summary' }, [
      h('span', { class: 'archive-caret' }, ['▸']),
      h('span', { class: 'archive-title' }, ['缴费明细']),
      h('span', { class: 'archive-sub' }, [`${rows.length} 笔 · ${money(p.totalCents)}`]),
    ]),
    table,
  ]);
}

function policyCard(p: Policy): HTMLElement {
  // 已缴期数以该保单下的实际缴费笔数为准(每次续费各算一期)。
  // details.installment 的分子不可靠:好医保旗舰版逐年续费,每笔都被记成 "1/1"。
  const paid = p.records.filter((r) => r.type === 'expense').length;
  const pi = parseInstallment(p.installment);
  // m>1 表示有固定总期数(如 4/10、9/12);m<=1 表示每年一缴、无固定总期数。
  const total = pi && pi.m > 1 ? pi.m : 0;
  const progress = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : null;
  const head = h('div', { class: 'policy-head' }, [
    h('div', { class: 'policy-heading' }, [
      h('div', { class: 'policy-title' }, [p.product || '未命名险种']),
      badge('保障中'),
    ]),
    h('div', { class: 'policy-amt' }, [money(p.totalCents)]),
  ]);
  const meta = h('div', { class: 'policy-meta' }, [
    metaRow('承保公司', p.insurer || '—'),
    metaRow('保单号', p.policyNo),
    metaRow('投保人', p.holder || '—'),
    metaRow('被保险人', p.insured || '—'),
    metaRow('受益人', p.beneficiary || '—'),
    metaRow('最近缴费', p.lastDate),
  ]);
  const progressEl =
    progress === null
      ? h('div', { class: 'policy-progress' }, [metaRow('缴费进度', paid ? `已缴 ${paid} 期` : '—')])
      : h('div', { class: 'policy-progress' }, [
          h('div', { class: 'progress-info' }, [
            h('span', {}, ['缴费进度']),
            h('span', {}, [`${paid}/${total} 期`]),
          ]),
          h('div', { class: 'progress-track' }, [
            h('div', { class: 'progress-fill', style: `width:${progress}%` }),
          ]),
        ]);
  return h('div', { class: 'policy-card' }, [head, meta, progressEl, policyPayments(p)]);
}

function carCard(c: CarCover): HTMLElement {
  const latest = c.records[c.records.length - 1];
  const head = h('div', { class: 'policy-head' }, [
    h('div', { class: 'policy-heading' }, [
      h('div', { class: 'policy-title' }, [c.product || '车险']),
      badge('保障中'),
    ]),
    h('div', { class: 'policy-amt' }, [money(c.totalCents)]),
  ]);
  const meta = h('div', { class: 'policy-meta' }, [
    metaRow('承保公司', c.insurer || '—'),
    metaRow('保单号', c.policyNo || '—'),
    metaRow('投保人', c.holder || '—'),
    metaRow('被保险人', c.insured || '—'),
    metaRow('受益人', c.beneficiary || '—'),
    metaRow('保障期间', `${c.start} ~ ${c.end}`),
    metaRow('缴费日', c.start),
  ]);
  const foot = h('div', { class: 'policy-progress' }, [
    h('button', { class: 'policy-link', onclick: () => openDrawer(latest) }, ['查看缴费记录']),
  ]);
  return h('div', { class: 'policy-card' }, [head, meta, foot]);
}

function dimCard(title: string, rows: [string, number][]): HTMLElement {
  const table = h('table', { class: 'dim-table' });
  table.append(h('thead', {}, [h('tr', {}, [h('th', {}, ['维度']), h('th', {}, ['净保费'])])]));
  const tb = h('tbody');
  for (const [name, cents] of rows) {
    tb.append(h('tr', {}, [h('td', {}, [name]), h('td', { class: 'c-amt' }, [money(cents)])]));
  }
  table.append(tb);
  return h('div', { class: 'chart-card' }, [h('h3', {}, [title]), table]);
}

function renderDimensions(rows: { product: string; insured: string; insurer: string; totalCents: number }[]): HTMLElement {
  const by = (keyOf: (p: { product: string; insured: string; insurer: string; totalCents: number }) => string): [string, number][] => {
    const m = new Map<string, number>();
    for (const p of rows) {
      const k = keyOf(p) || '—';
      m.set(k, (m.get(k) ?? 0) + p.totalCents);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const grid = h('div', { class: 'charts-grid' });
  grid.append(
    dimCard('按险种', by((p) => p.product)),
    dimCard('按被保险人', by((p) => p.insured)),
    dimCard('按承保公司', by((p) => p.insurer)),
  );
  return grid;
}

function netOf(recs: LedgerRecord[]): number {
  return recs.reduce((s, r) => s + (r.type === 'expense' ? r.amount_cents : -r.amount_cents), 0);
}

/** 归档组:默认折叠,展开后可点行查看原始流水。 */
function archiveGroup(title: string, subtitle: string, body: HTMLElement): HTMLElement {
  return h('details', { class: 'archive-group' }, [
    h('summary', { class: 'archive-summary' }, [
      h('span', { class: 'archive-caret' }, ['▸']),
      h('span', { class: 'archive-title' }, [title]),
      h('span', { class: 'archive-sub' }, [subtitle]),
    ]),
    body,
  ]);
}

function archivedCarGroup(covers: CarCover[]): HTMLElement {
  const rows = [...covers].sort((a, b) => b.start.localeCompare(a.start));
  const table = h('table', { class: 'archive-table' });
  table.append(h('thead', {}, [h('tr', {}, ['缴费日', '保障期间', '金额', '保单号'].map((c) => h('th', {}, [c])))]));
  const tb = h('tbody');
  for (const c of rows) {
    const latest = c.records[c.records.length - 1];
    tb.append(
      h('tr', { class: 'row-clickable', onclick: () => openDrawer(latest) }, [
        h('td', {}, [c.start]),
        h('td', {}, [`${c.start} ~ ${c.end}`]),
        h('td', { class: 'num c-amt' }, [money(c.totalCents)]),
        h('td', {}, [c.policyNo || '—']),
      ]),
    );
  }
  table.append(tb);
  return archiveGroup('已过期车险', `${rows.length} 笔 · ${money(netOf(rows.flatMap((c) => c.records)))}`, table);
}

function unnumberedGroup(recs: LedgerRecord[]): HTMLElement {
  const rows = [...recs].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const table = h('table', { class: 'archive-table' });
  table.append(h('thead', {}, [h('tr', {}, ['日期', '金额', '交易对象', '记录 ID'].map((c) => h('th', {}, [c])))]));
  const tb = h('tbody');
  for (const r of rows) {
    tb.append(
      h('tr', { class: 'row-clickable', onclick: () => openDrawer(r) }, [
        h('td', {}, [r.date]),
        h('td', { class: 'num c-amt' }, [(r.type === 'refund' ? '−' : '') + money(r.amount_cents)]),
        h('td', {}, [r.payee || '—']),
        h('td', {}, [h('span', { class: 'mono' }, [r.id])]),
      ]),
    );
  }
  table.append(tb);
  return archiveGroup('未登记保单号', `${rows.length} 笔 · ${money(netOf(rows))}`, table);
}

export function renderInsurance(host: HTMLElement): void {
  const { policies, unnumbered, covers } = load();
  if (!policies.length && !unnumbered.length && !covers.length) {
    mount(host, h('div', { class: 'empty' }, ['暂无保险记录']));
    return;
  }

  const activeCovers = covers.filter((c) => c.active);
  const expiredCovers = covers.filter((c) => !c.active);
  const activeTotal = policies.reduce((s, p) => s + p.totalCents, 0) + activeCovers.reduce((s, c) => s + c.totalCents, 0);
  const archivedTotal = netOf(expiredCovers.flatMap((c) => c.records)) + netOf(unnumbered);
  const activeCount = policies.length + activeCovers.length;
  const insuredCount = new Set(
    [...policies.map((p) => p.insured), ...activeCovers.map((c) => c.insured)].filter(Boolean),
  ).size;

  const cards = [
    kpi('在保净支出', money(activeTotal), `${activeCount} 张在保单`),
    kpi('在保保单', String(activeCount), '车险按年单计'),
    kpi('保障对象', insuredCount ? String(insuredCount) : '—', '去重被保险人'),
    kpi('归档净支出', money(archivedTotal), `过期车险 ${expiredCovers.length} 笔 · 未登记 ${unnumbered.length} 笔`),
  ];

  const nodes: Node[] = [h('div', { class: 'cards' }, cards)];

  if (activeCount > 0) {
    const grid = h('div', { class: 'policy-grid' });
    activeCovers.forEach((c) => grid.append(carCard(c)));
    policies.forEach((p) => grid.append(policyCard(p)));
    nodes.push(h('div', { class: 'ins-section-title' }, ['在保保单']), grid);
    nodes.push(
      renderDimensions([
        ...activeCovers.map((c) => ({ product: c.product, insured: c.insured, insurer: c.insurer, totalCents: c.totalCents })),
        ...policies,
      ]),
    );
  } else {
    nodes.push(h('div', { class: 'empty' }, ['当前没有在保保单']));
  }

  if (expiredCovers.length || unnumbered.length) {
    nodes.push(h('div', { class: 'ins-section-title' }, ['归档']));
    if (expiredCovers.length) nodes.push(archivedCarGroup(expiredCovers));
    if (unnumbered.length) nodes.push(unnumberedGroup(unnumbered));
  }

  mount(host, ...nodes);
}
