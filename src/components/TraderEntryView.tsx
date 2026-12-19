import React, { useMemo, useRef, useState } from 'react';
import {
  Handshake,
  Pencil,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import { DAIRY_AREAS } from '../db/seedData';
import type {
  PartyRateMode,
  RateCalculationType,
  Trader,
} from '../types/dairy';
import { handleFormEnterNavigation } from '../utils/keyboardNav';
import { formatFatRateUnit } from '../utils/rateResolver';

interface TraderEntryViewProps {
  traders: Trader[];
  onSaveTrader: (trader: Trader, isUpdate: boolean) => void;
  onDeleteTrader: (id: string) => void;
  onOpenRateSetup?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

interface TraderFormState {
  traderType: Trader['traderType'];
  code: string;
  name: string;
  mobile: string;
  address: string;
  area: string;
  remarks: string;
  rateMode: PartyRateMode;
  customRateType: RateCalculationType;
  customRateValue: string;
}

function getNextTraderCode(traders: Trader[]): string {
  let maxNum = 0;
  for (const t of traders) {
    const match = /(\d+)$/.exec(t.code);
    if (match) {
      maxNum = Math.max(maxNum, parseInt(match[1], 10));
    }
  }
  return `TRD${String(maxNum + 1).padStart(4, '0')}`;
}

export const TraderEntryView: React.FC<TraderEntryViewProps> = ({
  traders,
  onSaveTrader,
  onDeleteTrader,
  onOpenRateSetup,
  onNotify,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const formRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);

  const [form, setForm] = useState<TraderFormState>({
    traderType: 'Trader',
    code: 'TRD0001',
    name: '',
    mobile: '',
    address: '',
    area: '',
    remarks: '',
    rateMode: 'common',
    customRateType: 'fixed',
    customRateValue: '',
  });

  const filteredTraders = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const sorted = [...traders].sort((a, b) => a.code.localeCompare(b.code));
    if (!q) return sorted;
    return sorted.filter(
      (t) =>
        t.code.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.mobile.toLowerCase().includes(q) ||
        t.area.toLowerCase().includes(q)
    );
  }, [traders, searchFilter]);

  const handleReset = () => {
    setSelectedId(null);
    setSearchFilter('');
    setSearchOpen(false);
    setForm({
      traderType: 'Trader',
      code: getNextTraderCode(traders),
      name: '',
      mobile: '',
      address: '',
      area: '',
      remarks: '',
      rateMode: 'common',
      customRateType: 'fixed',
      customRateValue: '',
    });
  };

  const handleSelectRow = (trader: Trader) => {
    setSelectedId(trader.id);
    const mode: PartyRateMode =
      trader.rateMode === 'custom' ? 'custom' : 'common';
    setForm({
      traderType: trader.traderType,
      code: trader.code,
      name: trader.name,
      mobile: trader.mobile,
      address: trader.address,
      area: trader.area,
      remarks: trader.remarks,
      rateMode: mode,
      customRateType: trader.customRateType ?? 'fixed',
      customRateValue:
        trader.customRateValue && trader.customRateValue > 0
          ? String(trader.customRateValue)
          : '',
    });
  };

  const handleCodeSearch = () => {
    const code = form.code.trim().toLowerCase();
    if (!code) {
      setSearchOpen((prev) => !prev);
      return;
    }
    const found = traders.find((t) => t.code.toLowerCase() === code);
    if (found) {
      handleSelectRow(found);
      onNotify(`Loaded ${found.code} — ${found.name}.`, 'info');
    } else {
      onNotify(`No trader found with code "${form.code}". Ready to add new.`, 'info');
    }
  };

  const handleSave = (forceUpdate = false) => {
    const code = form.code.trim();
    const name = form.name.trim();
    if (!code) {
      onNotify('Please enter a Trader Code.', 'error');
      return;
    }
    if (!name) {
      onNotify('Please enter a Trader Name.', 'error');
      return;
    }

    const existingById = selectedId
      ? traders.find((t) => t.id === selectedId)
      : undefined;
    const existingByCode = traders.find(
      (t) => t.code.toLowerCase() === code.toLowerCase()
    );

    if (forceUpdate && !existingById && !existingByCode) {
      onNotify('Select a trader from the Trader List first to edit.', 'info');
      return;
    }

    const isCustom = form.rateMode === 'custom';
    const parsedCustomVal = parseFloat(form.customRateValue) || 0;
    if (isCustom && parsedCustomVal <= 0) {
      onNotify(
        'Enter a valid Custom Rate greater than 0, or switch Rate Mode to Common Rate.',
        'error'
      );
      return;
    }

    const targetExisting = existingById ?? existingByCode;

    const trader: Trader = {
      id: targetExisting ? targetExisting.id : `trd-${Date.now()}`,
      code,
      traderType: form.traderType,
      name,
      mobile: form.mobile.trim(),
      address: form.address.trim(),
      area: form.area,
      remarks: form.remarks.trim(),
      rateMode: isCustom ? 'custom' : 'common',
      customRateType: isCustom ? form.customRateType : undefined,
      customRateValue: isCustom ? Number(parsedCustomVal.toFixed(2)) : undefined,
      createdAt: targetExisting
        ? targetExisting.createdAt
        : new Date().toISOString(),
    };

    onSaveTrader(trader, Boolean(targetExisting));
    setSelectedId(null);
    setForm({
      traderType: 'Trader',
      code: getNextTraderCode(targetExisting ? traders : [...traders, trader]),
      name: '',
      mobile: '',
      address: '',
      area: '',
      remarks: '',
      rateMode: 'common',
      customRateType: 'fixed',
      customRateValue: '',
    });
  };

  const handleDelete = () => {
    if (!selectedId) {
      onNotify('Click a trader row in the Trader List to delete it.', 'info');
      return;
    }
    onDeleteTrader(selectedId);
    handleReset();
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#c8d8eb] rounded-[8px] shadow-xs overflow-hidden">
      {/* Crisp Professional Module Header */}
      <div className="no-print bg-[#0b3a78] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Handshake className="w-5 h-5 text-[#93c5fd] shrink-0" />
          <h2 className="font-bold text-[16px] tracking-tight whitespace-nowrap">
            Trader Entry
          </h2>
          <span className="hidden sm:inline text-[12px] text-[#bfdbfe] whitespace-nowrap">
            · {traders.length} Registered Traders
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {searchOpen && (
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filter code, name, mobile, area..."
                className="erp-input h-[30px] flex-1 sm:w-56 px-2.5 text-[13px]"
                autoFocus
              />
              {searchFilter && (
                <button
                  type="button"
                  onClick={() => setSearchFilter('')}
                  className="px-2.5 h-[30px] text-[12px] font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded-[4px] cursor-pointer whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          )}
          {onOpenRateSetup && (
            <button
              type="button"
              onClick={onOpenRateSetup}
              className="px-3 h-[30px] rounded-[5px] bg-white/15 hover:bg-white/25 text-white border border-white/25 font-semibold text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5 shrink-0" />
              <span>Rate Setup</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 p-3 sm:p-3.5 bg-[#f7faff] flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        {/* 2-Column Responsive Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[43%_1fr] gap-3.5 lg:overflow-hidden">
          {/* Left Form Panel */}
          <div
            ref={formRef}
            onKeyDown={(e) =>
              handleFormEnterNavigation(e, formRef.current, saveBtnRef.current)
            }
            className="bg-white border border-[#c8d8eb] rounded-[7px] p-3.5 flex flex-col gap-2.5 overflow-y-auto dairy-scroll"
          >
            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#102f5c]">
                Trader Type :
              </label>
              <select
                value={form.traderType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    traderType: e.target.value as Trader['traderType'],
                  })
                }
                className="erp-input h-[34px] px-2.5 text-[13.5px] font-medium"
              >
                <option value="Trader">Trader</option>
                <option value="Wholesaler">Wholesaler</option>
                <option value="Supplier">Supplier</option>
                <option value="Distributor">Distributor</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#102f5c]">
                Trader Code :
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  data-enter-custom="true"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCodeSearch();
                      window.setTimeout(() => {
                        nameInputRef.current?.focus();
                        nameInputRef.current?.select();
                      }, 0);
                    }
                  }}
                  className="erp-input flex-1 min-w-0 h-[34px] px-2.5 text-[13.5px] font-semibold tabular-num"
                />
                <button
                  type="button"
                  onClick={handleCodeSearch}
                  title="Lookup Trader by Code"
                  aria-label="Lookup Trader by Code"
                  className="erp-btn-primary h-[34px] px-3 rounded-[5px] inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#102f5c]">
                Trader Name :
              </label>
              <input
                ref={nameInputRef}
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Enter Trader Name"
                className="erp-input h-[34px] px-2.5 text-[13.5px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#102f5c]">
                Mobile No. :
              </label>
              <input
                type="text"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                placeholder="Enter Mobile No."
                className="erp-input h-[34px] px-2.5 text-[13.5px] tabular-num"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-start gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#102f5c] sm:pt-1.5">
                Address :
              </label>
              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Enter Address..."
                className="erp-input p-2.5 text-[13.5px] resize-none leading-snug"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#102f5c]">
                Area :
              </label>
              <select
                value={form.area}
                onChange={(e) => setForm({ ...form, area: e.target.value })}
                className="erp-input h-[34px] px-2.5 text-[13.5px]"
              >
                <option value="">Select Area</option>
                {DAIRY_AREAS.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </div>

            {/* Trader Rate Setup */}
            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#102f5c]">
                Rate Mode :
              </label>
              <select
                value={form.rateMode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    rateMode: e.target.value as PartyRateMode,
                  })
                }
                className="erp-input h-[34px] px-2.5 text-[13.5px] font-semibold"
              >
                <option value="common">Common Rate (Global)</option>
                <option value="custom">Custom Rate (Individual)</option>
              </select>
            </div>

            {form.rateMode === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
                <label className="text-[13.5px] font-semibold text-[#6b21a8]">
                  Custom Rate :
                </label>
                <div className="grid grid-cols-[1.15fr_1fr] gap-2">
                  <select
                    value={form.customRateType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        customRateType: e.target.value as RateCalculationType,
                      })
                    }
                    className="erp-input h-[34px] px-2 text-[13px] font-medium"
                  >
                    <option value="fixed">Fixed ₹ / Litre</option>
                    <option value="fat">Fat Rate (₹/Fat)</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.customRateValue}
                    onChange={(e) =>
                      setForm({ ...form, customRateValue: e.target.value })
                    }
                    placeholder={
                      form.customRateType === 'fixed' ? 'e.g. 58.00' : 'e.g. 9.50'
                    }
                    className="erp-input h-[34px] px-2.5 text-[13.5px] text-right font-semibold tabular-num"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#102f5c]">
                Remarks :
              </label>
              <input
                type="text"
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                placeholder="Enter Remarks..."
                className="erp-input h-[34px] px-2.5 text-[13.5px]"
              />
            </div>
          </div>

          {/* Right Trader List Panel */}
          <section className="print-area flex flex-col bg-white border border-[#c8d8eb] rounded-[7px] overflow-hidden min-h-[260px] lg:min-h-0">
            <div className="bg-[#0b3a78] px-3.5 py-2 flex items-center justify-between text-white shrink-0">
              <h3 className="font-bold text-[14.5px] whitespace-nowrap">
                Trader List
              </h3>
              <span className="text-[12px] text-[#bfdbfe] tabular-num whitespace-nowrap">
                Showing {filteredTraders.length} of {traders.length}
              </span>
            </div>

            <div className="dairy-scroll flex-1 overflow-auto">
              <table className="w-full border-collapse text-[13.5px] min-w-[540px]">
                <thead className="sticky top-0 z-10 bg-[#eaf2ff] text-[#102f5c] border-b border-[#c8d8eb]">
                  <tr>
                    <th className="py-2 px-2 text-center font-bold border-r border-[#c8d8eb] w-[8%]">
                      S.No.
                    </th>
                    <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8d8eb] w-[17%]">
                      Code
                    </th>
                    <th className="py-2 px-3 text-left font-bold border-r border-[#c8d8eb] w-[26%]">
                      Name
                    </th>
                    <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8d8eb] w-[19%]">
                      Mobile No.
                    </th>
                    <th className="py-2 px-2 text-center font-bold border-r border-[#c8d8eb] w-[13%]">
                      Type
                    </th>
                    <th className="py-2 px-2.5 text-right font-bold w-[17%]">
                      Rate
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTraders.map((trader, idx) => {
                    const isSelected = trader.id === selectedId;
                    return (
                      <tr
                        key={trader.id}
                        onClick={() => handleSelectRow(trader)}
                        className={`h-[34px] border-b border-[#f1f6fd] cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#fef3c7] font-semibold'
                            : idx % 2 === 0
                              ? 'bg-white hover:bg-[#edf8f5]'
                              : 'bg-[#f7faff] hover:bg-[#e5f5f0]'
                        }`}
                      >
                        <td className="px-2 text-center tabular-num border-r border-[#f7faff] text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="px-2.5 text-left tabular-num font-semibold text-[#0b3a78] border-r border-[#f7faff]">
                          {trader.code}
                        </td>
                        <td className="px-3 text-left font-medium text-slate-900 border-r border-[#f7faff] truncate">
                          {trader.name}
                        </td>
                        <td className="px-2.5 text-right tabular-num border-r border-[#f7faff] text-slate-700">
                          {trader.mobile}
                        </td>
                        <td className="px-2 text-center text-slate-700 border-r border-[#f7faff]">
                          {trader.traderType}
                        </td>
                        <td className="px-2.5 text-right tabular-num whitespace-nowrap">
                          {trader.rateMode === 'custom' &&
                          typeof trader.customRateValue === 'number' &&
                          trader.customRateValue > 0 ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#f3e8ff] text-[#6b21a8] border border-[#d8b4fe] text-[11px] font-bold">
                              <span>Custom</span>
                              <span>
                                {trader.customRateType === 'fat'
                                  ? formatFatRateUnit(trader.customRateValue)
                                  : `₹${trader.customRateValue.toFixed(2)}`}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[#eaf2ff] text-[#0b3a78] border border-[#bfdbfe] text-[11px] font-semibold">
                              Common
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredTraders.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-8 text-center text-slate-500 text-[13.5px]"
                      >
                        No traders match the search filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Bottom Clean Action Buttons (Zero Overflow) */}
        <div className="no-print flex flex-wrap items-center gap-2 pt-1 border-t border-[#cde3dc] shrink-0">
          <button
            ref={saveBtnRef}
            type="button"
            onClick={() => handleSave(false)}
            className="erp-btn-primary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Pencil className="w-4 h-4 shrink-0 text-[#0b3a78]" />
            <span>Edit</span>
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
            onClick={() => setSearchOpen((prev) => !prev)}
            className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Search className="w-4 h-4 shrink-0 text-[#0b3a78]" />
            <span>Search</span>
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
