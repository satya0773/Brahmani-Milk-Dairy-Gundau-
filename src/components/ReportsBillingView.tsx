import React, { useMemo, useRef, useState } from 'react';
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
  Trash2,
  Upload,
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
  kilofatLedgers: KilofatLedgerPeriod[];
  settings: DairySettings;
  onSavePayment: (payment: PaymentRecord) => void;
  onDeletePayment: (id: string) => void;
  onRestoreBackup: (payload: DairyBackupPayload) => Promise<void>;
  onResetDemoData: () => Promise<void>;
  onOpenCustomerBill: () => void;
  onOpenPaymentSlips: () => void;
  onOpenKilofatLedger: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type ReportTab = 'date-report' | 'customer-ledger' | 'backup-restore';

export const ReportsBillingView: React.FC<ReportsBillingViewProps> = ({
  dairyName,
  entries,
  parties,
  traders,
  cashAdvances,
  payments,
  smsLogs,
  kilofatLedgers,
  settings,
  onSavePayment,
  onDeletePayment,
  onRestoreBackup,
  onResetDemoData,
  onOpenCustomerBill,
  onOpenPaymentSlips,
  onOpenKilofatLedger,
  onNotify,
}) => {
  const [tab, setTab] = useState<ReportTab>('date-report');

  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [kindFilter, setKindFilter] = useState<'all' | 'sale' | 'purchase'>('all');
  const [shiftFilter, setShiftFilter] = useState<'All' | Shift>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | MilkType>('All');
  const [partyFilter, setPartyFilter] = useState('');

  const [selectedPartyCode, setSelectedPartyCode] = useState(
    parties[0]?.code ?? ''
  );
  const [billFrom, setBillFrom] = useState('2026-11-01');
  const [billTo, setBillTo] = useState('2026-12-31');

  const [payDate, setPayDate] = useState(() => getTodayIsoDate());
  const [payDirection, setPayDirection] = useState<'received' | 'paid'>('paid');
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('Cash');
  const [payNote, setPayNote] = useState('');

  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reportEntries = useMemo(() => {
    const q = partyFilter.trim().toLowerCase();
    return entries
      .filter((e) => {
        if (fromDate && e.date < fromDate) return false;
        if (toDate && e.date > toDate) return false;
        if (kindFilter !== 'all' && e.kind !== kindFilter) return false;
        if (shiftFilter !== 'All' && e.shift !== shiftFilter) return false;
        if (typeFilter !== 'All' && e.milkType !== typeFilter) return false;
        if (
          q &&
          !e.partyName.toLowerCase().includes(q) &&
          !e.code.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)
      );
  }, [entries, fromDate, toDate, kindFilter, shiftFilter, typeFilter, partyFilter]);

  const reportSummary = useMemo(
    () => computeTunkDetail(reportEntries),
    [reportEntries]
  );

  const unifiedParties = useMemo(
    () => getUnifiedParties(parties, traders),
    [parties, traders]
  );

  const selectedParty = useMemo(
    () =>
      unifiedParties.find(
        (p) => normalizeCode(p.code) === normalizeCode(selectedPartyCode)
      ) ??
      unifiedParties[0] ??
      null,
    [unifiedParties, selectedPartyCode]
  );

  const partyBillEntries = useMemo(() => {
    if (!selectedParty) return [];
    const norm = normalizeCode(selectedParty.code);
    return entries
      .filter(
        (e) =>
          normalizeCode(e.code) === norm &&
          (!billFrom || e.date >= billFrom) &&
          (!billTo || e.date <= billTo)
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [entries, selectedParty, billFrom, billTo]);

  const partyPayments = useMemo(() => {
    if (!selectedParty) return [];
    const norm = normalizeCode(selectedParty.code);
    return payments
      .filter((p) => normalizeCode(p.partyCode) === norm)
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      );
  }, [payments, selectedParty]);

  const ledgerTotals = useMemo(() => {
    if (!selectedParty) {
      return {
        saleAmount: 0,
        purchaseAmount: 0,
        totalMilkAmount: 0,
        paymentEntriesTotal: 0,
        cashAdvancesTotal: 0,
        totalPaidAmount: 0,
        opening: 0,
        remainingBill: 0,
      };
    }
    const dyn = computePartyDynamicBalance({
      partyCode: selectedParty.code,
      parties,
      traders,
      entries,
      payments,
      cashAdvances,
      billKind: 'all',
      fromDate: billFrom || undefined,
      toDate: billTo || undefined,
      paymentScope: 'all',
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

    const record: PaymentRecord = {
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
    };
    onSavePayment(record);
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
    onNotify(
      'Full JSON database backup downloaded (including Kilofat Ledgers, SMS settings & logs).',
      'success'
    );
  };

  const handleExportCSV = (sourceEntries: MilkEntry[], filenamePrefix: string) => {
    const csv = entriesToCSV(sourceEntries);
    downloadFile(
      csv,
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
    const csv = paymentsToCSV(payments);
    downloadFile(
      csv,
      `brahmani-payments-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8;'
    );
    onNotify(`Exported ${payments.length} payment entries to CSV.`, 'success');
  };
  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#a8cfc4] rounded-[8px] shadow-xs overflow-hidden">
      {/* Header */}
      <div className="no-print bg-[#0f5c4c] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[#86efac] shrink-0" />
          <h2 className="font-bold text-[16px] tracking-tight whitespace-nowrap">
            Reports, Ledger & Backup
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenKilofatLedger}
            className="px-3 h-[30px] rounded-[5px] bg-[#0284c7] hover:bg-[#0369a1] text-white font-semibold text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Droplets className="w-3.5 h-3.5 shrink-0" />
            <span>Kilofat Ledger</span>
          </button>
          <button
            type="button"
            onClick={onOpenCustomerBill}
            className="px-3 h-[30px] rounded-[5px] bg-[#1565c0] hover:bg-[#0d47a1] text-white font-semibold text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ReceiptText className="w-3.5 h-3.5 shrink-0" />
            <span>Codewise Customer Bill</span>
          </button>
          <button
            type="button"
            onClick={onOpenPaymentSlips}
            className="px-3 h-[30px] rounded-[5px] bg-[#ecfdf5] text-[#094538] border border-[#34d399] font-semibold text-[12.5px] inline-flex items-center gap-1.5 hover:bg-white cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Monthly Bulk Slips</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 p-3 sm:p-3.5 bg-[#f4faf8] flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        {/* Sub-Tabs */}
        <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
          {(
            [
              { id: 'date-report', label: 'Daily / Date-wise Report' },
              { id: 'customer-ledger', label: 'Party Ledger & Settlements' },
              { id: 'backup-restore', label: 'JSON / CSV Backup & Restore' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 h-[32px] rounded-[5px] border font-semibold text-[13px] cursor-pointer whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-[#0f5c4c] text-white border-[#094538]'
                  : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* TAB 1: DATE-WISE REPORT */}
        {tab === 'date-report' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
            <div className="no-print bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2.5 flex flex-wrap items-end gap-2 shrink-0">
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                  From Date
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="erp-input h-[32px] px-2 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                  To Date
                </label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="erp-input h-[32px] px-2 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                  Register
                </label>
                <select
                  value={kindFilter}
                  onChange={(e) =>
                    setKindFilter(e.target.value as 'all' | 'sale' | 'purchase')
                  }
                  className="erp-input h-[32px] px-2 text-[13px] font-medium"
                >
                  <option value="all">Both Purchase & Sale</option>
                  <option value="purchase">Milk Purchase</option>
                  <option value="sale">Milk Sale</option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                  Shift
                </label>
                <select
                  value={shiftFilter}
                  onChange={(e) =>
                    setShiftFilter(e.target.value as 'All' | Shift)
                  }
                  className="erp-input h-[32px] px-2 text-[13px]"
                >
                  <option value="All">All Shifts</option>
                  <option value="Morning">Morning</option>
                  <option value="Evening">Evening</option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                  Type
                </label>
                <select
                  value={typeFilter}
                  onChange={(e) =>
                    setTypeFilter(e.target.value as 'All' | MilkType)
                  }
                  className="erp-input h-[32px] px-2 text-[13px]"
                >
                  <option value="All">All</option>
                  <option value="B">Buffalow (B)</option>
                  <option value="C">Cow (C)</option>
                  <option value="SP">Special (SP)</option>
                </select>
              </div>
              <div className="flex-1 min-w-[140px]">
                <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                  Party Filter
                </label>
                <input
                  type="text"
                  value={partyFilter}
                  onChange={(e) => setPartyFilter(e.target.value)}
                  placeholder="Code or Name..."
                  className="erp-input w-full h-[32px] px-2.5 text-[13px]"
                />
              </div>

              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => handleExportCSV(reportEntries, 'dairy-report')}
                  className="erp-btn-secondary px-3 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#0f5c4c]" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="erp-btn-primary px-3.5 h-[32px] rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>
            </div>

            <div className="print-area flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#fefce8] border border-[#e5d98a] rounded-[6px] px-3 py-2 text-[13px] shrink-0">
                <div>
                  <span className="text-slate-600 text-[11.5px] block">
                    Total Slips
                  </span>
                  <strong className="text-[15px] tabular-num">
                    {reportSummary.totals.cust}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600 text-[11.5px] block">
                    Total Litre
                  </span>
                  <strong className="text-[15px] text-[#1d4ed8] tabular-num">
                    {reportSummary.totals.litre.toFixed(1)} L
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600 text-[11.5px] block">
                    Avg Fat %
                  </span>
                  <strong className="text-[15px] tabular-num">
                    {reportSummary.totals.avgFat.toFixed(1)}%
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600 text-[11.5px] block">
                    Total K.Fat
                  </span>
                  <strong className="text-[15px] tabular-num">
                    {reportSummary.totals.kFat.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600 text-[11.5px] block">
                    Total Amount
                  </span>
                  <strong className="text-[15px] text-[#b91c1c] tabular-num">
                    ₹ {reportSummary.totals.amount.toFixed(2)}
                  </strong>
                </div>
              </div>

              <div className="flex-1 min-h-[240px] lg:min-h-0 border border-[#b4d4ca] rounded-[7px] bg-white overflow-hidden flex flex-col">
                <div className="dairy-scroll flex-1 overflow-auto">
                  <table className="w-full border-collapse text-[13px] min-w-[820px]">
                    <thead className="sticky top-0 bg-[#126b58] text-white">
                      <tr>
                        <th className="py-2 px-2.5 text-center border-r border-[#2a826f]">
                          Date
                        </th>
                        <th className="py-2 px-2 text-center border-r border-[#2a826f]">
                          Shift
                        </th>
                        <th className="py-2 px-2 text-center border-r border-[#2a826f]">
                          Mode
                        </th>
                        <th className="py-2 px-2 text-center border-r border-[#2a826f]">
                          Code
                        </th>
                        <th className="py-2 px-3 text-left border-r border-[#2a826f]">
                          Customer / Farmer
                        </th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">
                          Litre
                        </th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">
                          Fat
                        </th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">
                          K.Fat
                        </th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">
                          Rate
                        </th>
                        <th className="py-2 px-2.5 text-right border-r border-[#2a826f]">
                          Amount
                        </th>
                        <th className="py-2 px-2 text-center">Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportEntries.map((entry, idx) => (
                        <tr
                          key={entry.id}
                          className={`h-[30px] border-b border-[#e4f0ec] ${
                            idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'
                          }`}
                        >
                          <td className="px-2.5 text-center tabular-num border-r border-[#ebf4f1]">
                            {formatDisplayDate(entry.date)}
                          </td>
                          <td className="px-2 text-center border-r border-[#ebf4f1]">
                            {entry.shift}
                          </td>
                          <td className="px-2 text-center font-semibold border-r border-[#ebf4f1]">
                            {entry.kind === 'sale' ? 'Sale' : 'Purchase'}
                          </td>
                          <td className="px-2 text-center tabular-num font-semibold text-[#0f5c4c] border-r border-[#ebf4f1]">
                            {entry.code}
                          </td>
                          <td className="px-3 text-left font-medium border-r border-[#ebf4f1]">
                            {entry.partyName}
                          </td>
                          <td className="px-2.5 text-right tabular-num border-r border-[#ebf4f1]">
                            {entry.litre.toFixed(1)}
                          </td>
                          <td className="px-2.5 text-right tabular-num border-r border-[#ebf4f1]">
                            {entry.fat.toFixed(1)}
                          </td>
                          <td className="px-2.5 text-right tabular-num border-r border-[#ebf4f1]">
                            {entry.kFat.toFixed(2)}
                          </td>
                          <td className="px-2.5 text-right tabular-num border-r border-[#ebf4f1]">
                            {entry.rate.toFixed(2)}
                          </td>
                          <td className="px-2.5 text-right tabular-num font-semibold border-r border-[#ebf4f1]">
                            {entry.amount.toFixed(2)}
                          </td>
                          <td className="px-2 text-center font-bold">
                            {entry.milkType}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* TAB 2: PARTY LEDGER & SETTLEMENTS */}
        {tab === 'customer-ledger' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-3 lg:overflow-hidden">
            <section className="print-area flex flex-col bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden min-h-[280px] lg:min-h-0">
              <div className="no-print bg-[#edf7f4] border-b border-[#c2ddd5] p-2.5 flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                    Party
                  </label>
                  <select
                    value={selectedParty?.code ?? ''}
                    onChange={(e) => setSelectedPartyCode(e.target.value)}
                    className="erp-input w-full h-[32px] px-2 text-[13px] font-medium"
                  >
                    {unifiedParties.map((p) => (
                      <option key={`${p.partyType}-${p.id}`} value={p.code}>
                        {p.code} — {p.name} ({p.partyType === 'Trader' ? 'Trader' : p.city})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                    From
                  </label>
                  <input
                    type="date"
                    value={billFrom}
                    onChange={(e) => setBillFrom(e.target.value)}
                    className="erp-input h-[32px] px-2 text-[12.5px]"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#0b3d33] mb-0.5">
                    To
                  </label>
                  <input
                    type="date"
                    value={billTo}
                    onChange={(e) => setBillTo(e.target.value)}
                    className="erp-input h-[32px] px-2 text-[12.5px]"
                  />
                </div>
              </div>

              <div className="px-3.5 py-2 border-b border-[#e4f0ec] bg-[#f8fcfa] flex flex-wrap justify-between items-center gap-2 text-[13px]">
                <div>
                  <strong className="text-[#0b3d33] text-[14.5px]">
                    [{selectedParty?.code}] {selectedParty?.name}
                  </strong>
                  <div className="text-slate-500 text-[12px]">
                    {selectedParty?.partyType} · {selectedParty?.city} · Mobile:{' '}
                    {selectedParty?.phone || '-'}
                  </div>
                </div>
                <div className="text-right tabular-num">
                  <div className="text-[11px] text-slate-500">
                    Remaining Bill Balance
                  </div>
                  <div className="font-bold text-[15.5px] text-[#1d4ed8]">
                    ₹ {ledgerTotals.remainingBill.toFixed(2)}
                  </div>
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
                      <tr
                        key={entry.id}
                        className={`h-[29px] border-b border-[#e4f0ec] tabular-num ${
                          idx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'
                        }`}
                      >
                        <td className="px-2.5 text-center">
                          {formatDisplayDate(entry.date)}
                        </td>
                        <td className="px-2 text-center">
                          {entry.kind === 'sale' ? 'Sale' : 'Purchase'}
                        </td>
                        <td className="px-2 text-center font-bold">
                          {entry.milkType}
                        </td>
                        <td className="px-2.5 text-right">
                          {entry.litre.toFixed(1)}
                        </td>
                        <td className="px-2.5 text-right">
                          {entry.rate.toFixed(2)}
                        </td>
                        <td className="px-2.5 text-right font-semibold">
                          {entry.amount.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-[#fefce8] border-t border-[#e5d98a] px-3.5 py-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px] font-semibold tabular-num">
                <div>Prev Bal: ₹{ledgerTotals.opening.toFixed(2)}</div>
                <div>Milk Total: ₹{ledgerTotals.totalMilkAmount.toFixed(2)}</div>
                <div className="text-[#b91c1c]">
                  Paid/Adv: -₹{ledgerTotals.totalPaidAmount.toFixed(2)}
                </div>
                <div className="text-[#0026b8]">
                  Remaining: ₹{ledgerTotals.remainingBill.toFixed(2)}
                </div>
              </div>
            </section>

            {/* Settlement Form & History */}
            <div className="no-print flex flex-col gap-3 min-h-0 lg:overflow-hidden">
              <form
                onSubmit={handleRecordPayment}
                className="bg-white border border-[#c2ddd5] rounded-[7px] p-3.5 space-y-2.5 shrink-0"
              >
                <div className="font-bold text-[14px] text-[#0b3d33]">
                  Record Settlement Payment
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="erp-input h-[32px] px-2 text-[13px]"
                  />
                  <select
                    value={payDirection}
                    onChange={(e) =>
                      setPayDirection(e.target.value as 'received' | 'paid')
                    }
                    className="erp-input h-[32px] px-2 text-[13px]"
                  >
                    <option value="paid">Paid to Farmer</option>
                    <option value="received">Received from Customer / Trader</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Amount (₹)"
                    className="erp-input h-[32px] px-2.5 text-[13.5px] text-right tabular-num"
                  />
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                    className="erp-input h-[32px] px-2 text-[13px]"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Feed/Advance Deduction">
                      Feed/Advance Deduction
                    </option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="Receipt / remark"
                    className="erp-input flex-1 min-w-0 h-[32px] px-2.5 text-[13px]"
                  />
                  <button
                    type="submit"
                    className="erp-btn-primary px-4 h-[32px] rounded-[5px] font-semibold text-[13px] cursor-pointer whitespace-nowrap"
                  >
                    Save
                  </button>
                </div>
              </form>

              <div className="flex-1 min-h-[180px] lg:min-h-0 flex flex-col bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
                <div className="bg-[#126b58] px-3.5 py-1.5 text-white font-bold text-[13.5px]">
                  Settlement History ({partyPayments.length})
                </div>
                <div className="dairy-scroll flex-1 overflow-auto divide-y divide-[#e4f0ec]">
                  {partyPayments.map((pay) => (
                    <div
                      key={pay.id}
                      className="px-3.5 py-2 flex items-center justify-between text-[13px]"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-slate-900">
                          {formatDisplayDate(pay.date)} · {pay.mode} ({pay.direction})
                        </div>
                        <div className="text-[12px] text-slate-500 truncate">
                          {pay.note}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <strong className="tabular-num text-[#0f5c4c]">
                          ₹{pay.amount.toFixed(2)}
                        </strong>
                        <button
                          type="button"
                          onClick={() => onDeletePayment(pay.id)}
                          aria-label="Delete payment"
                          className="text-slate-400 hover:text-[#b91c1c] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {partyPayments.length === 0 && (
                    <div className="p-6 text-center text-slate-500 text-[13px]">
                      No settlement payments recorded in this period.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: JSON / CSV BACKUP & RESTORE */}
        {tab === 'backup-restore' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 max-w-4xl">
            <section className="bg-white border border-[#c2ddd5] rounded-[7px] p-4 flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-bold text-[15px] text-[#0b3d33] flex items-center gap-2">
                  <FileJson className="w-5 h-5 text-[#0f5c4c]" />
                  <span>Full Offline Database Export</span>
                </h3>
                <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
                  Export all {parties.length} customers/farmers,{' '}
                  {traders.length} traders, {entries.length} milk entries,{' '}
                  {payments.length} payment entries, {cashAdvances.length} cash
                  advances, {kilofatLedgers.length} Kilofat ledgers,{' '}
                  {smsLogs.length} SMS logs, plus Common/Custom Rates, SMS
                  Gateway settings &amp; templates to a JSON backup or CSV.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportJSON}
                  className="erp-btn-primary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Download JSON Backup</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleExportCSV(entries, 'brahmani-all-milk-entries')
                  }
                  className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0 text-[#0f5c4c]" />
                  <span>Milk Entries CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPaymentsCSV}
                  className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0 text-[#0f5c4c]" />
                  <span>Payments CSV</span>
                </button>
              </div>
            </section>

            <section className="bg-white border border-[#c2ddd5] rounded-[7px] p-4 flex flex-col justify-between gap-3">
              <div>
                <h3 className="font-bold text-[15px] text-[#0b3d33] flex items-center gap-2">
                  <Upload className="w-5 h-5 text-[#0f5c4c]" />
                  <span>Restore Backup or Reset Demo Data</span>
                </h3>
                <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
                  Import a saved JSON backup file directly into your local
                  IndexedDB database, or restore the November/December 2026 demo
                  records.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJSON}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="erp-btn-primary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Restore JSON Backup</span>
                </button>

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="px-4 h-[36px] rounded-[6px] bg-white border border-[#fca5a5] font-semibold text-[13.5px] text-[#b91c1c] inline-flex items-center gap-1.5 hover:bg-[#fef2f2] cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span>Reset Demo Data</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await onResetDemoData();
                        setConfirmReset(false);
                      }}
                      className="erp-btn-danger px-3.5 h-[36px] rounded-[6px] font-semibold text-[13px] cursor-pointer whitespace-nowrap"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="erp-btn-secondary px-3 h-[36px] rounded-[6px] text-[13px] font-semibold cursor-pointer whitespace-nowrap"
                    >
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
