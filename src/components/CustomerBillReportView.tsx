import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  FileBarChart2,
  FileText,
  LogOut,
  MessageSquare,
  Printer,
} from 'lucide-react';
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
  getUnifiedParties,
  normalizeCode,
} from '../utils/ledgerMath';

export interface BillSmsPayload {
  partyCode: string;
  partyName: string;
  mobile: string;
  dateRangeText: string;
  totalLitre: number;
  totalMilkAmount: number;
  totalPaidAmount: number;
  remainingBill: number;
}

interface CustomerBillReportViewProps {
  dairyName: string;
  entries: MilkEntry[];
  parties: Party[];
  traders: Trader[];
  cashAdvances: CashAdvance[];
  payments: PaymentRecord[];
  onSendBillSms?: (payload: BillSmsPayload) => Promise<void>;
  onExit: () => void;
}

interface SplitDate {
  dd: string;
  mm: string;
  yyyy: string;
}

function toIsoDate(d: SplitDate): string {
  const dd = d.dd.padStart(2, '0');
  const mm = d.mm.padStart(2, '0');
  const yyyy = d.yyyy.padStart(4, '20');
  return `${yyyy}-${mm}-${dd}`;
}

export const CustomerBillReportView: React.FC<CustomerBillReportViewProps> = ({
  dairyName,
  entries,
  parties,
  traders,
  cashAdvances,
  payments,
  onSendBillSms,
  onExit,
}) => {
  const [sendingSms, setSendingSms] = useState(false);
  const [billKind, setBillKind] = useState<TransactionKind>('purchase');
  const [paymentScope, setPaymentScope] = useState<'all' | 'period'>('all');

  const [fromParts, setFromParts] = useState<SplitDate>({
    dd: '21',
    mm: '11',
    yyyy: '2026',
  });
  const [toParts, setToParts] = useState<SplitDate>({
    dd: '30',
    mm: '11',
    yyyy: '2026',
  });

  const [appliedFrom, setAppliedFrom] = useState('2026-11-21');
  const [appliedTo, setAppliedTo] = useState('2026-11-30');
  const [selectedCode, setSelectedCode] = useState('74');
  const [customerSearch, setCustomerSearch] = useState('74 : Rakesh suthar');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeRowIdx, setActiveRowIdx] = useState(0);

  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const unifiedParties = useMemo(
    () => getUnifiedParties(parties, traders),
    [parties, traders]
  );

  const selectedParty = useMemo(
    () =>
      unifiedParties.find(
        (p) => normalizeCode(p.code) === normalizeCode(selectedCode)
      ) ??
      unifiedParties.find((p) => p.code === '43') ??
      unifiedParties[0] ??
      null,
    [unifiedParties, selectedCode]
  );

  const filteredParties = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (
      !q ||
      (selectedParty &&
        q === `${selectedParty.code} : ${selectedParty.name}`.toLowerCase())
    ) {
      return unifiedParties;
    }
    return unifiedParties.filter(
      (p) =>
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.partyType.toLowerCase().includes(q)
    );
  }, [unifiedParties, customerSearch, selectedParty]);

  const billRows = useMemo(() => {
    if (!selectedParty) return [];
    const norm = normalizeCode(selectedParty.code);
    return entries
      .filter(
        (e) =>
          e.kind === billKind &&
          normalizeCode(e.code) === norm &&
          e.date >= appliedFrom &&
          e.date <= appliedTo
      )
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.createdAt.localeCompare(b.createdAt)
      );
  }, [entries, billKind, selectedParty, appliedFrom, appliedTo]);

  // Dynamic ledger balance: Remaining Bill = (Previous Balance + Total Milk Amount) - Total Paid Amount
  const dynamicBalance = useMemo(() => {
    if (!selectedParty) {
      return {
        previousBalance: 0,
        totalMilkAmount: 0,
        purchaseMilkAmount: 0,
        saleMilkAmount: 0,
        paymentEntriesTotal: 0,
        cashAdvancesTotal: 0,
        totalPaidAmount: 0,
        remainingBill: 0,
      };
    }
    return computePartyDynamicBalance({
      partyCode: selectedParty.code,
      parties,
      traders,
      entries,
      payments,
      cashAdvances,
      billKind,
      fromDate: appliedFrom,
      toDate: appliedTo,
      paymentScope,
    });
  }, [
    selectedParty,
    parties,
    traders,
    entries,
    payments,
    cashAdvances,
    billKind,
    appliedFrom,
    appliedTo,
    paymentScope,
  ]);

  const totals = useMemo(() => {
    const litre = billRows.reduce((s, r) => s + r.litre, 0);
    const kFat = billRows.reduce((s, r) => s + r.kFat, 0);
    return {
      litre,
      kFat,
      previousBalance: dynamicBalance.previousBalance,
      totalMilkAmount: dynamicBalance.totalMilkAmount,
      paymentEntriesTotal: dynamicBalance.paymentEntriesTotal,
      cashAdvancesTotal: dynamicBalance.cashAdvancesTotal,
      totalPaidAmount: dynamicBalance.totalPaidAmount,
      netPay: dynamicBalance.remainingBill,
    };
  }, [billRows, dynamicBalance]);

  const handleGenerateReport = () => {
    setAppliedFrom(toIsoDate(fromParts));
    setAppliedTo(toIsoDate(toParts));
    setActiveRowIdx(0);
  };

  const handleSwitchBillKind = (nextKind: TransactionKind) => {
    setBillKind(nextKind);
    if (nextKind === 'sale') {
      setFromParts({ dd: '01', mm: '11', yyyy: '2026' });
      setToParts({ dd: '30', mm: '11', yyyy: '2026' });
      setAppliedFrom('2026-11-01');
      setAppliedTo('2026-11-30');
    } else {
      setFromParts({ dd: '21', mm: '11', yyyy: '2026' });
      setToParts({ dd: '30', mm: '11', yyyy: '2026' });
      setAppliedFrom('2026-11-21');
      setAppliedTo('2026-11-30');
    }
    setActiveRowIdx(0);
  };

  // Working F12 (Print), Esc (Exit), ArrowUp/ArrowDown row navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F12') {
        e.preventDefault();
        window.print();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      } else if (e.key === 'ArrowDown' && !dropdownOpen) {
        setActiveRowIdx((prev) =>
          Math.min(prev + 1, Math.max(0, billRows.length - 1))
        );
      } else if (e.key === 'ArrowUp' && !dropdownOpen) {
        setActiveRowIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExit, billRows.length, dropdownOpen]);

  return (
    <div className="win-classic-surface min-h-screen lg:h-screen w-full flex flex-col lg:overflow-hidden select-none">
      {/* Crisp Desktop Report Window Bar */}
      <div className="no-print min-h-[36px] bg-gradient-to-b from-[#f1f5f9] to-[#dde4ec] border-b border-[#94a3b8] px-3 py-1 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-slate-900 shrink-0">
        <div className="flex items-center gap-2 font-bold min-w-0">
          <span className="w-5 h-5 rounded-[4px] bg-[#0033cc] text-white flex items-center justify-center shrink-0">
            <FileText className="w-3 h-3" />
          </span>
          <span className="truncate">
            Customer / Trader Bill Report — {dairyName}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center bg-white border border-[#94a3b8] rounded-[4px] p-0.5 text-[12px]">
            <button
              type="button"
              onClick={() => handleSwitchBillKind('purchase')}
              className={`px-2.5 py-1 rounded-[3px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                billKind === 'purchase'
                  ? 'bg-[#0033cc] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Milk Purchase Bill
            </button>
            <button
              type="button"
              onClick={() => handleSwitchBillKind('sale')}
              className={`px-2.5 py-1 rounded-[3px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                billKind === 'sale'
                  ? 'bg-[#0033cc] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Milk Sale Bill
            </button>
          </div>
          <button
            type="button"
            onClick={onExit}
            title="Exit (Esc)"
            aria-label="Close report"
            className="win-btn-close w-7 h-6 rounded-[4px] text-white font-bold text-xs flex items-center justify-center cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Royal-Blue Report Header Banner */}
      <div className="no-print bg-gradient-to-r from-[#002ca8] via-[#0033cc] to-[#002ca8] py-2 px-4 text-center shrink-0 border-b border-[#001f7a]">
        <h1 className="text-white font-bold text-[17px] sm:text-[20px] tracking-wide">
          {billKind === 'purchase'
            ? 'Milk Purchase Customer / Trader Bill'
            : 'Milk Sale Customer / Trader Bill'}
        </h1>
      </div>

      {/* Structured Filter & Action Controls Bar */}
      <div className="no-print bg-[#eef2f6] px-3 sm:px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#cbd5e1] shrink-0 text-[13px]">
        {/* From Date DD MM YYYY */}
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-bold text-slate-900 mr-0.5 whitespace-nowrap">
            Date:
          </span>
          <input
            type="text"
            maxLength={2}
            value={fromParts.dd}
            onChange={(e) =>
              setFromParts({
                ...fromParts,
                dd: e.target.value.replace(/\D/g, ''),
              })
            }
            aria-label="From Day"
            className="win-classic-input w-[34px] h-[30px] text-center font-semibold tabular-num"
          />
          <input
            type="text"
            maxLength={2}
            value={fromParts.mm}
            onChange={(e) =>
              setFromParts({
                ...fromParts,
                mm: e.target.value.replace(/\D/g, ''),
              })
            }
            aria-label="From Month"
            className="win-classic-input w-[34px] h-[30px] text-center font-semibold tabular-num"
          />
          <input
            type="text"
            maxLength={4}
            value={fromParts.yyyy}
            onChange={(e) =>
              setFromParts({
                ...fromParts,
                yyyy: e.target.value.replace(/\D/g, ''),
              })
            }
            aria-label="From Year"
            className="win-classic-input w-[54px] h-[30px] text-center font-semibold tabular-num"
          />
        </div>

        <span className="font-bold text-slate-700">To</span>

        {/* To Date DD MM YYYY */}
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-bold text-slate-900 mr-0.5 whitespace-nowrap">
            Date:
          </span>
          <input
            type="text"
            maxLength={2}
            value={toParts.dd}
            onChange={(e) =>
              setToParts({
                ...toParts,
                dd: e.target.value.replace(/\D/g, ''),
              })
            }
            aria-label="To Day"
            className="win-classic-input w-[34px] h-[30px] text-center font-semibold tabular-num"
          />
          <input
            type="text"
            maxLength={2}
            value={toParts.mm}
            onChange={(e) =>
              setToParts({
                ...toParts,
                mm: e.target.value.replace(/\D/g, ''),
              })
            }
            aria-label="To Month"
            className="win-classic-input w-[34px] h-[30px] text-center font-semibold tabular-num"
          />
          <input
            type="text"
            maxLength={4}
            value={toParts.yyyy}
            onChange={(e) =>
              setToParts({
                ...toParts,
                yyyy: e.target.value.replace(/\D/g, ''),
              })
            }
            aria-label="To Year"
            className="win-classic-input w-[54px] h-[30px] text-center font-semibold tabular-num"
          />
        </div>

        {/* Searchable Customer / Trader Selector */}
        <div
          ref={dropdownRef}
          className="relative w-full sm:w-[260px] lg:w-[290px]"
        >
          <div className="win-classic-input flex items-stretch h-[30px] overflow-hidden">
            <input
              type="text"
              value={customerSearch}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setCustomerSearch(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder="Search code, customer or trader..."
              className="flex-1 px-2.5 text-[13px] font-semibold text-slate-900 bg-white outline-none min-w-0"
            />
            <button
              type="button"
              onClick={() => setDropdownOpen((p) => !p)}
              aria-label="Toggle customer and trader list"
              className="bg-[#f1f5f9] hover:bg-[#e2e8f0] border-l border-[#cbd5e1] w-[28px] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5 text-slate-700" />
            </button>
          </div>

          {dropdownOpen && (
            <ul className="dairy-scroll absolute left-0 right-0 top-[32px] max-h-60 overflow-y-auto bg-white border border-slate-400 rounded-[4px] shadow-lg z-40 text-[13px]">
              {filteredParties.map((p) => (
                <li key={`${p.partyType}-${p.id}`}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSelectedCode(p.code);
                      setCustomerSearch(`${p.code} : ${p.name}`);
                      setDropdownOpen(false);
                      setActiveRowIdx(0);
                    }}
                    className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                      normalizeCode(p.code) === normalizeCode(selectedCode)
                        ? 'bg-[#0033cc] text-white font-semibold'
                        : 'hover:bg-[#e8f0fe] text-slate-900'
                    }`}
                  >
                    <span className="truncate">
                      {p.code} : {p.name}
                    </span>
                    <span className="text-[11px] opacity-85 shrink-0">
                      {p.partyType === 'Trader' ? 'Trader' : p.city}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Deduction Scope Toggle */}
        <select
          value={paymentScope}
          onChange={(e) => setPaymentScope(e.target.value as 'all' | 'period')}
          aria-label="Payment deduction scope"
          className="win-classic-input h-[30px] px-2 text-[12.5px] font-semibold"
        >
          <option value="all">Deduct: All Party Payments</option>
          <option value="period">Deduct: Period Dates Only</option>
        </select>

        {/* Crisp Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <button
            type="button"
            onClick={handleGenerateReport}
            className="win-classic-btn h-[32px] px-3.5 text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileBarChart2 className="w-3.5 h-3.5 text-[#0033cc]" />
            <span>Report</span>
          </button>
          {onSendBillSms && selectedParty && (
            <button
              type="button"
              disabled={sendingSms}
              onClick={async () => {
                setSendingSms(true);
                try {
                  await onSendBillSms({
                    partyCode: selectedParty.code,
                    partyName: selectedParty.name,
                    mobile: selectedParty.phone,
                    dateRangeText: `${formatDisplayDate(appliedFrom)} to ${formatDisplayDate(appliedTo)}`,
                    totalLitre: totals.litre,
                    totalMilkAmount: totals.totalMilkAmount,
                    totalPaidAmount: totals.totalPaidAmount,
                    remainingBill: totals.netPay,
                  });
                } finally {
                  setSendingSms(false);
                }
              }}
              className="win-classic-btn h-[32px] px-3.5 text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#0b3a78]" />
              <span>{sendingSms ? 'Sending...' : 'Send Bill SMS'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="win-classic-btn h-[32px] px-3.5 text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-[#0b3a78]" />
            <span>Print (F12)</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            className="win-classic-btn h-[32px] px-3.5 text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 text-[#b91c1c]" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* PRINTABLE A4-READY ACCOUNTING REPORT BODY */}
      <div className="print-area flex-1 min-h-0 flex flex-col px-3 sm:px-4 py-2.5 lg:overflow-hidden">
        {/* Print-only Formal Dairy Header */}
        <div className="hidden print:block text-center mb-3 pb-2 border-b border-slate-400">
          <div className="font-bold text-[18px] text-black">{dairyName}</div>
          <div className="text-[13px] font-semibold text-slate-800">
            {billKind === 'purchase'
              ? 'Milk Purchase Customer / Trader Bill'
              : 'Milk Sale Customer / Trader Bill'}
          </div>
        </div>

        {/* Pink Customer Banner + Light-Green Period Strip */}
        <div className="border border-[#94a3b8] rounded-t-[6px] overflow-hidden shrink-0">
          <div className="bg-[#f2cbe4] px-3.5 py-1.5 border-b border-[#d69ec2] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-[15px] sm:text-[16px] text-[#0b2f9e]">
                {selectedParty
                  ? `${selectedParty.code} : ${selectedParty.name}`
                  : 'No Customer Selected'}
              </span>
              {selectedParty && (
                <span className="text-[11.5px] font-bold px-2 py-0.5 rounded bg-white/75 text-[#5b2149] border border-[#d69ec2]">
                  {selectedParty.partyType}
                </span>
              )}
            </div>
            {selectedParty && (
              <span className="text-[12.5px] font-semibold text-[#5b2149]">
                {selectedParty.city}
                {selectedParty.phone ? ` · ${selectedParty.phone}` : ''}
              </span>
            )}
          </div>
          <div className="bg-[#c5f0c1] px-3.5 py-1.5 font-semibold text-[13.5px] text-[#113d16] flex flex-wrap items-center justify-between gap-2">
            <span>
              Date {formatDisplayDate(appliedFrom)} To{' '}
              {formatDisplayDate(appliedTo)} Milk Bill
            </span>
            <span className="text-[12px] font-mono tabular-num">
              Entries: {billRows.length}
            </span>
          </div>
        </div>

        {/* Crisp 1px Accounting Grid */}
        <div className="flex-1 min-h-0 border-x border-b border-[#94a3b8] rounded-b-[6px] bg-white flex flex-col overflow-hidden shadow-xs">
          <div className="dairy-scroll flex-1 overflow-auto">
            <table className="w-full border-collapse font-mono text-[13px] min-w-[780px]">
              <thead className="sticky top-0 z-10 bg-[#e2e8f0] text-slate-900">
                <tr className="border-b border-[#94a3b8]">
                  <th className="py-2 px-2 text-left border-r border-[#cbd5e1] w-[5%] font-bold">
                    Sr.
                  </th>
                  <th className="py-2 px-2 text-left border-r border-[#cbd5e1] w-[13%] font-bold">
                    Date
                  </th>
                  <th className="py-2 px-2 text-center border-r border-[#cbd5e1] w-[7%] font-bold">
                    Tunk
                  </th>
                  <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[10%] font-bold">
                    Litre
                  </th>
                  <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[7%] font-bold">
                    Fat
                  </th>
                  <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[8%] font-bold">
                    LR
                  </th>
                  <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[7%] font-bold">
                    SNF
                  </th>
                  <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[9%] font-bold">
                    K.Fat
                  </th>
                  <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[11%] font-bold">
                    Rate
                  </th>
                  <th className="py-2 px-2 text-right border-r border-[#cbd5e1] w-[15%] font-bold">
                    Amount
                  </th>
                  <th className="py-2 px-2 text-center w-[8%] font-bold">Type</th>
                </tr>
              </thead>
              <tbody>
                {billRows.map((row, idx) => {
                  const isActive = idx === activeRowIdx;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => setActiveRowIdx(idx)}
                      className={`h-[28px] cursor-pointer tabular-num border-b border-[#e2e8f0] transition-colors ${
                        isActive
                          ? 'bg-[#0a58a8] text-white font-semibold'
                          : idx % 2 === 0
                            ? 'bg-white hover:bg-[#edf5ff] text-slate-900'
                            : 'bg-[#f8fafc] hover:bg-[#edf5ff] text-slate-900'
                      }`}
                    >
                      <td className="px-2 text-left border-r border-[#e2e8f0]">
                        {idx + 1}
                      </td>
                      <td className="px-2 text-left border-r border-[#e2e8f0]">
                        {formatDisplayDate(row.date)}
                      </td>
                      <td className="px-2 text-center border-r border-[#e2e8f0]">
                        {row.shift === 'Morning' ? 'M' : 'E'}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {row.litre.toFixed(1)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {row.fat.toFixed(1)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {row.lr.toFixed(1)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {row.snf.toFixed(1)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {row.kFat.toFixed(2)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {row.rate.toFixed(2)}
                      </td>
                      <td className="px-2 text-right border-r border-[#e2e8f0]">
                        {row.amount.toFixed(2)}
                      </td>
                      <td className="px-2 text-center font-bold">
                        {row.milkType}
                      </td>
                    </tr>
                  );
                })}

                {billRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={11}
                      className="py-10 text-center font-sans text-slate-600 bg-slate-50"
                    >
                      No {billKind === 'purchase' ? 'Milk Purchase' : 'Milk Sale'}{' '}
                      entries found for{' '}
                      <strong className="text-slate-900">
                        {selectedParty
                          ? `${selectedParty.code} : ${selectedParty.name}`
                          : 'selected party'}
                      </strong>{' '}
                      between {formatDisplayDate(appliedFrom)} and{' '}
                      {formatDisplayDate(appliedTo)}.
                    </td>
                  </tr>
                )}
              </tbody>

              {/* Dynamic Accounting Totals Footer with Automatic Payment Deduction */}
              <tfoot>
                {totals.previousBalance !== 0 && (
                  <tr className="bg-[#f8fafc] border-t border-[#cbd5e1] font-semibold text-slate-800 tabular-num h-[28px]">
                    <td colSpan={9} className="px-3 text-right font-sans">
                      Previous Balance :
                    </td>
                    <td className="px-2 text-right">
                      {totals.previousBalance.toFixed(2)}
                    </td>
                    <td />
                  </tr>
                )}
                <tr className="bg-[#f1f5f9] border-t-2 border-[#64748b] font-bold text-slate-950 tabular-num h-[30px]">
                  <td colSpan={3} className="px-3 text-right font-sans">
                    Total Milk Amount :
                  </td>
                  <td className="px-2 text-right">{totals.litre.toFixed(1)}</td>
                  <td colSpan={3} />
                  <td className="px-2 text-right">{totals.kFat.toFixed(2)}</td>
                  <td />
                  <td className="px-2 text-right">
                    {totals.totalMilkAmount.toFixed(2)}
                  </td>
                  <td />
                </tr>
                <tr className="bg-[#fff8f8] border-t border-[#cbd5e1] font-semibold text-slate-900 tabular-num h-[29px]">
                  <td colSpan={9} className="px-3 text-right font-sans">
                    <span>Less: Total Payment / Advance Paid :</span>
                    {(totals.paymentEntriesTotal > 0 ||
                      totals.cashAdvancesTotal > 0) && (
                      <span className="ml-2 text-[11.5px] font-normal text-slate-600">
                        (Payments ₹{totals.paymentEntriesTotal.toFixed(2)} +
                        Advances ₹{totals.cashAdvancesTotal.toFixed(2)})
                      </span>
                    )}
                  </td>
                  <td className="px-2 text-right font-bold text-[#b91c1c]">
                    - {totals.totalPaidAmount.toFixed(2)}
                  </td>
                  <td />
                </tr>
                <tr className="bg-[#eef4ff] border-t border-[#94a3b8] font-extrabold text-slate-950 tabular-num h-[34px]">
                  <td colSpan={9} className="px-3 text-right font-sans">
                    Net Payable / Remaining Balance :
                  </td>
                  <td className="px-2 text-right text-[#0026b8] text-[15.5px]">
                    {totals.netPay.toFixed(2)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* Bottom Solid Red Keyboard Shortcut Bar */}
      <footer className="no-print h-[34px] bg-[#c91414] text-white font-mono font-bold text-[13.5px] sm:text-[14.5px] flex items-center justify-center gap-6 sm:gap-16 px-4 shrink-0 border-t border-[#991b1b]">
        <button
          type="button"
          onClick={() => window.print()}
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
      </footer>
    </div>
  );
};
