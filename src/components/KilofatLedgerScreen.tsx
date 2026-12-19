import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  Droplets,
  FileText,
  History,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  KilofatLedgerPeriod,
  KilofatRowItem,
  MilkEntry,
  Shift,
} from '../types/dairy';
import {
  calcKf,
  cloneClosingStockAsOpening,
  createKilofatRow,
  formatPeriodLabelHi,
  formatShortDate,
  generateId,
  round2,
  shiftLabelHi,
  summarizeEntriesForRange,
  summarizeKilofatLedger,
  toShiftSortKey,
} from '../utils/kilofatLedger';

interface KilofatLedgerScreenProps {
  dairyName: string;
  entries: MilkEntry[];
  ledgers: KilofatLedgerPeriod[];
  onSaveLedger: (ledger: KilofatLedgerPeriod) => Promise<void> | void;
  onDeleteLedger: (ledgerId: string) => Promise<void> | void;
  onBack: () => void;
}

type ActiveTab = 'milaan' | 'history';

const FONT_STACK =
  "'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', 'Noto Sans', system-ui, sans-serif";

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function fmtNum(val: number, maxDecimals = 2): string {
  const safe = Number.isFinite(val) ? val : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

function fmtKf(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

interface CardTableRow {
  label: string;
  subLabel?: string;
  dotColor?: string;
  litre: number;
  fatText: string;
  hasFatBadge?: boolean;
  kf: number;
  isSubtotal?: boolean;
  isHighlightIn?: boolean;
}

function buildCardCanvas(
  dairyName: string,
  ledger: KilofatLedgerPeriod
): HTMLCanvasElement {
  const summary = summarizeKilofatLedger(ledger);
  const periodText = formatPeriodLabelHi(
    ledger.fromDate,
    ledger.fromShift,
    ledger.toDate,
    ledger.toShift
  );
  const hasOpening = summary.opening.litre > 0 || summary.opening.kFat > 0;
  const hasSale = summary.saleLitre > 0 || summary.saleKFat > 0;
  const hasSpNote = summary.nonFatSpLitre > 0;

  const rows: CardTableRow[] = [];

  if (hasOpening) {
    ledger.openingStock.forEach((row, idx) => {
      if (!(row.litre > 0 || row.fat > 0)) return;
      const meta: string[] = [];
      if (row.lr && row.lr > 0) meta.push(`CLR: ${row.lr}`);
      if (row.remark?.trim()) meta.push(row.remark.trim());
      rows.push({
        label: row.label.trim() || `ओपनिंग स्टॉक ${idx + 1}`,
        subLabel: meta.length ? meta.join(' • ') : undefined,
        dotColor: '#64748b',
        litre: row.litre,
        fatText: `${fmtNum(row.fat, 3)}`,
        hasFatBadge: true,
        kf: calcKf(row.litre, row.fat),
      });
    });
  }

  rows.push({
    label: 'दूध खरीदी',
    dotColor: '#0f766e',
    litre: summary.purchaseLitre,
    fatText:
      summary.purchaseLitre > 0 ? `${fmtNum(summary.purchaseAvgFat, 3)}` : '—',
    hasFatBadge: summary.purchaseLitre > 0,
    kf: summary.purchaseKFat,
    isHighlightIn: true,
  });

  if (hasSale) {
    rows.push({
      label: 'दूध बिक्री (Sale)',
      dotColor: '#7c3aed',
      litre: summary.saleLitre,
      fatText: summary.saleLitre > 0 ? `${fmtNum(summary.saleAvgFat, 3)}` : '—',
      hasFatBadge: summary.saleLitre > 0,
      kf: summary.saleKFat,
    });
  }

  ledger.tankers.forEach((row, idx) => {
    if (!(row.litre > 0 || row.fat > 0)) return;
    const datePart = row.date ? ` (${formatShortDate(row.date)})` : '';
    const meta: string[] = [];
    if (row.lr && row.lr > 0) meta.push(`CLR: ${row.lr}`);
    if (row.remark?.trim()) meta.push(row.remark.trim());
    rows.push({
      label:
        (row.label.trim() || `टैंकर ${idx + 1}`) +
        (row.label.includes('(') ? '' : datePart),
      subLabel: meta.length ? meta.join(' • ') : undefined,
      dotColor: '#0284c7',
      litre: row.litre,
      fatText: `${fmtNum(row.fat, 3)}`,
      hasFatBadge: true,
      kf: calcKf(row.litre, row.fat),
    });
  });

  ledger.closingStock.forEach((row, idx) => {
    if (!(row.litre > 0 || row.fat > 0)) return;
    const meta: string[] = [];
    if (row.lr && row.lr > 0) meta.push(`CLR: ${row.lr}`);
    if (row.remark?.trim()) meta.push(row.remark.trim());
    rows.push({
      label: row.label.trim() || `स्टॉक ${idx + 1}`,
      subLabel: meta.length ? meta.join(' • ') : undefined,
      dotColor: '#d97706',
      litre: row.litre,
      fatText: `${fmtNum(row.fat, 3)}`,
      hasFatBadge: true,
      kf: calcKf(row.litre, row.fat),
    });
  });

  if (hasOpening || hasSale) {
    rows.push({
      label: 'कुल IN (ओपनिंग + खरीदी)',
      litre: summary.inLitre,
      fatText:
        summary.inLitre > 0
          ? `${fmtNum(round2((summary.inKFat / summary.inLitre) * 100), 2)}`
          : '—',
      hasFatBadge: summary.inLitre > 0,
      kf: summary.inKFat,
      isSubtotal: true,
    });
    rows.push({
      label: 'कुल OUT (बिक्री + टैंकर + स्टॉक)',
      litre: summary.outLitre,
      fatText: summary.outLitre > 0 ? `${fmtNum(summary.outAvgFat, 3)}` : '—',
      hasFatBadge: summary.outLitre > 0,
      kf: summary.outKFat,
      isSubtotal: true,
    });
  } else {
    rows.push({
      label: 'कुल (टैंकर + स्टॉक)',
      litre: summary.totalOutNoSaleLitre,
      fatText:
        summary.totalOutNoSaleLitre > 0
          ? `${fmtNum(summary.totalOutNoSaleAvgFat, 3)}`
          : '—',
      hasFatBadge: summary.totalOutNoSaleLitre > 0,
      kf: summary.totalOutNoSaleKFat,
      isSubtotal: true,
    });
  }

  const rowHeights = rows.map((r) => (r.subLabel ? 56 : 44));
  const tableHeaderH = 38;
  const tableBodyH = rowHeights.reduce((a, b) => a + b, 0);
  const tableH = tableHeaderH + tableBodyH;

  const logicalW = 640;
  const pad = 28;
  const cardX = pad;
  const cardW = logicalW - pad * 2;
  const innerX = cardX + 24;
  const innerW = cardW - 48;
  const headerH = 144;
  const kpiH = 98;
  const spStripH = hasSpNote ? 36 : 0;
  const sectionTitleH = 26;
  const savBoxH = 94;
  const noteH = ledger.note?.trim() ? 22 : 0;
  const footerH = 36 + noteH;

  const cardH =
    headerH +
    22 +
    kpiH +
    (hasSpNote ? 12 + spStripH : 0) +
    20 +
    sectionTitleH +
    8 +
    tableH +
    18 +
    savBoxH +
    16 +
    footerH +
    12;

  const logicalH = pad * 2 + cardH;
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = logicalW * scale;
  canvas.height = logicalH * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(scale, scale);

  // Outer canvas background
  ctx.fillStyle = '#ebf1f6';
  ctx.fillRect(0, 0, logicalW, logicalH);

  // Main white card
  ctx.save();
  drawRoundedRect(ctx, cardX, pad, cardW, cardH, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#d5e0ea';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();

  // Header gradient (Brahmani Milk Dairy emerald green)
  const hGrad = ctx.createLinearGradient(cardX, pad, cardX + cardW, pad + headerH);
  hGrad.addColorStop(0, '#0a4539');
  hGrad.addColorStop(0.6, '#0f6a56');
  hGrad.addColorStop(1, '#148068');
  ctx.fillStyle = hGrad;
  ctx.fillRect(cardX, pad, cardW, headerH);

  // Top badge
  const badgeText = `${dairyName || 'ब्राह्मणी मिल्क डेयरी'} • किलोफेंट लेजर`;
  ctx.font = `600 11.5px ${FONT_STACK}`;
  const badgeW = Math.min(innerW - 76, ctx.measureText(badgeText).width + 24);
  drawRoundedRect(ctx, innerX, pad + 24, badgeW, 24, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#d1fae5';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(badgeText, innerX + 12, pad + 36);

  // Header title
  ctx.font = `700 24px ${FONT_STACK}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('दूध खरीदी एवं बचत विवरण', innerX, pad + 72);

  // White date pill
  ctx.font = `700 13.5px ${FONT_STACK}`;
  const datePillW = Math.min(innerW - 70, ctx.measureText(periodText).width + 28);
  drawRoundedRect(ctx, innerX, pad + 96, datePillW, 30, 10);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.fillStyle = '#0a4539';
  ctx.fillText(periodText, innerX + 14, pad + 111);

  // Droplet emblem on right
  const iconBoxX = cardX + cardW - 24 - 56;
  const iconBoxY = pad + 42;
  drawRoundedRect(ctx, iconBoxX, iconBoxY, 56, 56, 16);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(iconBoxX + 28, iconBoxY + 14);
  ctx.bezierCurveTo(
    iconBoxX + 41,
    iconBoxY + 29,
    iconBoxX + 42,
    iconBoxY + 41,
    iconBoxX + 28,
    iconBoxY + 42
  );
  ctx.bezierCurveTo(
    iconBoxX + 14,
    iconBoxY + 41,
    iconBoxX + 15,
    iconBoxY + 29,
    iconBoxX + 28,
    iconBoxY + 14
  );
  ctx.closePath();
  ctx.fillStyle = '#d1fae5';
  ctx.fill();

  // KPI cards row
  let curY = pad + headerH + 22;
  const kpiGap = 12;
  const kpiW = (innerW - kpiGap * 2) / 3;
  const isGain = summary.bachatKf >= 0;

  const kpis = [
    {
      label: 'दूध खरीदी',
      main: fmtNum(summary.purchaseLitre),
      sub: `${fmtKf(summary.purchaseKFat)} किलोफेंट`,
      foot: `फैट: ${summary.purchaseLitre > 0 ? fmtNum(summary.purchaseAvgFat, 3) : '0'}%`,
      bg: '#f8fafc',
      border: '#d8e2ec',
      accent: '#0f766e',
      labelColor: '#475569',
      mainColor: '#0f172a',
      subColor: '#475569',
      footColor: '#0f766e',
    },
    {
      label: hasSale ? 'कुल OUT (बिक्री+टैंकर+स्टॉक)' : 'टैंकर + स्टॉक',
      main: fmtNum(hasSale ? summary.outLitre : summary.totalOutNoSaleLitre),
      sub: `${fmtKf(hasSale ? summary.outKFat : summary.totalOutNoSaleKFat)} किलोफेंट`,
      foot: `फैट: ${fmtNum(
        hasSale ? summary.outAvgFat : summary.totalOutNoSaleAvgFat,
        3
      )}%`,
      bg: '#f8fafc',
      border: '#d8e2ec',
      accent: '#0284c7',
      labelColor: '#475569',
      mainColor: '#0f172a',
      subColor: '#475569',
      footColor: '#0369a1',
    },
    {
      label: isGain ? 'बचत' : 'घटत',
      main: `${isGain ? '' : ''}${fmtKf(summary.bachatKf)}`,
      sub: 'किलोफेंट',
      foot: `${fmtNum(summary.dora, 2)} डोरा`,
      bg: isGain ? '#ecfdf5' : '#fef2f2',
      border: isGain ? '#a7f3d0' : '#fecaca',
      accent: isGain ? '#059669' : '#dc2626',
      labelColor: isGain ? '#065f46' : '#991b1b',
      mainColor: isGain ? '#064e3b' : '#7f1d1d',
      subColor: isGain ? '#047857' : '#b91c1c',
      footColor: isGain ? '#065f46' : '#991b1b',
    },
  ];

  kpis.forEach((k, idx) => {
    const x = innerX + idx * (kpiW + kpiGap);
    ctx.save();
    drawRoundedRect(ctx, x, curY, kpiW, kpiH, 14);
    ctx.fillStyle = k.bg;
    ctx.fill();
    ctx.strokeStyle = k.border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.clip();
    ctx.fillStyle = k.accent;
    ctx.fillRect(x, curY, kpiW, 4);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 11px ${FONT_STACK}`;
    ctx.fillStyle = k.labelColor;
    ctx.fillText(k.label, x + 12, curY + 22);

    ctx.font = `700 21px ${FONT_STACK}`;
    ctx.fillStyle = k.mainColor;
    ctx.fillText(k.main, x + 12, curY + 46);

    ctx.font = `600 11px ${FONT_STACK}`;
    ctx.fillStyle = k.subColor;
    ctx.fillText(k.sub, x + 12, curY + 69);

    ctx.font = `700 11px ${FONT_STACK}`;
    ctx.fillStyle = k.footColor;
    ctx.fillText(k.foot, x + 12, curY + 85);
  });

  curY += kpiH;

  // Optional non-fat SP warning strip
  if (hasSpNote) {
    curY += 12;
    drawRoundedRect(ctx, innerX, curY, innerW, spStripH, 9);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
    ctx.strokeStyle = '#fcd34d';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = `600 11.5px ${FONT_STACK}`;
    ctx.fillStyle = '#92400e';
    ctx.textAlign = 'left';
    ctx.fillText(
      `नोट: SP (बिना-फैट) दूध ${fmtNum(summary.nonFatSpLitre)} L अलग रखा गया है।`,
      innerX + 12,
      curY + spStripH / 2
    );
    curY += spStripH;
  }

  // Section heading
  curY += 20;
  drawRoundedRect(ctx, innerX, curY + 4, 4, 15, 2);
  ctx.fillStyle = '#0f6a56';
  ctx.fill();
  ctx.font = `700 13.5px ${FONT_STACK}`;
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'left';
  ctx.fillText('विस्तृत विवरण', innerX + 12, curY + 12);

  curY += sectionTitleH + 8;

  // Table column X anchors
  const colLabelX = innerX + 14;
  const colLitreRight = innerX + 332;
  const colFatCenter = innerX + 382;
  const colKfRight = innerX + innerW - 14;

  // Table container clip
  ctx.save();
  drawRoundedRect(ctx, innerX, curY, innerW, tableH, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();

  // Table header
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(innerX, curY, innerW, tableHeaderH);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(innerX, curY + tableHeaderH);
  ctx.lineTo(innerX + innerW, curY + tableHeaderH);
  ctx.stroke();

  ctx.font = `700 12.5px ${FONT_STACK}`;
  ctx.fillStyle = '#334155';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('विवरण', colLabelX, curY + tableHeaderH / 2);
  ctx.textAlign = 'right';
  ctx.fillText('मात्रा (L)', colLitreRight, curY + tableHeaderH / 2);
  ctx.textAlign = 'center';
  ctx.fillText('फैट (%)', colFatCenter, curY + tableHeaderH / 2);
  ctx.textAlign = 'right';
  ctx.fillText('किलोफेंट', colKfRight, curY + tableHeaderH / 2);

  let ry = curY + tableHeaderH;
  rows.forEach((row, idx) => {
    const rh = rowHeights[idx];
    if (row.isSubtotal) {
      ctx.fillStyle = '#eef7f5';
      ctx.fillRect(innerX, ry, innerW, rh);
      ctx.strokeStyle = '#6ee7b7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(innerX, ry);
      ctx.lineTo(innerX + innerW, ry);
      ctx.stroke();
    } else if (row.isHighlightIn) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(innerX, ry, innerW, rh);
    }

    if (idx < rows.length - 1) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(innerX, ry + rh);
      ctx.lineTo(innerX + innerW, ry + rh);
      ctx.stroke();
    }

    const midY = row.subLabel ? ry + 20 : ry + rh / 2;
    let textStartX = colLabelX;
    if (row.dotColor && !row.isSubtotal) {
      ctx.beginPath();
      ctx.arc(colLabelX + 4, midY, 4, 0, Math.PI * 2);
      ctx.fillStyle = row.dotColor;
      ctx.fill();
      textStartX = colLabelX + 16;
    }

    ctx.textAlign = 'left';
    ctx.font = `${row.isSubtotal ? '700' : '600'} 13.5px ${FONT_STACK}`;
    ctx.fillStyle = row.isSubtotal ? '#0a4539' : '#0f172a';
    ctx.fillText(row.label, textStartX, midY);

    if (row.subLabel) {
      ctx.font = `500 10.5px ${FONT_STACK}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(row.subLabel, textStartX, ry + 39);
    }

    ctx.textAlign = 'right';
    ctx.font = `${row.isSubtotal ? '700' : '600'} 14px ${FONT_STACK}`;
    ctx.fillStyle = row.isSubtotal ? '#0a4539' : '#1e293b';
    ctx.fillText(fmtNum(row.litre), colLitreRight, ry + rh / 2);

    if (row.hasFatBadge) {
      const bW = Math.max(54, ctx.measureText(row.fatText).width + 14);
      const bH = 22;
      drawRoundedRect(ctx, colFatCenter - bW / 2, ry + rh / 2 - bH / 2, bW, bH, 7);
      ctx.fillStyle = '#e0f2fe';
      ctx.fill();
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `700 12px ${FONT_STACK}`;
      ctx.fillStyle = '#0369a1';
      ctx.fillText(row.fatText, colFatCenter, ry + rh / 2);
    } else {
      ctx.textAlign = 'center';
      ctx.font = `600 13px ${FONT_STACK}`;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(row.fatText, colFatCenter, ry + rh / 2);
    }

    ctx.textAlign = 'right';
    ctx.font = `700 14px ${FONT_STACK}`;
    ctx.fillStyle =
      row.isSubtotal || row.isHighlightIn ? '#0a4539' : '#1e293b';
    ctx.fillText(fmtKf(row.kf), colKfRight, ry + rh / 2);

    ry += rh;
  });

  ctx.restore();

  // Savings / Loss highlight box
  curY += tableH + 18;
  ctx.save();
  drawRoundedRect(ctx, innerX, curY, innerW, savBoxH, 14);
  const sGrad = ctx.createLinearGradient(innerX, curY, innerX + innerW, curY + savBoxH);
  if (isGain) {
    sGrad.addColorStop(0, '#ecfdf5');
    sGrad.addColorStop(1, '#d1fae5');
  } else {
    sGrad.addColorStop(0, '#fef2f2');
    sGrad.addColorStop(1, '#fee2e2');
  }
  ctx.fillStyle = sGrad;
  ctx.fill();
  ctx.strokeStyle = isGain ? '#34d399' : '#f87171';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.clip();
  ctx.fillStyle = isGain ? '#059669' : '#dc2626';
  ctx.fillRect(innerX, curY, 7, savBoxH);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 17px ${FONT_STACK}`;
  ctx.fillStyle = isGain ? '#064e3b' : '#7f1d1d';
  ctx.fillText(isGain ? 'कुल बचत' : 'कुल घटत', innerX + 22, curY + 26);

  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillStyle = isGain ? '#047857' : '#b91c1c';
  ctx.fillText(
    `${fmtKf(summary.outKFat)} − ${fmtKf(summary.inKFat)} = ${fmtKf(summary.bachatKf)} किलोफेंट`,
    innerX + 22,
    curY + 51
  );

  const qtySign = summary.diffLitre > 0 ? '+' : '';
  ctx.font = `600 11px ${FONT_STACK}`;
  ctx.fillStyle = isGain ? '#065f46' : '#991b1b';
  ctx.fillText(
    `मात्रा फ़र्क: ${qtySign}${fmtNum(summary.diffLitre)} L`,
    innerX + 22,
    curY + 73
  );

  ctx.textAlign = 'right';
  ctx.font = `800 23px ${FONT_STACK}`;
  ctx.fillStyle = isGain ? '#064e3b' : '#7f1d1d';
  ctx.fillText(`${fmtKf(summary.bachatKf)} किलोफेंट`, innerX + innerW - 18, curY + 32);

  const doraLabel = `${fmtNum(summary.dora, 2)} डोरा`;
  ctx.font = `700 13px ${FONT_STACK}`;
  const doraW = Math.max(88, ctx.measureText(doraLabel).width + 26);
  const doraX = innerX + innerW - 18 - doraW;
  drawRoundedRect(ctx, doraX, curY + 52, doraW, 27, 14);
  ctx.fillStyle = isGain ? '#059669' : '#dc2626';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(doraLabel, doraX + doraW / 2, curY + 65.5);

  // Footer
  curY += savBoxH + 16;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, curY);
  ctx.lineTo(innerX + innerW, curY);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `500 11.5px ${FONT_STACK}`;
  ctx.fillStyle = '#64748b';
  ctx.fillText(`अवधि: ${periodText}`, innerX + innerW / 2, curY + 20);
  if (ledger.note?.trim()) {
    ctx.font = `500 10.5px ${FONT_STACK}`;
    ctx.fillStyle = '#475569';
    ctx.fillText(`नोट: ${ledger.note.trim()}`, innerX + innerW / 2, curY + 39);
  }

  ctx.restore();
  return canvas;
}

export const KilofatLedgerScreen: React.FC<KilofatLedgerScreenProps> = ({
  dairyName,
  entries,
  ledgers,
  onSaveLedger,
  onDeleteLedger,
  onBack,
}) => {
  const defaultDate = todayIso();

  const [activeTab, setActiveTab] = useState<ActiveTab>('milaan');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCreatedAt, setEditingCreatedAt] = useState<string | null>(null);

  const [fromDate, setFromDate] = useState<string>(defaultDate);
  const [fromShift, setFromShift] = useState<Shift>('Morning');
  const [toDate, setToDate] = useState<string>(defaultDate);
  const [toShift, setToShift] = useState<Shift>('Morning');
  const [openingStock, setOpeningStock] = useState<KilofatRowItem[]>([]);
  const [tankers, setTankers] = useState<KilofatRowItem[]>([
    createKilofatRow({ date: defaultDate, label: 'टैंकर 1' }),
  ]);
  const [closingStock, setClosingStock] = useState<KilofatRowItem[]>([
    createKilofatRow({ date: defaultDate, label: 'स्टॉक' }),
  ]);
  const [note, setNote] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [copiedOk, setCopiedOk] = useState<boolean>(false);

  const showStatus = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? '' : prev));
    }, 3500);
  };

  const isRangeInverted =
    toShiftSortKey(fromDate, fromShift) > toShiftSortKey(toDate, toShift);

  const rangeSummary = useMemo(
    () => summarizeEntriesForRange(entries, fromDate, fromShift, toDate, toShift),
    [entries, fromDate, fromShift, toDate, toShift]
  );

  const workingLedger: KilofatLedgerPeriod = useMemo(
    () => ({
      id: editingId ?? 'draft',
      fromDate,
      fromShift,
      toDate,
      toShift,
      openingStock,
      tankers,
      closingStock,
      purchaseLitre: rangeSummary.purchaseLitre,
      purchaseKFat: rangeSummary.purchaseKFat,
      saleLitre: rangeSummary.saleLitre,
      saleKFat: rangeSummary.saleKFat,
      nonFatSpLitre: round2(
        rangeSummary.nonFatSpPurchaseLitre + rangeSummary.nonFatSpSaleLitre
      ),
      note,
      createdAt: editingCreatedAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [
      editingId,
      editingCreatedAt,
      fromDate,
      fromShift,
      toDate,
      toShift,
      openingStock,
      tankers,
      closingStock,
      rangeSummary,
      note,
    ]
  );

  const summary = useMemo(
    () => summarizeKilofatLedger(workingLedger),
    [workingLedger]
  );

  const periodLabel = formatPeriodLabelHi(fromDate, fromShift, toDate, toShift);
  const isGain = summary.bachatKf >= 0;
  const hasOpening = summary.opening.litre > 0 || summary.opening.kFat > 0;
  const hasSale = summary.saleLitre > 0 || summary.saleKFat > 0;

  const sortedLedgers = useMemo(
    () =>
      [...ledgers].sort((a, b) => {
        const cmp = toShiftSortKey(b.toDate, b.toShift).localeCompare(
          toShiftSortKey(a.toDate, a.toShift)
        );
        if (cmp !== 0) return cmp;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      }),
    [ledgers]
  );

  const historyTotals = useMemo(() => {
    let purchaseLitre = 0;
    let purchaseKFat = 0;
    let saleLitre = 0;
    let saleKFat = 0;
    let tankerLitre = 0;
    let tankerKFat = 0;
    let bachatKf = 0;
    sortedLedgers.forEach((item) => {
      const s = summarizeKilofatLedger(item);
      purchaseLitre += s.purchaseLitre;
      purchaseKFat += s.purchaseKFat;
      saleLitre += s.saleLitre;
      saleKFat += s.saleKFat;
      tankerLitre += s.tankers.litre;
      tankerKFat += s.tankers.kFat;
      bachatKf += s.bachatKf;
    });
    const finalPurchase = round2(purchaseLitre);
    const finalBachat = round2(bachatKf);
    return {
      purchaseLitre: finalPurchase,
      purchaseKFat: round2(purchaseKFat),
      saleLitre: round2(saleLitre),
      saleKFat: round2(saleKFat),
      tankerLitre: round2(tankerLitre),
      tankerKFat: round2(tankerKFat),
      bachatKf: finalBachat,
      dora: finalPurchase > 0 ? round2(finalBachat / (finalPurchase / 1000)) : 0,
    };
  }, [sortedLedgers]);

  const updateRow = (
    setter: React.Dispatch<React.SetStateAction<KilofatRowItem[]>>,
    id: string,
    patch: Partial<KilofatRowItem>
  ) => {
    setter((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (
    setter: React.Dispatch<React.SetStateAction<KilofatRowItem[]>>,
    id: string
  ) => {
    setter((prev) => prev.filter((r) => r.id !== id));
  };

  const handleLoadPrevClosing = () => {
    const prevRows = cloneClosingStockAsOpening(ledgers, fromDate, fromShift);
    if (!prevRows.length) {
      showStatus('पिछला कोई Closing Stock सेव नहीं मिला।');
      return;
    }
    setOpeningStock(prevRows);
    showStatus('पिछला Closing Stock, Opening Stock में आ गया।');
  };

  const handleResetForm = () => {
    setEditingId(null);
    setEditingCreatedAt(null);
    setOpeningStock([]);
    setTankers([createKilofatRow({ date: toDate, label: 'टैंकर 1' })]);
    setClosingStock([createKilofatRow({ date: toDate, label: 'स्टॉक' })]);
    setNote('');
    showStatus('नया फॉर्म तैयार है।');
  };

  const handleSave = async () => {
    if (isRangeInverted) {
      showStatus('कृपया सही तारीख़ चुनें: "से" तारीख़, "तक" से बड़ी है।');
      return;
    }
    const now = new Date().toISOString();
    const record: KilofatLedgerPeriod = {
      ...workingLedger,
      id: editingId ?? generateId('kfl'),
      createdAt: editingCreatedAt ?? now,
      updatedAt: now,
    };
    await onSaveLedger(record);
    setEditingId(record.id);
    setEditingCreatedAt(record.createdAt);
    showStatus('किलोफेंट लेजर सेव हो गया!');
  };

  const handleEditFromHistory = (item: KilofatLedgerPeriod) => {
    setEditingId(item.id);
    setEditingCreatedAt(item.createdAt);
    setFromDate(item.fromDate);
    setFromShift(item.fromShift);
    setToDate(item.toDate);
    setToShift(item.toShift);
    setOpeningStock(item.openingStock.map((r) => ({ ...r })));
    setTankers(
      item.tankers.length
        ? item.tankers.map((r) => ({ ...r }))
        : [createKilofatRow({ date: item.toDate, label: 'टैंकर 1' })]
    );
    setClosingStock(
      item.closingStock.length
        ? item.closingStock.map((r) => ({ ...r }))
        : [createKilofatRow({ date: item.toDate, label: 'स्टॉक' })]
    );
    setNote(item.note ?? '');
    setActiveTab('milaan');
  };

  const handleDeleteFromHistory = async (item: KilofatLedgerPeriod) => {
    const label = formatPeriodLabelHi(
      item.fromDate,
      item.fromShift,
      item.toDate,
      item.toShift
    );
    const ok = window.confirm(`क्या आप "${label}" का लेजर हटाना चाहते हैं?`);
    if (!ok) return;
    await onDeleteLedger(item.id);
    if (editingId === item.id) {
      setEditingId(null);
      setEditingCreatedAt(null);
    }
    showStatus('लेजर रिकॉर्ड हटा दिया गया।');
  };

  const downloadLedgerPng = (target: KilofatLedgerPeriod) => {
    try {
      const canvas = buildCardCanvas(dairyName, target);
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `kilofat_${target.fromDate}_to_${target.toDate}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showStatus('PNG इमेज डाउनलोड हो गई!');
    } catch {
      showStatus('PNG डाउनलोड करने में दिक्कत आई।');
    }
  };

  const copyLedgerPng = async (target: KilofatLedgerPeriod) => {
    try {
      const canvas = buildCardCanvas(dairyName, target);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png')
      );
      if (!blob || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        downloadLedgerPng(target);
        showStatus('कॉपी सपोर्ट नहीं मिला, PNG डाउनलोड कर दी गई।');
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedOk(true);
      window.setTimeout(() => setCopiedOk(false), 2200);
      showStatus('इमेज कॉपी हो गई — WhatsApp में Ctrl+V करके भेजें!');
    } catch {
      downloadLedgerPng(target);
      showStatus('सीधा कॉपी ब्लॉक हुआ, इसलिए PNG डाउनलोड कर दी गई।');
    }
  };

  const renderRowEditor = (
    title: string,
    dotClass: string,
    rows: KilofatRowItem[],
    setter: React.Dispatch<React.SetStateAction<KilofatRowItem[]>>,
    defaultPrefix: string,
    extraButton?: React.ReactNode
  ) => (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 font-hindi font-bold text-slate-800 text-[14.5px]">
          <span className={`w-2.5 h-2.5 rounded-full ${dotClass}`} />
          <span>{title}</span>
          <span className="text-[12px] font-semibold text-slate-500">
            ({rows.length})
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {extraButton}
          <button
            type="button"
            onClick={() =>
              setter((prev) => [
                ...prev,
                createKilofatRow({
                  date: toDate,
                  label: `${defaultPrefix} ${prev.length + 1}`,
                }),
              ])
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-semibold bg-[#0f6a56] text-white hover:bg-[#0a4539] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>जोड़ें</span>
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="text-[12.5px] text-slate-400 italic py-2">
          कोई एंट्री नहीं (ज़्यादा स्टॉक/कैन हों तो "+ जोड़ें" दबाएं)।
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => {
            const rowKf = calcKf(row.litre, row.fat);
            return (
              <div
                key={row.id}
                className="grid grid-cols-12 gap-2 items-end bg-slate-50 border border-slate-200 rounded-lg p-2"
              >
                <div className="col-span-6 sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    तारीख़
                  </label>
                  <input
                    type="date"
                    value={row.date}
                    onChange={(e) =>
                      updateRow(setter, row.id, { date: e.target.value })
                    }
                    className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-[12.5px]"
                  />
                </div>

                <div className="col-span-6 sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    नाम / लेबल
                  </label>
                  <input
                    type="text"
                    value={row.label}
                    placeholder={defaultPrefix}
                    onChange={(e) =>
                      updateRow(setter, row.id, { label: e.target.value })
                    }
                    className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-[12.5px]"
                  />
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    मात्रा (L/Kg)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={row.litre === 0 ? '' : row.litre}
                    placeholder="0"
                    onChange={(e) =>
                      updateRow(setter, row.id, {
                        litre: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-[12.5px] font-semibold text-right"
                  />
                </div>

                <div className="col-span-4 sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    फैट %
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={row.fat === 0 ? '' : row.fat}
                    placeholder="0"
                    onChange={(e) =>
                      updateRow(setter, row.id, {
                        fat: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-[12.5px] font-semibold text-right"
                  />
                </div>

                <div className="col-span-4 sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    CLR
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={row.lr ?? ''}
                    placeholder="—"
                    onChange={(e) =>
                      updateRow(setter, row.id, {
                        lr: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-[12.5px] text-right"
                  />
                </div>

                <div className="col-span-7 sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    रिमार्क (जैसे पानी मिक्स)
                  </label>
                  <input
                    type="text"
                    value={row.remark ?? ''}
                    placeholder="वैकल्पिक नोट"
                    onChange={(e) =>
                      updateRow(setter, row.id, { remark: e.target.value })
                    }
                    className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-[12px]"
                  />
                </div>

                <div className="col-span-3 sm:col-span-1 text-right">
                  <div className="text-[10.5px] font-semibold text-slate-500">
                    KF
                  </div>
                  <div className="h-8 flex items-center justify-end text-[13px] font-bold text-[#0a4539]">
                    {fmtKf(rowKf)}
                  </div>
                </div>

                <div className="col-span-2 sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeRow(setter, row.id)}
                    title="हटाएं"
                    className="w-8 h-8 rounded border border-red-200 bg-red-50 text-red-600 flex items-center justify-center hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
  return (
    <div className="flex-1 overflow-auto bg-[#ebf1f6] p-3 sm:p-4">
      {/* Top Toolbar */}
      <div className="no-print max-w-[1320px] mx-auto mb-3 flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-700 font-semibold text-[13px] hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>वापस</span>
          </button>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#0f6a56] text-white flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-hindi font-bold text-[17px] leading-tight text-[#0a4539]">
                किलोफेंट लेजर (Kilofat Ledger)
              </h2>
              <p className="text-[11.5px] text-slate-500">
                दूध खरीदी, बिक्री, टैंकर और स्टॉक का बचत/घटत मिलान
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('milaan')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13px] font-bold cursor-pointer ${
              activeTab === 'milaan'
                ? 'bg-[#0f6a56] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Droplets className="w-4 h-4" />
            <span>मिलान / नई एंट्री</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13px] font-bold cursor-pointer ${
              activeTab === 'history'
                ? 'bg-[#0f6a56] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            <span>लेजर हिस्ट्री ({sortedLedgers.length})</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="no-print max-w-[1320px] mx-auto mb-3 rounded-lg bg-[#ecfdf5] border border-emerald-300 text-emerald-900 px-3.5 py-2 text-[13px] font-semibold">
          {statusMessage}
        </div>
      )}

      {activeTab === 'milaan' ? (
        <div className="max-w-[1320px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* LEFT: Entry Form */}
          <div className="no-print xl:col-span-7 space-y-3">
            {/* Date / Shift Range Filter */}
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="font-hindi font-bold text-slate-800 text-[14.5px]">
                  अवधि चुनें (Milk Purchase & Sale Auto-Load)
                </div>
                {editingId && (
                  <span className="text-[11.5px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                    Edit Mode
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    कब से (From Date)
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-[13px] font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    शिफ़्ट
                  </label>
                  <select
                    value={fromShift}
                    onChange={(e) => setFromShift(e.target.value as Shift)}
                    className="w-full h-9 px-2 rounded-lg border border-slate-300 text-[13px] font-semibold bg-white"
                  >
                    <option value="Morning">सुबह (Morning)</option>
                    <option value="Evening">शाम (Evening)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    कब तक (To Date)
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-[13px] font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    शिफ़्ट
                  </label>
                  <select
                    value={toShift}
                    onChange={(e) => setToShift(e.target.value as Shift)}
                    className="w-full h-9 px-2 rounded-lg border border-slate-300 text-[13px] font-semibold bg-white"
                  >
                    <option value="Morning">सुबह (Morning)</option>
                    <option value="Evening">शाम (Evening)</option>
                  </select>
                </div>
              </div>

              {isRangeInverted && (
                <div className="mt-2.5 flex items-center gap-1.5 text-[12px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>"कब से" तारीख़/शिफ़्ट, "कब तक" से पहले होनी चाहिए।</span>
                </div>
              )}

              {/* Auto-fetched badges */}
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-700">
                      दूध खरीदी ({rangeSummary.purchaseCount} एंट्री)
                    </div>
                    <div className="text-[14px] font-bold text-emerald-950">
                      {fmtNum(rangeSummary.purchaseLitre)} L •{' '}
                      {fmtKf(rangeSummary.purchaseKFat)} KF
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[12px] font-bold text-emerald-800">
                    {fmtNum(rangeSummary.purchaseAvgFat, 3)}%
                  </span>
                </div>

                <div className="rounded-lg bg-violet-50 border border-violet-200 px-3 py-2 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-semibold text-violet-700">
                      दूध बिक्री ({rangeSummary.saleCount} एंट्री)
                    </div>
                    <div className="text-[14px] font-bold text-violet-950">
                      {fmtNum(rangeSummary.saleLitre)} L •{' '}
                      {fmtKf(rangeSummary.saleKFat)} KF
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white border border-violet-200 text-[12px] font-bold text-violet-800">
                    {fmtNum(rangeSummary.saleAvgFat, 3)}%
                  </span>
                </div>
              </div>

              {(rangeSummary.nonFatSpPurchaseLitre > 0 ||
                rangeSummary.nonFatSpSaleLitre > 0) && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-300 px-3 py-2 text-[12px] font-medium text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    SP (बिना-फैट / CLR आधारित) दूध:{' '}
                    <strong>
                      खरीदी {fmtNum(rangeSummary.nonFatSpPurchaseLitre)} L, बिक्री{' '}
                      {fmtNum(rangeSummary.nonFatSpSaleLitre)} L
                    </strong>
                    । इसे किलोफेंट व औसत फैट गणना से अलग रखा गया है।
                  </span>
                </div>
              )}
            </div>

            {/* Opening Stock */}
            {renderRowEditor(
              'ओपनिंग स्टॉक (वैकल्पिक)',
              'bg-slate-500',
              openingStock,
              setOpeningStock,
              'ओपनिंग स्टॉक',
              <button
                type="button"
                onClick={handleLoadPrevClosing}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] font-semibold bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>पिछला Closing लाएं</span>
              </button>
            )}

            {/* Tanker Dispatch */}
            {renderRowEditor(
              'टैंकर डिस्पैच (Tanker)',
              'bg-sky-600',
              tankers,
              setTankers,
              'टैंकर'
            )}

            {/* Closing Stock */}
            {renderRowEditor(
              'क्लोजिंग स्टॉक (पानी मिक्स होने पर असली मात्रा व फैट लिखें)',
              'bg-amber-500',
              closingStock,
              setClosingStock,
              'स्टॉक'
            )}

            {/* Period Note + Save Actions */}
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm space-y-3">
              <div>
                <label className="block text-[11.5px] font-semibold text-slate-600 mb-1">
                  पूरे पीरियड का नोट (वैकल्पिक)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="जैसे: पाइपलाइन धोने का ~20 L पानी स्टॉक कैन 2 में"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-[13px]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f6a56] text-white font-bold text-[13.5px] hover:bg-[#0a4539] cursor-pointer shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  <span>{editingId ? 'अपडेट सेव करें' : 'लेजर सेव करें'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 text-slate-700 border border-slate-300 font-semibold text-[13px] hover:bg-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>नया फॉर्म</span>
                </button>
              </div>
            </div>
          </div>
          {/* RIGHT: Live Preview Card + Export Buttons */}
          <div className="xl:col-span-5 space-y-3">
            {/* Export Buttons */}
            <div className="no-print flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm">
              <button
                type="button"
                onClick={() => downloadLedgerPng(workingLedger)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0284c7] text-white font-bold text-[13px] hover:brightness-110 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>PNG डाउनलोड</span>
              </button>
              <button
                type="button"
                onClick={() => void copyLedgerPng(workingLedger)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white font-bold text-[13px] hover:bg-emerald-700 cursor-pointer"
              >
                {copiedOk ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copiedOk ? 'कॉपी हो गई!' : 'इमेज कॉपी'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 text-white font-bold text-[13px] hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>प्रिंट</span>
              </button>
            </div>

            {/* Live Card Preview (matches exported PNG) */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-md">
              <div className="bg-gradient-to-br from-[#0a4539] via-[#0f6a56] to-[#148068] text-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="inline-block px-3 py-0.5 rounded-full bg-white/15 border border-white/25 text-[#d1fae5] text-[11px] font-semibold mb-2">
                      {dairyName || 'ब्राह्मणी मिल्क डेयरी'} • किलोफेंट लेजर
                    </div>
                    <h3 className="font-hindi text-[21px] font-bold leading-snug">
                      दूध खरीदी एवं बचत विवरण
                    </h3>
                    <div className="mt-2.5 inline-block bg-white text-[#0a4539] px-3.5 py-1 rounded-lg text-[12.5px] font-bold">
                      {periodLabel}
                    </div>
                  </div>
                  <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                    <Droplets className="w-6 h-6 text-[#d1fae5]" />
                  </div>
                </div>
              </div>

              <div className="p-4 space-y-4">
                {/* 3 KPI Strip */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                    <div className="h-1 bg-[#0f766e]" />
                    <div className="p-2.5">
                      <div className="text-[11px] font-semibold text-slate-600">
                        दूध खरीदी
                      </div>
                      <div className="text-[18px] font-extrabold text-slate-900 leading-tight mt-0.5">
                        {fmtNum(summary.purchaseLitre)}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        {fmtKf(summary.purchaseKFat)} KF
                      </div>
                      <div className="text-[10.5px] font-bold text-[#0f766e] mt-0.5">
                        फैट: {fmtNum(summary.purchaseAvgFat, 3)}%
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                    <div className="h-1 bg-[#0284c7]" />
                    <div className="p-2.5">
                      <div className="text-[11px] font-semibold text-slate-600 truncate">
                        {hasSale ? 'कुल OUT' : 'टैंकर + स्टॉक'}
                      </div>
                      <div className="text-[18px] font-extrabold text-slate-900 leading-tight mt-0.5">
                        {fmtNum(
                          hasSale ? summary.outLitre : summary.totalOutNoSaleLitre
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        {fmtKf(
                          hasSale ? summary.outKFat : summary.totalOutNoSaleKFat
                        )}{' '}
                        KF
                      </div>
                      <div className="text-[10.5px] font-bold text-[#0369a1] mt-0.5">
                        फैट:{' '}
                        {fmtNum(
                          hasSale
                            ? summary.outAvgFat
                            : summary.totalOutNoSaleAvgFat,
                          3
                        )}
                        %
                      </div>
                    </div>
                  </div>

                  <div
                    className={`rounded-xl border overflow-hidden ${
                      isGain
                        ? 'border-emerald-200 bg-emerald-50'
                        : 'border-red-200 bg-red-50'
                    }`}
                  >
                    <div
                      className={`h-1 ${isGain ? 'bg-emerald-600' : 'bg-red-600'}`}
                    />
                    <div className="p-2.5">
                      <div
                        className={`text-[11px] font-semibold ${
                          isGain ? 'text-emerald-800' : 'text-red-800'
                        }`}
                      >
                        {isGain ? 'बचत' : 'घटत'}
                      </div>
                      <div
                        className={`text-[18px] font-extrabold leading-tight mt-0.5 ${
                          isGain ? 'text-emerald-950' : 'text-red-950'
                        }`}
                      >
                        {fmtKf(summary.bachatKf)}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          isGain ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        किलोफेंट
                      </div>
                      <div
                        className={`text-[10.5px] font-bold mt-0.5 ${
                          isGain ? 'text-emerald-800' : 'text-red-800'
                        }`}
                      >
                        {fmtNum(summary.dora, 2)} डोरा
                      </div>
                    </div>
                  </div>
                </div>

                {/* Preview Table */}
                <div className="border border-slate-300 rounded-xl overflow-hidden">
                  <table className="w-full text-[12.5px] border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-300">
                        <th className="text-left px-3 py-2 font-bold">विवरण</th>
                        <th className="text-right px-2 py-2 font-bold">मात्रा</th>
                        <th className="text-center px-2 py-2 font-bold">फैट %</th>
                        <th className="text-right px-3 py-2 font-bold">किलोफेंट</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {hasOpening &&
                        openingStock.map((row, idx) =>
                          row.litre > 0 || row.fat > 0 ? (
                            <tr key={row.id}>
                              <td className="px-3 py-2">
                                <div className="font-semibold text-slate-800">
                                  {row.label || `ओपनिंग ${idx + 1}`}
                                </div>
                                {(row.remark || row.lr) && (
                                  <div className="text-[10.5px] text-slate-500">
                                    {[
                                      row.lr ? `CLR: ${row.lr}` : '',
                                      row.remark ?? '',
                                    ]
                                      .filter(Boolean)
                                      .join(' • ')}
                                  </div>
                                )}
                              </td>
                              <td className="text-right px-2 py-2 font-semibold">
                                {fmtNum(row.litre)}
                              </td>
                              <td className="text-center px-2 py-2">
                                <span className="inline-block px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold text-[11px]">
                                  {fmtNum(row.fat, 3)}
                                </span>
                              </td>
                              <td className="text-right px-3 py-2 font-bold">
                                {fmtKf(calcKf(row.litre, row.fat))}
                              </td>
                            </tr>
                          ) : null
                        )}

                      <tr className="bg-slate-50">
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          दूध खरीदी
                        </td>
                        <td className="text-right px-2 py-2 font-semibold">
                          {fmtNum(summary.purchaseLitre)}
                        </td>
                        <td className="text-center px-2 py-2">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold text-[11px]">
                            {summary.purchaseLitre > 0
                              ? fmtNum(summary.purchaseAvgFat, 3)
                              : '—'}
                          </span>
                        </td>
                        <td className="text-right px-3 py-2 font-bold text-[#0a4539]">
                          {fmtKf(summary.purchaseKFat)}
                        </td>
                      </tr>

                      {hasSale && (
                        <tr>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            दूध बिक्री (Sale)
                          </td>
                          <td className="text-right px-2 py-2 font-semibold">
                            {fmtNum(summary.saleLitre)}
                          </td>
                          <td className="text-center px-2 py-2">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold text-[11px]">
                              {fmtNum(summary.saleAvgFat, 3)}
                            </span>
                          </td>
                          <td className="text-right px-3 py-2 font-bold">
                            {fmtKf(summary.saleKFat)}
                          </td>
                        </tr>
                      )}

                      {tankers.map((row, idx) =>
                        row.litre > 0 || row.fat > 0 ? (
                          <tr key={row.id}>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-800">
                                {row.label || `टैंकर ${idx + 1}`}{' '}
                                {row.date && !row.label.includes('(')
                                  ? `(${formatShortDate(row.date)})`
                                  : ''}
                              </div>
                              {(row.remark || row.lr) && (
                                <div className="text-[10.5px] text-slate-500">
                                  {[
                                    row.lr ? `CLR: ${row.lr}` : '',
                                    row.remark ?? '',
                                  ]
                                    .filter(Boolean)
                                    .join(' • ')}
                                </div>
                              )}
                            </td>
                            <td className="text-right px-2 py-2 font-semibold">
                              {fmtNum(row.litre)}
                            </td>
                            <td className="text-center px-2 py-2">
                              <span className="inline-block px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold text-[11px]">
                                {fmtNum(row.fat, 3)}
                              </span>
                            </td>
                            <td className="text-right px-3 py-2 font-bold">
                              {fmtKf(calcKf(row.litre, row.fat))}
                            </td>
                          </tr>
                        ) : null
                      )}

                      {closingStock.map((row, idx) =>
                        row.litre > 0 || row.fat > 0 ? (
                          <tr key={row.id}>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-800">
                                {row.label || `स्टॉक ${idx + 1}`}
                              </div>
                              {(row.remark || row.lr) && (
                                <div className="text-[10.5px] text-slate-500">
                                  {[
                                    row.lr ? `CLR: ${row.lr}` : '',
                                    row.remark ?? '',
                                  ]
                                    .filter(Boolean)
                                    .join(' • ')}
                                </div>
                              )}
                            </td>
                            <td className="text-right px-2 py-2 font-semibold">
                              {fmtNum(row.litre)}
                            </td>
                            <td className="text-center px-2 py-2">
                              <span className="inline-block px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold text-[11px]">
                                {fmtNum(row.fat, 3)}
                              </span>
                            </td>
                            <td className="text-right px-3 py-2 font-bold">
                              {fmtKf(calcKf(row.litre, row.fat))}
                            </td>
                          </tr>
                        ) : null
                      )}

                      <tr className="bg-[#eef7f5] font-bold text-[#0a4539] border-t-2 border-emerald-300">
                        <td className="px-3 py-2.5">
                          {hasOpening || hasSale
                            ? 'कुल OUT (बिक्री+टैंकर+स्टॉक)'
                            : 'कुल (टैंकर + स्टॉक)'}
                        </td>
                        <td className="text-right px-2 py-2.5">
                          {fmtNum(
                            hasOpening || hasSale
                              ? summary.outLitre
                              : summary.totalOutNoSaleLitre
                          )}
                        </td>
                        <td className="text-center px-2 py-2.5">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 text-sky-900 font-bold text-[11px]">
                            {fmtNum(
                              hasOpening || hasSale
                                ? summary.outAvgFat
                                : summary.totalOutNoSaleAvgFat,
                              3
                            )}
                          </span>
                        </td>
                        <td className="text-right px-3 py-2.5">
                          {fmtKf(
                            hasOpening || hasSale
                              ? summary.outKFat
                              : summary.totalOutNoSaleKFat
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Savings / Loss Banner */}
                <div
                  className={`rounded-xl border-2 border-l-[6px] p-3.5 flex items-center justify-between gap-2 ${
                    isGain
                      ? 'bg-emerald-50 border-emerald-300 border-l-emerald-600'
                      : 'bg-red-50 border-red-300 border-l-red-600'
                  }`}
                >
                  <div>
                    <div
                      className={`text-[15px] font-extrabold ${
                        isGain ? 'text-emerald-950' : 'text-red-950'
                      }`}
                    >
                      {isGain ? 'कुल बचत' : 'कुल घटत'}
                    </div>
                    <div
                      className={`text-[11.5px] font-semibold ${
                        isGain ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {fmtKf(summary.outKFat)} − {fmtKf(summary.inKFat)} ={' '}
                      {fmtKf(summary.bachatKf)} KF
                    </div>
                    <div
                      className={`text-[11px] font-semibold mt-0.5 ${
                        isGain ? 'text-emerald-800' : 'text-red-800'
                      }`}
                    >
                      मात्रा फ़र्क: {summary.diffLitre > 0 ? '+' : ''}
                      {fmtNum(summary.diffLitre)} L
                    </div>
                  </div>

                  <div className="text-right">
                    <div
                      className={`text-[20px] font-extrabold leading-tight ${
                        isGain ? 'text-emerald-950' : 'text-red-950'
                      }`}
                    >
                      {fmtKf(summary.bachatKf)} किलोफेंट
                    </div>
                    <div
                      className={`inline-block mt-1 px-3 py-0.5 rounded-full text-white text-[12px] font-bold ${
                        isGain ? 'bg-emerald-600' : 'bg-red-600'
                      }`}
                    >
                      {fmtNum(summary.dora, 2)} डोरा
                    </div>
                  </div>
                </div>

                <div className="text-center text-[11px] text-slate-500 border-t border-slate-200 pt-2">
                  अवधि: {periodLabel}
                  {note.trim() ? ` • नोट: ${note.trim()}` : ''}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* HISTORY TAB */
        <div className="max-w-[1320px] mx-auto bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-hindi font-bold text-[15.5px] text-slate-800">
              सेव किया गया किलोफेंट लेजर (History Statement)
            </h3>
            <div className="text-[12px] text-slate-500">
              कुल रिकॉर्ड: <strong>{sortedLedgers.length}</strong>
            </div>
     
