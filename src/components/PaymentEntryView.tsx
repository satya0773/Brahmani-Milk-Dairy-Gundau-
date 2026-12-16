import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CashAdvance,
  MilkEntry,
  Party,
  PaymentMode,
  PaymentRecord,
  Trader,
} from '../types/dairy';
import { formatDisplayDate } from '../utils/dairyMath';
import {
  computePartyDynamicBalance,
  findUnifiedPartyByCode,
  getTodayIsoDate,
  getUnifiedParties,
  normalizeCode,
} from '../utils/ledgerMath';

interface PaymentEntryViewProps {
  dairyName: string;
  parties: Party[];
  traders: Trader[];
  entries: MilkEntry[];
  payments: PaymentRecord[];
  cashAdvances: CashAdvance[];
  onSavePayment: (payment: PaymentRecord) => void;
  onDeletePayment: (id: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const PAYMENT_MODES: PaymentMode[] = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Feed/Advance Deduction',
];

export const PaymentEntryView: React.FC<PaymentEntryViewProps> = ({
  dairyName,
  parties,
  traders,
  entries,
  payments,
  cashAdvances,
  onSavePayment,
  onDeletePayment,
  onNotify,
}) => {
  const [date, setDate] = useState<string>(() => getTodayIsoDate());
  const [partyCodeInput, setPartyCodeInput] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mode, setMode] = useState<PaymentMode>('Cash');
  const [amountInput, setAmountInput] = useState('');
  const [remark, setRemark] = useState('');

  // Recent payments filters
  const [filterParty, setFilterParty] = useState('');
  const [filterDate, setFilterDate] = useState('');

  // Refs for smooth Enter-key keyboard navigation
  const dateRef = useRef<HTMLInputElement>(null);
  const partyCodeRef = useRef<HTMLInputElement>(null);
  const modeRef = useRef<HTMLSelectElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const remarkRef = useRef<HTMLInputElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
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

  const matchedParty = useMemo(
    () => findUnifiedPartyByCode(partyCodeInput, parties, traders),
    [partyCodeInput, parties, traders]
  );

  const dropdownSuggestions = useMemo(() => {
    const q = partyCodeInput.trim().toLowerCase();
    if (!q) return unifiedParties;
    return unifiedParties.filter(
      (u) =>
        u.code.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q) ||
        u.partyType.toLowerCase().includes(q)
    );
  }, [unifiedParties, partyCodeInput]);

  // Live dynamic ledger balance for the matched party
  const liveBalance = useMemo(() => {
    if (!matchedParty) {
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
      partyCode: matchedParty.code,
      parties,
      traders,
      entries,
      payments,
      cashAdvances,
      billKind: 'all',
      paymentScope: 'all',
    });
  }, [matchedParty, parties, traders, entries, payments, cashAdvances]);

  const parsedEnteredAmount = useMemo(() => {
    const n = parseFloat(amountInput);
    return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : 0;
  }, [amountInput]);

  const newRemainingBill = useMemo(
    () => Number((liveBalance.remainingBill - parsedEnteredAmount).toFixed(2)),
    [liveBalance.remainingBill, parsedEnteredAmount]
  );

  // Filtered recent payments sorted newest first
  const filteredPayments = useMemo(() => {
    const q = filterParty.trim().toLowerCase();
    return [...payments]
      .filter((p) => {
        if (filterDate && p.date !== filterDate) return false;
        if (q) {
          const codeMatch = p.partyCode.toLowerCase().includes(q);
          const nameMatch = p.partyName.toLowerCase().includes(q);
          const modeMatch = p.mode.toLowerCase().includes(q);
          if (!codeMatch && !nameMatch && !modeMatch) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      );
  }, [payments, filterParty, filterDate]);

  const filteredPaymentsTotal = useMemo(
    () => filteredPayments.reduce((sum, p) => sum + p.amount, 0),
    [filteredPayments]
  );

  const resolvePartyTypeLabel = (pay: PaymentRecord): string => {
    if (pay.partyType) return pay.partyType;
    const found = findUnifiedPartyByCode(pay.partyCode, parties, traders);
    return found?.partyType ?? 'Customer/Farmer';
  };

  const handleReset = () => {
    setDate(getTodayIsoDate());
    setPartyCodeInput('');
    setMode('Cash');
    setAmountInput('');
    setRemark('');
    setDropdownOpen(false);
    partyCodeRef.current?.focus();
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (!matchedParty) {
      onNotify(
        'Enter a valid Party Code (Customer/Farmer or Trader) first.',
        'error'
      );
      partyCodeRef.current?.focus();
      return;
    }

    const amt = parseFloat(amountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      onNotify('Enter a valid payment amount greater than ₹0.', 'error');
      amountRef.current?.focus();
      return;
    }

    const direction: 'paid' | 'received' =
      matchedParty.partyType === 'Trader' ? 'received' : 'paid';

    const record: PaymentRecord = {
      id: `pay-${Date.now()}`,
      date: date || getTodayIsoDate(),
      partyCode: matchedParty.code,
      partyName: matchedParty.name,
      partyType: matchedParty.partyType,
      direction,
      amount: Number(amt.toFixed(2)),
      mode,
      note: remark.trim() || `${mode} payment`,
      createdAt: new Date().toISOString(),
    };

    onSavePayment(record);
    setAmountInput('');
    setRemark('');
    setDropdownOpen(false);
    // Keep party selected briefly or focus Party Code for rapid next entry
    setTimeout(() => {
      partyCodeRef.current?.focus();
      partyCodeRef.current?.select();
    }, 20);
  };

  const handleEnterAdvance = (
    e: React.KeyboardEvent,
    nextRef: React.RefObject<HTMLElement | null>,
    extraAction?: () => void
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (extraAction) extraAction();
      nextRef.current?.focus();
    }
  };

  const handlePartyCodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!matchedParty && dropdownSuggestions.length > 0) {
        setPartyCodeInput(dropdownSuggestions[0].code);
      }
      setDropdownOpen(false);
      modeRef.current?.focus();
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#a8cfc4] rounded-[8px] shadow-xs lg:overflow-hidden">
      {/* Crisp Full-Width ERP Module Header */}
      <div className="no-print bg-[#0f5c4c] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-[#0a4438]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-[5px] bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4 text-[#86efac]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-bold text-[15.5px] leading-tight tracking-tight whitespace-nowrap">
              Payment Entry &amp; Auto Bill Deduction
            </h2>
            <p className="text-[11.5px] text-[#c7ece2] leading-tight truncate">
              Record payments for Farmers, Customers &amp; Traders — bills
              update automatically in real time
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[12px] text-[#d1fae5] font-medium whitespace-nowrap">
          <span>Enter key navigates fields → Save</span>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 p-3 sm:p-3.5 bg-[#f4faf8] flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        {/* TOP SECTION: Payment Entry Form (Left) + Live Bill Summary Box (Right) */}
        <div className="no-print grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-3 shrink-0">
          {/* Left: Entry Form Card */}
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-[#c2ddd5] rounded-[7px] p-3.5 flex flex-col gap-2.5 shadow-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Date (defaults to today) */}
              <div>
                <label
                  htmlFor="pay-entry-date"
                  className="block text-[12px] font-bold text-[#0b3d33] mb-1"
                >
                  Date
                </label>
                <input
                  id="pay-entry-date"
                  ref={dateRef}
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  onKeyDown={(e) => handleEnterAdvance(e, partyCodeRef)}
                  className="erp-input w-full h-[34px] px-2.5 text-[13.5px] font-medium tabular-num"
                />
              </div>

              {/* Party Code with instant auto-fill & quick picker */}
              <div ref={pickerRef} className="relative">
                <label
                  htmlFor="pay-entry-code"
                  className="block text-[12px] font-bold text-[#0b3d33] mb-1"
                >
                  Party Code (Customer / Farmer / Trader)
                </label>
                <div className="flex items-stretch">
                  <input
                    id="pay-entry-code"
                    ref={partyCodeRef}
                    type="text"
                    value={partyCodeInput}
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setPartyCodeInput(e.target.value);
                      setDropdownOpen(true);
                    }}
                    onKeyDown={handlePartyCodeKeyDown}
                    placeholder="Type code (e.g. 74, 6, TRD0001)..."
                    autoComplete="off"
                    className="erp-input flex-1 min-w-0 h-[34px] px-2.5 text-[13.5px] font-bold text-[#0033cc] rounded-r-none border-r-0"
                  />
                  <button
                    type="button"
                    onClick={() => setDropdownOpen((o) => !o)}
                    aria-label="Browse parties and traders"
                    className="h-[34px] px-2.5 bg-[#edf7f4] hover:bg-[#daf0ea] border border-[#9cc2b8] rounded-r-[5px] text-[#0b3d33] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>

                {dropdownOpen && (
                  <ul className="dairy-scroll absolute left-0 right-0 top-[60px] max-h-52 overflow-y-auto bg-white border border-[#7bb5a5] rounded-[6px] shadow-lg z-40 text-[13px]">
                    {dropdownSuggestions.map((u) => (
                      <li key={`${u.partyType}-${u.id}`}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setPartyCodeInput(u.code);
                            setDropdownOpen(false);
                            modeRef.current?.focus();
                          }}
                          className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                            matchedParty &&
                            normalizeCode(matchedParty.code) ===
                              normalizeCode(u.code)
                              ? 'bg-[#0f5c4c] text-white font-semibold'
                              : 'hover:bg-[#eaf7f3] text-slate-900'
                          }`}
                        >
                          <span className="truncate">
                            <strong className="font-mono">{u.code}</strong> —{' '}
                            {u.name}
                          </span>
                          <span
                            className={`text-[11px] px-1.5 py-0.5 rounded shrink-0 font-semibold ${
                              u.partyType === 'Trader'
                                ? 'bg-[#fef3c7] text-[#92400e]'
                                : 'bg-[#dcfce7] text-[#166534]'
                            }`}
                          >
                            {u.partyType}
                          </span>
                        </button>
                      </li>
                    ))}
                    {dropdownSuggestions.length === 0 && (
                      <li className="px-3 py-2.5 text-slate-500 text-center">
                        No matching Customer/Farmer or Trader found.
                      </li>
                    )}
                  </ul>
                )}
              </div>
            </div>

            {/* Auto-Filled Party Identity Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr] gap-2.5 bg-[#f2faf7] border border-[#cde3dc] rounded-[6px] px-3 py-2">
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Party Name
                </span>
                <div className="font-bold text-[14px] text-slate-900 truncate mt-0.5">
                  {matchedParty ? (
                    <>
                      {matchedParty.name}
                      <span className="font-normal text-[12px] text-slate-500 ml-1.5">
                        ({matchedParty.city})
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-400 font-medium">
                      Auto-fills when Party Code is entered
                    </span>
                  )}
                </div>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Party Type
                </span>
                <div className="mt-0.5">
                  {matchedParty ? (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-[4px] text-[12px] font-bold border ${
                        matchedParty.partyType === 'Trader'
                          ? 'bg-[#fef3c7] text-[#92400e] border-[#fcd34d]'
                          : 'bg-[#dcfce7] text-[#166534] border-[#86efac]'
                      }`}
                    >
                      {matchedParty.partyType} ({matchedParty.subLabel})
                    </span>
                  ) : (
                    <span className="text-[13px] text-slate-400">—</span>
                  )}
                </div>
              </div>
            </div>

            {/* Payment Mode & Payment Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="pay-entry-mode"
                  className="block text-[12px] font-bold text-[#0b3d33] mb-1"
                >
                  Payment Mode
                </label>
                <select
                  id="pay-entry-mode"
                  ref={modeRef}
                  value={mode}
                  onChange={(e) => setMode(e.target.value as PaymentMode)}
                  onKeyDown={(e) => handleEnterAdvance(e, amountRef)}
                  className="erp-input w-full h-[34px] px-2.5 text-[13.5px] font-medium"
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="pay-entry-amount"
                    className="text-[12px] font-bold text-[#0b3d33]"
                  >
                    Payment Amount (₹)
                  </label>
                  {matchedParty && liveBalance.remainingBill > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAmountInput(liveBalance.remainingBill.toFixed(2));
                        remarkRef.current?.focus();
                      }}
                      className="text-[11px] font-semibold text-[#0033cc] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Fill Full (₹{liveBalance.remainingBill.toFixed(2)})
                    </button>
                  )}
                </div>
                <input
                  id="pay-entry-amount"
                  ref={amountRef}
                  type="number"
                  step="0.01"
                  min="0"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  onKeyDown={(e) => handleEnterAdvance(e, remarkRef)}
                  placeholder="0.00"
                  className="erp-input w-full h-[34px] px-2.5 text-[14.5px] font-bold text-right tabular-num text-[#0f5c4c]"
                />
              </div>
            </div>

            {/* Remark & Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5 items-end">
              <div>
                <label
                  htmlFor="pay-entry-remark"
                  className="block text-[12px] font-bold text-[#0b3d33] mb-1"
                >
                  Remark
                </label>
                <input
                  id="pay-entry-remark"
                  ref={remarkRef}
                  type="text"
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  onKeyDown={(e) => handleEnterAdvance(e, saveBtnRef)}
                  placeholder="Bill settlement, UPI Ref, Cattle feed note..."
                  className="erp-input w-full h-[34px] px-2.5 text-[13.5px]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  ref={saveBtnRef}
                  type="submit"
                  className="erp-btn-primary h-[34px] px-4 rounded-[5px] font-semibold text-[13.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[#1565c0] focus:ring-offset-1"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span>Save Payment</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="erp-btn-secondary h-[34px] px-3 rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0 text-[#0f5c4c]" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </form>

          {/* Right: Live Bill Deduction Summary Box (Before Saving) */}
          <section className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden flex flex-col shadow-xs">
            <div className="bg-gradient-to-r from-[#0d4f8b] to-[#1565c0] px-3.5 py-2 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <CreditCard className="w-4 h-4 text-[#bae6fd] shrink-0" />
                <h3 className="font-bold text-[13.5px] truncate">
                  Live Bill Summary{' '}
                  {matchedParty ? `— [${matchedParty.code}] ${matchedParty.name}` : ''}
                </h3>
              </div>
              {matchedParty && (
                <span className="text-[11px] font-semibold bg-white/15 px-2 py-0.5 rounded whitespace-nowrap">
                  Live Auto-Calc
                </span>
              )}
            </div>

            <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5 bg-[#fafdfb]">
              <div className="space-y-1.5 text-[13.5px] tabular-num">
                {liveBalance.previousBalance !== 0 && (
                  <div className="flex items-center justify-between py-0.5 text-slate-600 text-[12.5px]">
                    <span>Previous / Opening Balance</span>
                    <span className="font-semibold text-slate-800">
                      ₹ {liveBalance.previousBalance.toFixed(2)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between py-1 border-b border-[#e5f1ed]">
                  <span className="font-medium text-slate-700">
                    Total Milk Amount
                  </span>
                  <strong className="text-[14.5px] text-slate-950">
                    ₹ {liveBalance.totalMilkAmount.toFixed(2)}
                  </strong>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-[#e5f1ed]">
                  <div>
                    <span className="font-medium text-slate-700 block">
                      Already Paid Amount
                    </span>
                    {matchedParty &&
                      liveBalance.cashAdvancesTotal > 0 &&
                      liveBalance.paymentEntriesTotal > 0 && (
                        <span className="text-[11px] text-slate-500">
                          Payments ₹{liveBalance.paymentEntriesTotal.toFixed(2)}{' '}
                          + Advances ₹{liveBalance.cashAdvancesTotal.toFixed(2)}
                        </span>
                      )}
                  </div>
                  <strong className="text-[14.5px] text-[#b91c1c]">
                    - ₹ {liveBalance.totalPaidAmount.toFixed(2)}
                  </strong>
                </div>

                <div className="flex items-center justify-between py-1.5 bg-[#eef5ff] border border-[#c7dcfa] rounded-[5px] px-2.5">
                  <span className="font-bold text-[#1e3a8a]">
                    Current Remaining Bill
                  </span>
                  <strong className="text-[15.5px] text-[#0033cc]">
                    ₹ {liveBalance.remainingBill.toFixed(2)}
                  </strong>
                </div>

                {parsedEnteredAmount > 0 && (
                  <div className="flex items-center justify-between px-2.5 text-[12.5px] text-[#0f5c4c] font-semibold">
                    <span>Less: Entered Payment ({mode})</span>
                    <span>- ₹ {parsedEnteredAmount.toFixed(2)}</span>
                  </div>
                )}

                <div
                  className={`flex items-center justify-between py-2 px-2.5 rounded-[5px] border ${
                    matchedParty && newRemainingBill <= 0
                      ? 'bg-[#ecfdf5] border-[#6ee7b7]'
                      : 'bg-[#fefce8] border-[#e5d98a]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {matchedParty && newRemainingBill <= 0 && (
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                    )}
                    <span className="font-extrabold text-[13.5px] text-slate-900">
                      New Remaining Bill
                    </span>
                  </div>
                  <strong
                    className={`text-[16px] font-extrabold ${
                      matchedParty && newRemainingBill <= 0
                        ? 'text-[#047857]'
                        : 'text-[#b91c1c]'
                    }`}
                  >
                    ₹ {newRemainingBill.toFixed(2)}
                  </strong>
                </div>
              </div>

              <div className="text-[11.5px] text-slate-500 border-t border-[#e5f1ed] pt-1.5">
                Formula: (Previous Balance + Total Milk Amount) − Total Paid
                Amount
              </div>
            </div>
          </section>
        </div>

        {/* BOTTOM SECTION: Recent Payments Register with Filter & Delete */}
        <section className="print-area flex-1 min-h-[220px] lg:min-h-0 bg-white border border-[#b4d4ca] rounded-[7px] flex flex-col overflow-hidden shadow-xs">
          {/* Print Header */}
          <div className="hidden print:block text-center py-2 border-b border-slate-400">
            <div className="font-bold text-[17px]">{dairyName}</div>
            <div className="text-[13px] font-semibold">
              Payment Entry Register
            </div>
          </div>

          <div className="bg-[#126b58] px-3.5 py-2 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5">
              <h3 className="font-bold text-[14px] whitespace-nowrap">
                Recent Payments ({filteredPayments.length})
              </h3>
              <span className="text-[13px] font-bold text-[#fef08a] tabular-num whitespace-nowrap">
                Total Paid: ₹ {filteredPaymentsTotal.toFixed(2)}
              </span>
            </div>

            {/* Filter by Party Code/Name and Date */}
            <div className="no-print flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={filterParty}
                  onChange={(e) => setFilterParty(e.target.value)}
                  placeholder="Filter Party Code / Name..."
                  className="erp-input h-[28px] pl-7 pr-2.5 text-[12.5px] w-[190px]"
                />
              </div>

              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                aria-label="Filter by payment date"
                className="erp-input h-[28px] px-2 text-[12.5px] tabular-num"
              />

              {(filterParty || filterDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterParty('');
                    setFilterDate('');
                  }}
                  className="h-[28px] px-2 rounded-[4px] bg-white/15 hover:bg-white/25 text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => window.print()}
                className="h-[28px] px-2.5 rounded-[4px] bg-white text-[#0b4a3d] hover:bg-[#ecfdf5] text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>

          <div className="dairy-scroll flex-1 overflow-auto">
            <table className="w-full border-collapse text-[13px] min-w-[760px]">
              <thead className="sticky top-0 z-10 bg-[#e2f3ee] text-[#093d32] border-b border-[#b4d4ca]">
                <tr>
                  <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8e0d8] w-[5%]">
                    Sr.
                  </th>
                  <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8e0d8] w-[11%]">
                    Date
                  </th>
                  <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8e0d8] w-[9%]">
                    Code
                  </th>
                  <th className="py-2 px-3 text-left font-bold border-r border-[#c8e0d8] w-[22%]">
                    Party Name
                  </th>
                  <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8e0d8] w-[13%]">
                    Party Type
                  </th>
                  <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8e0d8] w-[14%]">
                    Mode
                  </th>
                  <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8e0d8] w-[12%]">
                    Amount (₹)
                  </th>
                  <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8e0d8]">
                    Remark
                  </th>
                  <th className="no-print py-2 px-2 text-center font-bold w-[7%]">
                    Delete
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.map((pay, idx) => {
                  const pType = resolvePartyTypeLabel(pay);
                  return (
                    <tr
                      key={pay.id}
                      onClick={() => setPartyCodeInput(pay.partyCode)}
                      className={`h-[33px] border-b border-[#e4f0ec] cursor-pointer transition-colors ${
                        idx % 2 === 0
                          ? 'bg-white hover:bg-[#edf8f5]'
                          : 'bg-[#f7fcfb] hover:bg-[#e5f5f0]'
                      }`}
                    >
                      <td className="px-2.5 text-center tabular-num text-slate-600 border-r border-[#ebf4f1]">
                        {idx + 1}
                      </td>
                      <td className="px-2.5 text-center tabular-num border-r border-[#ebf4f1] whitespace-nowrap">
                        {formatDisplayDate(pay.date)}
                      </td>
                      <td className="px-2.5 text-center font-mono font-bold text-[#0033cc] border-r border-[#ebf4f1]">
                        {pay.partyCode}
                      </td>
                      <td className="px-3 text-left font-semibold text-slate-900 border-r border-[#ebf4f1]">
                        {pay.partyName}
                      </td>
                      <td className="px-2.5 text-center border-r border-[#ebf4f1] whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-[4px] text-[11.5px] font-semibold ${
                            pType === 'Trader'
                              ? 'bg-[#fef3c7] text-[#92400e]'
                              : 'bg-[#dcfce7] text-[#166534]'
                          }`}
                        >
                          {pType}
                        </span>
                      </td>
                      <td className="px-2.5 text-left font-medium text-slate-700 border-r border-[#ebf4f1] whitespace-nowrap">
                        {pay.mode}
                      </td>
                      <td className="px-2.5 text-right font-bold text-[#0f5c4c] tabular-num border-r border-[#ebf4f1]">
                        {pay.amount.toFixed(2)}
                      </td>
                      <td className="px-2.5 text-left text-slate-600 border-r border-[#ebf4f1] truncate max-w-[180px]">
                        {pay.note}
                      </td>
                      <td
                        className="no-print px-2 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onDeletePayment(pay.id)}
                          title="Delete payment and recalculate balance"
                          aria-label={`Delete payment for ${pay.partyName}`}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-[4px] text-slate-500 hover:bg-[#fee2e2] hover:text-[#b91c1c] cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredPayments.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="py-10 text-center text-slate-500 text-[13.5px]"
                    >
                      No payment entries match the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
