import type {
  DairySettings,
  MilkEntry,
  MilkType,
  RateChartMatrix,
  TunkCategorySummary,
} from '../types/dairy';

/**
 * K.Fat = (Litre * Fat) / 100
 */
export function calculateKFat(litre: number, fat: number): number {
  if (!Number.isFinite(litre) || !Number.isFinite(fat) || litre <= 0 || fat <= 0) {
    return 0;
  }
  return Number(((litre * fat) / 100).toFixed(2));
}

/**
 * S.N.F. = (L.R. / 4) + (0.21 * Fat) + 0.36
 */
export function calculateSNF(lr: number, fat: number): number {
  if (!Number.isFinite(lr) || lr <= 0) {
    return 0;
  }
  const safeFat = Number.isFinite(fat) && fat > 0 ? fat : 0;
  return Number((lr / 4 + 0.21 * safeFat + 0.36).toFixed(1));
}

/**
 * Amount = Litre * effectiveRate (uses Litre Rate if row Rate is blank/0)
 */
export function calculateAmount(
  litre: number,
  rate: number,
  fallbackLitreRate = 0
): number {
  if (!Number.isFinite(litre) || litre <= 0) return 0;
  const effectiveRate =
    Number.isFinite(rate) && rate > 0
      ? rate
      : Number.isFinite(fallbackLitreRate) && fallbackLitreRate > 0
        ? fallbackLitreRate
        : 0;
  return Number((litre * effectiveRate).toFixed(2));
}

/**
 * Build a Fat x SNF Rate Matrix from base parameters
 */
export function generateRateMatrix(params: {
  fatMin: number;
  fatMax: number;
  fatStep: number;
  snfSteps: number[];
  baseRate: number;
  baseFat: number;
  baseSnf: number;
  ratePerFatUnit: number;
  ratePerSnfUnit: number;
}): RateChartMatrix {
  const fatSteps: number[] = [];
  for (
    let f = Math.round(params.fatMin * 10);
    f <= Math.round(params.fatMax * 10);
    f += Math.round(params.fatStep * 10)
  ) {
    fatSteps.push(Number((f / 10).toFixed(1)));
  }

  const rates: Record<string, number> = {};
  for (const fat of fatSteps) {
    for (const snf of params.snfSteps) {
      const fatDiff = fat - params.baseFat;
      const snfDiff = snf - params.baseSnf;
      const computed =
        params.baseRate +
        fatDiff * params.ratePerFatUnit +
        snfDiff * params.ratePerSnfUnit;
      const key = `${fat.toFixed(1)}_${snf.toFixed(1)}`;
      rates[key] = Number(Math.max(15, computed).toFixed(2));
    }
  }

  return {
    fatSteps,
    snfSteps: params.snfSteps,
    rates,
  };
}

/**
 * Lookup rate per litre from the Fat/SNF Rate Matrix using nearest step matching
 */
export function lookupRateFromChart(
  milkType: MilkType,
  fat: number,
  snf: number,
  settings: DairySettings
): number {
  if (milkType === 'SP') {
    return settings.spDefaultRate;
  }

  const chart = milkType === 'B' ? settings.buffalowChart : settings.cowChart;
  if (!chart || chart.fatSteps.length === 0 || chart.snfSteps.length === 0) {
    return 0;
  }

  const nearestFat = chart.fatSteps.reduce((prev, curr) =>
    Math.abs(curr - fat) < Math.abs(prev - fat) ? curr : prev
  );
  const nearestSnf = chart.snfSteps.reduce((prev, curr) =>
    Math.abs(curr - snf) < Math.abs(prev - snf) ? curr : prev
  );

  const key = `${nearestFat.toFixed(1)}_${nearestSnf.toFixed(1)}`;
  return chart.rates[key] ?? 0;
}

/**
 * Compute Tunk Detail (Tank Summary) for Buffalow, Cow, SP, and Grand Total
 */
export function computeTunkDetail(entries: MilkEntry[]): {
  rows: TunkCategorySummary[];
  totals: {
    litre: number;
    kFat: number;
    amount: number;
    cust: number;
    avgFat: number;
  };
} {
  const categories: { label: string; type: MilkType }[] = [
    { label: 'Buffalow', type: 'B' },
    { label: 'Cow', type: 'C' },
    { label: 'SP', type: 'SP' },
  ];

  const rows: TunkCategorySummary[] = categories.map(({ label, type }) => {
    const matching = entries.filter((e) => e.milkType === type);
    const litre = Number(
      matching.reduce((sum, e) => sum + (e.litre || 0), 0).toFixed(1)
    );
    const kFat = Number(
      matching.reduce((sum, e) => sum + (e.kFat || 0), 0).toFixed(2)
    );
    const amount = Number(
      matching.reduce((sum, e) => sum + (e.amount || 0), 0).toFixed(2)
    );
    return {
      label,
      type,
      litre,
      kFat,
      amount,
      cust: matching.length,
    };
  });

  const totalLitre = Number(
    rows.reduce((sum, r) => sum + r.litre, 0).toFixed(1)
  );
  const totalKFat = Number(
    rows.reduce((sum, r) => sum + r.kFat, 0).toFixed(2)
  );
  const totalAmount = Number(
    rows.reduce((sum, r) => sum + r.amount, 0).toFixed(2)
  );
  const totalCust = rows.reduce((sum, r) => sum + r.cust, 0);
  const avgFat =
    totalLitre > 0 ? Number(((totalKFat / totalLitre) * 100).toFixed(1)) : 0;

  return {
    rows,
    totals: {
      litre: totalLitre,
      kFat: totalKFat,
      amount: totalAmount,
      cust: totalCust,
      avgFat,
    },
  };
}

/**
 * Format YYYY-MM-DD to DD/MM/YYYY
 */
export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/**
 * Format DD/MM/YYYY or partial input back to YYYY-MM-DD
 */
export function parseDisplayDate(displayDate: string): string | null {
  const cleaned = displayDate.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cleaned);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const d = Number(dd);
  const m = Number(mm);
  const y = Number(yyyy);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  return `${yyyy}-${mm}-${dd}`;
}

export function formatTunkValue(value: number, decimals: number): string {
  if (value === 0) return '0';
  return value.toFixed(decimals);
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function downloadFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function entriesToCSV(entries: MilkEntry[]): string {
  const headers = [
    'Date',
    'Shift',
    'Module',
    'Code',
    'Customer/Farmer Name',
    'City',
    'Type',
    'Litre',
    'Fat',
    'K.Fat',
    'L.R.',
    'S.N.F.',
    'Rate',
    'Commission',
    'Amount',
  ];

  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = entries.map((e) => [
    formatDisplayDate(e.date),
    e.shift,
    e.kind === 'sale' ? 'Milk Sale' : 'Milk Purchase',
    e.code,
    e.partyName,
    e.city,
    e.milkType,
    e.litre.toFixed(1),
    e.fat.toFixed(1),
    e.kFat.toFixed(2),
    e.lr,
    e.snf.toFixed(1),
    e.rate.toFixed(2),
    e.commission.toFixed(2),
    e.amount.toFixed(2),
  ]);

  return [headers, ...rows]
    .map((row) => row.map(escapeCell).join(','))
    .join('\n');
}
