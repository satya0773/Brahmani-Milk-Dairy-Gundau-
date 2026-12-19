import React from 'react';

interface FooterBarProps {
  dairyName: string;
  manualRate: boolean;
  onToggleManualRate: () => void;
}

export const FooterBar: React.FC<FooterBarProps> = ({
  dairyName,
  manualRate,
  onToggleManualRate,
}) => {
  return (
    <footer className="relative h-[38px] shrink-0 bg-gradient-to-r from-[#0b3a78] via-[#1555a6] to-[#0b326b] border-t border-[#082650] px-3 sm:px-4 flex items-center justify-between gap-3 select-none no-print">
      {/* Clickable Manual Rate / Auto Rate Chart Red Ribbon */}
      <button
        type="button"
        onClick={onToggleManualRate}
        title="Click to toggle between Manual Rate and Auto Rate Chart"
        className="dairy-ribbon-red h-[26px] px-3.5 rounded-[4px] inline-flex items-center gap-2 text-white font-bold text-[12.5px] tracking-wide whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110 transition-all"
      >
        <span
          className={`inline-block w-2 h-2 rounded-[1px] shrink-0 ${
            manualRate ? 'bg-white' : 'bg-[#93c5fd]'
          }`}
          aria-hidden="true"
        />
        <span>{manualRate ? 'MANUAL RATE' : 'AUTO RATE CHART'}</span>
      </button>

      {/* Centered Dairy Title */}
      <div className="flex-1 text-center min-w-0">
        <span className="text-white font-bold text-[13.5px] sm:text-[14.5px] tracking-wide whitespace-nowrap truncate block">
          {dairyName}
        </span>
      </div>

      {/* Right Shortcut Hint */}
      <span className="hidden md:inline text-[11.5px] text-[#bfdbfe] whitespace-nowrap shrink-0">
        Enter ↵ Next Field · Esc Cancel Edit
      </span>
    </footer>
  );
};
