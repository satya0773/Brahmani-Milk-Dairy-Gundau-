import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  Droplets,
  FileJson,
  FileSpreadsheet,
  Layers,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  CashAdvance,
  DairyBackupPayload,
  DairySettings,
  KilofatLedgerPeriod,
  MilkEntry,
  MilkType,
  Party,
  PaymentMode,
  PaymentRecord,
  ShellScreen,
  Shift,
  SmsLogRecord,
  Trader,
} from '../types/dairy';
import {
  computeTunkDetail,
  downloadFile,
  entriesToCSV,
  formatDisplayDate,
} from '../utils/dairyMath';
import {
  computePartyDynamicBalance,
  getTodayIsoDate,
  getUnifiedParties,
  normalizeCode,
  paymentsToCSV,
} from '../utils/ledgerMath';

interface ReportsBillingViewProps {
  dairyName: string;
  entries: MilkEntry[];
  parties: Party[];
  traders: Trader[];
  cashAdvances: CashAdvance[];
  payments: PaymentRecord[];
  smsLogs: SmsLogRecord[];
  kilofatLedgers?: KilofatLedgerPeriod[];
  settings: DairySettings;
  activeReportScreen?: ShellScreen;
  onSavePayment: (payment: PaymentRecord) => void;
  onDeletePayment: (id: string) => void;
  onRestoreBackup: (payload: DairyBackupPayload) => Promise<void>;
  onResetDemoData: () => Promise<void>;
  onOpenCustomerBill: () => void;
  onOpenPaymentSlips: () => void;
  onOpenKilofatLedger?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type ReportTab =
  | 'date-report'
  | 'customer-list'
  | 'tunk-report'
  | 'purchase-summary'
  | 'sale-report'
  | 'milk-sale-bill'
  | 'sale-summary'
  | 'customer-payment-summary'
  | 'customer-ledger'
  | 'backup-restore';

const REPORT_TABS: { id: ReportTab; label: string }[] = [
  { id: 'date-report', label: 'Daily Report' },
  { id: 'customer-list', label: 'Customer List' },
  { id: 'tunk-report', label: 'Tunk Report' },
  { id: 'purchase-summary', label: 'Purchase Summary' },
  { id: 'sale-report', label: 'Milk Sale' },
  { id: 'milk-sale-bill', label: 'Milk Sale Bill' },
  { id: 'sale-summary', label: 'Sale Summary' },
  { id: 'customer-payment-summary', label: 'Payment Summary (10-Day)' },
  { id: 'customer-ledger', label: 'Party Ledger & Settlements' },
  { id: 'backup-restore', label: 'Backup & Restore' },
];

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function screenToReportTab(screen?: ShellScreen): ReportTab {
  switch (screen) {
    case 'customer-list':
      return 'customer-list';
    case 'tunk-report':
      return 'tunk-report';
    case 'purchase-summary':
      return 'purchase-summary';
    case 'sale-report':
      return 'sale-report';
    case 'milk-sale-bill':
      return 'milk-sale-bill';
    case 'sale-summary':
      return 'sale-summary';
    case 'customer-payment-summary':
      return 'customer-payment-summary';
    default:
      return 'date-report';
  }
}

function escapeCsvCell(value: string | number): string {
  const s = String(value ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function rowsToCsv(headers: string[], rows: (string | number)[][]): string {
  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');
}

function getTenDayCycle(isoDate: string): {
  key: string;
  startDate: string;
  endDate: string;
  label: string;
} {
  const parts = isoDate.split('-').map(Number);
  const year = parts[0] || 2026;
  const month = parts[1] || 1;
  const day = parts[2] || 1;
  const mm = String(month).padStart(2, '0');
  const mon = MONTH_NAMES[Math.max(0, Math.min(11, month - 1))];

  if (day <= 10) {
    return {
      key: `${year}-${mm}-01_${year}-${mm}-10`,
      startDate: `${year}-${mm}-01`,
      endDate: `${year}-${mm}-10`,
      label: `01–10 ${mon} ${year}`,
    };
  }
  if (day <= 20) {
    return {
      key: `${year}-${mm}-11_${year}-${mm}-20`,
      startDate: `${year}-${mm}-11`,
      endDate: `${year}-${mm}-20`,
      label: `11–20 ${mon} ${year}`,
    };
  }
  const lastDay = new Date(year, month, 0).getDate();
  return {
    key: `${year}-${mm}-21_${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
    startDate: `${year}-${mm}-21`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
    label: `21–${lastDay} ${mon} ${year}`,
  };
}

function getAdvanceMeta(adv: CashAdvance): {
  partyCode: string;
  date: string;
  note: string;
  category: string;
  amount: number;
  createdAt: string;
} {
  const raw = adv as unknown as Record<string, unknown>;
  return {
    partyCode: String(raw.partyCode ?? raw.code ?? ''),
    date: String(raw.date ?? ''),
    note: String(raw.note ?? raw.remark ?? ''),
    category: String(raw.category ?? 'Cash Advance'),
    amount: Number(raw.amount ?? 0),
    createdAt: String(raw.createdAt ?? ''),
  };
}

interface PaymentSummaryRow {
  id: string;
  rowType: 'bill' | 'payment' | 'advance';
  sortDate: string;
  order: number;
  createdAt: string;
  dateLabel: string;
  particulars: string;
  litre: number;
  credit: number;
  debit: number;
  balance: number;
}

function buildPaymentLedger(params: {
  partyCode: string;
  fromDate: string;
  toDate: string;
  parties: Party[];
  traders: Trader[];
  entries: MilkEntry[];
  payments: PaymentRecord[];
  cashAdvances: CashAdvance[];
}) {
  const { partyCode, fromDate, toDate, parties, traders, entries, payments, cashAdvances } = params;
  const norm = normalizeCode(partyCode);
  const dyn = computePartyDynamicBalance({
    partyCode,
    parties,
    traders,
    entries,
    payments,
    cashAdvances,
    billKind: 'purchase',
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    paymentScope: 'all',
  });

  const cycleMap = new Map<
    string,
    { label: string; endDate: string; slips: number; litre: number; kFat: number; amount: number }
  >();
  entries.forEach((e) => {
    if (e.kind !== 'purchase' || normalizeCode(e.code) !== norm) return;
    if (fromDate && e.date < fromDate) return;
    if (toDate && e.date > toDate) return;
    const cycle = getTenDayCycle(e.date);
    const prev = cycleMap.get(cycle.key) ?? {
      label: cycle.label,
      endDate: cycle.endDate,
      slips: 0,
      litre: 0,
      kFat: 0,
      amount: 0,
    };
    prev.slips += 1;
    prev.litre += e.litre || 0;
    prev.kFat += e.kFat || 0;
    prev.amount += e.amount || 0;
    cycleMap.set(cycle.key, prev);
  });

  const rawRows: Omit<PaymentSummaryRow, 'balance'>[] = [];
  cycleMap.forEach((c, key) => {
    const avgFat = c.litre > 0 ? (c.kFat * 100) / c.litre : 0;
    const avgRate = c.litre > 0 ? c.amount / c.litre : 0;
    rawRows.push({
      id: `bill-${key}`,
      rowType: 'bill',
      sortDate: c.endDate,
      order: 0,
      createdAt: '',
      dateLabel: c.label,
      particulars: `10-Day Milk Purchase Bill (${c.slips} slips, ${c.litre.toFixed(1)} L, Fat ${avgFat.toFixed(1)}%, @₹${avgRate.toFixed(2)})`,
      litre: c.litre,
      credit: Number(c.amount.toFixed(2)),
      debit: 0,
    });
  });

  let totalPaymentsPaid = 0;
  let totalPaymentsReceived = 0;
  payments.forEach((p) => {
    if (normalizeCode(p.partyCode) !== norm) return;
    if (fromDate && p.date < fromDate) return;
    if (toDate && p.date > toDate) return;
    const isPaid = p.direction === 'paid';
    if (isPaid) totalPaymentsPaid += p.amount;
    else totalPaymentsReceived += p.amount;
    rawRows.push({
      id: `pay-${p.id}`,
      rowType: 'payment',
      sortDate: p.date,
      order: 1,
      createdAt: p.createdAt || '',
      dateLabel: formatDisplayDate(p.date),
      particulars: `${isPaid ? 'Payment Paid' : 'Payment Received'} · ${p.mode}${p.note ? ` — ${p.note}` : ''}`,
      litre: 0,
      credit: isPaid ? 0 : Number(p.amount.toFixed(2)),
      debit: isPaid ? Number(p.amount.toFixed(2)) : 0,
    });
  });

  let totalAdvances = 0;
  cashAdvances.forEach((adv) => {
    const m = getAdvanceMeta(adv);
    if (!m.partyCode || normalizeCode(m.partyCode) !== norm) return;
    if (fromDate && m.date < fromDate) return;
    if (toDate && m.date > toDate) return;
    totalAdvances += m.amount;
    rawRows.push({
      id: `adv-${adv.id}`,
      rowType: 'advance',
      sortDate: m.date,
      order: 2,
      createdAt: m.createdAt,
      dateLabel: formatDisplayDate(m.date),
      particulars: `Cash Advance · ${m.category}${m.note ? ` — ${m.note}` : ''}`,
      litre: 0,
      credit: 0,
      debit: Number(m.amount.toFixed(2)),
    });
  });

  rawRows.sort(
    (a, b) =>
      a.sortDate.localeCompare(b.sortDate) ||
      a.order - b.order ||
      a.createdAt.localeCompare(b.createdAt)
  );

  let running = dyn.previousBalance;
  let totalBills = 0;
  let totalLitre = 0;
  const rows: PaymentSummaryRow[] = rawRows.map((r) => {
    if (r.rowType === 'bill') {
      totalBills += r.credit;
      totalLitre += r.litre;
    }
    running = Number((running + r.credit - r.debit).toFixed(2));
    return { ...r, balance: running };
  });

  return {
    opening: dyn.previousBalance,
    rows,
    totalLitre,
    totalBills,
    totalPaymentsPaid,
    totalPaymentsReceived,
    totalAdvances,
    closingBalance: running,
  };
}
function CustomerListTab(props: {
  parties: Party[];
  traders: Trader[];
  entries: MilkEntry[];
  payments: PaymentRecord[];
  cashAdvances: CashAdvance[];
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const { parties, traders, entries, payments, cashAdvances, onNotify } = props;
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Customer' | 'Trader'>('All');
  const [cityFilter, setCityFilter] = useState('All');

  const metaMap = useMemo(() => {
    const map = new Map<string, { milkType: string; rateMode: string }>();
    parties.forEach((p) =>
      map.set(`p-${p.id}`, {
        milkType: p.defaultMilkType || 'B',
        rateMode: p.rateMode === 'custom' ? 'Custom' : 'Common',
      })
    );
    traders.forEach((t) =>
      map.set(`t-${t.id}`, {
        milkType: '-',
        rateMode: t.rateMode === 'custom' ? 'Custom' : 'Common',
      })
    );
    return map;
  }, [parties, traders]);

  const rows = useMemo(() => {
    return getUnifiedParties(parties, traders)
      .map((u) => {
        const key = u.partyType === 'Trader' ? `t-${u.id}` : `p-${u.id}`;
        const meta = metaMap.get(key) ?? { milkType: '-', rateMode: 'Common' };
        const dyn = computePartyDynamicBalance({
          partyCode: u.code,
          parties,
          traders,
          entries,
          payments,
          cashAdvances,
          billKind: 'all',
        });
        return { ...u, ...meta, balance: dyn.remainingBill };
      })
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [parties, traders, entries, payments, cashAdvances, metaMap]);

  const cities = useMemo(
    () => Array.from(new Set(rows.map((r) => r.city || '').filter(Boolean))).sort(),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (typeFilter === 'Trader' && r.partyType !== 'Trader') return false;
      if (typeFilter === 'Customer' && r.partyType === 'Trader') return false;
      if (cityFilter !== 'All' && (r.city || '') !== cityFilter) return false;
      if (
        q &&
        !r.code.toLowerCase().includes(q) &&
        !r.name.toLowerCase().includes(q) &&
        !(r.phone || '').toLowerCase().includes(q) &&
        !(r.city || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rows, search, typeFilter, cityFilter]);

  const totalBalance = filtered.reduce((s, r) => s + r.balance, 0);

  const handleExport = () => {
    const csv = rowsToCsv(
      ['Code', 'Name', 'Type', 'City', 'Mobile', 'Milk Type', 'Rate Mode', 'Balance'],
      filtered.map((r) => [
        r.code, r.name, r.partyType, r.city || '', r.phone || '',
        r.milkType, r.rateMode, r.balance.toFixed(2),
      ])
    );
    downloadFile(csv, `customer-list-${getTodayIsoDate()}.csv`, 'text/csv;charset=utf-8;');
    onNotify(`Exported ${filtered.length} accounts to CSV.`, 'success');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
      <div className="no-print bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2.5 flex flex-wrap items-end gap-2 shrink-0">
        <div className="flex-1 min-w-[170px]">
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Search</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Code, name, city, phone..."
              className="erp-input w-full h-[32px] pl-8 pr-2.5 text-[13px]"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Account Type</label>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'All' | 'Customer' | 'Trader')} className="erp-input h-[32px] px-2 text-[13px]">
            <option value="All">All Accounts</option>
            <option value="Customer">Customers / Farmers</option>
            <option value="Trader">Traders</option>
          </select>
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">City / Village</label>
          <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]">
            <option value="All">All Cities</option>
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          <button type="button" onClick={handleExport} className="erp-btn-secondary px-3 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5 text-[#0f5c4c]" /><span>Export CSV</span>
          </button>
          <button type="button" onClick={() => window.print()} className="erp-btn-primary px-3.5 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /><span>Print</span>
          </button>
        </div>
      </div>

      <div className="print-area flex-1 min-h-0 flex flex-col gap-2 lg:overflow-hidden">
        <div className="bg-[#fefce8] border border-[#e5d98a] rounded-[6px] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[13px] shrink-0">
          <span className="font-bold text-[#0b3d33] inline-flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#0f5c4c]" />
            <span>Total Accounts: {filtered.length}</span>
          </span>
          <span className="font-bold text-[#1d4ed8] tabular-num">
            Net Remaining Balance: ₹{totalBalance.toFixed(2)}
          </span>
        </div>

        <div className="flex-1 min-h-[240px] lg:min-h-0 border border-[#b4d4ca] rounded-[7px] bg-white overflow-hidden flex flex-col">
          <div className="dairy-scroll flex-1 overflow-auto">
            <table className="w-full border-collapse text-[13px] min-w-[720px]">
              <thead className="sticky top-0 bg-[#126b58] text-white">
                <tr>
                  <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">Code</th>
                  <th className="py-2 px-3 text-left border-r border-[#2a826f]">Name</th>
                  <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">Type</th>
                  <th className="py-2 px-2.5 text-left border-r border-[#2a826f]">City</th>
                  <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">Mobile</th>
                  <th className="py-2 px-2 text-center border-r border-[#2a826f]">Milk</th>
                  <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">Rate Mode</th>
                  <th className="py-2 px-2.5 text-right">Balance (₹)</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, idx) => (
                  <tr key={`${r.partyType}-${r.id}`} className={`h-[30px] border-b border-[#e4f0ec] ${idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'}`}>
                    <td className="px-2.5 text-center font-mono font-bold text-[#0f5c4c] border-r border-[#ebf4f1]">{r.code}</td>
                    <td className="px-3 font-medium border-r border-[#ebf4f1]">{r.name}</td>
                    <td className="px-2.5 text-center border-r border-[#ebf4f1]">{r.partyType}</td>
                    <td className="px-2.5 border-r border-[#ebf4f1]">{r.city || '-'}</td>
                    <td className="px-2.5 text-center tabular-num border-r border-[#ebf4f1]">{r.phone || '-'}</td>
                    <td className="px-2 text-center font-bold border-r border-[#ebf4f1]">{r.milkType}</td>
                    <td className="px-2.5 text-center border-r border-[#ebf4f1]">{r.rateMode}</td>
                    <td className={`px-2.5 text-right font-bold tabular-num ${r.balance < 0 ? 'text-[#b91c1c]' : 'text-[#0b4d26]'}`}>
                      ₹{r.balance.toFixed(2)}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={8} className="py-8 text-center text-slate-500">Koi account nahi mila.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function TunkReportTab(props: {
  entries: MilkEntry[];
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const { entries, onNotify } = props;
  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [kindFilter, setKindFilter] = useState<'all' | 'purchase' | 'sale'>('purchase');
  const [shiftFilter, setShiftFilter] = useState<'All' | Shift>('All');

  const filtered = useMemo(
    () =>
      entries.filter((e) => {
        if (fromDate && e.date < fromDate) return false;
        if (toDate && e.date > toDate) return false;
        if (kindFilter !== 'all' && e.kind !== kindFilter) return false;
        if (shiftFilter !== 'All' && e.shift !== shiftFilter) return false;
        return true;
      }),
    [entries, fromDate, toDate, kindFilter, shiftFilter]
  );

  const tunkRows = useMemo(() => {
    const map = new Map<
      string,
      { date: string; shift: Shift; slips: number; bL: number; cL: number; spL: number; litre: number; kFat: number; amount: number }
    >();
    filtered.forEach((e) => {
      const key = `${e.date}__${e.shift}`;
      const row = map.get(key) ?? {
        date: e.date, shift: e.shift, slips: 0, bL: 0, cL: 0, spL: 0, litre: 0, kFat: 0, amount: 0,
      };
      row.slips += 1;
      if (e.milkType === 'B') row.bL += e.litre;
      else if (e.milkType === 'C') row.cL += e.litre;
      else row.spL += e.litre;
      row.litre += e.litre;
      row.kFat += e.kFat;
      row.amount += e.amount;
      map.set(key, row);
    });
    return Array.from(map.values()).sort(
      (a, b) => a.date.localeCompare(b.date) || (a.shift === b.shift ? 0 : a.shift === 'Morning' ? -1 : 1)
    );
  }, [filtered]);

  const byMilkType = useMemo(() => {
    return (['B', 'C', 'SP'] as const).map((t) => {
      const list = filtered.filter((e) => e.milkType === t);
      const litre = list.reduce((s, e) => s + e.litre, 0);
      const kFat = list.reduce((s, e) => s + e.kFat, 0);
      const amount = list.reduce((s, e) => s + e.amount, 0);
      return {
        type: t === 'B' ? 'Buffalo (B)' : t === 'C' ? 'Cow (C)' : 'Special (SP)',
        slips: list.length,
        litre,
        avgFat: litre > 0 ? (kFat * 100) / litre : 0,
        kFat,
        avgRate: litre > 0 ? amount / litre : 0,
        amount,
      };
    });
  }, [filtered]);

  const totals = useMemo(() => {
    const litre = tunkRows.reduce((s, r) => s + r.litre, 0);
    const kFat = tunkRows.reduce((s, r) => s + r.kFat, 0);
    const amount = tunkRows.reduce((s, r) => s + r.amount, 0);
    return {
      slips: tunkRows.reduce((s, r) => s + r.slips, 0),
      bL: tunkRows.reduce((s, r) => s + r.bL, 0),
      cL: tunkRows.reduce((s, r) => s + r.cL, 0),
      spL: tunkRows.reduce((s, r) => s + r.spL, 0),
      litre,
      kFat,
      avgFat: litre > 0 ? (kFat * 100) / litre : 0,
      avgRate: litre > 0 ? amount / litre : 0,
      amount,
    };
  }, [tunkRows]);

  const handleExport = () => {
    const csv = rowsToCsv(
      ['Date', 'Shift', 'Slips', 'Buffalo (L)', 'Cow (L)', 'SP (L)', 'Total Litre', 'Avg Fat %', 'K.Fat', 'Avg Rate', 'Amount'],
      tunkRows.map((r) => [
        formatDisplayDate(r.date), r.shift, r.slips, r.bL.toFixed(1), r.cL.toFixed(1), r.spL.toFixed(1),
        r.litre.toFixed(1), (r.litre > 0 ? (r.kFat * 100) / r.litre : 0).toFixed(2),
        r.kFat.toFixed(2), (r.litre > 0 ? r.amount / r.litre : 0).toFixed(2), r.amount.toFixed(2),
      ])
    );
    downloadFile(csv, `tunk-report-${getTodayIsoDate()}.csv`, 'text/csv;charset=utf-8;');
    onNotify(`Exported ${tunkRows.length} shift rows to CSV.`, 'success');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
      <div className="no-print bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2.5 flex flex-wrap items-end gap-2 shrink-0">
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Register</label>
          <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as 'all' | 'purchase' | 'sale')} className="erp-input h-[32px] px-2 text-[13px]">
            <option value="purchase">Milk Purchase</option>
            <option value="sale">Milk Sale</option>
            <option value="all">Both Purchase & Sale</option>
          </select>
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Shift</label>
          <select value={shiftFilter} onChange={(e) => setShiftFilter(e.target.value as 'All' | Shift)} className="erp-input h-[32px] px-2 text-[13px]">
            <option value="All">All Shifts</option>
            <option value="Morning">Morning</option>
            <option value="Evening">Evening</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          <button type="button" onClick={handleExport} className="erp-btn-secondary px-3 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5 text-[#0f5c4c]" /><span>Export CSV</span>
          </button>
          <button type="button" onClick={() => window.print()} className="erp-btn-primary px-3.5 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /><span>Print</span>
          </button>
        </div>
      </div>

      <div className="print-area flex-1 min-h-0 flex flex-col gap-2 lg:overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 shrink-0">
          {byMilkType.map((m) => (
            <div key={m.type} className="bg-white border border-[#b4d4ca] rounded-[6px] px-3 py-2 text-[12.5px]">
              <div className="font-bold text-[#0f5c4c]">{m.type}</div>
              <div className="font-bold text-[15px] text-slate-900 tabular-num">{m.litre.toFixed(1)} L · ₹{m.amount.toFixed(2)}</div>
              <div className="text-[11.5px] text-slate-600 tabular-num">Slips: {m.slips} · Fat: {m.avgFat.toFixed(1)}% · Rate: ₹{m.avgRate.toFixed(2)}</div>
            </div>
          ))}
        </div>

        <div className="flex-1 min-h-[220px] lg:min-h-0 border border-[#b4d4ca] rounded-[7px] bg-white overflow-hidden flex flex-col">
          <div className="dairy-scroll flex-1 overflow-auto">
            <table className="w-full border-collapse text-[13px] min-w-[780px]">
              <thead className="sticky top-0 bg-[#126b58] text-white">
                <tr>
                  <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">Date</th>
                  <th className="py-2 px-2 text-center border-r border-[#2a826f]">Shift</th>
                  <th className="py-2 px-2 text-right border-r border-[#2a826f]">Slips</th>
                  <th className="py-2 px-2 text-right border-r border-[#2a826f]">Buff (L)</th>
                  <th className="py-2 px-2 text-right border-r border-[#2a826f]">Cow (L)</th>
                  <th className="py-2 px-2 text-right border-r border-[#2a826f]">SP (L)</th>
                  <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Total (L)</th>
                  <th className="py-2 px-2 text-right border-r border-[#2a826f]">Avg Fat</th>
                  <th className="py-2 px-2 text-right border-r border-[#2a826f]">K.Fat</th>
                  <th className="py-2 px-2 text-right border-r border-[#2a826f]">Avg Rate</th>
                  <th className="py-2 px-2.5 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                {tunkRows.map((r, idx) => (
                  <tr key={`${r.date}-${r.shift}`} className={`h-[30px] border-b border-[#e4f0ec] tabular-num ${idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'}`}>
                    <td className="px-2.5 text-center border-r border-[#ebf4f1]">{formatDisplayDate(r.date)}</td>
                    <td className="px-2 text-center border-r border-[#ebf4f1]">{r.shift}</td>
                    <td className="px-2 text-right border-r border-[#ebf4f1]">{r.slips}</td>
                    <td className="px-2 text-right border-r border-[#ebf4f1]">{r.bL.toFixed(1)}</td>
                    <td className="px-2 text-right border-r border-[#ebf4f1]">{r.cL.toFixed(1)}</td>
                    <td className="px-2 text-right border-r border-[#ebf4f1]">{r.spL.toFixed(1)}</td>
                    <td className="px-2.5 text-right font-bold border-r border-[#ebf4f1]">{r.litre.toFixed(1)}</td>
                    <td className="px-2 text-right border-r border-[#ebf4f1]">{(r.litre > 0 ? (r.kFat * 100) / r.litre : 0).toFixed(1)}%</td>
                    <td className="px-2 text-right border-r border-[#ebf4f1]">{r.kFat.toFixed(2)}</td>
                    <td className="px-2 text-right border-r border-[#ebf4f1]">{(r.litre > 0 ? r.amount / r.litre : 0).toFixed(2)}</td>
                    <td className="px-2.5 text-right font-bold text-[#0b4d26]">₹{r.amount.toFixed(2)}</td>
                  </tr>
                ))}
                {tunkRows.length === 0 && (
                  <tr><td colSpan={11} className="py-8 text-center text-slate-500">Is filter mein koi Tunk data nahi mila.</td></tr>
                )}
              </tbody>
              <tfoot className="sticky bottom-0 bg-[#e2f3ee] text-[#093d32] border-t-2 border-[#0f5c4c] font-bold tabular-num">
                <tr>
                  <td colSpan={2} className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">Total</td>
                  <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.slips}</td>
                  <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.bL.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.cL.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.spL.toFixed(1)}</td>
                  <td className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">{totals.litre.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.avgFat.toFixed(1)}%</td>
                  <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.kFat.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.avgRate.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right">₹{totals.amount.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
function PartySummaryTab(props: {
  kind: 'purchase' | 'sale';
  entries: MilkEntry[];
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const { kind, entries, onNotify } = props;
  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [shiftFilter, setShiftFilter] = useState<'All' | Shift>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | MilkType>('All');
  const [partyFilter, setPartyFilter] = useState('');

  const summaryRows = useMemo(() => {
    const q = partyFilter.trim().toLowerCase();
    const map = new Map<
      string,
      { code: string; partyName: string; slips: number; bL: number; cL: number; spL: number; litre: number; kFat: number; amount: number }
    >();
    entries.forEach((e) => {
      if (e.kind !== kind) return;
      if (fromDate && e.date < fromDate) return;
      if (toDate && e.date > toDate) return;
      if (shiftFilter !== 'All' && e.shift !== shiftFilter) return;
      if (typeFilter !== 'All' && e.milkType !== typeFilter) return;
      if (q && !e.partyName.toLowerCase().includes(q) && !e.code.toLowerCase().includes(q)) return;
      const key = normalizeCode(e.code);
      const row = map.get(key) ?? {
        code: e.code, partyName: e.partyName, slips: 0, bL: 0, cL: 0, spL: 0, litre: 0, kFat: 0, amount: 0,
      };
      row.slips += 1;
      if (e.milkType === 'B') row.bL += e.litre;
      else if (e.milkType === 'C') row.cL += e.litre;
      else row.spL += e.litre;
      row.litre += e.litre;
      row.kFat += e.kFat;
      row.amount += e.amount;
      map.set(key, row);
    });
    return Array.from(map.values()).sort((a, b) =>
      a.code.localeCompare(b.code, undefined, { numeric: true })
    );
  }, [entries, kind, fromDate, toDate, shiftFilter, typeFilter, partyFilter]);

  const totals = useMemo(() => {
    const litre = summaryRows.reduce((s, r) => s + r.litre, 0);
    const kFat = summaryRows.reduce((s, r) => s + r.kFat, 0);
    const amount = summaryRows.reduce((s, r) => s + r.amount, 0);
    return {
      slips: summaryRows.reduce((s, r) => s + r.slips, 0),
      bL: summaryRows.reduce((s, r) => s + r.bL, 0),
      cL: summaryRows.reduce((s, r) => s + r.cL, 0),
      spL: summaryRows.reduce((s, r) => s + r.spL, 0),
      litre,
      avgFat: litre > 0 ? (kFat * 100) / litre : 0,
      kFat,
      avgRate: litre > 0 ? amount / litre : 0,
      amount,
    };
  }, [summaryRows]);

  const label = kind === 'purchase' ? 'Purchase Summary' : 'Sale Summary';

  const handleExport = () => {
    const csv = rowsToCsv(
      ['Code', 'Party Name', 'Slips', 'Buffalo (L)', 'Cow (L)', 'SP (L)', 'Total Litre', 'Avg Fat %', 'K.Fat', 'Avg Rate', 'Amount'],
      summaryRows.map((r) => [
        r.code, r.partyName, r.slips, r.bL.toFixed(1), r.cL.toFixed(1), r.spL.toFixed(1),
        r.litre.toFixed(1), (r.litre > 0 ? (r.kFat * 100) / r.litre : 0).toFixed(2),
        r.kFat.toFixed(2), (r.litre > 0 ? r.amount / r.litre : 0).toFixed(2), r.amount.toFixed(2),
      ])
    );
    downloadFile(csv, `${kind}-summary-${getTodayIsoDate()}.csv`, 'text/csv;charset=utf-8;');
    onNotify(`Exported ${summaryRows.length} ${label} rows to CSV.`, 'success');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
      <div className="no-print bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2.5 flex flex-wrap items-end gap-2 shrink-0">
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Shift</label>
          <select value={shiftFilter} onChange={(e) => setShiftFilter(e.target.value as 'All' | Shift)} className="erp-input h-[32px] px-2 text-[13px]">
            <option value="All">All Shifts</option>
            <option value="Morning">Morning</option>
            <option value="Evening">Evening</option>
          </select>
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Milk Type</label>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'All' | MilkType)} className="erp-input h-[32px] px-2 text-[13px]">
            <option value="All">All</option>
            <option value="B">Buffalo (B)</option>
            <option value="C">Cow (C)</option>
            <option value="SP">Special (SP)</option>
          </select>
        </div>
        <div className="flex-1 min-w-[140px]">
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Party Filter</label>
          <input type="text" value={partyFilter} onChange={(e) => setPartyFilter(e.target.value)} placeholder="Code or name..." className="erp-input w-full h-[32px] px-2.5 text-[13px]" />
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          <button type="button" onClick={handleExport} className="erp-btn-secondary px-3 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5 text-[#0f5c4c]" /><span>Export CSV</span>
          </button>
          <button type="button" onClick={() => window.print()} className="erp-btn-primary px-3.5 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /><span>Print</span>
          </button>
        </div>
      </div>

      <div className="print-area flex-1 min-h-[240px] lg:min-h-0 border border-[#b4d4ca] rounded-[7px] bg-white overflow-hidden flex flex-col">
        <div className="dairy-scroll flex-1 overflow-auto">
          <table className="w-full border-collapse text-[13px] min-w-[780px]">
            <thead className="sticky top-0 bg-[#126b58] text-white">
              <tr>
                <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">Code</th>
                <th className="py-2 px-3 text-left border-r border-[#2a826f]">Party Name</th>
                <th className="py-2 px-2 text-right border-r border-[#2a826f]">Slips</th>
                <th className="py-2 px-2 text-right border-r border-[#2a826f]">Buff (L)</th>
                <th className="py-2 px-2 text-right border-r border-[#2a826f]">Cow (L)</th>
                <th className="py-2 px-2 text-right border-r border-[#2a826f]">SP (L)</th>
                <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Total (L)</th>
                <th className="py-2 px-2 text-right border-r border-[#2a826f]">Avg Fat</th>
                <th className="py-2 px-2 text-right border-r border-[#2a826f]">K.Fat</th>
                <th className="py-2 px-2 text-right border-r border-[#2a826f]">Avg Rate</th>
                <th className="py-2 px-2.5 text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.map((r, idx) => (
                <tr key={r.code} className={`h-[30px] border-b border-[#e4f0ec] tabular-num ${idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'}`}>
                  <td className="px-2.5 text-center font-mono font-bold text-[#0f5c4c] border-r border-[#ebf4f1]">{r.code}</td>
                  <td className="px-3 font-medium border-r border-[#ebf4f1]">{r.partyName}</td>
                  <td className="px-2 text-right border-r border-[#ebf4f1]">{r.slips}</td>
                  <td className="px-2 text-right border-r border-[#ebf4f1]">{r.bL.toFixed(1)}</td>
                  <td className="px-2 text-right border-r border-[#ebf4f1]">{r.cL.toFixed(1)}</td>
                  <td className="px-2 text-right border-r border-[#ebf4f1]">{r.spL.toFixed(1)}</td>
                  <td className="px-2.5 text-right font-bold border-r border-[#ebf4f1]">{r.litre.toFixed(1)}</td>
                  <td className="px-2 text-right border-r border-[#ebf4f1]">{(r.litre > 0 ? (r.kFat * 100) / r.litre : 0).toFixed(1)}%</td>
                  <td className="px-2 text-right border-r border-[#ebf4f1]">{r.kFat.toFixed(2)}</td>
                  <td className="px-2 text-right border-r border-[#ebf4f1]">{(r.litre > 0 ? r.amount / r.litre : 0).toFixed(2)}</td>
                  <td className="px-2.5 text-right font-bold text-[#0b4d26]">₹{r.amount.toFixed(2)}</td>
                </tr>
              ))}
              {summaryRows.length === 0 && (
                <tr><td colSpan={11} className="py-8 text-center text-slate-500">Is date range mein koi {label.toLowerCase()} data nahi mila.</td></tr>
              )}
            </tbody>
            <tfoot className="sticky bottom-0 bg-[#e2f3ee] text-[#093d32] border-t-2 border-[#0f5c4c] font-bold tabular-num">
              <tr>
                <td colSpan={2} className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">Total ({summaryRows.length} parties)</td>
                <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.slips}</td>
                <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.bL.toFixed(1)}</td>
                <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.cL.toFixed(1)}</td>
                <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.spL.toFixed(1)}</td>
                <td className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">{totals.litre.toFixed(1)}</td>
                <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.avgFat.toFixed(1)}%</td>
                <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.kFat.toFixed(2)}</td>
                <td className="py-2 px-2 text-right border-r border-[#c8e0d8]">{totals.avgRate.toFixed(2)}</td>
                <td className="py-2 px-2.5 text-right">₹{totals.amount.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

function MilkSaleBillTab(props: {
  dairyName: string;
  entries: MilkEntry[];
  parties: Party[];
  traders: Trader[];
  cashAdvances: CashAdvance[];
  payments: PaymentRecord[];
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const { dairyName, entries, parties, traders, cashAdvances, payments, onNotify } = props;
  const unified = useMemo(() => getUnifiedParties(parties, traders), [parties, traders]);
  const defaultCode = useMemo(() => {
    const firstSale = entries.find((e) => e.kind === 'sale');
    return firstSale?.code ?? traders[0]?.code ?? parties[0]?.code ?? '';
  }, [entries, traders, parties]);

  const [selectedCode, setSelectedCode] = useState(defaultCode);
  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2026-12-31');

  const party = useMemo(
    () => unified.find((u) => normalizeCode(u.code) === normalizeCode(selectedCode)) ?? unified[0] ?? null,
    [unified, selectedCode]
  );

  const saleEntries = useMemo(() => {
    if (!party) return [];
    const norm = normalizeCode(party.code);
    return entries
      .filter((e) => e.kind === 'sale' && normalizeCode(e.code) === norm && (!fromDate || e.date >= fromDate) && (!toDate || e.date <= toDate))
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  }, [entries, party, fromDate, toDate]);

  const billBal = useMemo(() => {
    if (!party) return { previousBalance: 0, saleMilkAmount: 0, totalPaidAmount: 0, remainingBill: 0 };
    return computePartyDynamicBalance({
      partyCode: party.code, parties, traders, entries, payments, cashAdvances,
      billKind: 'sale', fromDate: fromDate || undefined, toDate: toDate || undefined, paymentScope: 'all',
    });
  }, [party, parties, traders, entries, payments, cashAdvances, fromDate, toDate]);

  const totalLitre = saleEntries.reduce((s, e) => s + e.litre, 0);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
      <div className="no-print bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2.5 flex flex-wrap items-end gap-2 shrink-0">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Select Party / Trader</label>
          <select value={party?.code ?? ''} onChange={(e) => setSelectedCode(e.target.value)} className="erp-input w-full h-[32px] px-2 text-[13px] font-medium">
            {unified.map((u) => (
              <option key={`${u.partyType}-${u.id}`} value={u.code}>
                [{u.code}] {u.name} ({u.partyType})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          <button
            type="button"
            onClick={() => {
              downloadFile(entriesToCSV(saleEntries), `milk-sale-bill-${party?.code || 'all'}-${getTodayIsoDate()}.csv`, 'text/csv;charset=utf-8;');
              onNotify(`Exported ${saleEntries.length} Milk Sale Bill rows.`, 'success');
            }}
            className="erp-btn-secondary px-3 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#0f5c4c]" /><span>CSV</span>
          </button>
          <button type="button" onClick={() => window.print()} className="erp-btn-primary px-3.5 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /><span>Print Bill</span>
          </button>
        </div>
      </div>

      <div className="print-area flex-1 min-h-0 flex flex-col bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#f4faf8] border-b border-[#c2ddd5] flex flex-wrap justify-between gap-2 text-[13px]">
          <div>
            <div className="font-bold text-[#0b3d33] text-[15px]">{dairyName} — Milk Sale Bill</div>
            <div className="text-slate-600 text-[12px]">
              Party: <strong>[{party?.code}] {party?.name}</strong> · {party?.city || '-'} · Mobile: {party?.phone || '-'}
            </div>
          </div>
          <div className="text-right text-[12px] text-slate-600">
            Period: <strong>{fromDate ? formatDisplayDate(fromDate) : 'Start'}</strong> to <strong>{toDate ? formatDisplayDate(toDate) : 'Today'}</strong>
            <div className="font-bold text-[#1d4ed8] text-[14.5px] tabular-num">Net Bill: ₹{billBal.remainingBill.toFixed(2)}</div>
          </div>
        </div>
        <div className="dairy-scroll flex-1 overflow-auto">
          <table className="w-full border-collapse text-[13px] min-w-[620px]">
            <thead className="sticky top-0 bg-[#126b58] text-white">
              <tr>
                <th className="py-1.5 px-2.5 text-center border-r border-[#2a826f]">Date</th>
                <th className="py-1.5 px-2 text-center border-r border-[#2a826f]">Shift</th>
                <th className="py-1.5 px-2 text-center border-r border-[#2a826f]">Type</th>
                <th className="py-1.5 px-2.5 text-right border-r border-[#2a826f]">Litre</th>
                <th className="py-1.5 px-2.5 text-right border-r border-[#2a826f]">Fat %</th>
                <th className="py-1.5 px-2.5 text-right border-r border-[#2a826f]">Rate</th>
                <th className="py-1.5 px-2.5 text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {saleEntries.map((e, idx) => (
                <tr key={e.id} className={`h-[29px] border-b border-[#e4f0ec] tabular-num ${idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'}`}>
                  <td className="px-2.5 text-center border-r border-[#ebf4f1]">{formatDisplayDate(e.date)}</td>
                  <td className="px-2 text-center border-r border-[#ebf4f1]">{e.shift}</td>
                  <td className="px-2 text-center font-bold border-r border-[#ebf4f1]">{e.milkType}</td>
                  <td className="px-2.5 text-right border-r border-[#ebf4f1]">{e.litre.toFixed(1)}</td>
                  <td className="px-2.5 text-right border-r border-[#ebf4f1]">{e.fat.toFixed(1)}</td>
                  <td className="px-2.5 text-right border-r border-[#ebf4f1]">{e.rate.toFixed(2)}</td>
                  <td className="px-2.5 text-right font-semibold">₹{e.amount.toFixed(2)}</td>
                </tr>
              ))}
              {saleEntries.length === 0 && (
                <tr><td colSpan={7} className="py-8 text-center text-slate-500">Is party ki koi Milk Sale entry nahi mili.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="bg-[#fefce8] border-t border-[#e5d98a] px-4 py-2 grid grid-cols-2 sm:grid-cols-5 gap-2 text-[12.5px] font-semibold tabular-num">
          <div>Total Litre: {totalLitre.toFixed(1)} L</div>
          <div>Prev Bal: ₹{billBal.previousBalance.toFixed(2)}</div>
          <div>Sale Amt: ₹{billBal.saleMilkAmount.toFixed(2)}</div>
          <div className="text-[#b91c1c]">Paid/Adv: -₹{billBal.totalPaidAmount.toFixed(2)}</div>
          <div className="text-[#0026b8]">Remaining: ₹{billBal.remainingBill.toFixed(2)}</div>
        </div>
      </div>
    </div>
  );
}
function CustomerPaymentSummaryTab(props: {
  dairyName: string;
  parties: Party[];
  traders: Trader[];
  entries: MilkEntry[];
  payments: PaymentRecord[];
  cashAdvances: CashAdvance[];
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const { dairyName, parties, traders, entries, payments, cashAdvances, onNotify } = props;
  const [selectedCode, setSelectedCode] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2026-12-31');

  const sortedParties = useMemo(
    () =>
      [...parties].sort((a, b) =>
        a.code.localeCompare(b.code, undefined, { numeric: true })
      ),
    [parties]
  );

  const overviewRows = useMemo(() => {
    return sortedParties.map((p) => {
      const ledger = buildPaymentLedger({
        partyCode: p.code, fromDate, toDate, parties, traders, entries, payments, cashAdvances,
      });
      return { party: p, ...ledger };
    });
  }, [sortedParties, fromDate, toDate, parties, traders, entries, payments, cashAdvances]);

  const activeParty = useMemo(
    () =>
      selectedCode === 'ALL'
        ? null
        : sortedParties.find((p) => normalizeCode(p.code) === normalizeCode(selectedCode)) ?? null,
    [selectedCode, sortedParties]
  );

  const activeLedger = useMemo(() => {
    if (!activeParty) return null;
    return buildPaymentLedger({
      partyCode: activeParty.code, fromDate, toDate, parties, traders, entries, payments, cashAdvances,
    });
  }, [activeParty, fromDate, toDate, parties, traders, entries, payments, cashAdvances]);

  const overviewTotals = useMemo(
    () => ({
      opening: overviewRows.reduce((s, r) => s + r.opening, 0),
      litre: overviewRows.reduce((s, r) => s + r.totalLitre, 0),
      bills: overviewRows.reduce((s, r) => s + r.totalBills, 0),
      paid: overviewRows.reduce((s, r) => s + r.totalPaymentsPaid, 0),
      advances: overviewRows.reduce((s, r) => s + r.totalAdvances, 0),
      closing: overviewRows.reduce((s, r) => s + r.closingBalance, 0),
    }),
    [overviewRows]
  );

  const handleExport = () => {
    if (!activeParty || !activeLedger) {
      const csv = rowsToCsv(
        ['Code', 'Customer Name', 'Opening', 'Milk Litre', '10-Day Bills (+)', 'Payments (-)', 'Cash Adv (-)', 'Closing Balance'],
        overviewRows.map((r) => [
          r.party.code, r.party.name, r.opening.toFixed(2), r.totalLitre.toFixed(1),
          r.totalBills.toFixed(2), r.totalPaymentsPaid.toFixed(2), r.totalAdvances.toFixed(2), r.closingBalance.toFixed(2),
        ])
      );
      downloadFile(csv, `customer-payment-summary-all-${getTodayIsoDate()}.csv`, 'text/csv;charset=utf-8;');
      onNotify(`Exported ${overviewRows.length} customers summary to CSV.`, 'success');
      return;
    }
    const csv = rowsToCsv(
      ['Date / Period', 'Type', 'Particulars', 'Debit (Paid/Adv)', 'Credit (10-Day Bill)', 'Running Balance'],
      [
        ['Opening', 'opening', 'Previous Balance', '', '', activeLedger.opening.toFixed(2)],
        ...activeLedger.rows.map((r) => [
          r.dateLabel, r.rowType, r.particulars,
          r.debit > 0 ? r.debit.toFixed(2) : '',
          r.credit > 0 ? r.credit.toFixed(2) : '',
          r.balance.toFixed(2),
        ]),
      ]
    );
    downloadFile(csv, `payment-summary-${activeParty.code}-${getTodayIsoDate()}.csv`, 'text/csv;charset=utf-8;');
    onNotify(`Exported statement for [${activeParty.code}] ${activeParty.name}.`, 'success');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
      <div className="no-print bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2.5 flex flex-wrap items-end gap-2 shrink-0">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Customer</label>
          <select value={selectedCode} onChange={(e) => setSelectedCode(e.target.value)} className="erp-input w-full h-[32px] px-2 text-[13px] font-medium">
            <option value="ALL">All Customers (Summary View — click row for statement)</option>
            {sortedParties.map((p) => (
              <option key={p.id} value={p.code}>
                [{p.code}] {p.name} ({p.city || '-'})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">From Date</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
        </div>
        <div>
          <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">To Date</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          {activeParty && (
            <button type="button" onClick={() => setSelectedCode('ALL')} className="erp-btn-secondary px-3 h-[32px] rounded-[5px] font-semibold text-[13px] cursor-pointer">
              Back to All
            </button>
          )}
          <button type="button" onClick={handleExport} className="erp-btn-secondary px-3 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5 text-[#0f5c4c]" /><span>Export CSV</span>
          </button>
          <button type="button" onClick={() => window.print()} className="erp-btn-primary px-3.5 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" /><span>Print</span>
          </button>
        </div>
      </div>

      {!activeParty || !activeLedger ? (
        <div className="print-area flex-1 min-h-[240px] lg:min-h-0 border border-[#b4d4ca] rounded-[7px] bg-white overflow-hidden flex flex-col">
          <div className="px-3.5 py-2 bg-[#f4faf8] border-b border-[#c2ddd5] flex flex-wrap justify-between text-[12.5px] text-[#0b3d33]">
            <strong>{dairyName} — Customer Payment Summary (10-Day Bills)</strong>
            <span className="text-slate-600">Kisi bhi customer row par click karke date-wise statement dekhein</span>
          </div>
          <div className="dairy-scroll flex-1 overflow-auto">
            <table className="w-full border-collapse text-[13px] min-w-[780px]">
              <thead className="sticky top-0 bg-[#126b58] text-white">
                <tr>
                  <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">Code</th>
                  <th className="py-2 px-3 text-left border-r border-[#2a826f]">Customer</th>
                  <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Prev Bal</th>
                  <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Milk (L)</th>
                  <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">10-Day Bills (+)</th>
                  <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Payments (-)</th>
                  <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Cash Adv (-)</th>
                  <th className="py-2 px-2.5 text-right">Closing Bal</th>
                </tr>
              </thead>
              <tbody>
                {overviewRows.map((r, idx) => (
                  <tr
                    key={r.party.id}
                    onClick={() => setSelectedCode(r.party.code)}
                    className={`h-[30px] border-b border-[#e4f0ec] tabular-num cursor-pointer hover:bg-[#e6f5f0] ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'
                    }`}
                  >
                    <td className="px-2.5 text-center font-mono font-bold text-[#0f5c4c] border-r border-[#ebf4f1]">{r.party.code}</td>
                    <td className="px-3 font-medium border-r border-[#ebf4f1]">{r.party.name}</td>
                    <td className="px-2.5 text-right border-r border-[#ebf4f1]">₹{r.opening.toFixed(2)}</td>
                    <td className="px-2.5 text-right border-r border-[#ebf4f1]">{r.totalLitre.toFixed(1)}</td>
                    <td className="px-2.5 text-right text-[#065f46] font-semibold border-r border-[#ebf4f1]">₹{r.totalBills.toFixed(2)}</td>
                    <td className="px-2.5 text-right text-[#b91c1c] border-r border-[#ebf4f1]">₹{r.totalPaymentsPaid.toFixed(2)}</td>
                    <td className="px-2.5 text-right text-[#b45309] border-r border-[#ebf4f1]">₹{r.totalAdvances.toFixed(2)}</td>
                    <td className={`px-2.5 text-right font-bold ${r.closingBalance < 0 ? 'text-[#b91c1c]' : 'text-[#0026b8]'}`}>
                      ₹{r.closingBalance.toFixed(2)}
                    </td>
                  </tr>
                ))}
                {overviewRows.length === 0 && (
                  <tr><td colSpan={8} className="py-8 text-center text-slate-500">Koi customer record nahi mila.</td></tr>
                )}
              </tbody>
              <tfoot className="sticky bottom-0 bg-[#e2f3ee] text-[#093d32] border-t-2 border-[#0f5c4c] font-bold tabular-num">
                <tr>
                  <td colSpan={2} className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">Total ({overviewRows.length})</td>
                  <td className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">₹{overviewTotals.opening.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">{overviewTotals.litre.toFixed(1)}</td>
                  <td className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">₹{overviewTotals.bills.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">₹{overviewTotals.paid.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right border-r border-[#c8e0d8]">₹{overviewTotals.advances.toFixed(2)}</td>
                  <td className="py-2 px-2.5 text-right">₹{overviewTotals.closing.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        <div className="print-area flex-1 min-h-[240px] lg:min-h-0 border border-[#b4d4ca] rounded-[7px] bg-white overflow-hidden flex flex-col">
          <div className="px-4 py-2 bg-[#f4faf8] border-b border-[#c2ddd5] flex flex-wrap justify-between gap-2 text-[13px]">
            <div>
              <strong className="text-[#0b3d33] text-[14.5px]">[{activeParty.code}] {activeParty.name}</strong>
              <span className="text-slate-600 text-[12px] ml-2">{activeParty.city || '-'} · {activeParty.phone || '-'}</span>
            </div>
            <div className="font-bold text-[#0026b8] tabular-num">Closing Balance: ₹{activeLedger.closingBalance.toFixed(2)}</div>
          </div>

          <div className="dairy-scroll flex-1 overflow-auto">
            <table className="w-full border-collapse text-[13px] min-w-[740px]">
              <thead className="sticky top-0 bg-[#126b58] text-white">
                <tr>
                  <th className="py-2 px-2.5 text-left border-r border-[#2a826f] w-[140px]">Date / 10-Day Cycle</th>
                  <th className="py-2 px-2 text-center border-r border-[#2a826f] w-[100px]">Entry Type</th>
                  <th className="py-2 px-3 text-left border-r border-[#2a826f]">Particulars</th>
                  <th className="py-2 px-2.5 text-right border-r border-[#2a826f] w-[115px]">Debit (-)</th>
                  <th className="py-2 px-2.5 text-right border-r border-[#2a826f] w-[115px]">Credit (+)</th>
                  <th className="py-2 px-2.5 text-right w-[125px]">Running Bal</th>
                </tr>
              </thead>
              <tbody>
                <tr className="h-[30px] border-b border-[#e4f0ec] bg-[#fefce8] font-semibold tabular-num">
                  <td className="px-2.5 border-r border-[#e9e3be]">Opening</td>
                  <td className="px-2 text-center border-r border-[#e9e3be]">Balance</td>
                  <td className="px-3 border-r border-[#e9e3be]">Previous / Opening Balance</td>
                  <td className="px-2.5 text-right border-r border-[#e9e3be]">—</td>
                  <td className="px-2.5 text-right border-r border-[#e9e3be]">—</td>
                  <td className="px-2.5 text-right">₹{activeLedger.opening.toFixed(2)}</td>
                </tr>
                {activeLedger.rows.map((r, idx) => (
                  <tr
                    key={r.id}
                    className={`min-h-[30px] border-b border-[#e4f0ec] tabular-num ${
                      r.rowType === 'bill' ? 'bg-[#ecfdf5]' : idx % 2 === 0 ? 'bg-white' : 'bg-[#f8fcfb]'
                    }`}
                  >
                    <td className="py-1.5 px-2.5 font-medium whitespace-nowrap border-r border-[#ebf4f1]">{r.dateLabel}</td>
                    <td className="py-1.5 px-2 text-center border-r border-[#ebf4f1]">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                          r.rowType === 'bill'
                            ? 'bg-[#d1fae5] text-[#065f46]'
                            : r.rowType === 'payment'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                        }`}
                      >
                        {r.rowType === 'bill' ? '10-Day Bill' : r.rowType === 'payment' ? 'Payment' : 'Advance'}
                      </span>
                    </td>
                    <td className="py-1.5 px-3 border-r border-[#ebf4f1]">{r.particulars}</td>
                    <td className="py-1.5 px-2.5 text-right text-[#b91c1c] font-semibold border-r border-[#ebf4f1]">
                      {r.debit > 0 ? `₹${r.debit.toFixed(2)}` : '—'}
                    </td>
                    <td className="py-1.5 px-2.5 text-right text-[#065f46] font-semibold border-r border-[#ebf4f1]">
                      {r.credit > 0 ? `₹${r.credit.toFixed(2)}` : '—'}
                    </td>
                    <td className={`py-1.5 px-2.5 text-right font-bold ${r.balance < 0 ? 'text-[#b91c1c]' : 'text-[#0026b8]'}`}>
                      ₹{r.balance.toFixed(2)}
                    </td>
                  </tr>
                ))}
                {activeLedger.rows.length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-slate-500">Is date range mein koi bill, payment ya advance entry nahi hai.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-[#fefce8] border-t border-[#e5d98a] px-4 py-2 grid grid-cols-2 sm:grid-cols-5 gap-2 text-[12px] font-semibold tabular-num">
            <div>Prev Bal: ₹{activeLedger.opening.toFixed(2)}</div>
            <div className="text-[#065f46]">Bills (+): ₹{activeLedger.totalBills.toFixed(2)}</div>
            <div className="text-[#b91c1c]">Payments (-): ₹{activeLedger.totalPaymentsPaid.toFixed(2)}</div>
            <div className="text-[#92400e]">Advance (-): ₹{activeLedger.totalAdvances.toFixed(2)}</div>
            <div className="text-[#0026b8]">Closing: ₹{activeLedger.closingBalance.toFixed(2)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
export const ReportsBillingView: React.FC<ReportsBillingViewProps> = ({
  dairyName,
  entries,
  parties,
  traders,
  cashAdvances,
  payments,
  smsLogs,
  kilofatLedgers = [],
  settings,
  activeReportScreen,
  onSavePayment,
  onDeletePayment,
  onRestoreBackup,
  onResetDemoData,
  onOpenCustomerBill,
  onOpenPaymentSlips,
  onOpenKilofatLedger,
  onNotify,
}) => {
  const [tab, setTab] = useState<ReportTab>(() => screenToReportTab(activeReportScreen));
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeReportScreen) {
      setTab(screenToReportTab(activeReportScreen));
    }
  }, [activeReportScreen]);

  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [kindFilter, setKindFilter] = useState<'all' | 'sale' | 'purchase'>('all');
  const [shiftFilter, setShiftFilter] = useState<'All' | Shift>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | MilkType>('All');
  const [partyFilter, setPartyFilter] = useState('');

  const [selectedPartyCode, setSelectedPartyCode] = useState(parties[0]?.code ?? '');
  const [billFrom, setBillFrom] = useState('2026-11-01');
  const [billTo, setBillTo] = useState('2026-12-31');

  const [payDate, setPayDate] = useState(() => getTodayIsoDate());
  const [payDirection, setPayDirection] = useState<'received' | 'paid'>('paid');
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('Cash');
  const [payNote, setPayNote] = useState('');

  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const effectiveKindFilter = tab === 'sale-report' ? 'sale' : kindFilter;

  const reportEntries = useMemo(() => {
    const q = partyFilter.trim().toLowerCase();
    return entries
      .filter((e) => {
        if (fromDate && e.date < fromDate) return false;
        if (toDate && e.date > toDate) return false;
        if (effectiveKindFilter !== 'all' && e.kind !== effectiveKindFilter) return false;
        if (shiftFilter !== 'All' && e.shift !== shiftFilter) return false;
        if (typeFilter !== 'All' && e.milkType !== typeFilter) return false;
        if (q && !e.partyName.toLowerCase().includes(q) && !e.code.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  }, [entries, fromDate, toDate, effectiveKindFilter, shiftFilter, typeFilter, partyFilter]);

  const reportSummary = useMemo(() => computeTunkDetail(reportEntries), [reportEntries]);

  const unifiedParties = useMemo(() => getUnifiedParties(parties, traders), [parties, traders]);

  const selectedParty = useMemo(
    () =>
      unifiedParties.find((p) => normalizeCode(p.code) === normalizeCode(selectedPartyCode)) ??
      unifiedParties[0] ??
      null,
    [unifiedParties, selectedPartyCode]
  );

  const partyBillEntries = useMemo(() => {
    if (!selectedParty) return [];
    const norm = normalizeCode(selectedParty.code);
    return entries
      .filter((e) => normalizeCode(e.code) === norm && (!billFrom || e.date >= billFrom) && (!billTo || e.date <= billTo))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [entries, selectedParty, billFrom, billTo]);

  const partyPayments = useMemo(() => {
    if (!selectedParty) return [];
    const norm = normalizeCode(selectedParty.code);
    return payments
      .filter((p) => normalizeCode(p.partyCode) === norm)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [payments, selectedParty]);

  const ledgerTotals = useMemo(() => {
    if (!selectedParty) {
      return {
        saleAmount: 0, purchaseAmount: 0, totalMilkAmount: 0,
        paymentEntriesTotal: 0, cashAdvancesTotal: 0, totalPaidAmount: 0,
        opening: 0, remainingBill: 0,
      };
    }
    const dyn = computePartyDynamicBalance({
      partyCode: selectedParty.code, parties, traders, entries, payments, cashAdvances,
      billKind: 'all', fromDate: billFrom || undefined, toDate: billTo || undefined, paymentScope: 'all',
    });
    return {
      saleAmount: dyn.saleMilkAmount,
      purchaseAmount: dyn.purchaseMilkAmount,
      totalMilkAmount: dyn.totalMilkAmount,
      paymentEntriesTotal: dyn.paymentEntriesTotal,
      cashAdvancesTotal: dyn.cashAdvancesTotal,
      totalPaidAmount: dyn.totalPaidAmount,
      opening: dyn.previousBalance,
      remainingBill: dyn.remainingBill,
    };
  }, [selectedParty, parties, traders, entries, payments, cashAdvances, billFrom, billTo]);

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParty) return;
    const amt = parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onNotify('Enter a valid payment amount.', 'error');
      return;
    }
    onSavePayment({
      id: `pay-${Date.now()}`,
      date: payDate || getTodayIsoDate(),
      partyCode: selectedParty.code,
      partyName: selectedParty.name,
      partyType: selectedParty.partyType,
      direction: payDirection,
      amount: Number(amt.toFixed(2)),
      mode: payMode,
      note: payNote.trim() || `${payMode} settlement`,
      createdAt: new Date().toISOString(),
    });
    setPayAmount('');
    setPayNote('');
  };

  const handleExportJSON = () => {
    const payload: DairyBackupPayload = {
      version: 4,
      exportedAt: new Date().toISOString(),
      dairyName,
      parties,
      traders,
      entries,
      cashAdvances,
      payments,
      smsLogs,
      kilofatLedgers,
      settings,
    };
    downloadFile(
      JSON.stringify(payload, null, 2),
      `brahmani-milk-dairy-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    onNotify('Full JSON database backup downloaded (including Kilofat Ledgers, SMS settings & logs).', 'success');
  };

  const handleExportCSV = (sourceEntries: MilkEntry[], filenamePrefix: string) => {
    downloadFile(
      entriesToCSV(sourceEntries),
      `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8;'
    );
    onNotify(`Exported ${sourceEntries.length} rows to CSV.`, 'success');
  };

  const handleImportJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as DairyBackupPayload;
      if (!parsed || !Array.isArray(parsed.entries) || !Array.isArray(parsed.parties)) {
        onNotify('Invalid backup file format.', 'error');
        return;
      }
      await onRestoreBackup(parsed);
      onNotify(
        `Restored ${parsed.parties.length} parties, ${parsed.traders?.length ?? 0} traders, ${parsed.entries.length} milk entries, ${parsed.payments?.length ?? 0} payments, ${parsed.kilofatLedgers?.length ?? 0} Kilofat ledgers & ${parsed.smsLogs?.length ?? 0} SMS logs.`,
        'success'
      );
    } catch {
      onNotify('Could not read JSON backup file.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportPaymentsCSV = () => {
    downloadFile(
      paymentsToCSV(payments),
      `brahmani-payments-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8;'
    );
    onNotify(`Exported ${payments.length} payment entries to CSV.`, 'success');
  };

  const handleTabsKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const btns = Array.from(tabsRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    if (btns.length === 0) return;
    const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    const next = e.key === 'ArrowRight' ? (idx + 1) % btns.length : (idx - 1 + btns.length) % btns.length;
    btns[next].focus();
    btns[next].click();
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#a8cfc4] rounded-[8px] shadow-xs overflow-hidden">
      <div className="no-print bg-[#0f5c4c] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[#86efac] shrink-0" />
          <h2 className="font-bold text-[16px] tracking-tight whitespace-nowrap">
            Reports, Ledger & Backup
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenKilofatLedger && (
            <button type="button" onClick={onOpenKilofatLedger} className="px-3 h-[30px] rounded-[5px] bg-[#0284c7] hover:bg-[#0369a1] text-white font-semibold text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Droplets className="w-3.5 h-3.5 shrink-0" /><span>Kilofat Ledger</span>
            </button>
          )}
          <button type="button" onClick={onOpenCustomerBill} className="px-3 h-[30px] rounded-[5px] bg-[#1565c0] hover:bg-[#0d47a1] text-white font-semibold text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
            <ReceiptText className="w-3.5 h-3.5 shrink-0" /><span>Codewise Customer Bill</span>
          </button>
          <button type="button" onClick={onOpenPaymentSlips} className="px-3 h-[30px] rounded-[5px] bg-[#ecfdf5] text-[#094538] border border-[#34d399] font-semibold text-[12.5px] inline-flex items-center gap-1.5 hover:bg-white cursor-pointer whitespace-nowrap">
            <Layers className="w-3.5 h-3.5 shrink-0" /><span>Monthly Bulk Slips</span>
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 p-3 sm:p-3.5 bg-[#f4faf8] flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        <div ref={tabsRef} onKeyDown={handleTabsKeyDown} className="no-print flex items-center gap-1.5 overflow-x-auto dairy-scroll pb-1 shrink-0">
          {REPORT_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 h-[32px] rounded-[5px] border font-semibold text-[12.5px] cursor-pointer whitespace-nowrap transition-colors shrink-0 ${
                tab === item.id
                  ? 'bg-[#0f5c4c] text-white border-[#094538]'
                  : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'customer-list' && (
          <CustomerListTab parties={parties} traders={traders} entries={entries} payments={payments} cashAdvances={cashAdvances} onNotify={onNotify} />
        )}
        {tab === 'tunk-report' && <TunkReportTab entries={entries} onNotify={onNotify} />}
        {tab === 'purchase-summary' && <PartySummaryTab kind="purchase" entries={entries} onNotify={onNotify} />}
        {tab === 'sale-summary' && <PartySummaryTab kind="sale" entries={entries} onNotify={onNotify} />}
        {tab === 'milk-sale-bill' && (
          <MilkSaleBillTab dairyName={dairyName} entries={entries} parties={parties} traders={traders} cashAdvances={cashAdvances} payments={payments} onNotify={onNotify} />
        )}
        {tab === 'customer-payment-summary' && (
          <CustomerPaymentSummaryTab dairyName={dairyName} parties={parties} traders={traders} entries={entries} payments={payments} cashAdvances={cashAdvances} onNotify={onNotify} />
        )}

        {(tab === 'date-report' || tab === 'sale-report') && (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
            <div className="no-print bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2.5 flex flex-wrap items-end gap-2 shrink-0">
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">From Date</label>
                <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">To Date</label>
                <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
              </div>
              {tab === 'date-report' && (
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Register</label>
                  <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as 'all' | 'sale' | 'purchase')} className="erp-input h-[32px] px-2 text-[13px] font-medium">
                    <option value="all">Both Purchase & Sale</option>
                    <option value="purchase">Milk Purchase</option>
                    <option value="sale">Milk Sale</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Shift</label>
                <select value={shiftFilter} onChange={(e) => setShiftFilter(e.target.value as 'All' | Shift)} className="erp-input h-[32px] px-2 text-[13px]">
                  <option value="All">All Shifts</option>
                  <option value="Morning">Morning</option>
                  <option value="Evening">Evening</option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Type</label>
                <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'All' | MilkType)} className="erp-input h-[32px] px-2 text-[13px]">
                  <option value="All">All</option>
                  <option value="B">Buffalow (B)</option>
                  <option value="C">Cow (C)</option>
                  <option value="SP">Special (SP)</option>
                </select>
              </div>
              <div className="flex-1 min-w-[140px]">
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Party Filter</label>
                <input type="text" value={partyFilter} onChange={(e) => setPartyFilter(e.target.value)} placeholder="Code or Name..." className="erp-input w-full h-[32px] px-2.5 text-[13px]" />
              </div>
              <div className="flex items-center gap-1.5 ml-auto">
                <button type="button" onClick={() => handleExportCSV(reportEntries, tab === 'sale-report' ? 'milk-sale-report' : 'dairy-report')} className="erp-btn-secondary px-3 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <Download className="w-3.5 h-3.5 text-[#0f5c4c]" /><span>Export CSV</span>
                </button>
                <button type="button" onClick={() => window.print()} className="erp-btn-primary px-3.5 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <Printer className="w-3.5 h-3.5" /><span>Print</span>
                </button>
              </div>
            </div>
            <div className="print-area flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#fefce8] border border-[#e5d98a] rounded-[6px] px-3 py-2 text-[13px] shrink-0">
                <div>
                  <span className="text-slate-600 text-[11.5px] block">Total Slips</span>
                  <strong className="text-[15px] tabular-num">{reportSummary.totals.cust}</strong>
                </div>
                <div>
                  <span className="text-slate-600 text-[11.5px] block">Total Litre</span>
                  <strong className="text-[15px] text-[#1d4ed8] tabular-num">{reportSummary.totals.litre.toFixed(1)} L</strong>
                </div>
                <div>
                  <span className="text-slate-600 text-[11.5px] block">Avg Fat %</span>
                  <strong className="text-[15px] tabular-num">{reportSummary.totals.avgFat.toFixed(1)}%</strong>
                </div>
                <div>
                  <span className="text-slate-600 text-[11.5px] block">Total K.Fat</span>
                  <strong className="text-[15px] tabular-num">{reportSummary.totals.kFat.toFixed(2)}</strong>
                </div>
                <div>
                  <span className="text-slate-600 text-[11.5px] block">Total Amount</span>
                  <strong className="text-[15px] text-[#b91c1c] tabular-num">₹ {reportSummary.totals.amount.toFixed(2)}</strong>
                </div>
              </div>

              <div className="flex-1 min-h-[240px] lg:min-h-0 border border-[#b4d4ca] rounded-[7px] bg-white overflow-hidden flex flex-col">
                <div className="dairy-scroll flex-1 overflow-auto">
                  <table className="w-full border-collapse text-[13px] min-w-[820px]">
                    <thead className="sticky top-0 bg-[#126b58] text-white">
                      <tr>
                        <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">Date</th>
                        <th className="py-2 px-2 text-center border-r border-[#2a826f]">Shift</th>
                        <th className="py-2 px-2 text-center border-r border-[#2a826f]">Mode</th>
                        <th className="py-2 px-2 text-center border-r border-[#2a826f]">Code</th>
                        <th className="py-2 px-3 text-left border-r border-[#2a826f]">Customer / Farmer</th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Litre</th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Fat</th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">K.Fat</th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Rate</th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">Amount</th>
                        <th className="py-2 px-2 text-center">Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportEntries.map((entry, idx) => (
                        <tr key={entry.id} className={`h-[30px] border-b border-[#e4f0ec] ${idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'}`}>
                          <td className="px-2.5 text-center tabular-num border-r border-[#ebf4f1]">{formatDisplayDate(entry.date)}</td>
                          <td className="px-2 text-center border-r border-[#ebf4f1]">{entry.shift}</td>
                          <td className="px-2 text-center font-semibold border-r border-[#ebf4f1]">{entry.kind === 'sale' ? 'Sale' : 'Purchase'}</td>
                          <td className="px-2 text-center tabular-num font-semibold text-[#0f5c4c] border-r border-[#ebf4f1]">{entry.code}</td>
                          <td className="px-3 text-left font-medium border-r border-[#ebf4f1]">{entry.partyName}</td>
                          <td className="px-2.5 text-right tabular-num border-r border-[#ebf4f1]">{entry.litre.toFixed(1)}</td>
                          <td className="px-2.5 text-right tabular-num border-r border-[#ebf4f1]">{entry.fat.toFixed(1)}</td>
                          <td className="px-2.5 text-right tabular-num border-r border-[#ebf4f1]">{entry.kFat.toFixed(2)}</td>
                          <td className="px-2.5 text-right tabular-num border-r border-[#ebf4f1]">{entry.rate.toFixed(2)}</td>
                          <td className="px-2.5 text-right tabular-num font-semibold border-r border-[#ebf4f1]">{entry.amount.toFixed(2)}</td>
                          <td className="px-2 text-center font-bold">{entry.milkType}</td>
                        </tr>
                      ))}
                      {reportEntries.length === 0 && (
                        <tr><td colSpan={11} className="py-8 text-center text-slate-500">Is filter mein koi entry nahi mili.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'customer-ledger' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-3 lg:overflow-hidden">
            <section className="print-area flex flex-col bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden min-h-[280px] lg:min-h-0">
              <div className="no-print bg-[#edf7f4] border-b border-[#c2ddd5] p-2.5 flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">Party</label>
                  <select value={selectedParty?.code ?? ''} onChange={(e) => setSelectedPartyCode(e.target.value)} className="erp-input w-full h-[32px] px-2 text-[13px] font-medium">
                    {unifiedParties.map((p) => (
                      <option key={`${p.partyType}-${p.id}`} value={p.code}>
                        {p.code} — {p.name} ({p.partyType === 'Trader' ? 'Trader' : p.city})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">From</label>
                  <input type="date" value={billFrom} onChange={(e) => setBillFrom(e.target.value)} className="erp-input h-[32px] px-2 text-[12.5px]" />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">To</label>
                  <input type="date" value={billTo} onChange={(e) => setBillTo(e.target.value)} className="erp-input h-[32px] px-2 text-[12.5px]" />
                </div>
              </div>

              <div className="px-3.5 py-2 border-b border-[#e4f0ec] bg-[#f8fcfa] flex flex-wrap justify-between items-center gap-2 text-[13px]">
                <div>
                  <strong className="text-[#0b3d33] text-[14.5px]">[{selectedParty?.code}] {selectedParty?.name}</strong>
                  <div className="text-slate-500 text-[12px]">
                    {selectedParty?.partyType} · {selectedParty?.city} · Mobile: {selectedParty?.phone || '-'}
                  </div>
                </div>
                <div className="text-right tabular-num">
                  <div className="text-[11px] text-slate-500">Remaining Bill Balance</div>
                  <div className="font-bold text-[15.5px] text-[#1d4ed8]">₹ {ledgerTotals.remainingBill.toFixed(2)}</div>
                </div>
              </div>

              <div className="dairy-scroll flex-1 overflow-auto">
                <table className="w-full border-collapse text-[13px] min-w-[460px]">
                  <thead className="sticky top-0 bg-[#126b58] text-white">
                    <tr>
                      <th className="py-1.5 px-2.5 text-center">Date</th>
                      <th className="py-1.5 px-2 text-center">Mode</th>
                      <th className="py-1.5 px-2 text-center">Type</th>
                      <th className="py-1.5 px-2.5 text-right">Litre</th>
                      <th className="py-1.5 px-2.5 text-right">Rate</th>
                      <th className="py-1.5 px-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {partyBillEntries.map((entry, idx) => (
                      <tr key={entry.id} className={`h-[29px] border-b border-[#e4f0ec] tabular-num ${idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'}`}>
                        <td className="px-2.5 text-center">{formatDisplayDate(entry.date)}</td>
                        <td className="px-2 text-center">{entry.kind === 'sale' ? 'Sale' : 'Purchase'}</td>
                        <td className="px-2 text-center font-bold">{entry.milkType}</td>
                        <td className="px-2.5 text-right">{entry.litre.toFixed(1)}</td>
                        <td className="px-2.5 text-right">{entry.rate.toFixed(2)}</td>
                        <td className="px-2.5 text-right font-semibold">{entry.amount.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-[#fefce8] border-t border-[#e5d98a] px-3.5 py-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px] font-semibold tabular-num">
                <div>Prev Bal: ₹{ledgerTotals.opening.toFixed(2)}</div>
                <div>Milk Total: ₹{ledgerTotals.totalMilkAmount.toFixed(2)}</div>
                <div className="text-[#b91c1c]">Paid/Adv: -₹{ledgerTotals.totalPaidAmount.toFixed(2)}</div>
                <div className="text-[#0026b8]">Remaining: ₹{ledgerTotals.remainingBill.toFixed(2)}</div>
              </div>
            </section>

            <div className="no-print flex flex-col gap-3 min-h-0 lg:overflow-hidden">
              <form onSubmit={handleRecordPayment} className="bg-white border border-[#c2ddd5] rounded-[7px] p-3.5 space-y-2.5 shrink-0">
                <div className="font-bold text-[14px] text-[#0b3d33]">Record Settlement Payment</div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="erp-input h-[32px] px-2 text-[13px]" />
                  <select value={payDirection} onChange={(e) => setPayDirection(e.target.value as 'received' | 'paid')} className="erp-input h-[32px] px-2 text-[13px]">
                    <option value="paid">Paid to Farmer</option>
                    <option value="received">Received from Customer / Trader</option>
                  </select>
                  <input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount (₹)" className="erp-input h-[32px] px-2.5 text-[13.5px] text-right tabular-num" />
                  <select value={payMode} onChange={(e) => setPayMode(e.target.value as PaymentMode)} className="erp-input h-[32px] px-2 text-[13px]">
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Feed/Advance Deduction">Feed/Advance Deduction</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input type="text" value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Receipt / remark" className="erp-input flex-1 min-w-0 h-[32px] px-2.5 text-[13px]" />
                  <button type="submit" className="erp-btn-primary px-4 h-[32px] rounded-[5px] font-semibold text-[13px] cursor-pointer whitespace-nowrap">Save</button>
                </div>
              </form>

              <div className="flex-1 min-h-[180px] lg:min-h-0 flex flex-col bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
                <div className="bg-[#126b58] px-3.5 py-1.5 text-white font-bold text-[13.5px]">Settlement History ({partyPayments.length})</div>
                <div className="dairy-scroll flex-1 overflow-auto divide-y divide-[#e4f0ec]">
                  {partyPayments.map((pay) => (
                    <div key={pay.id} className="px-3.5 py-2 flex items-center justify-between text-[13px]">
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-slate-900">{formatDisplayDate(pay.date)} · {pay.mode} ({pay.direction})</div>
                        <div className="text-[12px] text-slate-500 truncate">{pay.note}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <strong className="tabular-num text-[#0f5c4c]">₹{pay.amount.toFixed(2)}</strong>
                        <button type="button" onClick={() => onDeletePayment(pay.id)} aria-label="Delete payment" className="text-slate-400 hover:text-[#b91c1c] cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {partyPayments.length === 0 && (
                    <div className="p-6 text-center text-slate-500 text-[13px]">No settlement payments recorded in this period.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'backup-restore' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 max-w-4xl">
            <section className="bg-white border border-[#c2ddd5] rounded-[7px] p-4 flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-bold text-[15px] text-[#0b3d33] flex items-center gap-2">
                  <FileJson className="w-5 h-5 text-[#0f5c4c]" /><span>Full Offline Database Export</span>
                </h3>
                <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
                  Export all {parties.length} customers/farmers, {traders.length} traders, {entries.length} milk entries, {payments.length} payment entries, {cashAdvances.length} cash advances, {kilofatLedgers.length} Kilofat ledgers, {smsLogs.length} SMS logs, plus Rates &amp; SMS Gateway settings to JSON or CSV.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleExportJSON} className="erp-btn-primary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
                  <Download className="w-4 h-4 shrink-0" /><span>Download JSON Backup</span>
                </button>
                <button type="button" onClick={() => handleExportCSV(entries, 'brahmani-all-milk-entries')} className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <FileSpreadsheet className="w-4 h-4 shrink-0 text-[#0f5c4c]" /><span>Milk Entries CSV</span>
                </button>
                <button type="button" onClick={handleExportPaymentsCSV} className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                  <FileSpreadsheet className="w-4 h-4 shrink-0 text-[#0f5c4c]" /><span>Payments CSV</span>
                </button>
              </div>
            </section>

            <section className="bg-white border border-[#c2ddd5] rounded-[7px] p-4 flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-bold text-[15px] text-[#0b3d33] flex items-center gap-2">
                  <Upload className="w-5 h-5 text-[#0f5c4c]" /><span>Restore Backup or Reset Demo Data</span>
                </h3>
                <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
                  Import a saved JSON backup file directly into your local IndexedDB database, or restore the November/December 2026 demo records.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input ref={fileInputRef} type="file" accept=".json,application/json" onChange={handleImportJSON} className="hidden" />
                <button type="button" onClick={() => fileInputRef.current?.click()} className="erp-btn-primary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
                  <Upload className="w-4 h-4 shrink-0" /><span>Restore JSON Backup</span>
                </button>
                {!confirmReset ? (
                  <button type="button" onClick={() => setConfirmReset(true)} className="px-4 h-[36px] rounded-[6px] bg-white border border-[#fca5a5] font-semibold text-[13.5px] text-[#b91c1c] inline-flex items-center gap-1.5 hover:bg-[#fef2f2] cursor-pointer whitespace-nowrap">
                    <RotateCcw className="w-4 h-4 shrink-0" /><span>Reset Demo Data</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={async () => { await onResetDemoData(); setConfirmReset(false); }} className="erp-btn-danger px-3.5 h-[36px] rounded-[6px] font-semibold text-[13px] cursor-pointer whitespace-nowrap">
                      Confirm Reset
                    </button>
                    <button type="button" onClick={() => setConfirmReset(false)} className="erp-btn-secondary px-3 h-[36px] rounded-[6px] text-[13px] font-semibold cursor-pointer whitespace-nowrap">
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
