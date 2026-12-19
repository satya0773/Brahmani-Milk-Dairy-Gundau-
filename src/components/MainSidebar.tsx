import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  Droplets,
  FileSpreadsheet,
  FileText,
  Handshake,
  Home,
  IndianRupee,
  LogOut,
  Milk,
  Settings,
  Settings2,
  ShoppingCart,
  Smartphone,
  Users,
  Wallet,
} from 'lucide-react';
import type { ShellScreen } from '../types/dairy';
import { HEADER_MENU_GROUPS, type HeaderMenuGroup } from './TopHeader';

interface MainSidebarProps {
  activeScreen: ShellScreen;
  onSelectScreen: (screen: ShellScreen) => void;
  onExitClick: () => void;
}

type IconComponent = React.ComponentType<{ className?: string }>;
type GroupId = HeaderMenuGroup['id'];

const GROUP_ICONS: Record<GroupId, IconComponent> = {
  master: Milk,
  purchase: Milk,
  sell: ShoppingCart,
  report: BarChart3,
  payment: Wallet,
  calculation: Droplets,
};

const SCREEN_ICONS: Partial<Record<ShellScreen, IconComponent>> = {
  home: Home,
  'customer-entry': Users,
  'trader-entry': Handshake,
  'rate-setup': Settings2,
  'milk-purchase': Milk,
  'milk-sale': ShoppingCart,
  'customer-list': Users,
  'tunk-report': BarChart3,
  'customer-bill': FileText,
  'payment-slip': FileSpreadsheet,
  'purchase-summary': FileSpreadsheet,
  'sale-report': ShoppingCart,
  'milk-sale-bill': FileText,
  'sale-summary': BarChart3,
  'customer-payment-summary': FileSpreadsheet,
  'payment-entry': Wallet,
  'cash-advance': IndianRupee,
  'kilofat-ledger': Droplets,
  'sp-ledger': Droplets,
  'sms-setting': Smartphone,
  settings: Settings,
  report: BarChart3,
};

function findGroupForScreen(screen: ShellScreen): GroupId | null {
  if (screen === 'report') return 'report';
  const match = HEADER_MENU_GROUPS.find((group) =>
    group.items.some((item) => item.screen === screen)
  );
  return match ? match.id : null;
}

export const MainSidebar: React.FC<MainSidebarProps> = ({
  activeScreen,
  onSelectScreen,
  onExitClick,
}) => {
  const asideRef = useRef<HTMLElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);

  const [openGroups, setOpenGroups] = useState<Record<GroupId, boolean>>(() => {
    const activeGroup = findGroupForScreen(activeScreen);
    return {
      master: true,
      purchase: true,
      sell: true,
      report: activeGroup === 'report',
      payment: true,
      calculation: true,
    };
  });

  useEffect(() => {
    const activeGroup = findGroupForScreen(activeScreen);
    if (!activeGroup) return;
    setOpenGroups((prev) =>
      prev[activeGroup] ? prev : { ...prev, [activeGroup]: true }
    );
  }, [activeScreen]);

  const mobileItems = useMemo(() => {
    const grouped = HEADER_MENU_GROUPS.flatMap((group) =>
      group.items.map((item) => ({
        id: item.screen as ShellScreen | 'exit',
        label: item.label,
        Icon: SCREEN_ICONS[item.screen] ?? FileText,
      }))
    );
    return [
      { id: 'home' as const, label: 'Home', Icon: Home },
      ...grouped,
      { id: 'settings' as const, label: 'Settings', Icon: Settings },
      { id: 'exit' as const, label: 'Exit', Icon: LogOut },
    ];
  }, []);

  const toggleGroup = (id: GroupId) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDesktopKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    const buttons = Array.from(
      asideRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[data-nav-btn="true"]'
      ) ?? []
    );
    if (buttons.length === 0) return;
    const currentIdx = buttons.indexOf(
      document.activeElement as HTMLButtonElement
    );
    if (e.key === 'Home') {
      e.preventDefault();
      buttons[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      buttons[buttons.length - 1].focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = currentIdx < 0 ? 0 : (currentIdx + 1) % buttons.length;
      buttons[next].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev =
        currentIdx < 0
          ? buttons.length - 1
          : (currentIdx - 1 + buttons.length) % buttons.length;
      buttons[prev].focus();
    }
  };

  const handleMobileKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const buttons = Array.from(
      mobileNavRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[data-mobile-nav="true"]'
      ) ?? []
    );
    if (buttons.length === 0) return;
    const currentIdx = buttons.indexOf(
      document.activeElement as HTMLButtonElement
    );
    e.preventDefault();
    const next =
      e.key === 'ArrowRight'
        ? (currentIdx + 1) % buttons.length
        : (currentIdx - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
  };

  return (
    <>
      {/* Mobile & Tablet (< 1024px): Horizontal Scrollable Menu */}
      <nav
        ref={mobileNavRef}
        onKeyDown={handleMobileKeyDown}
        aria-label="Dairy Navigation Menu"
        className="no-print flex lg:hidden items-center gap-1.5 px-3 py-2 bg-[#0b326b] border-b border-[#08342b] overflow-x-auto dairy-scroll shrink-0"
      >
        {mobileItems.map(({ id, label, Icon }) => {
          const isActive = id !== 'exit' && id === activeScreen;
          const isExit = id === 'exit';
          return (
            <button
              key={id}
              type="button"
              data-mobile-nav="true"
              onClick={() => (isExit ? onExitClick() : onSelectScreen(id))}
              className={`h-[34px] px-3 rounded-[6px] inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd] ${
                isActive
                  ? 'bg-[#e6f7f2] text-[#17365f] font-bold border-[#7fa6d9] shadow-xs'
                  : isExit
                    ? 'bg-[#7f1d1d]/55 text-[#fecaca] font-semibold border-[#ef4444]/40 hover:bg-[#991b1b]/75'
                    : 'bg-white/8 text-[#e6f5f1] font-medium border-white/10 hover:bg-white/15'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Desktop (>= 1024px): Grouped Green ERP Left Sidebar */}
      <aside
        ref={asideRef}
        onKeyDown={handleDesktopKeyDown}
        aria-label="Main Dairy Navigation"
        className="no-print hidden lg:flex lg:flex-col erp-sidebar-surface w-[224px] shrink-0 p-2 gap-1 overflow-y-auto dairy-scroll"
      >
        {/* Home */}
        <button
          type="button"
          data-nav-btn="true"
          onClick={() => onSelectScreen('home')}
          className={`w-full h-[36px] px-3 rounded-[6px] flex items-center gap-2.5 text-left text-[13.5px] whitespace-nowrap shrink-0 cursor-pointer transition-all border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd] ${
            activeScreen === 'home'
              ? 'bg-[#eaf8f4] text-[#17365f] font-bold border-[#7fa6d9] shadow-xs'
              : 'bg-transparent text-[#e2f5ef] font-medium border-transparent hover:bg-white/10 hover:border-white/15 hover:text-white'
          }`}
        >
          <Home
            className={`w-[16px] h-[16px] shrink-0 ${
              activeScreen === 'home' ? 'text-[#0f6b57]' : 'text-[#8ce0cb]'
            }`}
          />
          <span className="truncate">Home</span>
        </button>

        {/* Agreed Collapsible Groups */}
        {HEADER_MENU_GROUPS.map((group) => {
          const GroupIcon = GROUP_ICONS[group.id];
          const isOpen = openGroups[group.id];
          const hasActiveChild =
            group.items.some((item) => item.screen === activeScreen) ||
            (group.id === 'report' && activeScreen === 'report');

          return (
            <div key={group.id} className="flex flex-col gap-0.5 pt-1">
              <button
                type="button"
                data-nav-btn="true"
                aria-expanded={isOpen}
                onClick={() => toggleGroup(group.id)}
                className={`w-full h-[32px] px-2.5 rounded-[5px] flex items-center justify-between gap-2 text-left text-[12.5px] font-bold tracking-wide uppercase cursor-pointer transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd] ${
                  hasActiveChild
                    ? 'bg-white/15 text-[#dbeafe] border-white/20'
                    : 'bg-white/5 text-[#bfdbfe] border-transparent hover:bg-white/12 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <GroupIcon className="w-[14px] h-[14px] shrink-0 text-[#6ee7b7]" />
                  <span className="truncate">{group.label}</span>
                </span>
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-85" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-85" />
                )}
              </button>

              {isOpen && (
                <div className="flex flex-col gap-0.5 pl-2 pt-0.5 border-l border-white/15 ml-3">
                  {group.items.map((item) => {
                    const ItemIcon = SCREEN_ICONS[item.screen] ?? FileText;
                    const isActive = item.screen === activeScreen;
                    return (
                      <button
                        key={item.screen}
                        type="button"
                        data-nav-btn="true"
                        onClick={() => onSelectScreen(item.screen)}
                        className={`w-full h-[32px] px-2.5 rounded-[5px] flex items-center gap-2 text-left text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-all border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd] ${
                          isActive
                            ? 'bg-[#eaf8f4] text-[#17365f] font-bold border-[#7fa6d9] shadow-xs'
                            : 'bg-transparent text-[#e2f5ef] font-medium border-transparent hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <ItemIcon
                          className={`w-[15px] h-[15px] shrink-0 ${
                            isActive ? 'text-[#0f6b57]' : 'text-[#8ce0cb]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Bottom Actions: Settings & Safe Exit */}
        <div className="mt-auto pt-2 border-t border-white/15 flex flex-col gap-1">
          <button
            type="button"
            data-nav-btn="true"
            onClick={() => onSelectScreen('settings')}
            className={`w-full h-[35px] px-3 rounded-[6px] flex items-center gap-2.5 text-left text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-all border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#93c5fd] ${
              activeScreen === 'settings'
                ? 'bg-[#eaf8f4] text-[#17365f] font-bold border-[#7fa6d9] shadow-xs'
                : 'bg-white/8 text-[#e2f5ef] font-semibold border-white/15 hover:bg-white/15 hover:text-white'
            }`}
          >
            <Settings
              className={`w-[16px] h-[16px] shrink-0 ${
                activeScreen === 'settings'
                  ? 'text-[#0f6b57]'
                  : 'text-[#8ce0cb]'
              }`}
            />
            <span className="truncate">Settings</span>
          </button>

          <button
            type="button"
            data-nav-btn="true"
            onClick={onExitClick}
            className="w-full h-[35px] px-3 rounded-[6px] flex items-center gap-2.5 text-left text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-all border bg-[#7f1d1d]/45 text-[#fee2e2] font-semibold border-[#ef4444]/35 hover:bg-[#991b1b]/75 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fca5a5]"
          >
            <LogOut className="w-[16px] h-[16px] shrink-0 text-[#fca5a5]" />
            <span className="truncate">Exit</span>
          </button>
        </div>
      </aside>
    </>
  );
};
