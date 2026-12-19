import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  LogOut,
  Printer,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  DairySettings,
  MilkEntry,
  MilkType,
  Party,
  RateCalculationType,
  Shift,
  Trader,
  TransactionKind,
} from '../types/dairy';
import {
  calculateAmount,
  calculateKFat,
  calculateSNF,
  computeTunkDetail,
  formatDisplayDate,
  formatShortDate,
  formatTunkValue,
  parseDisplayDate,
} from '../utils/dairyMath';
import {
  calculateRatePerLitreFromUnitRate,
  formatFatRateUnit,
  getCustomRateForMilkType,
  getEditableCustomRates,
  resolvePartyMilkRate,
} from '../utils/rateResolver';
import { CalendarInputIcon } from './DairyGraphics';

interface TransactionWorkspaceProps {
  kind: TransactionKind;
  activeDate: string;
  onChangeDate: (date: string) => void;
  activeShift: Shift;
  onChangeShift: (shift: Shift) => void;
  entries: MilkEntry[];
  parties: Party[];
  traders: Trader[];
  settings: DairySettings;
  onSaveEntry: (entry: MilkEntry, isUpdate: boolean) => void;
  onDeleteEntry: (id: string) => void;
  onPrintSlip: (entry: MilkEntry) => void;
  onOpenExitMenu: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

interface PartyLookupOption {
  id: string;
  code: string;
  name: string;
  city: string;
  commission: number;
  fixedRate: number;
  defaultMilkType: MilkType;
  isTrader: boolean;
  hasCustomRate: boolean;
  party?: Party;
  trader?: Trader;
}

interface FormState {
  code: string;
  partyName: string;
  city: string;
  commission: string;
  litreRate: string;
  milkType: MilkType;
  litre: string;
  fat: string;
  lr: string;
  snf: string;
  rate: string;
}

type ActiveUnitBasis = RateCalculationType | 'chart';

const EMPTY_FORM: FormState = {
  code: '',
  partyName: '',
  city: '',
  commission: '',
  litreRate: '',
  milkType: 'B',
  litre: '',
  fat: '',
  lr: '',
  snf: '',
  rate: '',
};

function buildPartyOption(p: Party): PartyLookupOption {
  return {
    id: `party-${p.id}`,
    code: p.code,
    name: p.name,
    city: p.city,
    commission: p.commission,
    fixedRate: p.fixedRate,
    defaultMilkType: p.defaultMilkType,
    isTrader: false,
    hasCustomRate:
      p.rateMode === 'custom' &&
      Object.keys(getEditableCustomRates(p)).length > 0,
    party: p,
  };
}

function buildTraderOption(t: Trader): PartyLookupOption {
  const customB = getCustomRateForMilkType(t, 'B');
  return {
    id: `trader-${t.id}`,
    code: t.code,
    name: t.name,
    city: t.area || 'Gundau',
    commission: 0,
    fixedRate: customB?.rateType === 'fixed' ? customB.value : 0,
    defaultMilkType: 'B',
    isTrader: true,
    hasCustomRate:
      t.rateMode === 'custom' &&
      Object.keys(getEditableCustomRates(t)).length > 0,
    trader: t,
  };
}

export const TransactionWorkspace: React.FC<TransactionWorkspaceProps> = ({
  kind,
  activeDate,
  onChangeDate,
  activeShift,
  onChangeShift,
  entries,
  parties,
  traders,
  settings,
  onSaveEntry,
  onDeleteEntry,
  onPrintSlip,
  onOpenExitMenu,
  onNotify,
}) => {
  const [dateInputText, setDateInputText] = useState(
    formatDisplayDate(activeDate)
  );
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [snfManuallyEdited, setSnfManuallyEdited] = useState(false);
  const [rateManuallyEdited, setRateManuallyEdited] = useState(false);
  const [manualUnitRateMode, setManualUnitRateMode] =
    useState<ActiveUnitBasis | null>(null);
  const [nameDropdownOpen, setNameDropdownOpen] = useState(false);
  const [highlightedPartyIdx, setHighlightedPartyIdx] = useState(0);

  const hiddenDateRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const typeRef = useRef<HTMLSelectElement>(null);
  const litreRef = useRef<HTMLInputElement>(null);
  const fatRef = useRef<HTMLInputElement>(null);
  const lrRef = useRef<HTMLInputElement>(null);
  const snfRef = useRef<HTMLInputElement>(null);
  const rateRef = useRef<HTMLInputElement>(null);
  const comboContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDateInputText(formatDisplayDate(activeDate));
  }, [activeDate]);

  useEffect(() => {
    setSelectedId(null);
    setForm((prev) => ({
      ...EMPTY_FORM,
      milkType: prev.milkType,
    }));
    setSnfManuallyEdited(false);
    setRateManuallyEdited(false);
    setManualUnitRateMode(null);
    setNameDropdownOpen(false);
  }, [kind, activeDate, activeShift]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (
        comboContainerRef.current &&
        !comboContainerRef.current.contains(e.target as Node)
      ) {
        setNameDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const shiftEntries = useMemo(() => {
    return entries
      .filter(
        (e) =>
          e.kind === kind && e.date === activeDate && e.shift === activeShift
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [entries, kind, activeDate, activeShift]);

  const recentSlips = useMemo(() => {
    return entries
      .filter((e) => e.kind === kind)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 4);
  }, [entries, kind]);

  const tunk = useMemo(() => computeTunkDetail(shiftEntries), [shiftEntries]);

  const allPartyOptions = useMemo<PartyLookupOption[]>(() => {
    const roleFiltered = parties.filter((p) => {
      if (kind === 'sale') return p.role === 'Customer' || p.role === 'Both';
      return p.role === 'Farmer' || p.role === 'Both';
    });
    const partySource = roleFiltered.length > 0 ? roleFiltered : parties;
    return [
      ...partySource.map(buildPartyOption),
      ...traders.map(buildTraderOption),
    ];
  }, [parties, traders, kind]);

  const filteredParties = useMemo(() => {
    const query = form.partyName.trim().toLowerCase();
    if (!query) return allPartyOptions;
    return allPartyOptions.filter(
      (p) =>
        p.name.toLowerCase().includes(query) ||
        p.code.toLowerCase().includes(query) ||
        p.city.toLowerCase().includes(query)
    );
  }, [allPartyOptions, form.partyName]);

  const matchedParty = useMemo(() => {
    const trimmed = form.code.trim().toLowerCase();
    if (!trimmed) return null;
    return parties.find((p) => p.code.trim().toLowerCase() === trimmed) ?? null;
  }, [parties, form.code]);

  const matchedTrader = useMemo(() => {
    if (matchedParty) return null;
    const trimmed = form.code.trim().toLowerCase();
    if (!trimmed) return null;
    return traders.find((t) => t.code.trim().toLowerCase() === trimmed) ?? null;
  }, [matchedParty, traders, form.code]);

  const resolvedRate = useMemo(() => {
    const fatNum = parseFloat(form.fat);
    const lrNum = parseFloat(form.lr);
    const snfNum = parseFloat(form.snf);
    return resolvePartyMilkRate({
      party: matchedParty,
      trader: matchedTrader,
      milkType: form.milkType,
      fat: Number.isFinite(fatNum) ? fatNum : 0,
      lr: Number.isFinite(lrNum) ? lrNum : 0,
      snf: Number.isFinite(snfNum) ? snfNum : 0,
      settings,
    });
  }, [
    matchedParty,
    matchedTrader,
    form.milkType,
    form.fat,
    form.lr,
    form.snf,
    settings,
  ]);
  const hasRateContext = Boolean(
    matchedParty ||
      matchedTrader ||
      form.partyName.trim() ||
      parseFloat(form.fat) > 0 ||
      parseFloat(form.lr) > 0 ||
      parseFloat(form.litre) > 0 ||
      parseFloat(form.rate) > 0
  );

  const isPurchase = kind === 'purchase';
  const isPurchaseSp = isPurchase && form.milkType === 'SP';

  const activeUnitBasis: ActiveUnitBasis = useMemo(() => {
    if (!isPurchase) return 'fixed';
    if (rateManuallyEdited && manualUnitRateMode) {
      return manualUnitRateMode;
    }
    if (form.milkType === 'SP') {
      return resolvedRate.rateType === 'fixed' ? 'fixed' : 'clr';
    }
    return resolvedRate.rateType;
  }, [
    isPurchase,
    rateManuallyEdited,
    manualUnitRateMode,
    form.milkType,
    resolvedRate.rateType,
  ]);

  const isUnitRateBoxMode =
    isPurchase && (activeUnitBasis === 'fat' || activeUnitBasis === 'clr');

  const isManualSpClrActive =
    isPurchaseSp && rateManuallyEdited && activeUnitBasis === 'clr';

  const isManualFatRateActive =
    isPurchase &&
    !isPurchaseSp &&
    rateManuallyEdited &&
    activeUnitBasis === 'fat';

  const parsedRateInput = parseFloat(form.rate);
  const safeRateInput =
    Number.isFinite(parsedRateInput) && parsedRateInput > 0
      ? parsedRateInput
      : 0;
  const parsedFatInput = parseFloat(form.fat);
  const safeFatInput =
    Number.isFinite(parsedFatInput) && parsedFatInput > 0 ? parsedFatInput : 0;
  const parsedLrInput = parseFloat(form.lr);
  const safeLrInput =
    Number.isFinite(parsedLrInput) && parsedLrInput > 0 ? parsedLrInput : 0;

  const effectivePerLitreRate = useMemo(() => {
    if (isUnitRateBoxMode) {
      return calculateRatePerLitreFromUnitRate({
        milkType: form.milkType,
        rateType: activeUnitBasis,
        unitRate: safeRateInput,
        fat: safeFatInput,
        lr: safeLrInput,
      });
    }
    return safeRateInput;
  }, [
    isUnitRateBoxMode,
    form.milkType,
    activeUnitBasis,
    safeRateInput,
    safeFatInput,
    safeLrInput,
  ]);

  const computedAmount = useMemo(() => {
    const l = parseFloat(form.litre);
    const lrFallback =
      isUnitRateBoxMode || form.milkType === 'SP'
        ? 0
        : parseFloat(form.litreRate);
    return calculateAmount(
      Number.isFinite(l) ? l : 0,
      effectivePerLitreRate,
      Number.isFinite(lrFallback) ? lrFallback : 0
    );
  }, [
    form.litre,
    form.litreRate,
    form.milkType,
    isUnitRateBoxMode,
    effectivePerLitreRate,
  ]);

  // Automatic Rate Engine: Milk Purchase shows ₹/Fat or ₹/CLR in Rate box
  useEffect(() => {
    if (rateManuallyEdited) return;
    if (!hasRateContext) return;

    const targetBoxValue = isUnitRateBoxMode
      ? resolvedRate.configuredRate
      : resolvedRate.ratePerLitre;

    if (targetBoxValue > 0) {
      const nextRateStr = targetBoxValue.toFixed(2);
      setForm((prev) => {
        const nextLitreRate =
          resolvedRate.rateType === 'fixed' && resolvedRate.ratePerLitre > 0
            ? resolvedRate.ratePerLitre.toFixed(2)
            : prev.litreRate;
        if (prev.rate === nextRateStr && prev.litreRate === nextLitreRate) {
          return prev;
        }
        return {
          ...prev,
          rate: nextRateStr,
          litreRate: nextLitreRate,
        };
      });
    } else {
      setForm((prev) => (prev.rate === '' ? prev : { ...prev, rate: '' }));
    }
  }, [resolvedRate, rateManuallyEdited, hasRateContext, isUnitRateBoxMode]);

  const applyOptionToForm = (opt: PartyLookupOption) => {
    const nextMilkType = opt.defaultMilkType;
    const fatNum = parseFloat(form.fat);
    const lrNum = parseFloat(form.lr);
    const snfNum = parseFloat(form.snf);
    const preview = resolvePartyMilkRate({
      party: opt.party ?? null,
      trader: opt.trader ?? null,
      milkType: nextMilkType,
      fat: Number.isFinite(fatNum) ? fatNum : 0,
      lr: Number.isFinite(lrNum) ? lrNum : 0,
      snf: Number.isFinite(snfNum) ? snfNum : 0,
      settings,
    });
    const useUnitDisplay =
      isPurchase &&
      (preview.rateType === 'fat' || preview.rateType === 'clr');
    const initialRate = useUnitDisplay
      ? preview.configuredRate > 0
        ? preview.configuredRate.toFixed(2)
        : ''
      : preview.ratePerLitre > 0
        ? preview.ratePerLitre.toFixed(2)
        : '';

    setForm((prev) => ({
      ...prev,
      code: opt.code,
      partyName: opt.name,
      city: opt.city,
      commission: opt.commission ? String(opt.commission) : '',
      litreRate:
        preview.rateType === 'fixed' && preview.ratePerLitre > 0
          ? preview.ratePerLitre.toFixed(2)
          : opt.fixedRate > 0
            ? opt.fixedRate.toFixed(2)
            : '',
      milkType: nextMilkType,
      rate: initialRate,
    }));
    setRateManuallyEdited(false);
    setManualUnitRateMode(null);
    setNameDropdownOpen(false);
  };

  const handleCodeLookupAndNext = () => {
    const trimmed = form.code.trim().toLowerCase();
    if (trimmed) {
      const partyMatch = parties.find(
        (p) => p.code.trim().toLowerCase() === trimmed
      );
      if (partyMatch) {
        applyOptionToForm(buildPartyOption(partyMatch));
      } else {
        const traderMatch = traders.find(
          (t) => t.code.trim().toLowerCase() === trimmed
        );
        if (traderMatch) {
          applyOptionToForm(buildTraderOption(traderMatch));
        }
      }
    }
    nameRef.current?.focus();
    nameRef.current?.select();
  };

  const handleFatOrLrChange = (field: 'fat' | 'lr', value: string) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (!snfManuallyEdited) {
        const fatVal = parseFloat(next.fat);
        const lrVal = parseFloat(next.lr);
        if (Number.isFinite(lrVal) && lrVal > 0) {
          const calc = calculateSNF(
            lrVal,
            Number.isFinite(fatVal) ? fatVal : 0
          );
          next.snf = calc.toFixed(1);
        }
      }
      return next;
    });
  };

  const clearEntryForm = (focusCode = true, keepMilkType = true) => {
    setSelectedId(null);
    setForm((prev) => ({
      ...EMPTY_FORM,
      milkType: keepMilkType ? prev.milkType : 'B',
    }));
    setSnfManuallyEdited(false);
    setRateManuallyEdited(false);
    setManualUnitRateMode(null);
    setNameDropdownOpen(false);
    if (focusCode) {
      requestAnimationFrame(() => {
        codeRef.current?.focus();
      });
    }
  };

  const handleSave = () => {
    const trimmedName = form.partyName.trim();
    const litreNum = parseFloat(form.litre);
    const fatNum = parseFloat(form.fat) || 0;
    const lrNum = parseFloat(form.lr) || 0;
    const snfNum =
      parseFloat(form.snf) || (lrNum > 0 ? calculateSNF(lrNum, fatNum) : 0);
    const litreRateNum = parseFloat(form.litreRate) || 0;
    const effectiveRate =
      isUnitRateBoxMode || form.milkType === 'SP'
        ? effectivePerLitreRate
        : safeRateInput > 0
          ? safeRateInput
          : litreRateNum;

    if (!trimmedName) {
      onNotify('Please enter or select a Customer / Party Name.', 'error');
      nameRef.current?.focus();
      return;
    }

    if (!Number.isFinite(litreNum) || litreNum <= 0) {
      onNotify('Please enter a valid Litre quantity greater than 0.', 'error');
      litreRef.current?.focus();
      return;
    }

    if (isUnitRateBoxMode && activeUnitBasis === 'clr' && lrNum <= 0) {
      onNotify('SP Milk ke liye L.R. (CLR) 0 se adhik darj karein.', 'error');
      lrRef.current?.focus();
      return;
    }

    if (isUnitRateBoxMode && activeUnitBasis === 'fat' && fatNum <= 0) {
      onNotify('Fat Rate mode ke liye Fat % 0 se adhik darj karein.', 'error');
      fatRef.current?.focus();
      return;
    }

    if (effectiveRate <= 0) {
      onNotify(
        isManualSpClrActive
          ? 'Please enter a valid SP CLR Rate greater than 0.'
          : isManualFatRateActive
            ? 'Please enter a valid Fat Rate (₹/Fat) greater than 0.'
            : 'Please enter a Rate (or Litre Rate) greater than 0.',
        'error'
      );
      rateRef.current?.focus();
      return;
    }

    const kFatNum = calculateKFat(litreNum, fatNum);
    const amountNum = calculateAmount(litreNum, effectiveRate);
    const existing = selectedId
      ? entries.find((e) => e.id === selectedId)
      : undefined;

    const savedRateBasis: RateCalculationType = isPurchase
      ? activeUnitBasis === 'chart'
        ? 'fixed'
        : activeUnitBasis
      : 'fixed';

    const savedUnitRate = Number(
      (isUnitRateBoxMode ? safeRateInput : effectiveRate).toFixed(2)
    );

    const entry: MilkEntry = {
      id: existing ? existing.id : `${kind}-${Date.now()}`,
      kind,
      date: activeDate,
      shift: activeShift,
      code: form.code.trim() || '-',
      partyName: trimmedName,
      city: form.city.trim(),
      commission: parseFloat(form.commission) || 0,
      litreRate: isUnitRateBoxMode || form.milkType === 'SP'
        ? Number(effectiveRate.toFixed(2))
        : litreRateNum || Number(effectiveRate.toFixed(2)),
      milkType: form.milkType,
      litre: Number(litreNum.toFixed(1)),
      fat: Number(fatNum.toFixed(2)),
      kFat: kFatNum,
      lr: Number(lrNum.toFixed(1)),
      snf: Number(snfNum.toFixed(1)),
      rate: Number(effectiveRate.toFixed(2)),
      amount: amountNum,
      rateBasis: savedRateBasis,
      unitRate: savedUnitRate,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    onSaveEntry(entry, Boolean(existing));
    clearEntryForm(true, true);
  };

  const handleDelete = () => {
    if (!selectedId) {
      onNotify('Click a row in the table below first to delete it.', 'info');
      return;
    }
    onDeleteEntry(selectedId);
    clearEntryForm(true, true);
  };

  const handleDuplicateSlip = () => {
    const target = selectedId
      ? entries.find((e) => e.id === selectedId)
      : shiftEntries[shiftEntries.length - 1] ?? recentSlips[0];
    if (!target) {
      onNotify('No saved slip available to print yet.', 'info');
      return;
    }
    onPrintSlip(target);
  };

  const handleSelectRow = (entry: MilkEntry) => {
    if (selectedId === entry.id) {
      clearEntryForm(true, true);
      return;
    }
    setSelectedId(entry.id);
    setSnfManuallyEdited(true);
    setRateManuallyEdited(true);

    const hasSavedUnit =
      isPurchase &&
      entry.rateBasis &&
      typeof entry.unitRate === 'number' &&
      entry.unitRate > 0;

    setManualUnitRateMode(hasSavedUnit ? entry.rateBasis! : 'fixed');
    setForm({
      code: entry.code === '-' ? '' : entry.code,
      partyName: entry.partyName,
      city: entry.city,
      commission: entry.commission ? String(entry.commission) : '',
      litreRate: entry.litreRate ? String(entry.litreRate) : '',
      milkType: entry.milkType,
      litre: String(entry.litre),
      fat: String(entry.fat),
      lr: entry.lr ? String(entry.lr) : '',
      snf: entry.snf ? String(entry.snf) : '',
      rate: hasSavedUnit ? entry.unitRate!.toFixed(2) : entry.rate.toFixed(2),
    });
  };

  const handleDateTextBlur = () => {
    const parsed = parseDisplayDate(dateInputText);
    if (parsed) {
      onChangeDate(parsed);
    } else {
      setDateInputText(formatDisplayDate(activeDate));
    }
  };

  const hasUnsavedInput = Boolean(
    form.code.trim() ||
      form.partyName.trim() ||
      form.city.trim() ||
      form.commission.trim() ||
      form.litreRate.trim() ||
      form.litre.trim() ||
      form.fat.trim() ||
      form.lr.trim() ||
      form.snf.trim() ||
      form.rate.trim()
  );

  const handleDeleteRef = useRef<() => void>(() => {});
  handleDeleteRef.current = handleDelete;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (nameDropdownOpen) {
          setNameDropdownOpen(false);
          return;
        }
        if (selectedId || hasUnsavedInput) {
          e.preventDefault();
          clearEntryForm(true, true);
        }
        return;
      }
      if (e.key === 'Delete' && selectedId) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        e.preventDefault();
        handleDeleteRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, nameDropdownOpen, hasUnsavedInput]);

  const fillerRowCount = Math.max(0, 6 - shiftEntries.length);
  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col gap-2.5 p-2.5 sm:p-3 overflow-y-auto lg:overflow-hidden">
      {/* UPPER SECTION: 2-Column Grid on Desktop, Stacked on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-[49.5%_1fr] gap-2.5 shrink-0">
        {/* LEFT CARD — Mint Entry Form */}
        <section
          aria-label={
            kind === 'sale' ? 'Milk Sale Entry Form' : 'Milk Purchase Entry Form'
          }
          className="dairy-entry-card rounded-[7px] p-3 flex flex-col justify-between gap-2"
        >
          {/* Row 1: Date + Morning / Evening Checkboxes */}
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="dairy-date-input"
              className="w-[62px] text-left sm:text-right text-[#0033aa] font-bold text-[14px] shrink-0"
            >
              Date:
            </label>

            <div className="relative flex items-center w-[150px] h-[32px]">
              <input
                id="dairy-date-input"
                type="text"
                value={dateInputText}
                onChange={(e) => setDateInputText(e.target.value)}
                onBlur={handleDateTextBlur}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleDateTextBlur();
                    codeRef.current?.focus();
                  }
                }}
                placeholder="DD/MM/YYYY"
                className="dairy-input w-full h-full pl-2.5 pr-8 text-[14px] font-semibold tabular-num"
              />
              <button
                type="button"
                onClick={() => {
                  if (hiddenDateRef.current?.showPicker) {
                    hiddenDateRef.current.showPicker();
                  } else {
                    hiddenDateRef.current?.click();
                  }
                }}
                title="Pick date"
                aria-label="Open calendar date picker"
                className="absolute right-0.5 top-0.5 bottom-0.5 w-7 flex items-center justify-center rounded-[3px] hover:bg-[#e6f4ff] cursor-pointer"
              >
                <CalendarInputIcon className="w-[18px] h-[18px]" />
              </button>
              <input
                ref={hiddenDateRef}
                type="date"
                value={activeDate}
                onChange={(e) => {
                  if (e.target.value) onChangeDate(e.target.value);
                }}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
            </div>

            <div className="flex items-center gap-4 ml-1 sm:ml-2">
              <label className="flex items-center gap-1.5 cursor-pointer text-[14px] font-semibold text-slate-900 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={activeShift === 'Morning'}
                  onChange={() => onChangeShift('Morning')}
                  className="w-4 h-4 accent-[#1d5da8] rounded-[3px] cursor-pointer"
                />
                <span>Morning</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-[14px] font-semibold text-slate-900 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={activeShift === 'Evening'}
                  onChange={() => onChangeShift('Evening')}
                  className="w-4 h-4 accent-[#1d5da8] rounded-[3px] cursor-pointer"
                />
                <span>Evening</span>
              </label>
            </div>
          </div>

          {/* Row 2: Code + Automatic Rate Source Badge */}
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="dairy-code-input"
              className="w-[62px] text-left sm:text-right text-[#0033aa] font-bold text-[14px] shrink-0"
            >
              Code:
            </label>
            <input
              ref={codeRef}
              id="dairy-code-input"
              type="text"
              value={form.code}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, code: e.target.value }));
                setRateManuallyEdited(false);
                setManualUnitRateMode(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCodeLookupAndNext();
                }
              }}
              autoComplete="off"
              className="dairy-input w-[150px] h-[32px] px-2.5 text-[14px] font-semibold tabular-num"
            />
            {selectedId ? (
              <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#92400e] bg-[#fef3c7] px-2 py-0.5 rounded-[4px] border border-[#f59e0b] whitespace-nowrap">
                <span>Editing Row — Save or Esc</span>
                <button
                  type="button"
                  onClick={() => {
                    setRateManuallyEdited(false);
                    setManualUnitRateMode(null);
                  }}
                  title="Restore automatic Custom/Common rate"
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.2 bg-white hover:bg-[#fffbeb] text-[#92400e] border border-[#d97706] rounded-[3px] text-[11px] font-bold cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Auto</span>
                </button>
              </div>
            ) : hasRateContext ? (
              rateManuallyEdited ? (
                <div className="inline-flex items-center gap-1.5 bg-[#fef3c7] text-[#92400e] border border-[#f59e0b] px-2 py-0.5 rounded-[4px] text-[11.5px] font-semibold whitespace-nowrap max-w-full">
                  <span>Manual Override</span>
                  {isUnitRateBoxMode &&
                    safeRateInput > 0 &&
                    effectivePerLitreRate > 0 && (
                      <span className="font-bold tabular-num truncate">
                        · ₹{effectivePerLitreRate.toFixed(2)}/L
                      </span>
                    )}
                  <button
                    type="button"
                    onClick={() => {
                      setRateManuallyEdited(false);
                      setManualUnitRateMode(null);
                    }}
                    title="Restore automatic Custom/Common rate"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 bg-white hover:bg-[#fffbeb] text-[#92400e] border border-[#d97706] rounded-[3px] text-[11px] font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Auto</span>
                  </button>
                </div>
              ) : resolvedRate.source === 'custom' ? (
                <div
                  title={`Priority 1 Individual Rate: ${resolvedRate.detailText}`}
                  className="inline-flex items-center gap-1.5 bg-[#f3e8ff] text-[#6b21a8] border border-[#c084fc] px-2 py-0.5 rounded-[4px] text-[11.5px] font-bold whitespace-nowrap max-w-full"
                >
                  <span>Custom Rate</span>
                  <span className="font-semibold text-[#7e22ce] text-[11px] truncate">
                    · {resolvedRate.detailText}
                  </span>
                </div>
              ) : (
                <div
                  title={`Priority 2 Global Common Rate: ${resolvedRate.detailText}`}
                  className="inline-flex items-center gap-1.5 bg-[#eaf2ff] text-[#164785] border border-[#6ee7b7] px-2 py-0.5 rounded-[4px] text-[11.5px] font-bold whitespace-nowrap max-w-full"
                >
                  <span>Common Rate</span>
                  <span className="font-semibold text-[#047857] text-[11px] truncate">
                    · {resolvedRate.detailText}
                  </span>
                </div>
              )
            ) : null}
          </div>

          {/* Row 3: Name */}
          <div className="flex items-center gap-2">
            <label
              htmlFor="dairy-name-input"
              className="w-[62px] text-left sm:text-right text-[#0033aa] font-bold text-[14px] shrink-0"
            >
              Name:
            </label>
            <div ref={comboContainerRef} className="relative flex-1 min-w-0">
              <div className="flex items-stretch h-[32px] rounded-[4px] border border-[#5ba3e0] bg-white overflow-hidden focus-within:ring-2 focus-within:ring-[#1d5da8]/25">
                <input
                  ref={nameRef}
                  id="dairy-name-input"
                  type="text"
                  value={form.partyName}
                  onFocus={() => setNameDropdownOpen(true)}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, partyName: e.target.value }));
                    setNameDropdownOpen(true);
                    setHighlightedPartyIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setNameDropdownOpen(true);
                      setHighlightedPartyIdx((idx) =>
                        Math.min(idx + 1, Math.max(0, filteredParties.length - 1))
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedPartyIdx((idx) => Math.max(0, idx - 1));
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      if (
                        nameDropdownOpen &&
                        filteredParties[highlightedPartyIdx] &&
                        (!form.code ||
                          filteredParties[highlightedPartyIdx].name.toLowerCase() !==
                            form.partyName.trim().toLowerCase())
                      ) {
                        applyOptionToForm(filteredParties[highlightedPartyIdx]);
                      } else {
                        setNameDropdownOpen(false);
                      }
                      typeRef.current?.focus();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      if (nameDropdownOpen) {
                        setNameDropdownOpen(false);
                      } else {
                        clearEntryForm(true, true);
                      }
                    }
                  }}
                  autoComplete="off"
                  className="flex-1 px-2.5 text-[14px] font-medium text-slate-900 outline-none bg-transparent min-w-0"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    setNameDropdownOpen((prev) => !prev);
                    nameRef.current?.focus();
                  }}
                  aria-label="Show party list"
                  className="combo-arrow-btn w-[28px] flex items-center justify-center text-[#0e4e85] cursor-pointer shrink-0"
                >
                  <ChevronDown className="w-4 h-4 stroke-[2.2]" />
                </button>
              </div>

              {nameDropdownOpen && filteredParties.length > 0 && (
                <ul
                  role="listbox"
                  className="dairy-scroll absolute left-0 right-0 top-[34px] max-h-48 overflow-y-auto bg-white border border-[#5ba3e0] rounded-[4px] shadow-lg z-40 text-[13px]"
                >
                  {filteredParties.map((party, idx) => (
                    <li key={party.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          applyOptionToForm(party);
                          typeRef.current?.focus();
                        }}
                        className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                          idx === highlightedPartyIdx
                            ? 'bg-[#e8f1ff] text-[#17365f] font-semibold'
                            : 'hover:bg-[#f0fdf4] text-slate-900'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-mono font-bold text-[#0033aa] mr-2">
                            {party.code}
                          </span>
                          {party.name}
                          {party.isTrader && (
                            <span className="ml-1.5 text-[10.5px] font-bold text-[#1d4ed8] bg-[#eff6ff] border border-[#bfdbfe] px-1 rounded-[3px]">
                              Trader
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-1.5 text-[11px] shrink-0">
                          <span
                            className={`px-1.5 py-0.2 rounded-[3px] font-bold ${
                              party.hasCustomRate
                                ? 'bg-[#f3e8ff] text-[#6b21a8]'
                                : 'bg-[#eaf2ff] text-[#0b3a78]'
                            }`}
                          >
                            {party.hasCustomRate ? 'Custom' : 'Common'}
                          </span>
                          <span className="text-slate-500">
                            {party.city} · {party.defaultMilkType}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          {/* Row 4: City + Commission */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <label
              htmlFor="dairy-city-input"
              className="w-[62px] text-left sm:text-right text-[#0033aa] font-bold text-[14px] shrink-0"
            >
              City:
            </label>
            <input
              id="dairy-city-input"
              type="text"
              value={form.city}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, city: e.target.value }))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  typeRef.current?.focus();
                }
              }}
              className="dairy-input flex-1 min-w-[100px] h-[32px] px-2.5 text-[13.5px]"
            />

            <div className="flex items-center gap-1.5 shrink-0">
              <label
                htmlFor="dairy-commission-input"
                className="text-[13px] font-semibold text-slate-800 whitespace-nowrap"
              >
                Comm.
              </label>
              <input
                id="dairy-commission-input"
                type="number"
                step="0.05"
                value={form.commission}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, commission: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    typeRef.current?.focus();
                  }
                }}
                className="dairy-input w-[72px] h-[32px] px-2 text-right text-[13.5px] tabular-num"
              />
            </div>
          </div>

          {/* Row 5: Pink-Header 7-Column Horizontal Input Strip */}
          <div className="overflow-x-auto dairy-scroll">
            <div className="min-w-[440px] border border-[#b49cb2] bg-white rounded-[4px] overflow-hidden">
              <div className="grid grid-cols-[1.05fr_1fr_0.9fr_0.9fr_0.95fr_1fr_1.2fr] bg-[#f4c6de] border-b border-[#c5a9c1] text-center text-[13px] font-bold text-slate-900">
                <div className="py-1.5 border-r border-[#d1b6cd]">Type</div>
                <div className="py-1.5 border-r border-[#d1b6cd]">Litre</div>
                <div className="py-1.5 border-r border-[#d1b6cd]">Fat</div>
                <div className="py-1.5 border-r border-[#d1b6cd]">L.R.</div>
                <div className="py-1.5 border-r border-[#d1b6cd]">S.N.F.</div>
                <div className="py-1.5 border-r border-[#d1b6cd] whitespace-nowrap px-0.5">
                  {activeUnitBasis === 'clr'
                    ? 'CLR Rate'
                    : activeUnitBasis === 'fat'
                      ? 'Fat Rate'
                      : 'Rate'}
                </div>
                <div className="py-1.5">Amount</div>
              </div>

              <div className="grid grid-cols-[1.05fr_1fr_0.9fr_0.9fr_0.95fr_1fr_1.2fr] h-[36px] bg-white">
                <div className="border-r border-[#d4d4d8] p-0.5 flex items-center">
                  <div className="relative w-full h-full flex items-center border border-[#8ebce3] rounded-[3px] bg-[#f8fbff]">
                    <select
                      ref={typeRef}
                      aria-label="Milk Type"
                      value={form.milkType}
                      onChange={(e) => {
                        setForm((prev) => ({
                          ...prev,
                          milkType: e.target.value as MilkType,
                        }));
                        setRateManuallyEdited(false);
                        setManualUnitRateMode(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          litreRef.current?.focus();
                          litreRef.current?.select();
                        }
                      }}
                      className="w-full h-full pl-2 pr-5 text-[13.5px] font-bold text-slate-900 bg-transparent appearance-none outline-none cursor-pointer"
                    >
                      <option value="B">B</option>
                      <option value="C">C</option>
                      <option value="SP">SP</option>
                    </select>
                    <span className="combo-arrow-btn pointer-events-none absolute right-0 top-0 bottom-0 w-5 flex items-center justify-center text-[#0e4e85]">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>

                <div className="border-r border-[#d4d4d8]">
                  <input
                    ref={litreRef}
                    aria-label="Litre"
                    type="number"
                    step="0.1"
                    min="0"
                    value={form.litre}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, litre: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        fatRef.current?.focus();
                        fatRef.current?.select();
                      }
                    }}
                    className="w-full h-full px-2 text-right text-[13.5px] font-medium tabular-num outline-none focus:bg-[#eef6ff]"
                  />
                </div>

                <div className="border-r border-[#d4d4d8]">
                  <input
                    ref={fatRef}
                    aria-label="Fat"
                    type="number"
                    step="0.1"
                    min="0"
                    value={form.fat}
                    onChange={(e) => handleFatOrLrChange('fat', e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        lrRef.current?.focus();
                        lrRef.current?.select();
                      }
                    }}
                    className="w-full h-full px-2 text-right text-[13.5px] font-medium tabular-num outline-none focus:bg-[#eef6ff]"
                  />
                </div>

                <div className="border-r border-[#d4d4d8]">
                  <input
                    ref={lrRef}
                    aria-label="L.R. / CLR"
                    type="number"
                    step="0.5"
                    min="0"
                    value={form.lr}
                    onChange={(e) => handleFatOrLrChange('lr', e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        snfRef.current?.focus();
                        snfRef.current?.select();
                      }
                    }}
                    className="w-full h-full px-2 text-right text-[13.5px] font-medium tabular-num outline-none focus:bg-[#eef6ff]"
                  />
                </div>

                <div className="border-r border-[#d4d4d8]">
                  <input
                    ref={snfRef}
                    aria-label="S.N.F."
                    type="number"
                    step="0.1"
                    min="0"
                    value={form.snf}
                    onChange={(e) => {
                      setSnfManuallyEdited(true);
                      setForm((prev) => ({ ...prev, snf: e.target.value }));
                      if (!settings.manualRate) {
                        setRateManuallyEdited(false);
                        setManualUnitRateMode(null);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        rateRef.current?.focus();
                        rateRef.current?.select();
                      }
                    }}
                    className="w-full h-full px-2 text-right text-[13.5px] font-medium tabular-num outline-none focus:bg-[#eef6ff]"
                  />
                </div>

                <div className="border-r border-[#d4d4d8]">
                  <input
                    ref={rateRef}
                    aria-label={
                      activeUnitBasis === 'clr'
                        ? 'CLR Rate'
                        : activeUnitBasis === 'fat'
                          ? 'Fat Rate'
                          : 'Rate'
                    }
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={
                      activeUnitBasis === 'clr'
                        ? '0.66'
                        : activeUnitBasis === 'fat'
                          ? '9.30'
                          : undefined
                    }
                    value={form.rate}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      if (!rateManuallyEdited) {
                        setManualUnitRateMode(activeUnitBasis);
                      }
                      setRateManuallyEdited(true);
                      setForm((prev) => ({ ...prev, rate: nextVal }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSave();
                      }
                    }}
                    className="w-full h-full px-2 text-right text-[13.5px] font-medium tabular-num outline-none focus:bg-[#eef6ff]"
                  />
                </div>

                <div className="flex items-center justify-end px-2 bg-[#f8faf9] text-[13.5px] font-bold text-[#123d78] tabular-num">
                  {computedAmount > 0 ? computedAmount.toFixed(2) : ''}
                </div>
              </div>
            </div>

            {isPurchase &&
              hasRateContext &&
              (isUnitRateBoxMode || rateManuallyEdited) && (
                <div
                  className={`mt-1.5 px-2.5 py-1 rounded-[4px] border text-[11.5px] font-semibold flex flex-wrap items-center justify-between gap-1 ${
                    (isManualSpClrActive && safeRateInput > 5) ||
                    (isManualFatRateActive &&
                      safeRateInput > 20 &&
                      safeRateInput < 100)
                      ? 'bg-[#fef2f2] border-[#fca5a5] text-[#991b1b]'
                      : rateManuallyEdited
                        ? 'bg-[#fef3c7] border-[#f59e0b] text-[#92400e]'
                        : 'bg-[#eaf2ff] border-[#6ee7b7] text-[#164785]'
                  }`}
                >
                  {isManualSpClrActive ? (
                    safeLrInput > 0 && safeRateInput > 0 ? (
                      <>
                        <span className="tabular-num">
                          SP Manual CLR: L.R. {safeLrInput} × ₹
                          {safeRateInput.toFixed(2)}/CLR = ₹
                          {effectivePerLitreRate.toFixed(2)}/L → Amount: ₹
                          {computedAmount.toFixed(2)}
                        </span>
                        {safeRateInput > 5 && (
                          <span className="text-[#b91c1c] font-bold">
                            ₹/CLR dalein, direct ₹/L nahi
                          </span>
                        )}
                      </>
                    ) : safeLrInput <= 0 ? (
                      <span>SP Manual CLR: Pehle L.R. (CLR) dalein</span>
                    ) : (
                      <span>
                        SP Manual CLR: Rate box me ₹/CLR dalein (jaise 0.66)
                      </span>
                    )
                  ) : isManualFatRateActive ? (
                    safeFatInput > 0 && safeRateInput > 0 ? (
                      <>
                        <span className="tabular-num">
                          Manual Fat Rate: Fat {safeFatInput} ×{' '}
                          {formatFatRateUnit(safeRateInput)} = ₹
                          {effectivePerLitreRate.toFixed(2)}/L → Amount: ₹
                          {computedAmount.toFixed(2)}
                        </span>
                        {safeRateInput > 20 && safeRateInput < 100 && (
                          <span className="text-[#b91c1c] font-bold">
                            ₹/Fat dalein (e.g. 9.30), direct ₹/L nahi
                          </span>
                        )}
                      </>
                    ) : safeFatInput <= 0 ? (
                      <span>Manual Fat Rate: Pehle Fat % dalein</span>
                    ) : (
                      <span>
                        Manual Fat Rate: Rate box me ₹/Fat dalein (jaise 9.30)
                      </span>
                    )
                  ) : rateManuallyEdited ? (
                    <span className="tabular-num">
                      Saved / Manual Rate: ₹{effectivePerLitreRate.toFixed(2)}/L
                      (Auto calculation ke liye Auto button dabayein)
                    </span>
                  ) : activeUnitBasis === 'clr' ? (
                    safeLrInput > 0 && resolvedRate.ratePerLitre > 0 ? (
                      <span className="tabular-num">
                        SP Auto CLR: L.R. {safeLrInput} × ₹
                        {resolvedRate.configuredRate.toFixed(2)}/CLR = ₹
                        {resolvedRate.ratePerLitre.toFixed(2)}/L → Amount: ₹
                        {computedAmount.toFixed(2)}
                      </span>
                    ) : (
                      <span>
                        SP Auto CLR: ₹{resolvedRate.configuredRate.toFixed(2)}
                        /CLR — kripya L.R. (CLR) dalein
                      </span>
                    )
                  ) : safeFatInput > 0 && resolvedRate.ratePerLitre > 0 ? (
                    <span className="tabular-num">
                      Auto Fat Rate: Fat {safeFatInput} ×{' '}
                      {formatFatRateUnit(resolvedRate.configuredRate)} = ₹
                      {resolvedRate.ratePerLitre.toFixed(2)}/L → Amount: ₹
                      {computedAmount.toFixed(2)}
                    </span>
                  ) : (
                    <span>
                      Auto Fat Rate:{' '}
                      {formatFatRateUnit(resolvedRate.configuredRate)} — kripya
                      Fat % dalein
                    </span>
                  )}
                </div>
              )}
          </div>

          {/* Row 6: Crisp Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleSave}
              className="dairy-btn-glossy flex-1 min-w-[84px] h-[34px] px-3 rounded-[5px] text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="dairy-btn-glossy flex-1 min-w-[84px] h-[34px] px-3 rounded-[5px] text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0 text-[#b91c1c]" />
              <span>Delete</span>
            </button>
            <button
              type="button"
              onClick={handleDuplicateSlip}
              className="dairy-btn-glossy flex-[1.35] min-w-[126px] h-[34px] px-3 rounded-[5px] text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>Duplicate Slip</span>
            </button>
            <button
              type="button"
              onClick={onOpenExitMenu}
              className="dairy-btn-glossy flex-1 min-w-[84px] h-[34px] px-3 rounded-[5px] text-[13.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Exit</span>
            </button>
          </div>
        </section>

        {/* RIGHT COLUMN: Tunk Summary + Recent Slips */}
        <div className="flex flex-col gap-2.5 min-w-0">
          {/* Tunk Detail Summary Card */}
          <section
            aria-label="Shift Tunk Summary"
            className="bg-white border border-[#c8d8eb] rounded-[7px] overflow-hidden shadow-xs"
          >
            <div className="bg-[#0b3a78] text-white px-3 py-1.5 flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-bold tracking-tight whitespace-nowrap">
                {kind === 'sale' ? 'Sale' : 'Purchase'} Tunk Summary
              </h3>
              <span className="text-[11.5px] text-[#bfdbfe] font-semibold whitespace-nowrap tabular-num">
                {formatDisplayDate(activeDate)} · {activeShift}
              </span>
            </div>

            {(() => {
              void tunk;
              void formatTunkValue;
              const rows = (
                [
                  { type: 'B' as MilkType, label: 'Buffalo (B)' },
                  { type: 'C' as MilkType, label: 'Cow (C)' },
                  { type: 'SP' as MilkType, label: 'Special (SP)' },
                ] as const
              ).map(({ type, label }) => {
                const items = shiftEntries.filter((e) => e.milkType === type);
                const cust = new Set(
                  items.map((e) =>
                    e.code && e.code !== '-' ? e.code : e.partyName
                  )
                ).size;
                const litre = items.reduce((s, e) => s + (e.litre || 0), 0);
                const kFat = items.reduce((s, e) => s + (e.kFat || 0), 0);
                const amount = items.reduce((s, e) => s + (e.amount || 0), 0);
                return { type, label, cust, litre, kFat, amount };
              });

              const totalCust = new Set(
                shiftEntries.map((e) =>
                  e.code && e.code !== '-' ? e.code : e.partyName
                )
              ).size;
              const totalLitre = rows.reduce((s, r) => s + r.litre, 0);
              const totalKFat = rows.reduce((s, r) => s + r.kFat, 0);
              const totalAmount = rows.reduce((s, r) => s + r.amount, 0);

              return (
                <div className="overflow-x-auto dairy-scroll">
                  <table className="w-full border-collapse text-[12.5px]">
                    <thead className="bg-[#eaf2ff] text-[#102f5c] border-b border-[#c8d8eb]">
                      <tr>
                        <th className="py-1 px-2 text-left font-bold border-r border-[#c8d8eb]">
                          Type
                        </th>
                        <th className="py-1 px-2 text-center font-bold border-r border-[#c8d8eb]">
                          Cust
                        </th>
                        <th className="py-1 px-2 text-right font-bold border-r border-[#c8d8eb]">
                          Litre
                        </th>
                        <th className="py-1 px-2 text-right font-bold border-r border-[#c8d8eb]">
                          K.Fat
                        </th>
                        <th className="py-1 px-2 text-right font-bold">
                          Amount (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr
                          key={r.type}
                          className="border-b border-[#f1f6fd] h-[27px]"
                        >
                          <td className="px-2 font-semibold text-[#102f5c] border-r border-[#f7faff] whitespace-nowrap">
                            {r.label}
                          </td>
                          <td className="px-2 text-center tabular-num text-slate-700 border-r border-[#f7faff]">
                            {r.cust || '-'}
                          </td>
                          <td className="px-2 text-right tabular-num font-medium text-slate-900 border-r border-[#f7faff]">
                            {r.litre > 0 ? r.litre.toFixed(1) : '-'}
                          </td>
                          <td className="px-2 text-right tabular-num text-slate-700 border-r border-[#f7faff]">
                            {r.kFat > 0 ? r.kFat.toFixed(2) : '-'}
                          </td>
                          <td className="px-2 text-right tabular-num font-semibold text-[#123d78]">
                            {r.amount > 0 ? r.amount.toFixed(2) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#e8f1ff] text-[#17365f] font-bold h-[29px] border-t border-[#93c5fd]">
                        <td className="px-2 border-r border-[#bfdbfe]">Total</td>
                        <td className="px-2 text-center tabular-num border-r border-[#bfdbfe]">
                          {totalCust}
                        </td>
                        <td className="px-2 text-right tabular-num border-r border-[#bfdbfe]">
                          {totalLitre.toFixed(1)}
                        </td>
                        <td className="px-2 text-right tabular-num border-r border-[#bfdbfe]">
                          {totalKFat.toFixed(2)}
                        </td>
                        <td className="px-2 text-right tabular-num">
                          ₹{totalAmount.toFixed(2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              );
            })()}
          </section>

          {/* Recent Slips Card */}
          <section
            aria-label="Recent Slips"
            className="bg-white border border-[#c8d8eb] rounded-[7px] overflow-hidden shadow-xs flex-1 flex flex-col"
          >
            <div className="bg-[#0b3a78] text-white px-3 py-1.5 flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-bold tracking-tight whitespace-nowrap">
                Recent {kind === 'sale' ? 'Sale' : 'Purchase'} Slips
              </h3>
              <span className="text-[11px] text-[#bfdbfe] whitespace-nowrap">
                Last {recentSlips.length}
              </span>
            </div>

            {recentSlips.length === 0 ? (
              <div className="flex-1 flex items-center justify-center px-3 py-4 text-[12px] text-slate-500">
                Abhi koi saved slip nahi hai.
              </div>
            ) : (
              <div className="divide-y divide-[#f1f6fd]">
                {recentSlips.map((slip) => (
                  <div
                    key={slip.id}
                    className="px-2.5 py-1.5 flex items-center justify-between gap-2 hover:bg-[#f0fdf4] text-[12px]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        <span className="font-mono font-bold text-[#0b3a78] mr-1.5">
                          {slip.code}
                        </span>
                        {slip.partyName}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-num">
                        {formatShortDate(slip.date)} · {slip.shift} ·{' '}
                        {slip.milkType} · {slip.litre.toFixed(1)} L
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-[#123d78] tabular-num">
                        ₹{slip.amount.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onPrintSlip(slip)}
                        title="Print Slip"
                        aria-label={`Print slip for ${slip.partyName}`}
                        className="h-[24px] w-[24px] rounded-[4px] border border-[#c8d8eb] bg-white hover:bg-[#e8f1ff] text-[#0b3a78] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* LOWER SECTION: Daily Entries Table */}
      <section
        aria-label="Daily Entries Table"
        className="flex-1 min-h-[220px] flex flex-col bg-white border border-[#c8d8eb] rounded-[7px] overflow-hidden shadow-xs"
      >
        <div className="bg-[#0b3a78] text-white px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[13.5px] font-bold tracking-tight whitespace-nowrap">
              Daily Entries — {kind === 'sale' ? 'Milk Sale' : 'Milk Purchase'}
            </h3>
            <span className="text-[11.5px] text-[#bfdbfe] tabular-num whitespace-nowrap">
              ({shiftEntries.length} rows)
            </span>
          </div>
          <span className="text-[11px] text-[#dbeafe] whitespace-nowrap">
            Click row to Edit · Delete to Remove · Esc to Clear
          </span>
        </div>

        {(() => {
          const tLitre = shiftEntries.reduce((s, e) => s + (e.litre || 0), 0);
          const tKFat = shiftEntries.reduce((s, e) => s + (e.kFat || 0), 0);
          const tAmount = shiftEntries.reduce((s, e) => s + (e.amount || 0), 0);
          const avgFat = tLitre > 0 ? (tKFat * 100) / tLitre : 0;
          const avgRate = tLitre > 0 ? tAmount / tLitre : 0;

          return (
            <div className="dairy-scroll flex-1 overflow-auto">
              <table className="w-full border-collapse text-[13px] min-w-[780px]">
                          <thead className="sticky top-0 z-10 bg-[#eaf2ff] text-[#102f5c] border-b border-[#c8d8eb]">
            <tr>
              <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8d8eb] w-[6%]">
                #
              </th>
              <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8d8eb] w-[9%]">
                Code
              </th>
              <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8d8eb] w-[24%]">
                Party Name
              </th>
              <th className="py-2 px-2 text-center font-bold border-r border-[#c8d8eb] w-[7%]">
                Type
              </th>
              <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8d8eb] w-[10%]">
                Litre
              </th>
              <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8d8eb] w-[8%]">
                Fat
              </th>
              <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8d8eb] w-[9%]">
                K.Fat
              </th>
              <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8d8eb] w-[9%]">
                Rate
              </th>
              <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8d8eb] w-[10%]">
                Amount
              </th>
              <th className="py-2 px-2 text-center font-bold w-[8%]">
                Action
              </th>
            </tr>
          </thead>

          <tbody>
            {shiftEntries.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="py-8 px-3 text-center text-slate-500 text-[13px]"
                >
                  Abhi is date aur shift ke liye koi entry nahi hai.
                </td>
              </tr>
            ) : (
              shiftEntries.map((entry, idx) => (
                <tr
                  key={entry.id}
                  className={`border-b border-[#f1f6fd] hover:bg-[#edf8f4] ${
                    idx % 2 === 0 ? 'bg-white' : 'bg-[#f8fcfb]'
                  }`}
                >
                  <td className="py-1.5 px-2.5 text-center text-slate-500 tabular-num border-r border-[#f7faff]">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono font-bold text-[#0b3a78] border-r border-[#f7faff] whitespace-nowrap">
                    {entry.code}
                  </td>
                  <td className="py-1.5 px-2.5 font-semibold text-slate-900 border-r border-[#f7faff]">
                    {entry.partyName}
                  </td>
                  <td className="py-1.5 px-2 text-center font-semibold text-slate-700 border-r border-[#f7faff] whitespace-nowrap">
                    {entry.milkType}
                  </td>
                  <td className="py-1.5 px-2.5 text-right tabular-num border-r border-[#f7faff]">
                    {(entry.litre || 0).toFixed(1)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right tabular-num border-r border-[#f7faff]">
                    {(entry.fat || 0).toFixed(1)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right tabular-num border-r border-[#f7faff]">
                    {(entry.kFat || 0).toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right tabular-num border-r border-[#f7faff]">
                    {(entry.rate || 0).toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-bold text-[#123d78] tabular-num border-r border-[#f7faff]">
                    {(entry.amount || 0).toFixed(2)}
                  </td>
                  <td className="py-1.5 px-2 text-center whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPrintSlip(entry);
                        }}
                        title="Print Slip"
                        aria-label={`Print slip for ${entry.partyName}`}
                        className="h-[24px] w-[24px] rounded-[4px] border border-[#c8d8eb] bg-white hover:bg-[#e8f1ff] text-[#0b3a78] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteEntry(entry.id);
                        }}
                        title="Delete Entry"
                        aria-label={`Delete entry for ${entry.partyName}`}
                        className="h-[24px] px-1.5 rounded-[4px] border border-[#fca5a5] bg-white hover:bg-[#fee2e2] text-[#b91c1c] text-[11px] font-bold inline-flex items-center justify-center cursor-pointer"
                      >
                        Del
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>

          <tfoot className="sticky bottom-0 bg-[#eaf2ff] text-[#102f5c] border-t-2 border-[#0b3a78] font-bold">
            <tr>
              <td
                colSpan={4}
                className="py-2 px-2.5 text-right border-r border-[#c8d8eb]"
              >
                Total ({shiftEntries.length} rows)
              </td>
              <td className="py-2 px-2.5 text-right tabular-num border-r border-[#c8d8eb]">
                {tLitre.toFixed(1)}
              </td>
              <td className="py-2 px-2.5 text-right tabular-num border-r border-[#c8d8eb]">
                {avgFat.toFixed(2)}
              </td>
              <td className="py-2 px-2.5 text-right tabular-num border-r border-[#c8d8eb]">
                {tKFat.toFixed(2)}
              </td>
              <td className="py-2 px-2.5 text-right tabular-num border-r border-[#c8d8eb]">
                {avgRate.toFixed(2)}
              </td>
              <td className="py-2 px-2.5 text-right tabular-num border-r border-[#c8d8eb]">
                ₹{tAmount.toFixed(2)}
              </td>
              <td className="py-2 px-2 text-center text-[11px] font-normal">
                —
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  })()}
</section>
</div>
  );
};

