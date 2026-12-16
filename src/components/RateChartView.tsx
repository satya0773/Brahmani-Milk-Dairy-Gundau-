import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Globe,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Sparkles,
  Table2,
  UserCog,
} from 'lucide-react';
import type {
  CommonRateConfig,
  DairySettings,
  Party,
  PartyRateMode,
  RateCalculationType,
  RateChartMatrix,
  Trader,
} from '../types/dairy';
import { generateRateMatrix } from '../utils/dairyMath';
import { handleFormEnterNavigation } from '../utils/keyboardNav';
import {
  calculateFatBasedPerLitreRate,
  formatFatRateUnit,
  getEffectiveCommonRate,
} from '../utils/rateResolver';

interface RateChartViewProps {
  settings: DairySettings;
  parties: Party[];
  traders: Trader[];
  onUpdateSettings: (next: DairySettings) => void;
  onBulkUpdateCommonRate: (commonRate: CommonRateConfig) => void;
  onSaveParty: (party: Party, isUpdate: boolean) => void;
  onSaveTrader: (trader: Trader, isUpdate: boolean) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type MainRateTab = 'common' | 'customer-wise' | 'chart';
type PartyFilterType = 'all' | 'custom' | 'common' | 'customers' | 'traders';

interface RowRateEdit {
  rateMode: PartyRateMode;
  customRateType: RateCalculationType;
  customRateValue: string;
}

interface UnifiedRateRow {
  rowKey: string;
  isTrader: boolean;
  code: string;
  name: string;
  subtitle: string;
  defaultMilkLabel: string;
  rateMode: PartyRateMode;
  customRateType: RateCalculationType;
  customRateValue: number;
  party?: Party;
  trader?: Trader;
}

export const RateChartView: React.FC<RateChartViewProps> = ({
  settings,
  parties,
  traders,
  onUpdateSettings,
  onBulkUpdateCommonRate,
  onSaveParty,
  onSaveTrader,
  onNotify,
}) => {
  const [mainTab, setMainTab] = useState<MainRateTab>('common');

  // ==================== TAB A: COMMON / BULK RATE STATE ====================
  const [commonDraft, setCommonDraft] = useState<CommonRateConfig>(() =>
    getEffectiveCommonRate(settings)
  );
  const commonFormRef = useRef<HTMLDivElement>(null);
  const saveCommonBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setCommonDraft(getEffectiveCommonRate(settings));
  }, [settings]);

  // ==================== TAB B: CUSTOMER-WISE RATE STATE ====================
  const [searchQuery, setSearchQuery] = useState('');
  const [partyFilter, setPartyFilter] = useState<PartyFilterType>('all');
  const [rowEdits, setRowEdits] = useState<Record<string, RowRateEdit>>({});

  // ==================== TAB C: FAT × SNF CHART STATE ====================
  const [chartTab, setChartTab] = useState<'B' | 'C' | 'SP'>('B');
  const [draft, setDraft] = useState<DairySettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const [baseRate, setBaseRate] = useState('54.00');
  const [baseFat, setBaseFat] = useState('6.0');
  const [baseSnf, setBaseSnf] = useState('8.5');
  const [fatStepPrice, setFatStepPrice] = useState('8.50');
  const [snfStepPrice, setSnfStepPrice] = useState('2.20');

  // Unified list of all Customers/Farmers + Traders for Tab B & summary counts
  const unifiedRows = useMemo<UnifiedRateRow[]>(() => {
    const mappedParties: UnifiedRateRow[] = [...parties]
      .sort(
        (a, b) =>
          Number(a.code) - Number(b.code) || a.code.localeCompare(b.code)
      )
      .map((p) => {
        const isCustom =
          p.rateMode === 'custom' &&
          typeof p.customRateValue === 'number' &&
          p.customRateValue > 0;
        return {
          rowKey: `party-${p.id}`,
          isTrader: false,
          code: p.code,
          name: p.name,
          subtitle: `${p.role} · ${p.city || 'Gundau'}`,
          defaultMilkLabel: p.defaultMilkType,
          rateMode: isCustom ? 'custom' : 'common',
          customRateType: p.customRateType ?? 'fixed',
          customRateValue: p.customRateValue ?? (isCustom ? p.fixedRate : 0),
          party: p,
        };
      });

    const mappedTraders: UnifiedRateRow[] = [...traders]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((t) => {
        const isCustom =
          t.rateMode === 'custom' &&
          typeof t.customRateValue === 'number' &&
          t.customRateValue > 0;
        return {
          rowKey: `trader-${t.id}`,
          isTrader: true,
          code: t.code,
          name: t.name,
          subtitle: `${t.traderType} · ${t.area || 'Gundau'}`,
          defaultMilkLabel: 'B',
          rateMode: isCustom ? 'custom' : 'common',
          customRateType: t.customRateType ?? 'fixed',
          customRateValue: t.customRateValue ?? 0,
          trader: t,
        };
      });

    return [...mappedParties, ...mappedTraders];
  }, [parties, traders]);

  const rateStats = useMemo(() => {
    let customCount = 0;
    let commonCount = 0;
    for (const row of unifiedRows) {
      if (row.rateMode === 'custom') customCount += 1;
      else commonCount += 1;
    }
    return { total: unifiedRows.length, customCount, commonCount };
  }, [unifiedRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (partyFilter === 'custom' && row.rateMode !== 'custom') return false;
      if (partyFilter === 'common' && row.rateMode !== 'common') return false;
      if (partyFilter === 'customers' && row.isTrader) return false;
      if (partyFilter === 'traders' && !row.isTrader) return false;
      if (!q) return true;
      return (
        row.code.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        row.subtitle.toLowerCase().includes(q)
      );
    });
  }, [unifiedRows, searchQuery, partyFilter]);

  const getRowEdit = (row: UnifiedRateRow): RowRateEdit => {
    return (
      rowEdits[row.rowKey] ?? {
        rateMode: row.rateMode,
        customRateType: row.customRateType,
        customRateValue:
          row.customRateValue > 0 ? String(row.customRateValue) : '',
      }
    );
  };

  const updateRowEdit = (
    row: UnifiedRateRow,
    patch: Partial<RowRateEdit>
  ) => {
    const current = getRowEdit(row);
    setRowEdits((prev) => ({
      ...prev,
      [row.rowKey]: { ...current, ...patch },
    }));
  };

  const isRowDirty = (row: UnifiedRateRow): boolean => {
    const edit = rowEdits[row.rowKey];
    if (!edit) return false;
    const origVal = row.customRateValue > 0 ? String(row.customRateValue) : '';
    return (
      edit.rateMode !== row.rateMode ||
      edit.customRateType !== row.customRateType ||
      edit.customRateValue.trim() !== origVal
    );
  };

  const handleSaveRowRate = (row: UnifiedRateRow) => {
    const edit = getRowEdit(row);
    const isCustom = edit.rateMode === 'custom';
    const parsedVal = parseFloat(edit.customRateValue) || 0;

    if (isCustom && parsedVal <= 0) {
      onNotify(
        `Enter a valid Custom Rate (> 0) for [${row.code}] ${row.name}, or set to Common Rate.`,
        'error'
      );
      return;
    }

    if (row.party) {
      const updatedParty: Party = {
        ...row.party,
        rateMode: isCustom ? 'custom' : 'common',
        customRateType: isCustom ? edit.customRateType : undefined,
        customRateValue: isCustom ? Number(parsedVal.toFixed(2)) : undefined,
        fixedRate:
          isCustom && edit.customRateType === 'fixed'
            ? Number(parsedVal.toFixed(2))
            : row.party.fixedRate,
      };
      onSaveParty(updatedParty, true);
    } else if (row.trader) {
      const updatedTrader: Trader = {
        ...row.trader,
        rateMode: isCustom ? 'custom' : 'common',
        customRateType: isCustom ? edit.customRateType : undefined,
        customRateValue: isCustom ? Number(parsedVal.toFixed(2)) : undefined,
      };
      onSaveTrader(updatedTrader, true);
    }

    setRowEdits((prev) => {
      const next = { ...prev };
      delete next[row.rowKey];
      return next;
    });
  };

  const handleResetRowToCommon = (row: UnifiedRateRow) => {
    if (row.party) {
      onSaveParty(
        {
          ...row.party,
          rateMode: 'common',
          customRateType: undefined,
          customRateValue: undefined,
        },
        true
      );
    } else if (row.trader) {
      onSaveTrader(
        {
          ...row.trader,
          rateMode: 'common',
          customRateType: undefined,
          customRateValue: undefined,
        },
        true
      );
    }
    setRowEdits((prev) => {
      const next = { ...prev };
      delete next[row.rowKey];
      return next;
    });
  };

  // ==================== COMMON RATE HANDLERS ====================
  const handleSaveCommonOnly = () => {
    const nextSettings: DairySettings = {
      ...settings,
      spDefaultRate: commonDraft.spFixedRate || settings.spDefaultRate,
      commonRate: {
        ...commonDraft,
        updatedAt: new Date().toISOString(),
      },
    };
    onUpdateSettings(nextSettings);
    onNotify('Common / Global Rate settings saved.', 'success');
  };

  const handleBulkUpdateClick = () => {
    onBulkUpdateCommonRate({
      ...commonDraft,
      updatedAt: new Date().toISOString(),
    });
  };

  // ==================== FAT × SNF CHART HANDLERS ====================
  const switchChartTab = (tab: 'B' | 'C' | 'SP') => {
    setChartTab(tab);
    if (tab === 'B') {
      setBaseRate('54.00');
      setBaseFat('6.0');
      setBaseSnf('8.5');
      setFatStepPrice('8.50');
      setSnfStepPrice('2.20');
    } else if (tab === 'C') {
      setBaseRate('36.00');
      setBaseFat('3.5');
      setBaseSnf('8.5');
      setFatStepPrice('6.50');
      setSnfStepPrice('1.80');
    }
  };

  const currentMatrix: RateChartMatrix =
    chartTab === 'B' ? draft.buffalowChart : draft.cowChart;

  const handleCellChange = (fat: number, snf: number, value: string) => {
    const key = `${fat.toFixed(1)}_${snf.toFixed(1)}`;
    const num = parseFloat(value);
    const updatedRates = {
      ...currentMatrix.rates,
      [key]: Number.isFinite(num) ? num : 0,
    };

    if (chartTab === 'B') {
      setDraft({
        ...draft,
        buffalowChart: { ...draft.buffalowChart, rates: updatedRates },
      });
    } else {
      setDraft({
        ...draft,
        cowChart: { ...draft.cowChart, rates: updatedRates },
      });
    }
  };

  const handleAutoGenerate = () => {
    const bRate = parseFloat(baseRate) || 50;
    const bFat = parseFloat(baseFat) || 6.0;
    const bSnf = parseFloat(baseSnf) || 8.5;
    const fPrice = parseFloat(fatStepPrice) || 8.0;
    const sPrice = parseFloat(snfStepPrice) || 2.0;

    const rebuilt = generateRateMatrix({
      fatMin: chartTab === 'B' ? 4.5 : 3.0,
      fatMax: chartTab === 'B' ? 8.5 : 5.5,
      fatStep: 0.5,
      snfSteps: chartTab === 'B' ? [8.0, 8.5, 9.0, 9.5] : [7.5, 8.0, 8.5, 9.0],
      baseRate: bRate,
      baseFat: bFat,
      baseSnf: bSnf,
      ratePerFatUnit: fPrice,
      ratePerSnfUnit: sPrice,
    });

    if (chartTab === 'B') {
      setDraft({ ...draft, buffalowChart: rebuilt });
    } else {
      setDraft({ ...draft, cowChart: rebuilt });
    }
    onNotify(
      `Generated ${chartTab === 'B' ? 'Buffalow' : 'Cow'} Fat/SNF matrix. Click Save Chart to apply.`,
      'info'
    );
  };

  const handleSaveChart = () => {
    onUpdateSettings({
      ...draft,
      commonRate: {
        ...getEffectiveCommonRate(draft),
        spFixedRate: draft.spDefaultRate,
      },
    });
    onNotify('Fat × S.N.F. Rate Chart saved to local database.', 'success');
  };

  const handleToggleRateMode = (manual: boolean) => {
    const next = { ...draft, manualRate: manual };
    setDraft(next);
    onUpdateSettings(next);
    onNotify(
      manual
        ? 'Common / Custom Priority Rate active during Milk Entry.'
        : 'Fat × S.N.F. Auto Chart active for Common Rate parties (Custom Rates still take Priority 1).',
      'info'
    );
  };

  const buffaloSample =
    commonDraft.buffaloRateType === 'fat'
      ? calculateFatBasedPerLitreRate(6.0, commonDraft.buffaloFatRate)
      : commonDraft.buffaloFixedRate;
  const cowSample =
    commonDraft.cowRateType === 'fat'
      ? calculateFatBasedPerLitreRate(4.0, commonDraft.cowFatRate)
      : commonDraft.cowFixedRate;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#a8cfc4] rounded-[8px] shadow-xs overflow-hidden">
      {/* Header */}
      <div className="bg-[#0f5c4c] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Settings2 className="w-5 h-5 text-[#86efac] shrink-0" />
          <h2 className="font-bold text-[16px] tracking-tight whitespace-nowrap">
            Rate Setup — Common &amp; Customer-Wise
          </h2>
        </div>

        <div className="flex items-center gap-2 text-[12px] font-semibold">
          <span className="px-2.5 py-0.5 rounded-[4px] bg-white/15 border border-white/25 text-[#d1fae5] whitespace-nowrap">
            Common: {rateStats.commonCount}
          </span>
          <span className="px-2.5 py-0.5 rounded-[4px] bg-[#6b21a8]/80 border border-[#d8b4fe]/50 text-white whitespace-nowrap">
            Custom: {rateStats.customCount}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 p-3 sm:p-3.5 bg-[#f4faf8] flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        {/* Top Main Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMainTab('common')}
              className={`px-3.5 h-[34px] rounded-[6px] border font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                mainTab === 'common'
                  ? 'bg-[#0f5c4c] text-white border-[#094538] shadow-xs'
                  : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0" />
              <span>Common / Bulk Rate</span>
            </button>

            <button
              type="button"
              onClick={() => setMainTab('customer-wise')}
              className={`px-3.5 h-[34px] rounded-[6px] border font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                mainTab === 'customer-wise'
                  ? 'bg-[#0f5c4c] text-white border-[#094538] shadow-xs'
                  : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
              }`}
            >
              <UserCog className="w-4 h-4 shrink-0" />
              <span>Customer-Wise Rate ({rateStats.total})</span>
            </button>

            <button
              type="button"
              onClick={() => setMainTab('chart')}
              className={`px-3.5 h-[34px] rounded-[6px] border font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                mainTab === 'chart'
                  ? 'bg-[#0f5c4c] text-white border-[#094538] shadow-xs'
                  : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
              }`}
            >
              <Table2 className="w-4 h-4 shrink-0" />
              <span>Fat × S.N.F. Chart</span>
            </button>
          </div>

          <span className="text-[12px] font-medium text-[#0b4a3d] bg-[#e6f5f0] border border-[#b4d4ca] px-2.5 py-1 rounded-[5px]">
            Priority 1: Customer Custom Rate → Priority 2: Common Global Rate
          </span>
        </div>

        {/* ==================== TAB A: COMMON / BULK RATE SETUP ==================== */}
        {mainTab === 'common' && (
          <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto dairy-scroll pr-0.5">
            <div className="bg-[#edf7f4] border border-[#b4d4ca] rounded-[7px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#0b3d33]">
              <div>
                <strong className="text-[#094538]">
                  Common / Global Rate (Sabke Liye Ek Saath):
                </strong>{' '}
                Automatically applies to all{' '}
                <strong>{rateStats.commonCount}</strong> Customers &amp; Traders
                on Common Rate. The{' '}
                <strong className="text-[#6b21a8]">
                  {rateStats.customCount}
                </strong>{' '}
                Custom Rate accounts stay protected.
              </div>
            </div>

            <div
              ref={commonFormRef}
              onKeyDown={(e) =>
                handleFormEnterNavigation(
                  e,
                  commonFormRef.current,
                  saveCommonBtnRef.current
                )
              }
              className="grid grid-cols-1 lg:grid-cols-3 gap-3"
            >
              {/* Buffalo Milk Card */}
              <section className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden flex flex-col">
                <div className="bg-[#126b58] text-white px-3.5 py-2 font-bold text-[14px] flex items-center justify-between">
                  <span>Buffalow Milk (B)</span>
                  <span className="text-[11.5px] font-semibold bg-white/15 px-2 py-0.5 rounded-[4px]">
                    {commonDraft.buffaloRateType === 'fat'
                      ? 'Fat-Based'
                      : 'Fixed / Litre'}
                  </span>
                </div>
                <div className="p-3.5 flex flex-col gap-3 flex-1">
                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b3d33] mb-1">
                      Calculation Mode
                    </label>
                    <select
                      value={commonDraft.buffaloRateType}
                      onChange={(e) =>
                        setCommonDraft({
                          ...commonDraft,
                          buffaloRateType: e.target.value as RateCalculationType,
                        })
                      }
                      className="erp-input w-full h-[34px] px-2.5 text-[13.5px] font-semibold"
                    >
                      <option value="fat">Fat-Based Rate (₹/Fat or ₹/Kg Fat)</option>
                      <option value="fixed">Fixed Per-Litre Rate (₹/Litre)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b3d33] mb-1">
                      Fat Rate (₹ per 1% Fat or ₹/Kg Fat)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={commonDraft.buffaloFatRate}
                      onChange={(e) =>
                        setCommonDraft({
                          ...commonDraft,
                          buffaloFatRate: parseFloat(e.target.value) || 0,
                        })
                      }
                      className={`erp-input w-full h-[34px] px-2.5 text-right text-[14px] font-bold tabular-num ${
                        commonDraft.buffaloRateType === 'fat'
                          ? 'ring-1 ring-[#0f5c4c]'
                          : 'opacity-70'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b3d33] mb-1">
                      Fixed Per-Litre Rate (₹ / Litre)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={commonDraft.buffaloFixedRate}
                      onChange={(e) =>
                        setCommonDraft({
                          ...commonDraft,
                          buffaloFixedRate: parseFloat(e.target.value) || 0,
                        })
                      }
                      className={`erp-input w-full h-[34px] px-2.5 text-right text-[14px] font-bold tabular-num ${
                        commonDraft.buffaloRateType === 'fixed'
                          ? 'ring-1 ring-[#0f5c4c]'
                          : 'opacity-70'
                      }`}
                    />
                  </div>

                  <div className="mt-auto bg-[#fefce8] border border-[#e5d98a] rounded-[5px] px-2.5 py-2 text-[12px] text-slate-800 flex items-center justify-between">
                    <span>
                      {commonDraft.buffaloRateType === 'fat'
                        ? `Preview @ 6.0% Fat (${formatFatRateUnit(commonDraft.buffaloFatRate)})`
                        : 'Applied Flat Rate'}
                    </span>
                    <strong className="text-[#0f5c4c] text-[13.5px] tabular-num">
                      ₹{buffaloSample.toFixed(2)}/L
                    </strong>
                  </div>
                </div>
              </section>

              {/* Cow Milk Card */}
              <section className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden flex flex-col">
                <div className="bg-[#1565c0] text-white px-3.5 py-2 font-bold text-[14px] flex items-center justify-between">
                  <span>Cow Milk (C)</span>
                  <span className="text-[11.5px] font-semibold bg-white/15 px-2 py-0.5 rounded-[4px]">
                    {commonDraft.cowRateType === 'fat'
                      ? 'Fat-Based'
                      : 'Fixed / Litre'}
                  </span>
                </div>
                <div className="p-3.5 flex flex-col gap-3 flex-1">
                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b3d33] mb-1">
                      Calculation Mode
                    </label>
                    <select
                      value={commonDraft.cowRateType}
                      onChange={(e) =>
                        setCommonDraft({
                          ...commonDraft,
                          cowRateType: e.target.value as RateCalculationType,
                        })
                      }
                      className="erp-input w-full h-[34px] px-2.5 text-[13.5px] font-semibold"
                    >
                      <option value="fixed">Fixed Per-Litre Rate (₹/Litre)</option>
                      <option value="fat">Fat-Based Rate (₹/Fat or ₹/Kg Fat)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b3d33] mb-1">
                      Fat Rate (₹ per 1% Fat or ₹/Kg Fat)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      value={commonDraft.cowFatRate}
                      onChange={(e) =>
                        setCommonDraft({
                          ...commonDraft,
                          cowFatRate: parseFloat(e.target.value) || 0,
                        })
                      }
                      className={`erp-input w-full h-[34px] px-2.5 text-right text-[14px] font-bold tabular-num ${
                        commonDraft.cowRateType === 'fat'
                          ? 'ring-1 ring-[#1565c0]'
                          : 'opacity-70'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b3d33] mb-1">
                      Fixed Per-Litre Rate (₹ / Litre)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={commonDraft.cowFixedRate}
                      onChange={(e) =>
                        setCommonDraft({
                          ...commonDraft,
                          cowFixedRate: parseFloat(e.target.value) || 0,
                        })
                      }
                      className={`erp-input w-full h-[34px] px-2.5 text-right text-[14px] font-bold tabular-num ${
                        commonDraft.cowRateType === 'fixed'
                          ? 'ring-1 ring-[#1565c0]'
                          : 'opacity-70'
                      }`}
                    />
                  </div>

                  <div className="mt-auto bg-[#eff6ff] border border-[#bfdbfe] rounded-[5px] px-2.5 py-2 text-[12px] text-slate-800 flex items-center justify-between">
                    <span>
                      {commonDraft.cowRateType === 'fat'
                        ? `Preview @ 4.0% Fat (${formatFatRateUnit(commonDraft.cowFatRate)})`
                        : 'Applied Flat Rate'}
                    </span>
                    <strong className="text-[#1565c0] text-[13.5px] tabular-num">
                      ₹{cowSample.toFixed(2)}/L
                    </strong>
                  </div>
                </div>
              </section>

              {/* Special Milk & Unit Tip Card */}
              <section className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden flex flex-col">
                <div className="bg-[#0b4f41] text-white px-3.5 py-2 font-bold text-[14px] flex items-center justify-between">
                  <span>Special Milk (SP)</span>
                  <span className="text-[11.5px] font-semibold bg-white/15 px-2 py-0.5 rounded-[4px]">
                    Fixed / Litre
                  </span>
                </div>
                <div className="p-3.5 flex flex-col gap-3 flex-1">
                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b3d33] mb-1">
                      Special (SP) Per-Litre Rate (₹ / Litre)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={commonDraft.spFixedRate}
                      onChange={(e) =>
                        setCommonDraft({
                          ...commonDraft,
                          spFixedRate: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="erp-input w-full h-[34px] px-2.5 text-right text-[14px] font-bold tabular-num"
                    />
                  </div>

                  <div className="bg-[#f8faf9] border border-[#d6e6e0] rounded-[6px] p-2.5 text-[12px] text-slate-700 space-y-1.5 leading-snug">
                    <div className="font-bold text-[#0b3d33]">
                      Fat Rate Tip (Both Formats Supported):
                    </div>
                    <div>
                      • Enter <strong>9.30</strong> for ₹9.30 per 1% Fat (6.0% → ₹55.80/L)
                    </div>
                    <div>
                      • Enter <strong>930</strong> for ₹930 per Kg Fat (6.0% → ₹55.80/L)
                    </div>
                  </div>

                  <div className="mt-auto text-[11.5px] text-slate-500">
                    Last updated:{' '}
                    {commonDraft.updatedAt
                      ? new Date(commonDraft.updatedAt).toLocaleString()
                      : 'Default Dairy Setup'}
                  </div>
                </div>
              </section>
            </div>

            {/* Bulk Update Action Bar */}
            <div className="bg-white border border-[#c2ddd5] rounded-[7px] px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="text-[12.5px] text-slate-600">
                Click <strong>Bulk Update</strong> to sync the new Common Rate
                across all{' '}
                <strong className="text-[#0f5c4c]">
                  {rateStats.commonCount} Common Rate accounts
                </strong>{' '}
                instantly.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  ref={saveCommonBtnRef}
                  type="button"
                  onClick={handleSaveCommonOnly}
                  className="erp-btn-secondary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4 text-[#0f5c4c] shrink-0" />
                  <span>Save Common Rate</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkUpdateClick}
                  className="erp-btn-primary px-4 h-[36px] rounded-[6px] font-semibold text-[13.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4 shrink-0" />
                  <span>
                    Bulk Update ({rateStats.commonCount} Common Parties)
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB B: CUSTOMER-WISE INDIVIDUAL RATE SETUP ==================== */}
        {mainTab === 'customer-wise' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
            {/* Search & Filter Toolbar */}
            <div className="bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2.5 flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Customer or Trader by Code, Name, or Area..."
                  className="erp-input w-full h-[32px] pl-8 pr-3 text-[13px]"
                />
              </div>

              <select
                value={partyFilter}
                onChange={(e) =>
                  setPartyFilter(e.target.value as PartyFilterType)
                }
                className="erp-input h-[32px] px-2.5 text-[13px] font-semibold"
              >
                <option value="all">
                  All Parties ({rateStats.total})
                </option>
                <option value="custom">
                  Custom Rate Only ({rateStats.customCount})
                </option>
                <option value="common">
                  Common Rate Only ({rateStats.commonCount})
                </option>
                <option value="customers">
                  Customers / Farmers ({parties.length})
                </option>
                <option value="traders">Traders ({traders.length})</option>
              </select>

              <span className="text-[12px] text-slate-500 whitespace-nowrap">
                Showing <strong>{filteredRows.length}</strong> accounts
              </span>
            </div>

            {/* Customer-Wise Editable Table */}
            <section className="flex-1 min-h-[260px] lg:min-h-0 flex flex-col bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
              <div className="bg-[#126b58] px-3.5 py-2 text-white font-bold text-[13.5px] flex flex-wrap items-center justify-between gap-2 shrink-0">
                <span>
                  Customer &amp; Trader Individual Rate List (Har Customer ka Alag Rate)
                </span>
                <span className="text-[12px] font-normal text-[#bbf7d0]">
                  Editing one party never affects other parties
                </span>
              </div>

              <div className="dairy-scroll flex-1 overflow-auto">
                <table className="w-full border-collapse text-[13px] min-w-[780px]">
                  <thead className="sticky top-0 z-10 bg-[#e2f3ee] text-[#093d32] border-b border-[#b4d4ca]">
                    <tr>
                      <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8e0d8] w-[10%]">
                        Code
                      </th>
                      <th className="py-2 px-3 text-left font-bold border-r border-[#c8e0d8] w-[26%]">
                        Party Name
                      </th>
                      <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8e0d8] w-[18%]">
                        Rate Mode
                      </th>
                      <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8e0d8] w-[18%]">
                        Rate Type
                      </th>
                      <th className="py-2 px-2.5 text-right font-bold border-r border-[#c8e0d8] w-[14%]">
                        Custom Rate (₹)
                      </th>
                      <th className="py-2 px-2.5 text-center font-bold w-[14%]">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((row, idx) => {
                      const edit = getRowEdit(row);
                      const dirty = isRowDirty(row);
                      const isCustomSelected = edit.rateMode === 'custom';

                      return (
                        <tr
                          key={row.rowKey}
                          className={`border-b border-[#e4f0ec] transition-colors ${
                            dirty
                              ? 'bg-[#fefce8]'
                              : idx % 2 === 0
                                ? 'bg-white hover:bg-[#f4faf8]'
                                : 'bg-[#f8fcfb] hover:bg-[#edf7f4]'
                          }`}
                        >
                          <td className="py-1.5 px-2.5 text-center font-bold text-[#0f5c4c] tabular-num border-r border-[#ebf4f1]">
                            {row.code}
                          </td>
                          <td className="py-1.5 px-3 text-left border-r border-[#ebf4f1]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-slate-900 truncate">
                                {row.name}
                              </span>
                              {row.isTrader && (
                                <span className="px-1.5 py-0.2 rounded-[3px] bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe] text-[10.5px] font-bold shrink-0">
                                  Trader
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.subtitle}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#ebf4f1]">
                            <select
                              aria-label={`Rate mode for ${row.name}`}
                              value={edit.rateMode}
                              onChange={(e) =>
                                updateRowEdit(row, {
                                  rateMode: e.target.value as PartyRateMode,
                                })
                              }
                              className={`erp-input w-full h-[30px] px-2 text-[12.5px] font-bold ${
                                isCustomSelected
                                  ? 'text-[#6b21a8] border-[#c084fc] bg-[#faf5ff]'
                                  : 'text-[#0f5c4c]'
                              }`}
                            >
                              <option value="common">Common Rate</option>
                              <option value="custom">Custom Rate</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#ebf4f1]">
                            <select
                              aria-label={`Rate type for ${row.name}`}
                              disabled={!isCustomSelected}
                              value={edit.customRateType}
                              onChange={(e) =>
                                updateRowEdit(row, {
                                  customRateType: e.target
                                    .value as RateCalculationType,
                                })
                              }
                              className="erp-input w-full h-[30px] px-2 text-[12.5px] disabled:bg-slate-100 disabled:text-slate-400"
                            >
                              <option value="fixed">Fixed Per-Litre (₹/L)</option>
                              <option value="fat">Fat Rate (₹/Fat)</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-2 border-r border-[#ebf4f1]">
                            <input
                              aria-label={`Custom rate value for ${row.name}`}
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={!isCustomSelected}
                              value={isCustomSelected ? edit.customRateValue : ''}
                              onChange={(e) =>
                                updateRowEdit(row, {
                                  customRateValue: e.target.value,
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveRowRate(row);
                                }
                              }}
                              placeholder={
                                isCustomSelected
                                  ? edit.customRateType === 'fixed'
                                    ? 'e.g. 58.00'
                                    : 'e.g. 9.50'
                                  : 'Common'
                              }
                              className="erp-input w-full h-[30px] px-2 text-right font-bold tabular-num text-[13px] disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <div className="inline-flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSaveRowRate(row)}
                                disabled={!dirty}
                                className={`px-2.5 h-[28px] rounded-[4px] font-semibold text-[12px] inline-flex items-center gap-1 whitespace-nowrap ${
                                  dirty
                                    ? 'erp-btn-primary cursor-pointer'
                                    : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Save</span>
                              </button>
                              {row.rateMode === 'custom' && (
                                <button
                                  type="button"
                                  onClick={() => handleResetRowToCommon(row)}
                                  title="Reset back to Common Rate"
                                  className="px-2 h-[28px] rounded-[4px] bg-white hover:bg-[#ecfdf5] text-[#0f5c4c] border border-[#b4d4ca] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {filteredRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-8 text-center text-slate-500 text-[13.5px]"
                        >
                          No customers or traders match your filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ==================== TAB C: FAT × S.N.F. RATE CHART ==================== */}
        {mainTab === 'chart' && (
          <div className="flex-1 min-h-0 flex flex-col gap-3 lg:overflow-hidden">
            {/* Pricing Mode Switch */}
            <section className="bg-white border border-[#c2ddd5] rounded-[7px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-bold text-[13.5px] text-[#0b3d33] whitespace-nowrap">
                  Common Fallback Mode :
                </span>
                <div className="inline-flex items-center bg-[#f1f5f9] border border-[#cbd5e1] rounded-[6px] p-0.5">
                  <button
                    type="button"
                    onClick={() => handleToggleRateMode(true)}
                    className={`px-3 py-1 rounded-[4px] text-[12.5px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                      draft.manualRate
                        ? 'bg-[#b91c1c] text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    COMMON / MANUAL RATE
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleRateMode(false)}
                    className={`px-3 py-1 rounded-[4px] text-[12.5px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                      !draft.manualRate
                        ? 'bg-[#0f5c4c] text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    AUTO FAT × SNF CHART
                  </button>
                </div>
                <span className="text-[12.5px] text-slate-600">
                  {draft.manualRate
                    ? 'Uses Common Fat/Fixed Rate (or Custom Party Rate).'
                    : 'Uses Fat × S.N.F. chart below for Common Rate parties.'}
                </span>
              </div>

              <button
                type="button"
                onClick={handleSaveChart}
                className="erp-btn-primary px-3.5 h-[32px] rounded-[5px] font-bold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>Save Rate Chart</span>
              </button>
            </section>

            {/* Matrix Sub-Tabs + Quick Formula Generator */}
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'B', label: 'Buffalow (B) Chart' },
                    { id: 'C', label: 'Cow (C) Chart' },
                    { id: 'SP', label: 'Special (SP) Rate' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => switchChartTab(tab.id)}
                    className={`px-3.5 h-[32px] rounded-[5px] border font-semibold text-[13px] cursor-pointer whitespace-nowrap transition-colors ${
                      chartTab === tab.id
                        ? 'bg-[#0f5c4c] text-white border-[#094538]'
                        : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {chartTab !== 'SP' && (
                <div className="flex flex-wrap items-center gap-2 bg-[#fefce8] border border-[#e5d98a] rounded-[6px] px-3 py-1.5 text-[12.5px]">
                  <span className="font-bold text-slate-800 whitespace-nowrap">
                    Auto-Fill Formula:
                  </span>
                  <label className="inline-flex items-center gap-1">
                    <span>Base ₹</span>
                    <input
                      type="number"
                      step="0.5"
                      value={baseRate}
                      onChange={(e) => setBaseRate(e.target.value)}
                      className="erp-input w-16 h-[26px] px-1.5 text-right tabular-num"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>Fat</span>
                    <input
                      type="number"
                      step="0.5"
                      value={baseFat}
                      onChange={(e) => setBaseFat(e.target.value)}
                      className="erp-input w-12 h-[26px] px-1 text-right tabular-num"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>SNF</span>
                    <input
                      type="number"
                      step="0.5"
                      value={baseSnf}
                      onChange={(e) => setBaseSnf(e.target.value)}
                      className="erp-input w-12 h-[26px] px-1 text-right tabular-num"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>+/Fat</span>
                    <input
                      type="number"
                      step="0.5"
                      value={fatStepPrice}
                      onChange={(e) => setFatStepPrice(e.target.value)}
                      className="erp-input w-14 h-[26px] px-1 text-right tabular-num"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <span>+/SNF</span>
                    <input
                      type="number"
                      step="0.1"
                      value={snfStepPrice}
                      onChange={(e) => setSnfStepPrice(e.target.value)}
                      className="erp-input w-14 h-[26px] px-1 text-right tabular-num"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoGenerate}
                    className="px-3 h-[26px] rounded-[4px] bg-[#1565c0] hover:bg-[#0d47a1] text-white font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Generate</span>
                  </button>
                </div>
              )}
            </div>

            {chartTab === 'SP' ? (
              <section className="bg-white border border-[#c2ddd5] rounded-[7px] p-5 max-w-lg">
                <h3 className="font-bold text-[15px] text-[#0b3d33] mb-1.5">
                  Special (SP) Default Milk Rate
                </h3>
                <p className="text-[13px] text-slate-600 mb-4">
                  Used automatically for Special (SP) milk entries for Common
                  Rate parties.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="font-semibold text-[#0b3d33] text-[13.5px]">
                    Default SP Rate (₹ / Litre) :
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={draft.spDefaultRate}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        spDefaultRate: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="erp-input w-32 h-[34px] px-3 text-[14.5px] font-bold text-right tabular-num"
                  />
                </div>
              </section>
            ) : (
              <section className="flex-1 min-h-[240px] lg:min-h-0 flex flex-col border border-[#b4d4ca] rounded-[7px] bg-white overflow-hidden">
                <div className="bg-[#126b58] px-3.5 py-2 text-white font-bold text-[13.5px] flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <span>
                    {chartTab === 'B' ? 'Buffalow (B)' : 'Cow (C)'} Fat × S.N.F.
                    Rate Matrix (₹ / Litre)
                  </span>
                  <span className="text-[12px] font-normal text-[#bbf7d0]">
                    Click any rate cell to edit directly
                  </span>
                </div>
                <div className="dairy-scroll flex-1 overflow-auto">
                  <table className="w-full border-collapse text-[13.5px] min-w-[460px]">
                    <thead className="sticky top-0 z-10 bg-[#e2f3ee] text-[#093d32] border-b border-[#b4d4ca]">
                      <tr>
                        <th className="py-2 px-3 text-left font-bold border-r border-[#c8e0d8] w-[130px]">
                          Fat % \ S.N.F.
                        </th>
                        {currentMatrix.snfSteps.map((snf) => (
                          <th
                            key={snf}
                            className="py-2 px-3 text-right font-bold border-r last:border-r-0 border-[#c8e0d8] tabular-num"
                          >
                            SNF {snf.toFixed(1)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {currentMatrix.fatSteps.map((fat, rowIdx) => (
                        <tr
                          key={fat}
                          className={`border-b border-[#e4f0ec] ${
                            rowIdx % 2 === 0 ? 'bg-white' : 'bg-[#f7fcfb]'
                          }`}
                        >
                          <td className="py-1.5 px-3 text-left font-bold bg-[#f9dfed] text-slate-900 border-r border-[#e0c4d5] tabular-num">
                            Fat {fat.toFixed(1)}%
                          </td>
                          {currentMatrix.snfSteps.map((snf) => {
                            const key = `${fat.toFixed(1)}_${snf.toFixed(1)}`;
                            const val = currentMatrix.rates[key] ?? 0;
                            return (
                              <td
                                key={key}
                                className="p-1 border-r last:border-r-0 border-[#ebf4f1] text-right"
                              >
                                <input
                                  type="number"
                                  step="0.1"
                                  value={val}
                                  onChange={(e) =>
                                    handleCellChange(fat, snf, e.target.value)
                                  }
                                  className="w-full max-w-[104px] h-[30px] px-2 text-right font-semibold tabular-num bg-transparent rounded-[4px] hover:bg-[#e6f5f0] focus:bg-[#fef3c7] focus:outline-none border border-transparent focus:border-[#0f5c4c]"
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
