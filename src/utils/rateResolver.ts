import { DEFAULT_COMMON_RATE } from '../db/seedData';
import type {
  CommonRateConfig,
  DairySettings,
  MilkType,
  Party,
  RateCalculationType,
  Trader,
} from '../types/dairy';
import { lookupRateFromChart } from './dairyMath';

export interface ResolvedRateResult {
  /** Calculated ₹ per Litre rate (0 if Fat-based and Fat is not entered yet) */
  ratePerLitre: number;
  /** Whether Priority 1 (Custom Rate) or Priority 2 (Common Rate) was applied */
  source: 'custom' | 'common';
  /** Underlying calculation mode */
  rateType: RateCalculationType | 'chart';
  /** Configured rate parameter (e.g. ₹9.30/fat or ₹56.00/L) */
  configuredRate: number;
  /** Whether Fat input is required to compute final per-litre rate */
  awaitingFat: boolean;
  /** Concise human-readable badge text */
  badgeLabel: string;
  /** Detailed description for tooltip / subtext */
  detailText: string;
}

export function getEffectiveCommonRate(settings: DairySettings): CommonRateConfig {
  return {
    ...DEFAULT_COMMON_RATE,
    ...(settings.commonRate ?? {}),
    spFixedRate:
      settings.commonRate?.spFixedRate ??
      settings.spDefaultRate ??
      DEFAULT_COMMON_RATE.spFixedRate,
  };
}

/**
 * Supports both Indian dairy conventions seamlessly:
 * - Fat-point rate (< 100), e.g., ₹9.30 per 1% Fat -> 5.5% * 9.30 = ₹51.15/L
 * - Kg-Fat rate (>= 100), e.g., ₹930 per Kg Fat -> (5.5% * 930) / 100 = ₹51.15/L
 */
export function calculateFatBasedPerLitreRate(
  fat: number,
  fatRateValue: number
): number {
  if (!Number.isFinite(fat) || fat <= 0 || !Number.isFinite(fatRateValue) || fatRateValue <= 0) {
    return 0;
  }
  const perLitre =
    fatRateValue >= 100 ? (fat * fatRateValue) / 100 : fat * fatRateValue;
  return Number(perLitre.toFixed(2));
}

export function formatFatRateUnit(fatRateValue: number): string {
  if (fatRateValue >= 100) {
    return `₹${fatRateValue.toFixed(0)}/Kg Fat`;
  }
  return `₹${fatRateValue.toFixed(2)}/Fat`;
}

/**
 * Automatic Rate Priority Engine:
 * Priority 1: Customer/Trader Custom Individual Rate (if rateMode === 'custom' && customRateValue > 0)
 * Priority 2: Common / Global Rate Setup (Cow / Buffalo Fat or Fixed, SP Fixed, or Fat×SNF Chart)
 */
export function resolvePartyMilkRate(params: {
  party?: Party | null;
  trader?: Trader | null;
  milkType: MilkType;
  fat: number;
  snf: number;
  settings: DairySettings;
}): ResolvedRateResult {
  const { party, trader, milkType, fat, snf, settings } = params;
  const target = party ?? trader ?? null;

  // PRIORITY 1: Customer-Wise / Trader-Wise Individual Custom Rate
  if (
    target &&
    target.rateMode === 'custom' &&
    typeof target.customRateValue === 'number' &&
    target.customRateValue > 0
  ) {
    const cType: RateCalculationType = target.customRateType ?? 'fixed';
    const cVal = target.customRateValue;

    if (cType === 'fixed') {
      return {
        ratePerLitre: Number(cVal.toFixed(2)),
        source: 'custom',
        rateType: 'fixed',
        configuredRate: cVal,
        awaitingFat: false,
        badgeLabel: 'Custom Rate',
        detailText: `Fixed ₹${cVal.toFixed(2)}/L`,
      };
    }

    const computed = calculateFatBasedPerLitreRate(fat, cVal);
    return {
      ratePerLitre: computed,
      source: 'custom',
      rateType: 'fat',
      configuredRate: cVal,
      awaitingFat: computed <= 0,
      badgeLabel: 'Custom Rate',
      detailText:
        computed > 0
          ? `${formatFatRateUnit(cVal)} → ₹${computed.toFixed(2)}/L`
          : `${formatFatRateUnit(cVal)} (enter Fat)`,
    };
  }

  // PRIORITY 2: Common / Global Rate Setup
  const common = getEffectiveCommonRate(settings);

  if (milkType === 'SP') {
    const spRate = common.spFixedRate || settings.spDefaultRate || 72;
    return {
      ratePerLitre: Number(spRate.toFixed(2)),
      source: 'common',
      rateType: 'fixed',
      configuredRate: spRate,
      awaitingFat: false,
      badgeLabel: 'Common Rate',
      detailText: `SP Fixed ₹${spRate.toFixed(2)}/L`,
    };
  }

  // If user specifically enabled Fat × S.N.F. Auto Rate Chart mode and Fat is entered
  if (!settings.manualRate && fat > 0) {
    const effectiveSnf = snf > 0 ? snf : milkType === 'B' ? 8.5 : 8.2;
    const chartRate = lookupRateFromChart(milkType, fat, effectiveSnf, settings);
    if (chartRate > 0) {
      return {
        ratePerLitre: Number(chartRate.toFixed(2)),
        source: 'common',
        rateType: 'chart',
        configuredRate: chartRate,
        awaitingFat: false,
        badgeLabel: 'Common Rate',
        detailText: `Chart ₹${chartRate.toFixed(2)}/L`,
      };
    }
  }

  const isBuffalo = milkType === 'B';
  const rateType = isBuffalo ? common.buffaloRateType : common.cowRateType;

  if (rateType === 'fixed') {
    const fixedVal = isBuffalo ? common.buffaloFixedRate : common.cowFixedRate;
    return {
      ratePerLitre: Number(fixedVal.toFixed(2)),
      source: 'common',
      rateType: 'fixed',
      configuredRate: fixedVal,
      awaitingFat: false,
      badgeLabel: 'Common Rate',
      detailText: `${isBuffalo ? 'Buffalo' : 'Cow'} Fixed ₹${fixedVal.toFixed(2)}/L`,
    };
  }

  const fatVal = isBuffalo ? common.buffaloFatRate : common.cowFatRate;
  const computed = calculateFatBasedPerLitreRate(fat, fatVal);
  return {
    ratePerLitre: computed,
    source: 'common',
    rateType: 'fat',
    configuredRate: fatVal,
    awaitingFat: computed <= 0,
    badgeLabel: 'Common Rate',
    detailText:
      computed > 0
        ? `${isBuffalo ? 'Buffalo' : 'Cow'} ${formatFatRateUnit(fatVal)} → ₹${computed.toFixed(2)}/L`
        : `${isBuffalo ? 'Buffalo' : 'Cow'} ${formatFatRateUnit(fatVal)} (enter Fat)`,
  };
}
