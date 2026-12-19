import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Droplets, LogOut, Settings } from 'lucide-react';
import type { ShellScreen, TransactionKind } from '../types/dairy';

export interface HeaderMenuItem {
  screen: ShellScreen;
  label: string;
}

export interface HeaderMenuGroup {
  id: 'master' | 'purchase' | 'sell' | 'report' | 'payment' | 'calculation';
  label: string;
  items: HeaderMenuItem[];
}

export const HEADER_MENU_GROUPS: HeaderMenuGroup[] = [
  {
    id: 'master',
    label: 'Master',
    items: [
      { screen: 'customer-entry', label: 'Customer Entry' },
      { screen: 'trader-entry', label: 'Trader Entry' },
      { screen: 'rate-setup', label: 'Milk Rate Master' },
    ],
  },
  {
    id: 'purchase',
    label: 'Purchase',
    items: [
      { screen: 'milk-purchase', label: 'Milk Purchase Entry' },
      { screen: 'customer-bill', label: 'Purchase Bill' },
      { screen: 'purchase-summary', label: 'Purchase Summary' },
    ],
  },
  {
    id: 'sell',
    label: 'Sell',
    items: [
      { screen: 'milk-sale', label: 'Milk Sell Entry' },
      { screen: 'milk-sale-bill', label: 'Sell Bill' },
      { screen: 'sale-summary', label: 'Sell Summary' },
    ],
  },
  {
    id: 'payment',
    label: 'Payment',
    items: [
      { screen: 'payment-entry', label: 'Payment Entry' },
      { screen: 'cash-advance', label: 'Cash Advance' },
      { screen: 'payment-slip', label: 'Customer Payment Slip' },
      { screen: 'customer-payment-summary', label: 'Payment Summary' },
    ],
  },
  {
    id: 'report',
    label: 'Reports',
    items: [
      { screen: 'customer-list', label: 'Customer List' },
      { screen: 'tunk-report', label: 'Tunk Report' },
      { screen: 'sale-report', label: 'Milk Sale Report' },
    ],
  },
  {
    id: 'calculation',
    label: 'More',
    items: [
      { screen: 'kilofat-ledger', label: 'Kilofat Ledger' },
      { screen: 'sp-ledger', label: 'SP Ledger' },
      { screen: 'sms-setting', label: 'SMS Setting' },
    ],
  },
];

interface TopHeaderProps {
  dairyName: string;
  kind: TransactionKind;
  activeScreen?: ShellScreen;
  onNavigate: (screen: ShellScreen) => void;
  onExitToMain: () => void;
  onExitApp?: () => void;
  onMinimize?: () => void;
  onToggleFullscreen?: () => void;
  isCompact?: boolean;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  dairyName,
  kind,
  activeScreen,
  onNavigate,
  onExitToMain,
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

  const currentScreen: ShellScreen =
    activeScreen ?? (kind === 'sale' ? 'milk-sale' : 'milk-purchase');
  const currentBadge = kind === 'sale' ? 'Milk Sale' : 'Milk Purchase';

  const handleExitClick = () => {
    setOpenMenuId(null);
    if (onExitApp) {
      onExitApp();
    } else {
      onExitToMain();
    }
  };

  return (
    <header className="dairy-header-bar relative z-50 shrink-0 border-b border-[#082650] no-print">
      <div className="erp-header-sheen pointer-events-none absolute inset-0" />

      <div className="relative z-10 px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 min-h-[50px] flex-wrap lg:flex-nowrap">
        {/* Left: Brand + Active Module Badge */}
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => {
              setOpenMenuId(null);
              onExitToMain();
            }}
            title="Home Dashboard"
            className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
          >
            <div className="w-7 h-7 rounded-md bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Droplets className="w-4 h-4 text-[#dbeafe]" />
            </div>
            <span className="text-white font-bold text-[14.5px] sm:text-[16px] tracking-tight whitespace-nowrap truncate max-w-[180px] sm:max-w-[230px]">
              {dairyName}
            </span>
          </button>

          <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-[5px] bg-[#063b21]/80 border border-white/20 text-[#bfdbfe] text-[11.5px] font-bold whitespace-nowrap">
            {currentBadge}
          </span>
        </div>

        {/* Center: Top Menu Bar Dropdowns */}
        <nav
          ref={navRef}
          aria-label="Main Dairy Menu"
          className="flex items-center gap-1 sm:gap-1.5 flex-wrap overflow-visible whitespace-nowrap min-w-0"
        >
          {HEADER_MENU_GROUPS.map((group) => {
            const isOpen = openMenuId === group.id;
            const hasActiveItem = group.items.some(
              (item) => item.screen === currentScreen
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
                  className={`px-2.5 sm:px-3 h-[32px] rounded-[5px] text-[12.5px] sm:text-[13px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                    isOpen || hasActiveItem
                      ? 'bg-white text-[#123d78] shadow-xs'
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
                  <div className="absolute left-0 top-[36px] min-w-[215px] bg-white border border-[#2563a6] rounded-[6px] shadow-xl py-1 z-50">
                    {group.items.map((item) => {
                      const isItemActive = item.screen === currentScreen;
                      return (
                        <button
                          key={item.screen}
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            onNavigate(item.screen);
                          }}
                          className={`w-full px-3.5 py-2 text-left text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            isItemActive
                              ? 'bg-[#e8f1ff] text-[#17365f] font-bold'
                              : 'text-[#17365f] hover:bg-[#1555a6] hover:text-white'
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

        {/* Right: Settings Icon + Safe Exit */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setOpenMenuId(null);
              onNavigate('settings');
            }}
            title="Settings (App Lock, Dairy Details, Format Software)"
            aria-label="Settings"
            className={`h-[32px] px-2.5 rounded-[5px] border inline-flex items-center gap-1.5 text-[12.5px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
              currentScreen === 'settings'
                ? 'bg-white text-[#123d78] border-white'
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
    </header>
  );
};
