export type LedgerType = 'expense' | 'income' | 'refund' | 'transfer' | 'asset';

/** 时间范围过滤（YYYY-MM-DD，null = 不限）。日历与时间搜索共用。 */
export interface DateRange {
  start: string | null;
  end: string | null;
}

export interface LedgerRecord {
  id: string;
  date: string; // YYYY-MM-DD
  type: LedgerType;
  amount_cents: number; // positive integer cents
  account: string;
  category: string[]; // [top, sub?]
  tags: string[];
  payer?: string;
  payee?: string | null;
  note?: string | null;
  created_at?: string;
  /** 领域扩展字段(字段名+类型由 data/meta.json.detailSchemas 登记、build.py 校验)。 */
  details?: Record<string, string | number | boolean | string[]>;
  /** transfer 转入账户(仅 type=transfer)。 */
  to_account?: string;
  /** asset 目标资产 id(仅 type=asset)。 */
  to_asset?: string;
}

export interface Summary {
  totalIncome: number;
  netExpense: number;
  totalRefund: number;
  balance: number;
  savingsRate: number | null;
}

export interface MonthlyRow {
  month: string;
  income: number;
  expense: number;
  balance: number;
  momIncome: number | null;
  momExpense: number | null;
}

export interface CategoryNode {
  name: string;
  amount: number;
  pct: number;
  children: { name: string; amount: number }[];
}

export interface NamedAmount {
  name: string;
  amount: number;
  pct?: number;
}

export interface TripRow {
  trip: string;
  days: number;
  firstDate: string | null;
  lastDate: string | null;
  total: number;
  avg: number;
  categories: { name: string; amount: number; pct?: number }[];
  payers: { name: string; amount: number; pct?: number }[];
  /** 按天净额(支出 - 退款),升序;用于行程内每日趋势。 */
  daily: { date: string; amount: number }[];
  /** 一级 → 二级分类拆解;children.pct 为占该一级分类的比例。 */
  subCategories: {
    name: string;
    amount: number;
    children: { name: string; amount: number; pct: number }[];
  }[];
  /** Top 交易对象(净额,支出 - 退款),降序,最多 8 个。 */
  payees: { name: string; amount: number }[];
}

export interface Aggregates {
  empty: boolean;
  summary: Summary;
  monthly: MonthlyRow[];
  categories: CategoryNode[];
  incomeCategories: CategoryNode[];
  accounts: NamedAmount[];
  payers: NamedAmount[];
  trips: TripRow[];
  payeeTop: NamedAmount[];
}

/* ---------- 资产视图(来自 data/assets.json + build.py 计算的余额) ---------- */

export interface CashAccountRow {
  name: string;
  opening: number;
  flow: number;
  balance: number;
}

export interface CashView {
  accounts: CashAccountRow[];
  total: number;
}

export interface NonCashAsset {
  id: string;
  name: string;
  kind: string;
  acquiredAt?: string | null;
  basisCents: number;
  note?: string | null;
}

export interface AssetView {
  snapshotDate: string | null;
  cash: CashView;
  nonCash: NonCashAsset[];
  nonCashTotal: number;
  netWorth: number;
}
