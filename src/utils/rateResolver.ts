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
  /** Calculated ₹ per Litre rate (0 if Fat/CLR is required and not entered yet) */
  ratePerLitre: number;
  /** Whether Priority 1 (Custom Rate) or Priority 2 (Common Rate) was applied */
  source: 'custom' | 'common';
  /** Underlying calculation mode */
  rateType: RateCalculationType | 'chart';
  /** Configured rate parameter (e.g. ₹9.30/fat, ₹1.20/CLR, or ₹56.00/L) */
  configuredRate: number;
  /** Whether Fat input is required to compute final per-litre rate */
  awaitingFat: boolean;
  /** Whether CLR (L.R.) input is required to compute final per-litre rate */
  awaitingClr?: boolean;
  /** Concise human-readable badge text */
  badgeLabel: string;
  /** Detailed description for tooltip / subtext */
  detailText: string;
}

export function getEffectiveCommonRate(settings: DairySettings): CommonRateConfig {
  const defaultWithClr = DEFAULT_COMMON_RATE as Partial<CommonRateConfig>;
  const rawSpFixed =
    settings.commonRate?.spFixedRate ??
    settings.spDefaultRate ??
    DEFAULT_COMMON_RATE.spFixedRate;

  const resolvedSpClrRate =
    settings.commonRate?.spClrRate && settings.commonRate.spClrRate > 0
      ? settings.commonRate.spClrRate
      : settings.spClrDefaultRate && settings.spClrDefaultRate > 0
        ? settings.spClrDefaultRate
        : defaultWithClr.spClrRate && defaultWithClr.spClrRate > 0
          ? defaultWithClr.spClrRate
          : rawSpFixed > 0 && rawSpFixed < 15
            ? rawSpFixed
            : 1.2;

  return {
    ...DEFAULT_COMMON_RATE,
    ...(settings.commonRate ?? {}),
    spRateType: settings.commonRate?.spRateType ?? defaultWithClr.spRateType ?? 'clr',
    spClrRate: resolvedSpClrRate,
    spFixedRate: rawSpFixed,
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

/**
 * Special (SP) Milk CLR pricing:
 * Per-Litre Rate = CLR (L.R.) × CLR Rate
 * Example: 30 CLR × ₹1.20 = ₹36.00/L
 */
export function calculateClrBasedPerLitreRate(
  lr: number,
  clrRateValue: number
): number {
  if (
    !Number.isFinite(lr) ||
    lr <= 0 ||
    !Number.isFinite(clrRateValue) ||
    clrRateValue <= 0
  ) {
    return 0;
  }
  const perLitre = lr * clrRateValue;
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
 * Priority 1: Customer/Trader Custom Individual Rate (for SP, only applied if rateType === 'clr')
 * Priority 2: Common / Global Rate Setup (Cow / Buffalo Fat or Fixed, SP CLR × CLR Rate, or Fat×SNF Chart)
 */
export function resolvePartyMilkRate(params: {
  party?: Party | null;
  trader?: Trader | null;
  milkType: MilkType;
  fat: number;
  lr?: number;
  snf: number;
  settings: DairySettings;
}): ResolvedRateResult {
  const { party, trader, milkType, fat, lr = 0, snf, settings } = params;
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

    // For SP milk, only honor a custom rate if it is explicitly CLR-based.
    // Custom 'fat' or 'fixed' rates (meant for Buffalo/Cow) fall through to Common SP CLR Rate.
    if (milkType !== 'SP' || cType === 'clr') {
      if (cType === 'fixed') {
        return {
          ratePerLitre: Number(cVal.toFixed(2)),
          source: 'custom',
          rateType: 'fixed',
          configuredRate: cVal,
          awaitingFat: false,
          awaitingClr: false,
          badgeLabel: 'Custom Rate',
          detailText: `Fixed ₹${cVal.toFixed(2)}/L`,
        };
      }

      if (cType === 'clr') {
        const computed = calculateClrBasedPerLitreRate(lr, cVal);
        return {
          ratePerLitre: computed,
          source: 'custom',
          rateType: 'clr',
          configuredRate: cVal,
          awaitingFat: false,
          awaitingClr: computed <= 0,
          badgeLabel: 'Custom Rate',
          detailText:
            computed > 0
              ? `₹${cVal.toFixed(2)}/CLR → ₹${computed.toFixed(2)}/L`
              : `₹${cVal.toFixed(2)}/CLR (enter L.R.)`,
        };
      }

      const computed = calculateFatBasedPerLitreRate(fat, cVal);
      return {
        ratePerLitre: computed,
        source: 'custom',
        rateType: 'fat',
        configuredRate: cVal,
        awaitingFat: computed <= 0,
        awaitingClr: false,
        badgeLabel: 'Custom Rate',
        detailText:
          computed > 0
            ? `${formatFatRateUnit(cVal)} → ₹${computed.toFixed(2)}/L`
            : `${formatFatRateUnit(cVal)} (enter Fat)`,
      };
    }
  }

  // PRIORITY 2: Common / Global Rate Setup
  const common = getEffectiveCommonRate(settings);

  if (milkType === 'SP') {
    const spMode: RateCalculationType = common.spRateType ?? 'clr';

    if (spMode === 'fixed') {
      const spRate = common.spFixedRate || settings.spDefaultRate || 72;
      return {
        ratePerLitre: Number(spRate.toFixed(2)),
        source: 'common',
        rateType: 'fixed',
        configuredRate: spRate,
        awaitingFat: false,
        awaitingClr: false,
        badgeLabel: 'Common Rate',
        detailText: `SP Fixed ₹${spRate.toFixed(2)}/L`,
      };
    }

    const clrRate = common.spClrRate ?? 1.2;
    const computed = calculateClrBasedPerLitreRate(lr, clrRate);
    return {
      ratePerLitre: computed,
      source: 'common',
      rateType: 'clr',
      configuredRate: clrRate,
      awaitingFat: false,
      awaitingClr: computed <= 0,
      badgeLabel: 'Common Rate',
      detailText:
        computed > 0
          ? `SP ₹${clrRate.toFixed(2)}/CLR → ₹${computed.toFixed(2)}/L`
          : `SP ₹${clrRate.toFixed(2)}/CLR (enter L.R.)`,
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
        awaitingClr: false,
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
      awaitingClr: false,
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
    awaitingClr: false,
    badgeLabel: 'Common Rate',
    detailText:
      computed > 0
        ? `${isBuffalo ? 'Buffalo' : 'Cow'} ${formatFatRateUnit(fatVal)} → ₹${computed.toFixed(2)}/L`
        : `${isBuffalo ? 'Buffalo' : 'Cow'} ${formatFatRateUnit(fatVal)} (enter Fat)`,
  };
}
