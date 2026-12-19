import type {
  KilofatLedgerPeriod,
  KilofatRowItem,
  MilkEntry,
  Shift,
} from '../types/dairy';

export function round2(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Number(safe.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

export function round3(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Number(safe.toFixed(3));
  return rounded === 0 ? 0 : rounded;
}

export function calcKf(litre: number, fat: number): number {
  const q = Number.isFinite(litre) ? litre : 0;
  const f = Number.isFinite(fat) ? fat : 0;
  return round2((q * f) / 100);
}

export function shiftRank(shift: Shift): number {
  return shift === 'Morning' ? 0 : 1;
}

export function toShiftSortKey(date: string, shift: Shift): string {
  return `${date}_${shiftRank(shift)}`;
}

export function shiftLabelHi(shift: Shift): string {
  return shift === 'Morning' ? 'सुबह' : 'शाम';
}

export function formatShortDate(date: string): string {
  if (!date || !date.includes('-')) return date || '';
  const parts = date.split('-');
  if (parts.length !== 3) return date;
  return `${parts[2]}/${parts[1]}`;
}

export function formatPeriodLabelHi(
  fromDate: string,
  fromShift: Shift,
  toDate: string,
  toShift: Shift
): string {
  return `${formatShortDate(fromDate)} ${shiftLabelHi(fromShift)} से ${formatShortDate(toDate)} ${shiftLabelHi(toShift)} तक`;
}

export function generateId(prefix = 'kf'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createKilofatRow(
  defaults?: Partial<KilofatRowItem>
): KilofatRowItem {
  return {
    id: defaults?.id ?? generateId('kfr'),
    date: defaults?.date ?? new Date().toISOString().slice(0, 10),
    label: defaults?.label ?? '',
    litre: defaults?.litre ?? 0,
    fat: defaults?.fat ?? 0,
    ...(defaults?.lr !== undefined ? { lr: defaults.lr } : {}),
    ...(defaults?.snf !== undefined ? { snf: defaults.snf } : {}),
    ...(defaults?.remark !== undefined ? { remark: defaults.remark } : {}),
  };
}

export interface RowGroupSummary {
  litre: number;
  kFat: number;
  avgFat: number;
}

export function sumKilofatRows(rows: KilofatRowItem[]): RowGroupSummary {
  let litre = 0;
  let kFat = 0;
  for (const row of rows) {
    const q = Number(row.litre) || 0;
    const f = Number(row.fat) || 0;
    litre += q;
    kFat += calcKf(q, f);
  }
  const finalLitre = round2(litre);
  const finalKf = round2(kFat);
  const avgFat = finalLitre > 0 ? round3((finalKf / finalLitre) * 100) : 0;
  return { litre: finalLitre, kFat: finalKf, avgFat };
}

export interface MilkRangeSummary {
  purchaseLitre: number;
  purchaseKFat: number;
  purchaseAvgFat: number;
  purchaseCount: number;
  saleLitre: number;
  saleKFat: number;
  saleAvgFat: number;
  saleCount: number;
  nonFatSpPurchaseLitre: number;
  nonFatSpSaleLitre: number;
}

function getEntryKFat(entry: MilkEntry): number {
  const existing = Number(entry.kFat);
  if (Number.isFinite(existing) && existing > 0) return round2(existing);
  const litre = Number(entry.litre) || 0;
  const fat = Number(entry.fat) || 0;
  return calcKf(litre, fat);
}

export function summarizeEntriesForRange(
  entries: MilkEntry[],
  fromDate: string,
  fromShift: Shift,
  toDate: string,
  toShift: Shift
): MilkRangeSummary {
  const startKey = toShiftSortKey(fromDate, fromShift);
  const endKey = toShiftSortKey(toDate, toShift);
  const lo = startKey <= endKey ? startKey : endKey;
  const hi = startKey <= endKey ? endKey : startKey;

  let purchaseLitre = 0;
  let purchaseKFat = 0;
  let purchaseCount = 0;
  let saleLitre = 0;
  let saleKFat = 0;
  let saleCount = 0;
  let nonFatSpPurchaseLitre = 0;
  let nonFatSpSaleLitre = 0;

  for (const entry of entries) {
    if (!entry.date) continue;
    const key = toShiftSortKey(entry.date, entry.shift);
    if (key < lo || key > hi) continue;

    const litre = Number(entry.litre) || 0;
    const kf = getEntryKFat(entry);
    const isNonFatSp =
      entry.milkType === 'SP' && !(Number(entry.fat) > 0) && !(kf > 0);

    if (entry.kind === 'purchase') {
      purchaseCount += 1;
      if (isNonFatSp) {
        nonFatSpPurchaseLitre += litre;
      } else {
        purchaseLitre += litre;
        purchaseKFat += kf;
      }
    } else if (entry.kind === 'sale') {
      saleCount += 1;
      if (isNonFatSp) {
        nonFatSpSaleLitre += litre;
      } else {
        saleLitre += litre;
        saleKFat += kf;
      }
    }
  }

  const finalPurchaseLitre = round2(purchaseLitre);
  const finalPurchaseKf = round2(purchaseKFat);
  const finalSaleLitre = round2(saleLitre);
  const finalSaleKf = round2(saleKFat);

  return {
    purchaseLitre: finalPurchaseLitre,
    purchaseKFat: finalPurchaseKf,
    purchaseAvgFat:
      finalPurchaseLitre > 0
        ? round3((finalPurchaseKf / finalPurchaseLitre) * 100)
        : 0,
    purchaseCount,
    saleLitre: finalSaleLitre,
    saleKFat: finalSaleKf,
    saleAvgFat:
      finalSaleLitre > 0 ? round3((finalSaleKf / finalSaleLitre) * 100) : 0,
    saleCount,
    nonFatSpPurchaseLitre: round2(nonFatSpPurchaseLitre),
    nonFatSpSaleLitre: round2(nonFatSpSaleLitre),
  };
}

export interface KilofatLedgerSummary {
  opening: RowGroupSummary;
  tankers: RowGroupSummary;
  closing: RowGroupSummary;
  purchaseLitre: number;
  purchaseKFat: number;
  purchaseAvgFat: number;
  saleLitre: number;
  saleKFat: number;
  saleAvgFat: number;
  nonFatSpLitre: number;
  totalOutNoSaleLitre: number;
  totalOutNoSaleKFat: number;
  totalOutNoSaleAvgFat: number;
  inLitre: number;
  inKFat: number;
  outLitre: number;
  outKFat: number;
  outAvgFat: number;
  diffLitre: number;
  bachatKf: number;
  dora: number;
}

export function summarizeKilofatLedger(
  ledger: KilofatLedgerPeriod
): KilofatLedgerSummary {
  const opening = sumKilofatRows(ledger.openingStock);
  const tankers = sumKilofatRows(ledger.tankers);
  const closing = sumKilofatRows(ledger.closingStock);

  const purchaseLitre = round2(Number(ledger.purchaseLitre) || 0);
  const purchaseKFat = round2(Number(ledger.purchaseKFat) || 0);
  const purchaseAvgFat =
    purchaseLitre > 0 ? round3((purchaseKFat / purchaseLitre) * 100) : 0;

  const saleLitre = round2(Number(ledger.saleLitre) || 0);
  const saleKFat = round2(Number(ledger.saleKFat) || 0);
  const saleAvgFat = saleLitre > 0 ? round3((saleKFat / saleLitre) * 100) : 0;

  const totalOutNoSaleLitre = round2(tankers.litre + closing.litre);
  const totalOutNoSaleKFat = round2(tankers.kFat + closing.kFat);
  const totalOutNoSaleAvgFat =
    totalOutNoSaleLitre > 0
      ? round3((totalOutNoSaleKFat / totalOutNoSaleLitre) * 100)
      : 0;

  const inLitre = round2(opening.litre + purchaseLitre);
  const inKFat = round2(opening.kFat + purchaseKFat);

  const outLitre = round2(saleLitre + tankers.litre + closing.litre);
  const outKFat = round2(saleKFat + tankers.kFat + closing.kFat);
  const outAvgFat = outLitre > 0 ? round3((outKFat / outLitre) * 100) : 0;

  // Matra farq (pani mix hone par yeh +ve badhega, par bachatKf lagbhag same rahega)
  const diffLitre = round2(outLitre - inLitre);
  const bachatKf = round2(outKFat - inKFat);

  // Dora hamesha purchase litre par calculated hota hai taaki pani mix hone par galat na aaye
  const dora =
    purchaseLitre > 0 ? round2(bachatKf / (purchaseLitre / 1000)) : 0;

  return {
    opening,
    tankers,
    closing,
    purchaseLitre,
    purchaseKFat,
    purchaseAvgFat,
    saleLitre,
    saleKFat,
    saleAvgFat,
    nonFatSpLitre: round2(Number(ledger.nonFatSpLitre) || 0),
    totalOutNoSaleLitre,
    totalOutNoSaleKFat,
    totalOutNoSaleAvgFat,
    inLitre,
    inKFat,
    outLitre,
    outKFat,
    outAvgFat,
    diffLitre,
    bachatKf,
    dora,
  };
}

export function cloneClosingStockAsOpening(
  ledgers: KilofatLedgerPeriod[],
  beforeDate?: string,
  beforeShift?: Shift
): KilofatRowItem[] {
  if (!ledgers.length) return [];

  const cutoff =
    beforeDate && beforeShift
      ? toShiftSortKey(beforeDate, beforeShift)
      : null;

  const candidates = ledgers
    .filter((l) => {
      if (!cutoff) return true;
      return toShiftSortKey(l.toDate, l.toShift) <= cutoff;
    })
    .sort((a, b) => {
      const cmp = toShiftSortKey(b.toDate, b.toShift).localeCompare(
        toShiftSortKey(a.toDate, a.toShift)
      );
      if (cmp !== 0) return cmp;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

  const latest = candidates[0];
  if (!latest || !latest.closingStock?.length) return [];

  return latest.closingStock.map((row) =>
    createKilofatRow({
      date: beforeDate ?? row.date,
      label: row.label,
      litre: row.litre,
      fat: row.fat,
      lr: row.lr,
      snf: row.snf,
      remark: row.remark ? `Opening: ${row.remark}` : 'Pichla closing',
    })
  );
}
