import ledgerRaw from '@data/ledger.json';
import type { AssetView, LedgerRecord } from './types';

interface LedgerFile {
  version: number;
  currency: string;
  records: LedgerRecord[];
  assets?: AssetView;
}

const file = ledgerRaw as unknown as LedgerFile;

/** All records, sorted ascending by (date, id). */
export const records: LedgerRecord[] = file.records
  .slice()
  .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** 资产视图(现金分户余额 + 非现金资产 + 净资产,由 build.py 预计算)。 */
export const assets: AssetView | null = file.assets ?? null;

/** Fresh sorted copy (defensive). */
export function sortedRecords(): LedgerRecord[] {
  return [...records];
}
