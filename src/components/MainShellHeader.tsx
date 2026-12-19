import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Droplets, LogOut, Settings } from 'lucide-react';
import type { ShellScreen } from '../types/dairy';
import { HEADER_MENU_GROUPS, type HeaderMenuGroup } from './TopHeader';

interface MainShellHeaderProps {
  dairyName: string;
  activeScreen?: ShellScreen;
  onNavigate?: (screen: ShellScreen) => void;
  onExit: () => void;
  onExitApp?: () => void;
  // Kept optional so existing App.tsx calls keep compiling until App.tsx is updated
  onMinimize?: () => void;
  onToggleFullscreen?: () => void;
}

export const MainShellHeader: React.FC<MainShellHeaderProps> = ({
  dairyName,
  activeScreen,
  onNavigate,
  onExit,
  onExitApp,
}) => {
  const [openMenuId, setOpenMenuId] = useState<HeaderMenuGroup['id'] | null>(
    null
  );
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null);
      }
    };
    if (openMenuId) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  const trimmedName = dairyName.trim();
  const isDefaultBrahmani =
    !trimmedName ||
    trimmedName.toLowerCase().includes('brahmani') ||
    trimmedName.includes('ब्राह्मणी');

  const handleNavigateClick = (screen: ShellScreen) => {
    setOpenMenuId(null);
    if (onNavigate) {
      onNavigate(screen);
    }
  };

  const handleExitClick = () => {
    setOpenMenuId(null);
    if (onExitApp) {
      onExitApp();
    } else {
      onExit();
    }
  };

  return (
    <header className="erp-header-gradient relative z-30 shrink-0 border-b border-[#0a4539] no-print">
      {/* Subtle glossy top sheen */}
      <div className="erp-header-sheen pointer-events-none absolute inset-0" />

      {/* Row 1: Brand Title + Settings & Safe Exit */}
      <div className="relative z-10 px-3 sm:px-4 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4 min-h-[54px]">
        {/* Left: Brand Emblem + Dairy Name */}
        <button
          type="button"
          onClick={() => {
            setOpenMenuId(null);
            if (onNavigate) {
              onNavigate('home');
            } else {
              onExit();
            }
          }}
          title="Home Dashboard"
          className="flex items-center gap-2.5 min-w-0 shrink cursor-pointer text-left"
        >
          <div className="w-8 h-8 rounded-md bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Droplets className="w-4 h-4 text-[#d1fae5]" />
          </div>
          <span className="text-white font-bold text-[14.5px] sm:text-[16px] tracking-tight whitespace-nowrap truncate max-w-[210px] sm:max-w-[280px]">
            {trimmedName || 'Brahmani Milk Dairy'}
          </span>
        </button>

        {/* Center: Devanagari Title + Red-Gold Gundau Pill Badge */}
        <div className="order-3 lg:order-2 w-full lg:w-auto flex items-center justify-center gap-2.5 pt-1 lg:pt-0 border-t border-white/10 lg:border-t-0">
          {isDefaultBrahmani ? (
            <>
              <h1
                className="font-hindi text-white font-extrabold text-[19px] sm:text-[23px] lg:text-[26px] leading-none tracking-tight whitespace-nowrap"
                style={{ textShadow: '0 1px 3px rgba(0, 32, 26, 0.45)' }}
              >
                ब्राह्मणी मिल्क डेयरी
              </h1>
              <span className="gundau-pill-badge font-hindi text-white font-bold text-[14px] sm:text-[16px] lg:text-[17px] leading-none px-3 py-1 rounded-full whitespace-nowrap shrink-0">
                गुंदाऊ
              </span>
            </>
          ) : (
            <h1
              className="text-white font-extrabold text-[18px] sm:text-[22px] lg:text-[24px] leading-none tracking-tight whitespace-nowrap truncate max-w-[420px]"
              style={{ textShadow: '0 1px 3px rgba(0, 32, 26, 0.45)' }}
            >
              {trimmedName}
            </h1>
          )}
        </div>

        {/* Right: Settings Icon + Safe Exit */}
        <div className="order-2 lg:order-3 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleNavigateClick('settings')}
            title="Settings (App Lock, Dairy Details, Format Software)"
            aria-label="Settings"
            className={`h-[32px] px-2.5 rounded-[5px] border inline-flex items-center gap-1.5 text-[12.5px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
              activeScreen === 'settings'
                ? 'bg-white text-[#0b4d26] border-white'
                : 'bg-white/15 hover:bg-white/25 text-white border-white/25'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Settings</span>
          </button>

          <button
            type="button"
            onClick={handleExitClick}
            title="Exit Software"
            aria-label="Exit"
            className="h-[32px] px-2.5 sm:px-3 rounded-[5px] bg-[#b91c1c] hover:bg-[#991b1b] text-white border border-[#fca5a5]/40 inline-flex items-center gap-1.5 text-[12.5px] font-bold cursor-pointer transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Row 2: Green Top Menu Bar (Master | Report | Payment Entry | Milk Calculation) */}
      <nav
        ref={navRef}
        aria-label="Main Dairy Menu"
        className="relative z-20 px-3 sm:px-4 py-1.5 bg-[#084437]/85 border-t border-white/15 flex items-center gap-1.5 flex-wrap"
      >
        {HEADER_MENU_GROUPS.map((group) => {
          const isOpen = openMenuId === group.id;
          const hasActiveItem = group.items.some(
            (item) => item.screen === activeScreen
          );

          return (
            <div key={group.id} className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenMenuId((prev) =>
                    prev === group.id ? null : group.id
                  )
                }
                aria-expanded={isOpen}
                className={`px-3 h-[30px] rounded-[5px] text-[12.5px] sm:text-[13px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                  isOpen || hasActiveItem
                    ? 'bg-white text-[#0b4d26] shadow-xs'
                    : 'text-white hover:bg-white/15'
                }`}
              >
                <span>{group.label}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div className="absolute left-0 top-[34px] min-w-[220px] bg-white border border-[#198754] rounded-[6px] shadow-xl py-1 z-50">
                  {group.items.map((item) => {
                    const isItemActive = item.screen === activeScreen;
                    return (
                      <button
                        key={item.screen}
                        type="button"
                        onClick={() => handleNavigateClick(item.screen)}
                        className={`w-full px-3.5 py-2 text-left text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isItemActive
                            ? 'bg-[#dcfce7] text-[#064e3b] font-bold'
                            : 'text-[#0b3d1e] hover:bg-[#0d6b38] hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </header>
  );
};
