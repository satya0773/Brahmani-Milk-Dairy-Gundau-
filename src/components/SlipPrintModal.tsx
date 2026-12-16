import React from 'react';
import { Printer, X } from 'lucide-react';
import type { MilkEntry } from '../types/dairy';
import { formatDisplayDate } from '../utils/dairyMath';

interface SlipPrintModalProps {
  dairyName: string;
  entry: MilkEntry | null;
  onClose: () => void;
}

const MILK_TYPE_LABELS = {
  B: 'Buffalow (B)',
  C: 'Cow (C)',
  SP: 'Special (SP)',
};

export const SlipPrintModal: React.FC<SlipPrintModalProps> = ({
  dairyName,
  entry,
  onClose,
}) => {
  if (!entry) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Thermal Milk Slip Preview"
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
    >
      <div className="bg-[#e3faec] border-2 border-[#0d6b38] rounded-md shadow-2xl w-full max-w-[380px] overflow-hidden">
        {/* Modal Chrome Header */}
        <div className="no-print bg-[#0d6b38] text-white px-4 py-2.5 flex items-center justify-between">
          <h2 className="font-bold text-[15px]">
            Duplicate Thermal Receipt Slip
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close slip preview"
            className="text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable 80mm Thermal Slip Area */}
        <div className="p-4 flex justify-center">
          <div className="print-area w-[300px] bg-white border border-dashed border-gray-400 p-4 font-mono text-[12.5px] text-black shadow-inner">
            <div className="text-center border-b border-dashed border-gray-500 pb-2 mb-2">
              <div className="font-bold text-[14.5px] uppercase tracking-tight">
                {dairyName}
              </div>
              <div className="text-[11px] font-semibold mt-0.5">
                {entry.kind === 'sale'
                  ? '*** MILK SALE SLIP ***'
                  : '*** MILK COLLECTION SLIP ***'}
              </div>
            </div>

            <div className="space-y-1 border-b border-dashed border-gray-500 pb-2 mb-2">
              <div className="flex justify-between">
                <span>Date: {formatDisplayDate(entry.date)}</span>
                <span>Shift: {entry.shift}</span>
              </div>
              <div className="flex justify-between">
                <span>Code: {entry.code}</span>
                <span>Type: {MILK_TYPE_LABELS[entry.milkType]}</span>
              </div>
              <div className="font-bold pt-0.5">Party: {entry.partyName}</div>
              {entry.city && <div>City: {entry.city}</div>}
            </div>

            <div className="space-y-1 border-b border-dashed border-gray-500 pb-2 mb-2 tabular-num">
              <div className="flex justify-between">
                <span>Litre</span>
                <span className="font-bold">{entry.litre.toFixed(1)} L</span>
              </div>
              <div className="flex justify-between">
                <span>Fat %</span>
                <span>{entry.fat.toFixed(1)}</span>
              </div>
              <div className="flex justify-between">
                <span>K.Fat</span>
                <span>{entry.kFat.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>L.R. / S.N.F.</span>
                <span>
                  {entry.lr} / {entry.snf.toFixed(1)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Rate / Ltr</span>
                <span>Rs. {entry.rate.toFixed(2)}</span>
              </div>
              {entry.commission > 0 && (
                <div className="flex justify-between">
                  <span>Commission</span>
                  <span>Rs. {entry.commission.toFixed(2)}</span>
                </div>
              )}
            </div>

            <div className="flex justify-between items-center text-[15px] font-bold pb-2 border-b border-dashed border-gray-500 tabular-num">
              <span>TOTAL AMOUNT</span>
              <span>Rs. {entry.amount.toFixed(2)}</span>
            </div>

            <div className="text-center text-[10.5px] text-gray-600 mt-2">
              Thank you — {dairyName}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="no-print px-4 pb-3.5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={handlePrint}
            className="dairy-btn-glossy flex-1 h-[36px] rounded-[5px] font-bold text-[14px] text-black flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Receipt</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-[36px] rounded-[5px] bg-white border border-[#5bc47d] font-semibold text-[14px] text-gray-800 hover:bg-gray-50 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
