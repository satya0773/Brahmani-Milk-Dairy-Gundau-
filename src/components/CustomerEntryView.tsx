import React, { useMemo, useRef, useState } from 'react';
import {
  Pencil,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react';
import { DAIRY_AREAS } from '../db/seedData';
import type {
  CustomMilkRateSetting,
  MilkType,
  Party,
  PartyRateMode,
  RateCalculationType,
} from '../types/dairy';
import { handleFormEnterNavigation } from '../utils/keyboardNav';
import { formatFatRateUnit, getEditableCustomRates } from '../utils/rateResolver';

interface CustomerEntryViewProps {
  parties: Party[];
  onSaveParty: (party: Party, isUpdate: boolean) => void;
  onDeleteParty: (id: string) => void;
  onOpenRateSetup?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

interface CustomRateSlotForm {
  rateType: RateCalculationType;
  value: string;
}

type CustomRateFormMap = Record<MilkType, CustomRateSlotForm>;

interface CustomerFormState {
  code: string;
  name: string;
  phone: string;
  city: string;
  role: 'Customer' | 'Farmer' | 'Both';
  defaultMilkType: MilkType;
  rateMode: PartyRateMode;
  customRates: CustomRateFormMap;
  fixedRate: string;
  commission: string;
  openingBalance: string;
}

const MILK_RATE_SLOTS: Array<{
  type: MilkType;
  label: string;
  options: Array<{ value: RateCalculationType; label: string }>;
  placeholders: Partial<Record<RateCalculationType, string>>;
}> = [
  {
    type: 'B',
    label: 'Buffalo (B)',
    options: [
      { value: 'fat', label: 'Fat Rate (₹/Fat)' },
      { value: 'fixed', label: 'Fixed ₹ / Litre' },
    ],
    placeholders: { fat: 'e.g. 9.30', fixed: 'e.g. 58.00' },
  },
  {
    type: 'C',
    label: 'Cow (C)',
    options: [
      { value: 'fat', label: 'Fat Rate (₹/Fat)' },
      { value: 'fixed', label: 'Fixed ₹ / Litre' },
    ],
    placeholders: { fat: 'e.g. 8.50', fixed: 'e.g. 48.00' },
  },
  {
    type: 'SP',
    label: 'Special (SP)',
    options: [
      { value: 'clr', label: 'CLR Rate (₹/CLR)' },
      { value: 'fixed', label: 'Fixed ₹ / Litre' },
    ],
    placeholders: { clr: 'e.g. 0.66', fixed: 'e.g. 22.00' },
  },
];

const createEmptySlots = (): CustomRateFormMap => ({
  B: { rateType: 'fat', value: '' },
  C: { rateType: 'fat', value: '' },
  SP: { rateType: 'clr', value: '' },
});

const createEmptyForm = (): CustomerFormState => ({
  code: '',
  name: '',
  phone: '',
  city: 'Gundau',
  role: 'Both',
  defaultMilkType: 'B',
  rateMode: 'common',
  customRates: createEmptySlots(),
  fixedRate: '',
  commission: '',
  openingBalance: '',
});

const formatCustomSlotBadge = (
  milkType: MilkType,
  setting: CustomMilkRateSetting
): string => {
  if (milkType === 'SP' && setting.rateType === 'clr') {
    return `SP ₹${setting.value.toFixed(2)}/CLR`;
  }
  if (setting.rateType === 'fat') {
    return `${milkType} ${formatFatRateUnit(setting.value)}`;
  }
  return `${milkType} ₹${setting.value.toFixed(2)}/L`;
};

export const CustomerEntryView: React.FC<CustomerEntryViewProps> = ({
  parties,
  onSaveParty,
  onDeleteParty,
  onOpenRateSetup,
  onNotify,
}) => {
  const [form, setForm] = useState<CustomerFormState>(createEmptyForm);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const formRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const saveBtnRef = useRef<HTMLButtonElement>(null);

  const filteredParties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...parties]
      .filter((p) => {
        if (!q) return true;
        return (
          p.code.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          Number(a.code) - Number(b.code) || a.code.localeCompare(b.code)
      );
  }, [parties, searchQuery]);

  const handleReset = () => {
    setSelectedId(null);
    setForm(createEmptyForm());
    setSearchQuery('');
  };

  const handleSelectRow = (party: Party) => {
    setSelectedId(party.id);
    const mode: PartyRateMode = party.rateMode === 'custom' ? 'custom' : 'common';
    const slots = createEmptySlots();
    const resolvedCustom = getEditableCustomRates(party);

    (['B', 'C', 'SP'] as MilkType[]).forEach((mt) => {
      const item = resolvedCustom[mt];
      if (item && item.value > 0) {
        slots[mt] = { rateType: item.rateType, value: String(item.value) };
      }
    });

    if (
      mode === 'custom' &&
      Object.keys(resolvedCustom).length === 0 &&
      party.fixedRate > 0
    ) {
      slots[party.defaultMilkType] = {
        rateType: 'fixed',
        value: String(party.fixedRate),
      };
    }

    setForm({
      code: party.code,
      name: party.name,
      phone: party.phone,
      city: party.city,
      role: party.role,
      defaultMilkType: party.defaultMilkType,
      rateMode: mode,
      customRates: slots,
      fixedRate: party.fixedRate ? String(party.fixedRate) : '',
      commission: party.commission ? String(party.commission) : '',
      openingBalance: party.openingBalance ? String(party.openingBalance) : '',
    });
  };

  const updateCustomSlot = (
    milkType: MilkType,
    patch: Partial<CustomRateSlotForm>
  ) => {
    setForm((prev) => ({
      ...prev,
      customRates: {
        ...prev.customRates,
        [milkType]: {
          ...prev.customRates[milkType],
          ...patch,
        },
      },
    }));
  };

  const handleCodeLookup = () => {
    const code = form.code.trim().toLowerCase();
    if (!code) {
      setSearchOpen((prev) => !prev);
      return;
    }
    const found = parties.find((p) => p.code.toLowerCase() === code);
    if (found) {
      handleSelectRow(found);
      onNotify(`Loaded Customer [${found.code}] ${found.name}.`, 'info');
    } else {
      onNotify(`Code "${form.code}" not found — ready to create new.`, 'info');
    }
  };

  const handleSave = (forceUpdate = false) => {
    const code = form.code.trim();
    const name = form.name.trim();
    if (!code || !name) {
      onNotify('Customer Code and Name are required.', 'error');
      return;
    }

    const existingById = selectedId
      ? parties.find((p) => p.id === selectedId)
      : undefined;
    const existingByCode = parties.find(
      (p) => p.code.toLowerCase() === code.toLowerCase()
    );

    if (forceUpdate && !existingById && !existingByCode) {
      onNotify('Select a customer row from the list first to edit.', 'info');
      return;
    }

    const isCustom = form.rateMode === 'custom';
    const nextCustomRates: Partial<Record<MilkType, CustomMilkRateSetting>> = {};

    if (isCustom) {
      for (const slot of MILK_RATE_SLOTS) {
        const entry = form.customRates[slot.type];
        const raw = entry.value.trim();
        if (!raw) continue;
        const parsed = parseFloat(raw);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          onNotify(
            `Enter a valid positive rate for ${slot.label}, or leave it blank for Common Rate.`,
            'error'
          );
          return;
        }
        nextCustomRates[slot.type] = {
          rateType: entry.rateType,
          value: Number(parsed.toFixed(2)),
        };
      }

      if (Object.keys(nextCustomRates).length === 0) {
        onNotify(
          'Enter at least one Custom Rate (B, C, or SP), or switch Rate Mode to Common Rate.',
          'error'
        );
        return;
      }
    }

    const target = existingById ?? existingByCode;
    const primaryCustom = isCustom
      ? (nextCustomRates[form.defaultMilkType] ??
        nextCustomRates.B ??
        nextCustomRates.C ??
        nextCustomRates.SP)
      : undefined;

    const syncedFixedRate =
      isCustom && nextCustomRates[form.defaultMilkType]?.rateType === 'fixed'
        ? nextCustomRates[form.defaultMilkType]!.value
        : parseFloat(form.fixedRate) || target?.fixedRate || 0;

    const party: Party = {
      id: target ? target.id : `party-${Date.now()}`,
      code,
      name,
      phone: form.phone.trim(),
      city: form.city.trim(),
      role: form.role,
      defaultMilkType: form.defaultMilkType,
      fixedRate: syncedFixedRate,
      commission: parseFloat(form.commission) || 0,
      openingBalance: parseFloat(form.openingBalance) || 0,
      rateMode: isCustom ? 'custom' : 'common',
      customRates: isCustom ? nextCustomRates : undefined,
      customRateType: primaryCustom?.rateType,
      customRateValue: primaryCustom?.value,
      createdAt: target ? target.createdAt : new Date().toISOString(),
    };

    onSaveParty(party, Boolean(target));
    handleReset();
  };

  const handleDelete = () => {
    if (!selectedId) {
      onNotify('Click a customer row in the list to delete it.', 'info');
      return;
    }
    onDeleteParty(selectedId);
    handleReset();
  };
  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#a8cfc4] rounded-[8px] shadow-xs overflow-hidden">
      {/* Header */}
      <div className="no-print bg-[#0f5c4c] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-5 h-5 text-[#86efac] shrink-0" />
          <h2 className="font-bold text-[16px] tracking-tight whitespace-nowrap">
            Customer / Farmer Entry
          </h2>
          <span className="hidden sm:inline text-[12px] text-[#bbf7d0] whitespace-nowrap">
            · {parties.length} Registered Accounts
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {searchOpen && (
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search code, name, city, mobile..."
              className="erp-input h-[30px] w-full sm:w-60 px-2.5 text-[13px]"
              autoFocus
            />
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

      {/* Body */}
      <div className="flex-1 min-h-0 p-3 sm:p-3.5 bg-[#f4faf8] flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[44%_1fr] gap-3.5 lg:overflow-hidden">
          {/* Left Form */}
          <div
            ref={formRef}
            onKeyDown={(e) =>
              handleFormEnterNavigation(e, formRef.current, saveBtnRef.current)
            }
            className="bg-white border border-[#c2ddd5] rounded-[7px] p-3.5 flex flex-col gap-2.5 overflow-y-auto dairy-scroll"
          >
            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#0b3d33]">
                Code :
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
                      handleCodeLookup();
                      window.setTimeout(() => {
                        nameInputRef.current?.focus();
                        nameInputRef.current?.select();
                      }, 0);
                    }
                  }}
                  placeholder="e.g. 43"
                  className="erp-input flex-1 min-w-0 h-[34px] px-2.5 text-[13.5px] font-semibold tabular-num"
                />
                <button
                  type="button"
                  onClick={handleCodeLookup}
                  title="Lookup by Code"
                  aria-label="Lookup customer by code"
                  className="erp-btn-primary h-[34px] px-3 rounded-[5px] inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#0b3d33]">
                Customer Name :
              </label>
              <input
                ref={nameInputRef}
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Enter Customer / Farmer Name"
                className="erp-input h-[34px] px-2.5 text-[13.5px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#0b3d33]">
                Mobile No. :
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Enter Mobile No."
                className="erp-input h-[34px] px-2.5 text-[13.5px] tabular-num"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#0b3d33]">
                City / Area :
              </label>
              <input
                type="text"
                list="dairy-areas-list"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Gundau"
                className="erp-input h-[34px] px-2.5 text-[13.5px]"
              />
              <datalist id="dairy-areas-list">
                {DAIRY_AREAS.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#0b3d33]">
                Account Type :
              </label>
              <select
                value={form.role}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as Party['role'] })
                }
                className="erp-input h-[34px] px-2.5 text-[13.5px]"
              >
                <option value="Both">Both (Farmer & Customer)</option>
                <option value="Farmer">Farmer (Milk Purchase)</option>
                <option value="Customer">Customer (Milk Sale)</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#0b3d33]">
                Default Milk :
              </label>
              <select
                value={form.defaultMilkType}
                onChange={(e) =>
                  setForm({ ...form, defaultMilkType: e.target.value as MilkType })
                }
                className="erp-input h-[34px] px-2.5 text-[13.5px] font-medium"
              >
                <option value="B">B — Buffalo</option>
                <option value="C">C — Cow</option>
                <option value="SP">SP — Special</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#0b3d33]">
                Rate Mode :
              </label>
              <select
                value={form.rateMode}
                onChange={(e) =>
                  setForm({ ...form, rateMode: e.target.value as PartyRateMode })
                }
                className="erp-input h-[34px] px-2.5 text-[13.5px] font-semibold"
              >
                <option value="common">Common Rate (Global)</option>
                <option value="custom">Custom Rate (Individual)</option>
              </select>
            </div>

            {form.rateMode === 'custom' ? (
              <div className="bg-[#faf5ff] border border-[#d8b4fe] rounded-[6px] p-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-bold text-[#6b21a8]">
                    Custom Rates (B / C / SP)
                  </span>
                  <span className="text-[11px] text-[#7e22ce]">
                    Khali = Common Rate
                  </span>
                </div>
                {MILK_RATE_SLOTS.map((slot) => {
                  const slotState = form.customRates[slot.type];
                  return (
                    <div
                      key={slot.type}
                      className="grid grid-cols-[88px_1fr_92px] items-center gap-1.5"
                    >
                      <span className="text-[12.5px] font-semibold text-[#0b3d33]">
                        {slot.label}
                      </span>
                      <select
                        value={slotState.rateType}
                        onChange={(e) =>
                          updateCustomSlot(slot.type, {
                            rateType: e.target.value as RateCalculationType,
                          })
                        }
                        className="erp-input h-[32px] px-1.5 text-[12px] font-medium"
                      >
                        {slot.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={slotState.value}
                        onChange={(e) =>
                          updateCustomSlot(slot.type, { value: e.target.value })
                        }
                        placeholder={slot.placeholders[slotState.rateType] ?? '0.00'}
                        className="erp-input h-[32px] px-2 text-[13px] text-right font-semibold tabular-num"
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
                <span className="hidden sm:block" />
                <div className="flex items-center justify-between gap-2 bg-[#edf7f4] border border-[#c2ddd5] rounded-[5px] px-2.5 py-1.5 text-[12px] text-[#0f5c4c]">
                  <span className="font-medium">
                    Applies global Common Rate automatically
                  </span>
                  {onOpenRateSetup && (
                    <button
                      type="button"
                      onClick={onOpenRateSetup}
                      className="font-bold underline hover:text-[#08382e] cursor-pointer whitespace-nowrap"
                    >
                      Edit Common
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-[124px_1fr] items-center gap-1 sm:gap-2.5">
              <label className="text-[13.5px] font-semibold text-[#0b3d33]">
                Comm. / Bal. :
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.05"
                  value={form.commission}
                  onChange={(e) =>
                    setForm({ ...form, commission: e.target.value })
                  }
                  placeholder="Commission ₹"
                  className="erp-input h-[34px] px-2.5 text-[13.5px] tabular-num"
                />
                <input
                  type="number"
                  step="1"
                  value={form.openingBalance}
                  onChange={(e) =>
                    setForm({ ...form, openingBalance: e.target.value })
                  }
                  placeholder="Prev. Balance ₹"
                  className="erp-input h-[34px] px-2.5 text-[13.5px] tabular-num"
                />
              </div>
            </div>
          </div>

          {/* Right List */}
          <section className="print-area flex flex-col bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden min-h-[260px] lg:min-h-0">
            <div className="bg-[#126b58] px-3.5 py-2 flex items-center justify-between text-white shrink-0">
              <h3 className="font-bold text-[14.5px] whitespace-nowrap">
                Customer / Farmer Directory
              </h3>
              <span className="text-[12px] text-[#bbf7d0] tabular-num whitespace-nowrap">
                {filteredParties.length} Accounts
              </span>
            </div>

            <div className="dairy-scroll flex-1 overflow-auto">
              <table className="w-full border-collapse text-[13.5px] min-w-[560px]">
                <thead className="sticky top-0 z-10 bg-[#e2f3ee] text-[#093d32] border-b border-[#b4d4ca]">
                  <tr>
                    <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8e0d8]">
                      Code
                    </th>
                    <th className="py-2 px-3 text-left font-bold border-r border-[#c8e0d8]">
                      Name
                    </th>
                    <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8e0d8]">
                      Mobile
                    </th>
                    <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8e0d8]">
                      City / Area
                    </th>
                    <th className="py-2 px-2 text-center font-bold border-r border-[#c8e0d8]">
                      Type
                    </th>
                    <th className="py-2 px-2.5 text-right font-bold">
                      Rate (₹)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredParties.map((p, idx) => {
                    const customMap =
                      p.rateMode === 'custom' ? getEditableCustomRates(p) : {};
                    const customBadges = (['B', 'C', 'SP'] as MilkType[])
                      .filter((mt) => customMap[mt] && customMap[mt]!.value > 0)
                      .map((mt) => formatCustomSlotBadge(mt, customMap[mt]!));

                    return (
                      <tr
                        key={p.id}
                        onClick={() => handleSelectRow(p)}
                        className={`min-h-[33px] border-b border-[#e4f0ec] cursor-pointer transition-colors ${
                          p.id === selectedId
                            ? 'bg-[#fef3c7] font-semibold'
                            : idx % 2 === 0
                              ? 'bg-white hover:bg-[#edf8f5]'
                              : 'bg-[#f7fcfb] hover:bg-[#e5f5f0]'
                        }`}
                      >
                        <td className="py-1.5 px-2.5 text-center font-bold text-[#0f5c4c] tabular-num border-r border-[#ebf4f1]">
                          {p.code}
                        </td>
                        <td className="py-1.5 px-3 text-left font-medium text-slate-900 border-r border-[#ebf4f1]">
                          {p.name}
                        </td>
                        <td className="py-1.5 px-2.5 text-right tabular-num text-slate-700 border-r border-[#ebf4f1]">
                          {p.phone || '-'}
                        </td>
                        <td className="py-1.5 px-2.5 text-left text-slate-700 border-r border-[#ebf4f1]">
                          {p.city || '-'}
                        </td>
                        <td className="py-1.5 px-2 text-center font-bold text-slate-800 border-r border-[#ebf4f1]">
                          {p.defaultMilkType}
                        </td>
                        <td className="py-1.5 px-2.5 text-right tabular-num font-medium">
                          {customBadges.length > 0 ? (
                            <div className="flex flex-wrap justify-end gap-1">
                              {customBadges.map((badge) => (
                                <span
                                  key={badge}
                                  className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[#f3e8ff] text-[#6b21a8] border border-[#d8b4fe] text-[11px] font-bold whitespace-nowrap"
                                >
                                  {badge}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-[#ecfdf5] text-[#0f5c4c] border border-[#a7f3d0] text-[11.5px] font-semibold">
                              Common
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Bottom Clean Action Bar */}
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
            <Pencil className="w-4 h-4 shrink-0 text-[#0f5c4c]" />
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
            <Search className="w-4 h-4 shrink-0 text-[#0f5c4c]" />
            <span>Search</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4 shrink-0 text-[#0f5c4c]" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ml-auto"
          >
            <RotateCcw className="w-4 h-4 shrink-0 text-[#0f5c4c]" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
};
