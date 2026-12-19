import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Droplets, Milk } from 'lucide-react';
import type { ShellScreen, TransactionKind } from '../types/dairy';

interface TopHeaderProps {
  dairyName: string;
  kind: TransactionKind;
  onNavigate: (screen: ShellScreen) => void;
  onMinimize: () => void;
  onToggleFullscreen: () => void;
  onExitToMain: () => void;
  isCompact: boolean;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  dairyName,
  kind,
  onNavigate,
  onMinimize,
  onToggleFullscreen,
  onExitToMain,
  isCompact,
}) => {
  const [badgeMenuOpen, setBadgeMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setBadgeMenuOpen(false);
      }
    };
    if (badgeMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [badgeMenuOpen]);

  const badgeTitle = kind === 'sale' ? 'Milk Sale' : 'Milk Purchase';

  const quickLinks: { screen: ShellScreen; label: string }[] = [
    { screen: 'milk-sale', label: 'Milk Sale' },
    { screen: 'milk-purchase', label: 'Milk Purchase' },
    { screen: 'payment-entry', label: 'Payment Entry' },
    { screen: 'customer-bill', label: 'Customer Bill (Codewise)' },
    { screen: 'payment-slip', label: 'Monthly Bulk Payment Slips' },
    { screen: 'kilofat-ledger', label: 'Kilofat Ledger' },
    { screen: 'customer-entry', label: 'Customer Entry' },
    { screen: 'trader-entry', label: 'Trader Entry (Main Shell)' },
    { screen: 'home', label: 'Home Dashboard' },
  ];

  return (
    <header className="dairy-header-bar relative z-30 shrink-0 border-b border-[#0a4d2c] no-print">
      <div className="erp-header-sheen pointer-events-none absolute inset-0" />

      <div className="relative z-10 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 min-h-[54px]">
        {/* Left: Brand */}
        <button
          type="button"
          onClick={onExitToMain}
          title="Return to Main Dairy Menu"
          className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
        >
          <div className="w-7 h-7 rounded-md bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Droplets className="w-4 h-4 text-[#d1fae5]" />
          </div>
          <span className="text-white font-bold text-[15px] sm:text-[17px] tracking-tight whitespace-nowrap truncate">
            {dairyName}
          </span>
        </button>

        {/* Center: Clean Dark-Green Module Badge */}
        <div ref={menuRef} className="relative flex items-center justify-center shrink-0">
          <button
            type="button"
            onClick={() => setBadgeMenuOpen((prev) => !prev)}
            title="Switch Module"
            className="dairy-badge-title flex items-center gap-2 px-4 py-1.5 rounded-[7px] text-white font-bold text-[16px] sm:text-[19px] leading-none whitespace-nowrap cursor-pointer hover:brightness-110 transition-all"
          >
            <Milk className="w-4 h-4 text-[#86efac] shrink-0" />
            <span>{badgeTitle}</span>
            <ChevronDown className="w-4 h-4 opacity-80 shrink-0" />
          </button>

          {badgeMenuOpen && (
            <div className="absolute top-[42px] left-1/2 -translate-x-1/2 w-60 bg-white border border-[#198754] rounded-md shadow-xl py-1 z-50">
              {quickLinks.map((item) => (
                <button
                  key={item.screen}
                  type="button"
                  onClick={() => {
                    onNavigate(item.screen);
                    setBadgeMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-[13px] font-semibold text-[#0b3d1e] hover:bg-[#0d6b38] hover:text-white transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Clean Desktop Window Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onMinimize}
            title={isCompact ? 'Restore view' : 'Compact view'}
            aria-label="Minimize"
            className="win-btn-min w-[30px] h-[22px] rounded-[4px] flex items-center justify-center text-white cursor-pointer hover:brightness-110"
          >
            <span className="block w-3 h-[2px] bg-white rounded-full" />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            title="Toggle Fullscreen"
            aria-label="Maximize"
            className="win-btn-max w-[30px] h-[22px] rounded-[4px] flex items-center justify-center text-white cursor-pointer hover:brightness-110"
          >
            <span className="block w-2.5 h-2.5 border-[1.75px] border-white rounded-[1px]" />
          </button>
          <button
            type="button"
            onClick={onExitToMain}
            title="Return to Main Sidebar"
            aria-label="Close"
            className="win-btn-close w-[30px] h-[22px] rounded-[4px] flex items-center justify-center text-white font-bold text-[12px] leading-none cursor-pointer hover:brightness-110"
          >
            ✕
          </button>
        </div>
      </div>
    </header>
  );
};
