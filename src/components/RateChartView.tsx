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
  calculateClrBasedPerLitreRate,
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
    const normalizedCommon: CommonRateConfig = {
      ...commonDraft,
      spRateType: commonDraft.spRateType ?? 'clr',
      spClrRate: commonDraft.spClrRate ?? 1.2,
      updatedAt: new Date().toISOString(),
    };
    const nextSettings: DairySettings = {
      ...settings,
      spDefaultRate: normalizedCommon.spFixedRate || settings.spDefaultRate,
      spClrDefaultRate: normalizedCommon.spClrRate,
      commonRate: normalizedCommon,
    };
    onUpdateSettings(nextSettings);
    onNotify('Common / Global Rate settings saved.', 'success');
  };

  const handleBulkUpdateClick = () => {
    onBulkUpdateCommonRate({
      ...commonDraft,
      spRateType: commonDraft.spRateType ?? 'clr',
      spClrRate: commonDraft.spClrRate ?? 1.2,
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
  const spMode: RateCalculationType = commonDraft.spRateType ?? 'clr';
  const spClrVal = commonDraft.spClrRate ?? 1.2;
  const spSample =
    spMode === 'clr'
      ? calculateClrBasedPerLitreRate(30, spClrVal)
      : commonDraft.spFixedRate;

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
                        common
