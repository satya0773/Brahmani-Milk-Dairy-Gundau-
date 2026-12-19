import React, { useMemo, useRef, useState } from 'react';
import {
  IndianRupee,
  Printer,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { DEFAULT_DATE } from '../db/seedData';
import type { CashAdvance, Party } from '../types/dairy';
import { formatDisplayDate } from '../utils/dairyMath';
import { handleFormEnterNavigation } from '../utils/keyboardNav';

interface CashAdvanceViewProps {
  parties: Party[];
  cashAdvances: CashAdvance[];
  onSaveAdvance: (advance: CashAdvance, isUpdate: boolean) => void;
  onDeleteAdvance: (id: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const CashAdvanceView: React.FC<CashAdvanceViewProps> = ({
  parties,
  cashAdvances,
  onSaveAdvance,
  onDeleteAdvance,
  onNotify,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [date, setDate] = useState(DEFAULT_DATE);
  const [partyCode, setPartyCode] = useState(parties[0]?.code ?? '');
  const [category, setCategory] =
    useState<CashAdvance['category']>('Cash Advance');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<CashAdvance['mode']>('Cash');
  const [remarks, setRemarks] = useState('');
  const [filterParty, setFilterParty] = useState('');

  const formRef = useRef<HTMLDivElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);

  const filteredAdvances = useMemo(() => {
    const q = filterParty.trim().toLowerCase();
    return [...cashAdvances]
      .filter((a) => {
        if (!q) return true;
        return (
          a.partyCode.toLowerCase().includes(q) ||
          a.partyName.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [cashAdvances, filterParty]);

  const totalAmount = useMemo(
    () => filteredAdvances.reduce((s, a) => s + a.amount, 0),
    [filteredAdvances]
  );

  const handleReset = () => {
    setSelectedId(null);
    setDate(DEFAULT_DATE);
    setPartyCode(parties[0]?.code ?? '');
    setCategory('Cash Advance');
    setAmount('');
    setMode('Cash');
    setRemarks('');
  };

  const handleSelectRow = (item: CashAdvance) => {
    setSelectedId(item.id);
    setDate(item.date);
    setPartyCode(item.partyCode);
    setCategory(item.category);
    setAmount(String(item.amount));
    setMode(item.mode);
    setRemarks(item.remarks);
  };

  const handleSave = () => {
    const party = parties.find((p) => p.code === partyCode);
    const amt = parseFloat(amount);
    if (!party) {
      onNotify('Please select a Customer / Farmer.', 'error');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      onNotify('Enter a valid amount greater than 0.', 'error');
      return;
    }

    const existing = selectedId
      ? cashAdvances.find((a) => a.id === selectedId)
      : undefined;

    const record: CashAdvance = {
      id: existing ? existing.id : `adv-${Date.now()}`,
      date,
      partyCode: party.code,
      partyName: party.name,
      category,
      amount: Number(amt.toFixed(2)),
      mode,
      remarks: remarks.trim() || `${category} (${mode})`,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    onSaveAdvance(record, Boolean(existing));
    handleReset();
  };

  const handleDelete = () => {
    if (!selectedId) {
      onNotify('Click a row in the register first to delete it.', 'info');
      return;
    }
    onDeleteAdvance(selectedId);
    handleReset();
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#c8d8eb] rounded-[8px] shadow-xs overflow-hidden">
      {/* Clean Zero-Clipping Header Bar */}
      <div className="no-print bg-[#0b3a78] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <IndianRupee className="w-5 h-5 text-[#fde047] shrink-0" />
          <h2 className="font-bold text-[16px] tracking-tight whitespace-nowrap">
            Cash Advance & Feed Deductions
          </h2>
        </div>

        <input
          type="text"
          value={filterParty}
          onChange={(e) => setFilterParty(e.target.value)}
          placeholder="Filter customer or category..."
          className="erp-input h-[30px] w-full sm:w-64 px-2.5 text-[13px]"
        />
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 p-3 sm:p-3.5 bg-[#f7faff] flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[41%_1fr] gap-3.5 lg:overflow-hidden">
          {/* Left Entry Form */}
          <div
            ref={formRef}
            onKeyDown={(e) =>
              handleFormEnterNavigation(e, formRef.current, saveBtnRef.current)
            }
            className="bg-white border border-[#c8d8eb] rounded-[7px] p-3.5 flex flex-col justify-between gap-3 overflow-y-auto dairy-scroll"
          >
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
                <label className="text-[13.5px] font-semibold text-[#102f5c]">
                  Date :
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="erp-input h-[34px] px-2.5 text-[13.5px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
                <label className="text-[13.5px] font-semibold text-[#102f5c]">
                  Customer :
                </label>
                <select
                  value={partyCode}
                  onChange={(e) => setPartyCode(e.target.value)}
                  className="erp-input h-[34px] px-2.5 text-[13.5px] font-medium"
                >
                  {parties.map((p) => (
                    <option key={p.id} value={p.code}>
                      {p.code} — {p.name} ({p.city})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
                <label className="text-[13.5px] font-semibold text-[#102f5c]">
                  Category :
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as CashAdvance['category'])
                  }
                  className="erp-input h-[34px] px-2.5 text-[13.5px]"
                >
                  <option value="Cash Advance">Cash Advance</option>
                  <option value="Cattle Feed">Cattle Feed</option>
                  <option value="Ghee / Product">Ghee / Product</option>
                  <option value="Other Deduction">Other Deduction</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
                <label className="text-[13.5px] font-semibold text-[#102f5c]">
                  Amount (₹) :
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Enter Amount"
                  className="erp-input h-[34px] px-2.5 text-[14px] font-bold tabular-num"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
                <label className="text-[13.5px] font-semibold text-[#102f5c]">
                  Mode :
                </label>
                <select
                  value={mode}
                  onChange={(e) =>
                    setMode(e.target.value as CashAdvance['mode'])
                  }
                  className="erp-input h-[34px] px-2.5 text-[13.5px]"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-start gap-1 sm:gap-2.5">
                <label className="text-[13.5px] font-semibold text-[#102f5c] sm:pt-1.5">
                  Remarks :
                </label>
                <textarea
                  rows={3}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Feed bags, voucher no..."
                  className="erp-input p-2.5 text-[13.5px] resize-none"
                />
              </div>
            </div>

            <div className="bg-[#fefce8] border border-[#e5d98a] rounded-[6px] px-3 py-2 text-[12.5px] text-slate-700 leading-relaxed">
              Deductions recorded here are automatically subtracted on{' '}
              <strong>Customer Bill</strong> and{' '}
              <strong>Monthly Payment Slips</strong>.
            </div>
          </div>

          {/* Right Advance Register Table */}
          <section className="print-area flex flex-col bg-white border border-[#c8d8eb] rounded-[7px] overflow-hidden min-h-[260px] lg:min-h-0">
            <div className="bg-[#0b3a78] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-white shrink-0">
              <h3 className="font-bold text-[14.5px] whitespace-nowrap">
                Cash Advance & Deduction Register
              </h3>
              <span className="font-bold text-[13.5px] text-[#fef08a] tabular-num whitespace-nowrap">
                Total: ₹ {totalAmount.toFixed(2)}
              </span>
            </div>

            <div className="dairy-scroll flex-1 overflow-auto">
              <table className="w-full border-collapse text-[13.5px] min-w-[540px]">
                <thead className="sticky top-0 z-10 bg-[#eaf2ff] text-[#102f5c] border-b border-[#c8d8eb]">
                  <tr>
                    <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8d8eb]">
                      Date
                    </th>
                    <th className="py-2 px-2 text-center font-bold border-r border-[#c8d8eb]">
                      Code
                    </th>
                    <th className="py-2 px-3 text-left font-bold border-r border-[#c8d8eb]">
                      Customer Name
                    </th>
                    <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8d8eb]">
                      Category
                    </th>
                    <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8d8eb]">
                      Amount (₹)
                    </th>
                    <th className="py-2 px-2.5 text-left font-bold">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAdvances.map((item, idx) => (
                    <tr
                      key={item.id}
                      onClick={() => handleSelectRow(item)}
                      className={`h-[33px] border-b border-[#f1f6fd] cursor-pointer transition-colors ${
                        item.id === selectedId
                          ? 'bg-[#fef3c7] font-semibold'
                          : idx % 2 === 0
                            ? 'bg-white hover:bg-[#edf8f5]'
                            : 'bg-[#f7faff] hover:bg-[#e5f5f0]'
                      }`}
                    >
                      <td className="px-2.5 text-center tabular-num border-r border-[#f7faff] whitespace-nowrap">
                        {formatDisplayDate(item.date)}
                      </td>
                      <td className="px-2 text-center font-bold text-[#0b3a78] tabular-num border-r border-[#f7faff]">
                        {item.partyCode}
                      </td>
                      <td className="px-3 text-left font-medium text-slate-900 border-r border-[#f7faff]">
                        {item.partyName}
                      </td>
                      <td className="px-2.5 text-left text-slate-700 border-r border-[#f7faff] whitespace-nowrap">
                        {item.category}
                      </td>
                      <td className="px-2.5 text-right font-bold text-[#b91c1c] tabular-num border-r border-[#f7faff]">
                        {item.amount.toFixed(2)}
                      </td>
                      <td className="px-2.5 text-left text-slate-600 truncate max-w-[180px]">
                        {item.remarks}
                      </td>
                    </tr>
                  ))}
                  {filteredAdvances.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-8 text-center text-slate-500 text-[13.5px]"
                      >
                        No cash advances or deductions recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Bottom Clean Action Buttons */}
        <div className="no-print flex flex-wrap items-center gap-2 pt-1 border-t border-[#cde3dc] shrink-0">
          <button
            ref={saveBtnRef}
            type="button"
            onClick={handleSave}
            className="erp-btn-primary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>{selectedId ? 'Update' : 'Save'}</span>
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="erp-btn-danger px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Delete</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4 shrink-0 text-[#0b3a78]" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ml-auto"
          >
            <RotateCcw className="w-4 h-4 shrink-0 text-[#0b3a78]" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
};
