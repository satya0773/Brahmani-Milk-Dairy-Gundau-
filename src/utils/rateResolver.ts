import { DEFAULT_COMMON_RATE } from '../db/seedData';
import type {
  CommonRateConfig,
  CustomMilkRateSetting,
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
  /** Configured rate parameter (e.g. ₹9.30/fat, ₹0.66/CLR, or ₹56.00/L) */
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
 * Example: 28 CLR × ₹0.66 = ₹18.48/L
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

/**
 * Converts unit rate shown in Rate box (₹/Fat, ₹/CLR, or Fixed ₹/L)
 * into final ₹ per Litre rate for Amount calculation.
 */
export function calculateRatePerLitreFromUnitRate(params: {
  milkType: MilkType;
  rateType: RateCalculationType | 'chart';
  unitRate: number;
  fat: number;
  lr: number;
}): number {
  const { milkType, rateType, unitRate, fat, lr } = params;
  if (!Number.isFinite(unitRate) || unitRate <= 0) return 0;
  if (rateType === 'fixed' || rateType === 'chart') {
    return Number(unitRate.toFixed(2));
  }
  if (milkType === 'SP' || rateType === 'clr') {
    return calculateClrBasedPerLitreRate(lr, unitRate);
  }
  return calculateFatBasedPerLitreRate(fat, unitRate);
}

export function formatFatRateUnit(fatRateValue: number): string {
  if (fatRateValue >= 100) {
    return `₹${fatRateValue.toFixed(0)}/Kg Fat`;
  }
  return `₹${fatRateValue.toFixed(2)}/Fat`;
}

/**
 * Customer / Trader edit form ke liye B, C, SP custom rate slots prefill karein.
 * Legacy single customRateType/Value ko safe tareeke se defaultMilkType mein map karta hai.
 */
export function getEditableCustomRates(
  target?: Party | Trader | null
): Partial<Record<MilkType, CustomMilkRateSetting>> {
  if (!target) return {};

  if (target.customRates !== undefined) {
    const cleaned: Partial<Record<MilkType, CustomMilkRateSetting>> = {};
    (['B', 'C', 'SP'] as MilkType[]).forEach((mt) => {
      const item = target.customRates?.[mt];
      if (!item) return;
      if (mt === 'SP' && item.rateType === 'fat') return;
      if ((mt === 'B' || mt === 'C') && item.rateType === 'clr') return;
      if (Number.isFinite(item.value) && item.value > 0) {
        cleaned[mt] = { rateType: item.rateType, value: item.value };
      }
    });
    return cleaned;
  }

  if (
    target.rateMode === 'custom' &&
    typeof target.customRateValue === 'number' &&
    target.customRateValue > 0
  ) {
    const legacyType: RateCalculationType = target.customRateType ?? 'fixed';
    const defaultType: MilkType =
      'defaultMilkType' in target ? target.defaultMilkType : 'B';

    if (defaultType === 'SP') {
      if (legacyType === 'clr' || legacyType === 'fixed') {
        return { SP: { rateType: legacyType, value: target.customRateValue } };
      }
      return {};
    }

    if (legacyType === 'fat' || legacyType === 'fixed') {
      return {
        [defaultType]: { rateType: legacyType, value: target.customRateValue },
      };
    }
  }

  return {};
}

/**
 * Kisi specific milk type (B / C / SP) ke liye valid custom rate nikalta hai.
 * Priority: Naya customRates[milkType] -> Legacy fallback (purane saved records ke liye).
 */
export function getCustomRateForMilkType(
  target: Party | Trader | null | undefined,
  milkType: MilkType
): CustomMilkRateSetting | null {
  if (!target || target.rateMode !== 'custom') return null;

  // Naya 3-type structure (agar record mein customRates save ho chuka hai)
  if (target.customRates !== undefined) {
    const slot = target.customRates[milkType];
    if (!slot || !Number.isFinite(slot.value) || slot.value <= 0) {
      return null;
    }
    if (milkType === 'SP' && slot.rateType === 'fat') return null;
    if ((milkType === 'B' || milkType === 'C') && slot.rateType === 'clr') {
      return null;
    }
    return { rateType: slot.rateType, value: slot.value };
  }

  // Legacy single custom rate fallback (purane customers/traders ke liye)
  if (
    typeof target.customRateValue === 'number' &&
    target.customRateValue > 0
  ) {
    const legacyType: RateCalculationType = target.customRateType ?? 'fixed';
    const isParty = 'defaultMilkType' in target;

    if (milkType === 'SP') {
      if (legacyType === 'clr') {
        return { rateType: 'clr', value: target.customRateValue };
      }
      if (legacyType === 'fixed' && isParty && target.defaultMilkType === 'SP') {
        return { rateType: 'fixed', value: target.customRateValue };
      }
      return null;
    }

    if (legacyType === 'clr') return null;
    if (isParty && target.defaultMilkType === 'SP') return null;
    return { rateType: legacyType, value: target.customRateValue };
  }

  return null;
}

/**
 * Automatic Rate Priority Engine:
 * Priority 1: Customer/Trader Custom Individual Rate (B/C: fat|fixed, SP: clr|fixed)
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

  // PRIORITY 1: Customer-Wise / Trader-Wise Individual Custom Rate (per milk type)
  const custom = getCustomRateForMilkType(target, milkType);
  if (custom) {
    const { rateType: cType, value: cVal } = custom;

    if (cType === 'fixed') {
      return {
        ratePerLitre: Number(cVal.toFixed(2)),
        source: 'custom',
        rateType: 'fixed',
        configuredRate: cVal,
        awaitingFat: false,
        awaitingClr: false,
        badgeLabel: 'Custom Rate',
        detailText: `${milkType} Fixed ₹${cVal.toFixed(2)}/L`,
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
            ? `SP ₹${cVal.toFixed(2)}/CLR → ₹${computed.toFixed(2)}/L`
            : `SP ₹${cVal.toFixed(2)}/CLR (enter L.R.)`,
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
