import type {
  CashAdvance,
  MilkEntry,
  Party,
  PartyCategory,
  PaymentRecord,
  Trader,
  TransactionKind,
} from '../types/dairy';
import { formatDisplayDate } from './dairyMath';

export interface UnifiedParty {
  id: string;
  code: string;
  name: string;
  partyType: PartyCategory;
  subLabel: string;
  city: string;
  phone: string;
  openingBalance: number;
}

export interface DynamicBalanceSummary {
  previousBalance: number;
  totalMilkAmount: number;
  purchaseMilkAmount: number;
  saleMilkAmount: number;
  paymentEntriesTotal: number;
  cashAdvancesTotal: number;
  totalPaidAmount: number;
  remainingBill: number;
}

export function normalizeCode(code: string): string {
  return code.trim().toLowerCase();
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getUnifiedParties(
  parties: Party[],
  traders: Trader[]
): UnifiedParty[] {
  const customerList: UnifiedParty[] = parties.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    partyType: 'Customer/Farmer',
    subLabel: p.role,
    city: p.city || 'Gundau',
    phone: p.phone || '',
    openingBalance: Number(p.openingBalance || 0),
  }));

  const existingCodes = new Set(customerList.map((c) => normalizeCode(c.code)));

  const traderList: UnifiedParty[] = traders
    .filter((t) => !existingCodes.has(normalizeCode(t.code)))
    .map((t) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      partyType: 'Trader',
      subLabel: t.traderType,
      city: t.area || 'Gundau',
      phone: t.mobile || '',
      openingBalance: 0,
    }));

  return [...customerList, ...traderList];
}

export function findUnifiedPartyByCode(
  code: string,
  parties: Party[],
  traders: Trader[]
): UnifiedParty | null {
  const norm = normalizeCode(code);
  if (!norm) return null;

  const party = parties.find((p) => normalizeCode(p.code) === norm);
  if (party) {
    return {
      id: party.id,
      code: party.code,
      name: party.name,
      partyType: 'Customer/Farmer',
      subLabel: party.role,
      city: party.city || 'Gundau',
      phone: party.phone || '',
      openingBalance: Number(party.openingBalance || 0),
    };
  }

  const trader = traders.find((t) => normalizeCode(t.code) === norm);
  if (trader) {
    return {
      id: trader.id,
      code: trader.code,
      name: trader.name,
      partyType: 'Trader',
      subLabel: trader.traderType,
      city: trader.area || 'Gundau',
      phone: trader.mobile || '',
      openingBalance: 0,
    };
  }

  return null;
}

/**
 * Dynamic Ledger Balance Formula:
 * Remaining Bill = (Previous Balance + Total Milk Amount) - Total Paid Amount
 * Where Total Paid Amount = Recorded Payments + Cash Advances / Feed Deductions.
 */
export function computePartyDynamicBalance(params: {
  partyCode: string;
  parties: Party[];
  traders: Trader[];
  entries: MilkEntry[];
  payments: PaymentRecord[];
  cashAdvances: CashAdvance[];
  billKind?: TransactionKind | 'all';
  fromDate?: string;
  toDate?: string;
  paymentScope?: 'all' | 'period';
}): DynamicBalanceSummary {
  const {
    partyCode,
    parties,
    traders,
    entries,
    payments,
    cashAdvances,
    billKind = 'all',
    fromDate,
    toDate,
    paymentScope = 'all',
  } = params;

  const norm = normalizeCode(partyCode);
  const unified = findUnifiedPartyByCode(partyCode, parties, traders);
  const previousBalance = unified?.openingBalance ?? 0;

  const matchingEntries = entries.filter((e) => {
    if (normalizeCode(e.code) !== norm) return false;
    if (billKind !== 'all' && e.kind !== billKind) return false;
    if (fromDate && e.date < fromDate) return false;
    if (toDate && e.date > toDate) return false;
    return true;
  });

  const purchaseMilkAmount = Number(
    matchingEntries
      .filter((e) => e.kind === 'purchase')
      .reduce((s, e) => s + (e.amount || 0), 0)
      .toFixed(2)
  );

  const saleMilkAmount = Number(
    matchingEntries
      .filter((e) => e.kind === 'sale')
      .reduce((s, e) => s + (e.amount || 0), 0)
      .toFixed(2)
  );

  const totalMilkAmount = Number(
    matchingEntries.reduce((s, e) => s + (e.amount || 0), 0).toFixed(2)
  );

  const matchingPayments = payments.filter((p) => {
    if (normalizeCode(p.partyCode) !== norm) return false;
    // When viewing a specific Milk Purchase or Milk Sale bill:
    // - Payments entered via Payment Entry (or direction matching the bill) apply cleanly.
    // - Legacy seed 'received' milk sale receipts apply to 'sale' or 'all', not 'purchase' bills
    //   unless entered directly from Payment Entry without direction mismatch.
    if (billKind === 'purchase' && p.direction === 'received' && !p.partyType) {
      return false;
    }
    if (billKind === 'sale' && p.direction === 'paid' && !p.partyType) {
      return false;
    }
    if (paymentScope === 'period') {
      if (fromDate && p.date < fromDate) return false;
      if (toDate && p.date > toDate) return false;
    }
    return true;
  });

  const matchingAdvances = cashAdvances.filter((a) => {
    if (normalizeCode(a.partyCode) !== norm) return false;
    if (paymentScope === 'period') {
      if (fromDate && a.date < fromDate) return false;
      if (toDate && a.date > toDate) return false;
    }
    return true;
  });

  const paymentEntriesTotal = Number(
    matchingPayments.reduce((s, p) => s + (p.amount || 0), 0).toFixed(2)
  );
  const cashAdvancesTotal = Number(
    matchingAdvances.reduce((s, a) => s + (a.amount || 0), 0).toFixed(2)
  );
  const totalPaidAmount = Number(
    (paymentEntriesTotal + cashAdvancesTotal).toFixed(2)
  );

  const remainingBill = Number(
    (previousBalance + totalMilkAmount - totalPaidAmount).toFixed(2)
  );

  return {
    previousBalance,
    totalMilkAmount,
    purchaseMilkAmount,
    saleMilkAmount,
    paymentEntriesTotal,
    cashAdvancesTotal,
    totalPaidAmount,
    remainingBill,
  };
}

export function paymentsToCSV(payments: PaymentRecord[]): string {
  const headers = [
    'Date',
    'Party Code',
    'Party Name',
    'Party Type',
    'Mode',
    'Amount',
    'Remark',
  ];

  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = payments.map((p) => [
    formatDisplayDate(p.date),
    p.partyCode,
    p.partyName,
    p.partyType ?? 'Customer/Farmer',
    p.mode,
    p.amount.toFixed(2),
    p.note,
  ]);

  return [headers, ...rows]
    .map((row) => row.map(escapeCell).join(','))
    .join('\n');
}
