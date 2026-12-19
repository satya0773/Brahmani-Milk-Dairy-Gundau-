import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Home,
  Database,
  ShoppingCart,
  Store,
  Wallet,
  FileBarChart2,
  LayoutGrid,
  Settings,
  LogOut,
  ArrowLeft,
} from 'lucide-react';
import type { ShellScreen } from '../types/dairy';

interface MainShellHeaderProps {
  dairyName: string;
  activeScreen: ShellScreen;
  onNavigate: (screen: ShellScreen) => void;
  onExit: () => void;
  onExitApp?: () => void;
}

interface SubMenuItem {
  label: string;
  screen: ShellScreen;
}

interface NavItemConfig {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  screen?: ShellScreen;
  isExit?: boolean;
  matchScreens?: ShellScreen[];
  dropdown?: SubMenuItem[];
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'home', label: 'Home', icon: Home, screen: 'home' },
  {
    id: 'master',
    label: 'Master',
    icon: Database,
    matchScreens: ['customer-entry', 'trader-entry', 'rate-setup'],
    dropdown: [
      { label: 'Customer Entry', screen: 'customer-entry' },
      { label: 'Trader Entry', screen: 'trader-entry' },
      { label: 'Rate Setup', screen: 'rate-setup' },
    ],
  },
  {
    id: 'purchase',
    label: 'Purchase',
    icon: ShoppingCart,
    matchScreens: ['milk-purchase', 'purchase-summary'],
    dropdown: [
      { label: 'Milk Purchase', screen: 'milk-purchase' },
      { label: 'Purchase Summary', screen: 'purchase-summary' },
    ],
  },
  {
    id: 'sell',
    label: 'Sell',
    icon: Store,
    matchScreens: ['milk-sale', 'sale-report', 'milk-sale-bill', 'sale-summary'],
    dropdown: [
      { label: 'Milk Sale', screen: 'milk-sale' },
      { label: 'Milk Sale Report', screen: 'sale-report' },
      { label: 'Milk Sale Bill', screen: 'milk-sale-bill' },
      { label: 'Sale Summary', screen: 'sale-summary' },
    ],
  },
  {
    id: 'payment',
    label: 'Payment',
    icon: Wallet,
    matchScreens: [
      'payment-entry',
      'cash-advance',
      'customer-bill',
      'payment-slip',
      'customer-payment-summary',
    ],
    dropdown: [
      { label: 'Payment Entry', screen: 'payment-entry' },
      { label: 'Cash Advance', screen: 'cash-advance' },
      { label: 'Customer Bill', screen: 'customer-bill' },
      { label: 'Payment Slip', screen: 'payment-slip' },
      { label: 'Payment Summary', screen: 'customer-payment-summary' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: FileBarChart2,
    matchScreens: [
      'report',
      'customer-list',
      'tunk-report',
      'purchase-summary',
      'sale-report',
      'milk-sale-bill',
      'sale-summary',
      'customer-payment-summary',
    ],
    dropdown: [
      { label: 'Reports & Billing', screen: 'report' },
      { label: 'Customer List', screen: 'customer-list' },
      { label: 'Tunk Report', screen: 'tunk-report' },
      { label: 'Purchase Summary', screen: 'purchase-summary' },
      { label: 'Sale Summary', screen: 'sale-summary' },
    ],
  },
  {
    id: 'more',
    label: 'More',
    icon: LayoutGrid,
    matchScreens: ['kilofat-ledger', 'sp-ledger', 'sms-setting'],
    dropdown: [
      { label: 'Kilofat Ledger', screen: 'kilofat-ledger' },
      { label: 'SP Ledger', screen: 'sp-ledger' },
      { label: 'SMS Setting', screen: 'sms-setting' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    screen: 'settings',
    matchScreens: ['settings'],
  },
  {
    id: 'exit',
    label: 'Exit',
    icon: LogOut,
    isExit: true,
  },
];

export const MainShellHeader: React.FC<MainShellHeaderProps> = ({
  dairyName,
  activeScreen,
  onNavigate,
  onExit,
  onExitApp,
}) => {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [focusedTopIdx, setFocusedTopIdx] = useState<number>(0);
  const [focusedSubIdx, setFocusedSubIdx] = useState<number>(0);

  const navRef = useRef<HTMLDivElement>(null);
  const topBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const subBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const isOptionOpen = activeScreen !== 'home';

  const triggerExit = useCallback(() => {
    setOpenMenuId(null);
    if (onExitApp) onExitApp();
    else onExit();
  }, [onExit, onExitApp]);

  const selectSubScreen = useCallback(
    (screen: ShellScreen) => {
      setOpenMenuId(null);
      setFocusedSubIdx(0);
      onNavigate(screen);
    },
    [onNavigate]
  );

  const activateTopItem = useCallback(
    (index: number) => {
      const item = NAV_ITEMS[index];
      if (!item) return;
      setFocusedTopIdx(index);

      if (item.isExit) {
        triggerExit();
        return;
      }
      if (item.dropdown && item.dropdown.length > 0) {
        setOpenMenuId((prev) => {
          const next = prev === item.id ? null : item.id;
          setFocusedSubIdx(0);
          return next;
        });
        return;
      }
      if (item.screen) {
        setOpenMenuId(null);
        onNavigate(item.screen);
      }
    },
    [onNavigate, triggerExit]
  );

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!openMenuId) {
      subBtnRefs.current = [];
      return;
    }
    const timer = window.setTimeout(() => {
      subBtnRefs.current[focusedSubIdx]?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [openMenuId, focusedSubIdx]);

  useEffect(() => {
    if (isOptionOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isTypingField =
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        activeTag === 'select' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;

      if (e.key === 'Escape') {
        if (openMenuId) {
          e.preventDefault();
          const idx = NAV_ITEMS.findIndex((n) => n.id === openMenuId);
          setOpenMenuId(null);
          if (idx >= 0) {
            setFocusedTopIdx(idx);
            window.setTimeout(() => topBtnRefs.current[idx]?.focus(), 0);
          }
        }
        return;
      }

      if (isTypingField) return;

      const currentDropdownItem = openMenuId
        ? NAV_ITEMS.find((n) => n.id === openMenuId)?.dropdown ?? []
        : [];

      if (openMenuId && currentDropdownItem.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setFocusedSubIdx((prev) => (prev + 1) % currentDropdownItem.length);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setFocusedSubIdx(
            (prev) => (prev - 1 + currentDropdownItem.length) % currentDropdownItem.length
          );
          return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const currentIdx = NAV_ITEMS.findIndex((n) => n.id === openMenuId);
          const step = e.key === 'ArrowRight' ? 1 : -1;
          const nextIdx = (currentIdx + step + NAV_ITEMS.length) % NAV_ITEMS.length;
          const nextItem = NAV_ITEMS[nextIdx];
          setFocusedTopIdx(nextIdx);
          setFocusedSubIdx(0);
          if (nextItem.dropdown && nextItem.dropdown.length > 0) {
            setOpenMenuId(nextItem.id);
          } else {
            setOpenMenuId(null);
            window.setTimeout(() => topBtnRefs.current[nextIdx]?.focus(), 0);
          }
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = currentDropdownItem[focusedSubIdx] ?? currentDropdownItem[0];
          if (chosen) {
            selectSubScreen(chosen.screen);
          }
          return;
        }
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (focusedTopIdx + 1) % NAV_ITEMS.length;
        setFocusedTopIdx(nextIdx);
        setOpenMenuId(null);
        topBtnRefs.current[nextIdx]?.focus();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const nextIdx = (focusedTopIdx - 1 + NAV_ITEMS.length) % NAV_ITEMS.length;
        setFocusedTopIdx(nextIdx);
        setOpenMenuId(null);
        topBtnRefs.current[nextIdx]?.focus();
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        const insideHeader = navRef.current?.contains(document.activeElement);
        if (insideHeader || !document.activeElement || document.activeElement === document.body) {
          e.preventDefault();
          activateTopItem(focusedTopIdx);
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [
    isOptionOpen,
    openMenuId,
    focusedTopIdx,
    focusedSubIdx,
    activateTopItem,
    selectSubScreen,
  ]);

  useEffect(() => {
    if (!isOptionOpen) return;

    const handleOptionEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        e.preventDefault();
        onNavigate('home');
      }
    };

    document.addEventListener('keydown', handleOptionEscape);
    return () => document.removeEventListener('keydown', handleOptionEscape);
  }, [isOptionOpen, onNavigate]);

  const isItemActive = (item: NavItemConfig): boolean => {
    if (item.screen && activeScreen === item.screen) return true;
    if (item.matchScreens && item.matchScreens.includes(activeScreen)) return true;
    return false;
  };

  return (
    <header
      ref={navRef}
      className="no-print relative z-40 w-full bg-white border-b-2 border-[#0b3a78] shadow-sm shrink-0"
    >
      <div className="w-full px-4 py-1.5 bg-gradient-to-r from-[#0b2f63] via-[#0b3a78] to-[#1555a6] text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {isOptionOpen && (
            <button
              type="button"
              onClick={() => {
                setOpenMenuId(null);
                onNavigate('home');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-[13px] font-bold whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Menu (Esc)</span>
            </button>
          )}
          <div className="font-bold text-[15px] tracking-wide truncate">
            {dairyName || 'Brahmani Milk Dairy, Gundau'}
          </div>
        </div>
        <div className="text-[12px] text-[#dbeafe] font-medium whitespace-nowrap">
          ब्राह्मणी मिल्क डेयरी, गुंदाऊ
        </div>
      </div>

      {!isOptionOpen && (
        <nav
          aria-label="Main Navigation"
          className="w-full grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 divide-x divide-y lg:divide-y-0 divide-[#cbd5e1] bg-[#f8fafc]"
        >
          {NAV_ITEMS.map((item, idx) => {
            const IconComponent = item.icon;
            const active = isItemActive(item) || openMenuId === item.id;
            const isFocused = focusedTopIdx === idx;

            return (
              <div key={item.id} className="relative w-full">
                <button
                  ref={(el) => {
                    topBtnRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => activateTopItem(idx)}
                  onFocus={() => setFocusedTopIdx(idx)}
                  className={`group w-full h-[54px] px-2 flex items-center justify-center gap-2 text-[14px] font-bold whitespace-nowrap transition cursor-pointer select-none focus:outline-none ${
                    isFocused ? 'ring-2 ring-inset ring-[#38bdf8]' : ''
                  } ${
                    item.isExit
                      ? 'bg-[#fef2f2] text-[#b91c1c] hover:bg-[#dc2626] hover:text-white'
                      : active
                        ? 'bg-[#0b3a78] text-white'
                        : 'bg-[#f8fafc] text-[#0f172a] hover:bg-[#e0ecff] hover:text-[#0b3a78]'
                  }`}
                >
                  <IconComponent
                    className={`w-5 h-5 shrink-0 transition-transform group-hover:scale-105 ${
                      item.isExit
                        ? 'text-[#b91c1c] group-hover:text-white'
                        : active
                          ? 'text-white'
                          : 'text-[#0b3a78]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>

                {item.dropdown && openMenuId === item.id && (
                  <div
                    role="menu"
                    className={`absolute top-full z-50 min-w-[220px] bg-[#1c1c1c] border border-[#525252] shadow-2xl ${
                      item.id === 'more' || item.id === 'reports' ? 'right-0' : 'left-0'
                    }`}
                  >
                    {item.dropdown.map((sub, subIdx) => {
                      const highlighted = focusedSubIdx === subIdx || activeScreen === sub.screen;
                      return (
                        <button
                          key={`${item.id}-${sub.screen}`}
                          ref={(el) => {
                            subBtnRefs.current[subIdx] = el;
                          }}
                          type="button"
                          role="menuitem"
                          onMouseEnter={() => setFocusedSubIdx(subIdx)}
                          onClick={() => selectSubScreen(sub.screen)}
                          className={`w-full px-4 py-2.5 text-left text-[15px] font-medium border-b border-[#3a3a3a] last:border-b-0 whitespace-nowrap transition-colors cursor-pointer focus:outline-none ${
                            highlighted
                              ? 'bg-[#0066cc] text-white font-semibold'
                              : 'bg-[#1c1c1c] text-white hover:bg-[#0066cc] hover:text-white'
                          }`}
                        >
                          {sub.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      )}
    </header>
  );
};
