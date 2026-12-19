import React, { useEffect, useMemo, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  Layers,
  MessageSquare,
  Printer,
  RefreshCw,
  TableProperties,
} from 'lucide-react';
import { DAIRY_AREAS } from '../db/seedData';
import type {
  CashAdvance,
  MilkEntry,
  Party,
  PaymentRecord,
  Trader,
  TransactionKind,
} from '../types/dairy';
import { formatDisplayDate } from '../utils/dairyMath';
import {
  computePartyDynamicBalance,
  findUnifiedPartyByCode,
} from '../utils/ledgerMath';
import type { BillSmsPayload } from './CustomerBillReportView';

interface PaymentSlipViewProps {
  dairyName: string;
  entries: MilkEntry[];
  parties: Party[];
  traders: Trader[];
  cashAdvances: CashAdvance[];
  payments: PaymentRecord[];
  onSendBillSms?: (payload: BillSmsPayload) => Promise<void>;
  onExit: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

interface CustomerSlipSummary {
  partyCode: string;
  partyName: string;
  partyType: string;
  mobile: string;
  area: string;
  buffLitre: number;
  buffKFat: number;
  buffAmount: number;
  cowLitre: number;
  cowKFat: number;
  cowAmount: number;
  spLitre: number;
  spAmount: number;
  totalLitre: number;
  totalKFat: number;
  totalMilkAmount: number;
  paymentEntriesTotal: number;
  cashAdvancesTotal: number;
  totalPaidAmount: number;
  previousBalance: number;
  netPayable: number;
  entryCount: number;
}

const MONTH_PRESETS = [
  { label: 'November 2026', from: '2026-11-01', to: '2026-11-30' },
  { label: 'December 2026', from: '2026-12-01', to: '2026-12-31' },
  { label: 'Nov 21–30, 2026', from: '2026-11-21', to: '2026-11-30' },
  { label: 'Dec 01–10, 2026', from: '2026-12-01', to: '2026-12-10' },
  { label: 'Custom Range', from: '', to: '' },
];

export const PaymentSlipView: React.FC<PaymentSlipViewProps> = ({
  dairyName,
  entries,
  parties,
  traders,
  cashAdvances,
  payments,
  onSendBillSms,
  onExit,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'bulk-slips' | 'summary-sheet'>(
    'bulk-slips'
  );
  const [selectedPreset, setSelectedPreset] = useState('November 2026');
  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2026-11-30');
  const [billType, setBillType] = useState<TransactionKind>('purchase');
  const [paymentScope, setPaymentScope] = useState<'all' | 'period'>('all');
  const [areaFilter, setAreaFilter] = useState('All');
  const [slipsPerPage, setSlipsPerPage] = useState<2 | 3>(2);
  const [generatedSeed, setGeneratedSeed] = useState(1);
  const [sendingCode, setSendingCode] = useState<string | null>(null);
  const [sendingBulk, setSendingBulk] = useState(false);

  const handlePresetChange = (label: string) => {
    setSelectedPreset(label);
    const preset = MONTH_PRESETS.find((m) => m.label === label);
    if (preset && preset.from && preset.to) {
      setFromDate(preset.from);
      setToDate(preset.to);
    }
  };

  const slips = useMemo<CustomerSlipSummary[]>(() => {
    void generatedSeed;
    const filteredEntries = entries.filter(
      (e) => e.kind === billType && e.date >= fromDate && e.date <= toDate
    );

    const byCode = new Map<string, MilkEntry[]>();
    for (const entry of filteredEntries) {
      const list = byCode.get(entry.code) ?? [];
      list.push(entry);
      byCode.set(entry.code, list);
    }

    const result: CustomerSlipSummary[] = [];

    for (const [code, custEntries] of byCode.entries()) {
      const unified = findUnifiedPartyByCode(code, parties, traders);
      const area = unified?.city || custEntries[0]?.city || 'Gundau';

      if (
        areaFilter !== 'All' &&
        area.toLowerCase() !== areaFilter.toLowerCase()
      ) {
        continue;
      }

      const buffEntries = custEntries.filter((e) => e.milkType === 'B');
      const cowEntries = custEntries.filter((e) => e.milkType === 'C');
      const spEntries = custEntries.filter((e) => e.milkType === 'SP');

      const buffLitre = buffEntries.reduce((s, e) => s + e.litre, 0);
      const buffKFat = buffEntries.reduce((s, e) => s + e.kFat, 0);
      const buffAmount = buffEntries.reduce((s, e) => s + e.amount, 0);

      const cowLitre = cowEntries.reduce((s, e) => s + e.litre, 0);
      const cowKFat = cowEntries.reduce((s, e) => s + e.kFat, 0);
      const cowAmount = cowEntries.reduce((s, e) => s + e.amount, 0);

      const spLitre = spEntries.reduce((s, e) => s + e.litre, 0);
      const spAmount = spEntries.reduce((s, e) => s + e.amount, 0);

      const totalLitre = buffLitre + cowLitre + spLitre;
      const totalKFat = buffKFat + cowKFat;

      // Dynamic balance deduction across all recorded payments & advances
      const balance = computePartyDynamicBalance({
        partyCode: code,
        parties,
        traders,
        entries,
        payments,
        cashAdvances,
        billKind: billType,
        fromDate,
        toDate,
        paymentScope,
      });

      result.push({
        partyCode: code,
        partyName:
          unified?.name ?? custEntries[0]?.partyName ?? `Code ${code}`,
        partyType: unified?.partyType ?? 'Customer/Farmer',
        mobile: unified?.phone || '-',
        area,
        buffLitre,
        buffKFat,
        buffAmount,
        cowLitre,
        cowKFat,
        cowAmount,
        spLitre,
        spAmount,
        totalLitre,
        totalKFat,
        totalMilkAmount: balance.totalMilkAmount,
        paymentEntriesTotal: balance.paymentEntriesTotal,
        cashAdvancesTotal: balance.cashAdvancesTotal,
        totalPaidAmount: balance.totalPaidAmount,
        previousBalance: balance.previousBalance,
        netPayable: balance.remainingBill,
        entryCount: custEntries.length,
      });
    }

    return result.sort(
      (a, b) =>
        Number(a.partyCode) - Number(b.partyCode) ||
        a.partyCode.localeCompare(b.partyCode)
    );
  }, [
    entries,
    parties,
    traders,
    cashAdvances,
    payments,
    billType,
    fromDate,
    toDate,
    paymentScope,
    areaFilter,
    generatedSeed,
  ]);

  const grandTotals = useMemo(
    () => ({
      litre: slips.reduce((s, x) => s + x.totalLitre, 0),
      kFat: slips.reduce((s, x) => s + x.totalKFat, 0),
      prevBal: slips.reduce((s, x) => s + x.previousBalance, 0),
      totalMilk: slips.reduce((s, x) => s + x.totalMilkAmount, 0),
      totalPaid: slips.reduce((s, x) => s + x.totalPaidAmount, 0),
      net: slips.reduce((s, x) => s + x.netPayable, 0),
    }),
    [slips]
  );

  const handleGenerate = () => {
    setGeneratedSeed((s) => s + 1);
    onNotify(
      `Generated ${slips.length} customer payment slip(s) for ${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)}.`,
      'success'
    );
  };

  const handlePrintAll = () => {
    if (slips.length === 0) {
      onNotify('No customer slips to print for the selected period.', 'info');
      return;
    }
    window.print();
  };

  const handleExportPdf = () => {
    if (slips.length === 0) {
      onNotify('No customer slips to export for the selected period.', 'info');
      return;
    }
    onNotify(
      'Choose "Save as PDF" in the print dialog to export A4 PDF.',
      'info'
    );
    setTimeout(() => window.print(), 120);
  };

  const handleSendSingleSlipSms = async (slip: CustomerSlipSummary) => {
    if (!onSendBillSms) return;
    setSendingCode(slip.partyCode);
    try {
      await onSendBillSms({
        partyCode: slip.partyCode,
        partyName: slip.partyName,
        mobile: slip.mobile,
        dateRangeText: `${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)}`,
        totalLitre: slip.totalLitre,
        totalMilkAmount: slip.totalMilkAmount,
        totalPaidAmount: slip.totalPaidAmount,
        remainingBill: slip.netPayable,
      });
    } finally {
      setSendingCode(null);
    }
  };

  const handleSendAllSlipsSms = async () => {
    if (!onSendBillSms) return;
    if (slips.length === 0) {
      onNotify('No customer slips available to send SMS.', 'info');
      return;
    }
    setSendingBulk(true);
    try {
      for (const slip of slips) {
        await onSendBillSms({
          partyCode: slip.partyCode,
          partyName: slip.partyName,
          mobile: slip.mobile,
          dateRangeText: `${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)}`,
          totalLitre: slip.totalLitre,
          totalMilkAmount: slip.totalMilkAmount,
          totalPaidAmount: slip.totalPaidAmount,
          remainingBill: slip.netPayable,
        });
      }
      onNotify(
        `Processed Bill SMS for ${slips.length} slip(s). Check Settings → Recent SMS Log for status.`,
        'info'
      );
    } finally {
      setSendingBulk(false);
    }
  };

  // F12 Print All Slips & Esc Exit shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F12') {
        e.preventDefault();
        window.print();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExit]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#b5d6cc] rounded-[8px] shadow-xs lg:overflow-hidden">
      {/* Crisp Full-Width ERP Module Header */}
      <div className="no-print bg-[#0b3a78] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 border-b border-[#0a4438]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-[5px] bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="font-bold text-[15.5px] leading-tight tracking-tight">
              Monthly Bulk Payment Slips
            </h2>
            <p className="text-[11.5px] text-[#c7ece2] leading-tight">
              Auto-deducts all recorded Payments &amp; Cash Advances from every
              party&apos;s bill
            </p>
          </div>
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center gap-1 bg-white/10 border border-white/20 rounded-[6px] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('bulk-slips')}
            className={`px-3 py-1 rounded-[4px] text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'bulk-slips'
                ? 'bg-white text-[#0b4a3d]'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Bulk A4 Slips ({slips.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('summary-sheet')}
            className={`px-3 py-1 rounded-[4px] text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              viewMode === 'summary-sheet'
                ? 'bg-white text-[#0033cc]'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <TableProperties className="w-3.5 h-3.5" />
            <span>Payment Summary Register</span>
          </button>
        </div>
      </div>

      {/* Structured Filter & Action Toolbar */}
      <div className="no-print bg-[#f4fbf8] border-b border-[#cde3dc] px-3.5 py-2.5 flex flex-wrap items-end gap-2.5 shrink-0">
        <div>
          <label className="block text-[11.5px] font-bold text-[#17365f] mb-0.5">
            Month &amp; Year
          </label>
          <select
            value={selectedPreset}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="erp-input h-[34px] px-2.5 text-[13px] font-medium"
          >
            {MONTH_PRESETS.map((m) => (
              <option key={m.label} value={m.label}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11.5px] font-bold text-[#17365f] mb-0.5">
            From Date
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setSelectedPreset('Custom Range');
            }}
            className="erp-input h-[34px] px-2.5 text-[13px] tabular-num"
          />
        </div>

        <div>
          <label className="block text-[11.5px] font-bold text-[#17365f] mb-0.5">
            To Date
          </label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setSelectedPreset('Custom Range');
            }}
            className="erp-input h-[34px] px-2.5 text-[13px] tabular-num"
          />
        </div>

        <div>
          <label className="block text-[11.5px] font-bold text-[#17365f] mb-0.5">
            Bill Type
          </label>
          <select
            value={billType}
            onChange={(e) => setBillType(e.target.value as TransactionKind)}
            className="erp-input h-[34px] px-2.5 text-[13px] font-medium"
          >
            <option value="purchase">Milk Purchase</option>
            <option value="sale">Milk Sale</option>
          </select>
        </div>

        <div>
          <label className="block text-[11.5px] font-bold text-[#17365f] mb-0.5">
            Payments Scope
          </label>
          <select
            value={paymentScope}
            onChange={(e) =>
              setPaymentScope(e.target.value as 'all' | 'period')
            }
            className="erp-input h-[34px] px-2.5 text-[13px] font-medium"
          >
            <option value="all">All Party Payments</option>
            <option value="period">Period Dates Only</option>
          </select>
        </div>

        <div>
          <label className="block text-[11.5px] font-bold text-[#17365f] mb-0.5">
            Area Filter
          </label>
          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="erp-input h-[34px] px-2.5 text-[13px]"
          >
            <option value="All">All Areas</option>
            {DAIRY_AREAS.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>
        </div>

        {viewMode === 'bulk-slips' && (
          <div>
            <label className="block text-[11.5px] font-bold text-[#17365f] mb-0.5">
              A4 Layout
            </label>
            <select
              value={slipsPerPage}
              onChange={(e) =>
                setSlipsPerPage(Number(e.target.value) as 2 | 3)
              }
              className="erp-input h-[34px] px-2.5 text-[13px]"
            >
              <option value={2}>2 Slips / A4 Page</option>
              <option value={3}>3 Slips / A4 Page</option>
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <button
            type="button"
            onClick={handleGenerate}
            className="erp-btn-primary h-[34px] px-3.5 rounded-[5px] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Generate Slips</span>
          </button>
          {onSendBillSms && (
            <button
              type="button"
              disabled={sendingBulk || slips.length === 0}
              onClick={handleSendAllSlipsSms}
              className="erp-btn-secondary h-[34px] px-3.5 rounded-[5px] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#0b3a78]" />
              <span>
                {sendingBulk ? 'Sending SMS...' : 'Send Bill SMS'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePrintAll}
            className="erp-btn-primary h-[34px] px-3.5 rounded-[5px] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print All (F12)</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="erp-btn-secondary h-[34px] px-3.5 rounded-[5px] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* PRINTABLE OUTPUT WORKSPACE */}
      <div className="print-area flex-1 min-h-0 overflow-y-auto dairy-scroll p-3 bg-[#f8fbfa]">
        {slips.length === 0 ? (
          <div className="bg-white border border-[#cde3dc] rounded-[6px] p-10 text-center text-[13.5px] text-slate-600">
            No customers had{' '}
            <strong className="text-slate-900">
              {billType === 'purchase' ? 'Milk Purchase' : 'Milk Sale'}
            </strong>{' '}
            transactions between{' '}
            <strong className="text-slate-900">
              {formatDisplayDate(fromDate)}
            </strong>{' '}
            and{' '}
            <strong className="text-slate-900">
              {formatDisplayDate(toDate)}
            </strong>
            {areaFilter !== 'All' ? ` in ${areaFilter}` : ''}.
          </div>
        ) : viewMode === 'bulk-slips' ? (
          /* BULK A4 PAYMENT SLIPS (2 or 3 slips per A4 page with print page breaks) */
          <div className="space-y-3 pb-2">
            {slips.map((slip, idx) => {
              const isPageEnd =
                (idx + 1) % slipsPerPage === 0 && idx < slips.length - 1;
              return (
                <article
                  key={slip.partyCode}
                  className={`bulk-slip-card bg-white border border-[#0b3a78] rounded-[6px] p-3.5 text-slate-900 shadow-xs ${
                    isPageEnd ? 'bulk-slip-page-break' : ''
                  }`}
                >
                  {/* Slip Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#0b3a78] pb-2 mb-2.5">
                    <div>
                      <h3 className="font-bold text-[16px] text-[#0b4a3d] tracking-tight">
                        {dairyName}
                      </h3>
                      <div className="text-[11.5px] font-bold uppercase tracking-wide text-[#0033cc]">
                        {billType === 'purchase'
                          ? 'Monthly Milk Purchase Payment Slip'
                          : 'Monthly Milk Sale Billing Slip'}
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="text-left sm:text-right text-[12.5px]">
                        <div className="font-semibold text-slate-600">
                          Billing Period
                        </div>
                        <div className="font-mono font-bold text-[#0b4a3d] tabular-num">
                          {formatDisplayDate(fromDate)} to{' '}
                          {formatDisplayDate(toDate)}
                        </div>
                      </div>
                      {onSendBillSms && (
                        <button
                          type="button"
                          disabled={sendingCode === slip.partyCode}
                          onClick={() => handleSendSingleSlipSms(slip)}
                          className="no-print erp-btn-secondary h-[30px] px-2.5 rounded-[5px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-[#0b3a78]" />
                          <span>
                            {sendingCode === slip.partyCode
                              ? 'Sending...'
                              : 'Send Bill SMS'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Customer Identity Strip */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 bg-[#f1faf6] border border-[#c2dfd6] rounded-[4px] px-3 py-1.5 text-[12.5px] mb-2.5">
                    <div>
                      <span className="text-slate-600">Code:</span>{' '}
                      <strong className="font-mono text-[#0033cc]">
                        {slip.partyCode}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-600">Name:</span>{' '}
                      <strong className="text-slate-900">
                        {slip.partyName}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-600">Mobile:</span>{' '}
                      <strong className="tabular-num">{slip.mobile}</strong>
                    </div>
                    <div>
                      <span className="text-slate-600">City/Area:</span>{' '}
                      <strong>{slip.area}</strong>
                    </div>
                  </div>

                  {/* Milk Breakdown + Dynamic Financial Summary */}
                  <div className="grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-3">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-[12.5px] border border-[#b5d2c9] tabular-num">
                        <thead>
                          <tr className="bg-[#e3f4ee] text-[#17365f] border-b border-[#b5d2c9]">
                            <th className="py-1.5 px-2.5 text-left border-r border-[#b5d2c9] font-bold">
                              Milk Category
                            </th>
                            <th className="py-1.5 px-2.5 text-right border-r border-[#b5d2c9] font-bold">
                              Litre
                            </th>
                            <th className="py-1.5 px-2.5 text-right border-r border-[#b5d2c9] font-bold">
                              K.Fat
                            </th>
                            <th className="py-1.5 px-2.5 text-right font-bold">
                              Amount (₹)
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-[#f1f6fd]">
                            <td className="py-1 px-2.5 font-medium border-r border-[#f1f6fd]">
                              Buffalow (B)
                            </td>
                            <td className="py-1 px-2.5 text-right border-r border-[#f1f6fd]">
                              {slip.buffLitre.toFixed(1)}
                            </td>
                            <td className="py-1 px-2.5 text-right border-r border-[#f1f6fd]">
                              {slip.buffKFat.toFixed(2)}
                            </td>
                            <td className="py-1 px-2.5 text-right">
                              {slip.buffAmount.toFixed(2)}
                            </td>
                          </tr>
                          <tr className="border-b border-[#f1f6fd]">
                            <td className="py-1 px-2.5 font-medium border-r border-[#f1f6fd]">
                              Cow (C)
                            </td>
                            <td className="py-1 px-2.5 text-right border-r border-[#f1f6fd]">
                              {slip.cowLitre.toFixed(1)}
                            </td>
                            <td className="py-1 px-2.5 text-right border-r border-[#f1f6fd]">
                              {slip.cowKFat.toFixed(2)}
                            </td>
                            <td className="py-1 px-2.5 text-right">
                              {slip.cowAmount.toFixed(2)}
                            </td>
                          </tr>
                          <tr className="border-b border-[#f1f6fd]">
                            <td className="py-1 px-2.5 font-medium border-r border-[#f1f6fd]">
                              Special (SP)
                            </td>
                            <td className="py-1 px-2.5 text-right border-r border-[#f1f6fd]">
                              {slip.spLitre.toFixed(1)}
                            </td>
                            <td className="py-1 px-2.5 text-right border-r border-[#f1f6fd]">
                              0.00
                            </td>
                            <td className="py-1 px-2.5 text-right">
                              {slip.spAmount.toFixed(2)}
                            </td>
                          </tr>
                          <tr className="bg-[#fcfdc4] font-bold text-slate-950">
                            <td className="py-1.5 px-2.5 border-r border-[#c8cf99]">
                              Total ({slip.entryCount} slips)
                            </td>
                            <td className="py-1.5 px-2.5 text-right border-r border-[#c8cf99]">
                              {slip.totalLitre.toFixed(1)} L
                            </td>
                            <td className="py-1.5 px-2.5 text-right border-r border-[#c8cf99]">
                              {slip.totalKFat.toFixed(2)}
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              ₹ {slip.totalMilkAmount.toFixed(2)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Dynamic Financial Deduction Summary Box */}
                    <div className="border border-[#b5d2c9] rounded-[4px] p-2.5 bg-[#fafdfc] flex flex-col justify-between text-[12.5px] tabular-num">
                      <div className="space-y-1.5">
                        {slip.previousBalance !== 0 && (
                          <div className="flex justify-between gap-2 text-slate-700">
                            <span>Previous Balance:</span>
                            <strong>₹ {slip.previousBalance.toFixed(2)}</strong>
                          </div>
                        )}
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-700 font-medium">
                            Total Milk Amount:
                          </span>
                          <strong className="text-slate-950">
                            ₹ {slip.totalMilkAmount.toFixed(2)}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-2 text-[#b91c1c]">
                          <div>
                            <span className="font-medium">
                              Less: Total Payment / Advance Paid:
                            </span>
                            {slip.paymentEntriesTotal > 0 &&
                              slip.cashAdvancesTotal > 0 && (
                                <span className="block text-[10.5px] text-slate-500">
                                  (Pay ₹{slip.paymentEntriesTotal.toFixed(2)} +
                                  Adv ₹{slip.cashAdvancesTotal.toFixed(2)})
                                </span>
                              )}
                          </div>
                          <strong className="whitespace-nowrap">
                            - ₹ {slip.totalPaidAmount.toFixed(2)}
                          </strong>
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-[#0b3a78] flex justify-between items-center gap-2 text-[14px] font-extrabold text-[#0026b8]">
                        <span>Net Payable / Remaining Balance:</span>
                        <span className="whitespace-nowrap">
                          ₹ {slip.netPayable.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Signature Footer */}
                  <div className="mt-5 pt-2 flex flex-wrap items-end justify-between gap-3 text-[11.5px] text-slate-600">
                    <div className="border-t border-slate-400 pt-1 px-4">
                      Customer Signature
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {dairyName} · Pure Milk... Healthy Life...
                    </div>
                    <div className="border-t border-slate-400 pt-1 px-4">
                      Dairy Manager Signature
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* A4-READY CONSOLIDATED PAYMENT SUMMARY REGISTER */
          <div className="bg-white border border-[#94a3b8] rounded-[6px] overflow-hidden flex flex-col shadow-xs">
            <div className="bg-gradient-to-r from-[#002ca8] via-[#0033cc] to-[#002ca8] text-white text-center font-bold text-[16px] sm:text-[18px] py-2 px-3">
              Customer Payment Slip ({formatDisplayDate(fromDate)} to{' '}
              {formatDisplayDate(toDate)})
            </div>

            <div className="overflow-x-auto dairy-scroll">
              <table className="w-full border-collapse font-mono text-[13px] min-w-[840px]">
                <thead>
                  <tr className="bg-[#e2e8f0] border-b border-[#94a3b8] text-slate-900">
                    <th className="py-2 px-2 text-left border-r border-[#cbd5e1] w-[5%] font-bold">
                      Sr
                    </th>
                    <th className="py-2 px-2 text-left border-r border-[#cbd5e1] w-[7%] font-bold">
                      Code
                    </th>
                    <th className="py-2 px-2.5 text-left border-r border-[#cbd5e1] w-[24%] font-bold">
                      Name
                    </th>
                    <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[9%] font-bold">
                      Litre
                    </th>
                    <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[8%] font-bold">
                      K.Fat
                    </th>
                    <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[10%] font-bold">
                      Prev Bal
                    </th>
                    <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[12%] font-bold">
                      Total Milk
                    </th>
                    <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[12%] font-bold">
                      Paid / Adv
                    </th>
                    <th className="py-2 px-2 text-right w-[13%] font-bold">
                      Net Payable
                    </th>
                    {onSendBillSms && (
                      <th className="no-print py-2 px-2 text-center border-l border-[#cbd5e1] w-[8%] font-bold font-sans">
                        SMS
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {slips.map((slip, idx) => (
                    <tr
                      key={slip.partyCode}
                      className={`h-[29px] border-b border-[#e2e8f0] tabular-num ${
                        idx % 2 === 0
                          ? 'bg-white hover:bg-[#edf5ff]'
                          : 'bg-[#f8fafc] hover:bg-[#edf5ff]'
                      }`}
                    >
                      <td className="px-2 border-r border-[#e2e8f0]">
                        {idx + 1}
                      </td>
                      <td className="px-2 border-r border-[#e2e8f0] font-semibold text-[#0033cc]">
                        {slip.partyCode}
                      </td>
                      <td className="px-2.5 border-r border-[#e2e8f0] font-sans font-medium text-slate-900">
                        {slip.partyName}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {slip.totalLitre.toFixed(1)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {slip.totalKFat.toFixed(2)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0] text-slate-600">
                        {slip.previousBalance.toFixed(2)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {slip.totalMilkAmount.toFixed(2)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0] text-[#b91c1c]">
                        {slip.totalPaidAmount.toFixed(2)}
                      </td>
                      <td className="px-2 text-right font-bold text-slate-950">
                        {slip.netPayable.toFixed(2)}
                      </td>
                      {onSendBillSms && (
                        <td className="no-print px-2 text-center border-l border-[#e2e8f0] font-sans">
                          <button
                            type="button"
                            disabled={sendingCode === slip.partyCode}
                            onClick={() => handleSendSingleSlipSms(slip)}
                            className="px-2 h-[22px] rounded-[3px] bg-[#edf7f4] hover:bg-[#dbeafe] text-[#0b3a78] border border-[#bfdbfe] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>
                              {sendingCode === slip.partyCode ? '...' : 'SMS'}
                            </span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#eef4ff] border-t-2 border-[#64748b] font-bold text-slate-950 h-[32px] tabular-num">
                    <td colSpan={3} className="px-3 text-right">
                      Total:-
                    </td>
                    <td className="px-2 text-right">
                      {grandTotals.litre.toFixed(1)}
                    </td>
                    <td className="px-2 text-right">
                      {grandTotals.kFat.toFixed(2)}
                    </td>
                    <td className="px-2 text-right">
                      {grandTotals.prevBal.toFixed(2)}
                    </td>
                    <td className="px-2 text-right">
                      {grandTotals.totalMilk.toFixed(2)}
                    </td>
                    <td className="px-2 text-right text-[#b91c1c]">
                      {grandTotals.totalPaid.toFixed(2)}
                    </td>
                    <td className="px-2 text-right text-[#0026b8]">
                      {grandTotals.net.toFixed(2)}
                    </td>
                    {onSendBillSms && <td className="no-print" />}
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="no-print h-[32px] bg-[#c91414] text-white font-mono font-bold text-[13.5px] flex items-center justify-center gap-6 sm:gap-14 px-4">
              <button
                type="button"
                onClick={handlePrintAll}
                className="hover:underline cursor-pointer whitespace-nowrap"
              >
                Report Print--- F12
              </button>
              <button
                type="button"
                onClick={onExit}
                className="hover:underline cursor-pointer whitespace-nowrap"
              >
                Exit ---Esc
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
