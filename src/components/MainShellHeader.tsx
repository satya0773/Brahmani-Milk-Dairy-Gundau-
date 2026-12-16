import React from 'react';
import { Droplets } from 'lucide-react';

interface MainShellHeaderProps {
  dairyName: string;
  onMinimize: () => void;
  onToggleFullscreen: () => void;
  onExit: () => void;
}

export const MainShellHeader: React.FC<MainShellHeaderProps> = ({
  dairyName,
  onMinimize,
  onToggleFullscreen,
  onExit,
}) => {
  return (
    <header className="erp-header-gradient relative shrink-0 border-b border-[#0a4539] no-print">
      {/* Subtle glossy top sheen */}
      <div className="erp-header-sheen pointer-events-none absolute inset-0" />

      <div className="relative z-10 px-3 sm:px-4 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4 min-h-[64px]">
        {/* Left: Brand Emblem + Dairy Name */}
        <div className="flex items-center gap-2.5 min-w-0 shrink">
          <div className="w-8 h-8 rounded-md bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Droplets className="w-4 h-4 text-[#d1fae5]" />
          </div>
          <span className="text-white font-bold text-[14.5px] sm:text-[16px] tracking-tight whitespace-nowrap truncate">
            {dairyName}
          </span>
        </div>

        {/* Center: Crisp Devanagari Title + Refined Red-Gold Gundau Pill Badge */}
        <div className="order-3 lg:order-2 w-full lg:w-auto flex items-center justify-center gap-2.5 pt-1 lg:pt-0 border-t border-white/10 lg:border-t-0">
          <h1
            className="font-hindi text-white font-extrabold text-[20px] sm:text-[24px] lg:text-[27px] leading-none tracking-tight whitespace-nowrap"
            style={{ textShadow: '0 1px 3px rgba(0, 32, 26, 0.45)' }}
          >
            ब्राह्मणी मिल्क डेयरी
          </h1>
          <span className="gundau-pill-badge font-hindi text-white font-bold text-[15px] sm:text-[17px] lg:text-[18px] leading-none px-3.5 py-1 rounded-full whitespace-nowrap shrink-0">
            गुंदाऊ
          </span>
        </div>

        {/* Right: Clean Desktop Window Controls (Zero Overlap) */}
        <div className="order-2 lg:order-3 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onMinimize}
            title="Minimize / Compact View"
            aria-label="Minimize"
            className="win-btn-min w-[30px] h-[22px] rounded-[4px] flex items-center justify-center text-white cursor-pointer hover:brightness-110 active:translate-y-px"
          >
            <span className="block w-3 h-[2px] bg-white rounded-full" />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            title="Toggle Fullscreen"
            aria-label="Maximize"
            className="win-btn-max w-[30px] h-[22px] rounded-[4px] flex items-center justify-center text-white cursor-pointer hover:brightness-110 active:translate-y-px"
          >
            <span className="block w-2.5 h-2.5 border-[1.75px] border-white rounded-[1px]" />
          </button>
          <button
            type="button"
            onClick={onExit}
            title="Exit / Home"
            aria-label="Close"
            className="win-btn-close w-[30px] h-[22px] rounded-[4px] flex items-center justify-center text-white font-bold text-[12px] leading-none cursor-pointer hover:brightness-110 active:translate-y-px"
          >
            ✕
          </button>
        </div>
      </div>
    </header>
  );
};
