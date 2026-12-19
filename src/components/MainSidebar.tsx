import React from 'react';
import {
  BarChart3,
  Droplets,
  FileSpreadsheet,
  FileText,
  Handshake,
  Home,
  IndianRupee,
  LogOut,
  Milk,
  Settings2,
  ShoppingCart,
  Smartphone,
  Users,
  Wallet,
} from 'lucide-react';
import type { ShellScreen } from '../types/dairy';

interface MainSidebarProps {
  activeScreen: ShellScreen;
  onSelectScreen: (screen: ShellScreen) => void;
  onExitClick: () => void;
}

const SIDEBAR_ITEMS: {
  id: ShellScreen | 'exit';
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'customer-entry', label: 'Customer Entry', Icon: Users },
  { id: 'trader-entry', label: 'Trader Entry', Icon: Handshake },
  { id: 'rate-setup', label: 'Rate Setup', Icon: Settings2 },
  { id: 'milk-purchase', label: 'Milk Purchase', Icon: Milk },
  { id: 'milk-sale', label: 'Milk Sale', Icon: ShoppingCart },
  { id: 'payment-entry', label: 'Payment Entry', Icon: Wallet },
  { id: 'cash-advance', label: 'Cash Advance', Icon: IndianRupee },
  { id: 'customer-bill', label: 'Customer Bill', Icon: FileText },
  { id: 'payment-slip', label: 'Payment Slip', Icon: FileSpreadsheet },
  { id: 'report', label: 'Report', Icon: BarChart3 },
  { id: 'kilofat-ledger', label: 'Kilofat Ledger', Icon: Droplets },
  { id: 'settings', label: 'Settings / SMS', Icon: Smartphone },
  { id: 'exit', label: 'Exit', Icon: LogOut },
];

export const MainSidebar: React.FC<MainSidebarProps> = ({
  activeScreen,
  onSelectScreen,
  onExitClick,
}) => {
  const handleItemClick = (id: ShellScreen | 'exit') => {
    if (id === 'exit') {
      onExitClick();
    } else {
      onSelectScreen(id);
    }
  };

  return (
    <>
      {/* Mobile & Tablet (< 1024px): Clean Horizontal Scrollable Top Menu Bar */}
      <nav
        aria-label="Dairy Navigation Menu"
        className="no-print flex lg:hidden items-center gap-1.5 px-3 py-2 bg-[#0c4d40] border-b border-[#08342b] overflow-x-auto dairy-scroll shrink-0"
      >
        {SIDEBAR_ITEMS.map(({ id, label, Icon }) => {
          const isActive = id !== 'exit' && id === activeScreen;
          const isExit = id === 'exit';
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleItemClick(id)}
              className={`h-[34px] px-3 rounded-[6px] inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                isActive
                  ? 'bg-[#e6f7f2] text-[#094538] font-bold border-[#34d399] shadow-xs'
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

      {/* Desktop (>= 1024px): Uniform Professional ERP Left Sidebar */}
      <aside
        aria-label="Main Dairy Navigation"
        className="no-print hidden lg:flex lg:flex-col erp-sidebar-surface w-[212px] shrink-0 p-2.5 gap-1 overflow-y-auto dairy-scroll"
      >
        {SIDEBAR_ITEMS.map(({ id, label, Icon }) => {
          const isActive = id !== 'exit' && id === activeScreen;
          const isExit = id === 'exit';
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleItemClick(id)}
              className={`w-full h-[38px] px-3 rounded-[6px] flex items-center gap-2.5 text-left text-[13.5px] whitespace-nowrap shrink-0 cursor-pointer transition-all border ${
                isActive
                  ? 'bg-[#eaf8f4] text-[#094538] font-bold border-[#34d399] shadow-xs'
                  : isExit
                    ? 'mt-auto bg-[#7f1d1d]/40 text-[#fee2e2] font-semibold border-[#ef4444]/35 hover:bg-[#991b1b]/70 hover:text-white'
                    : 'bg-transparent text-[#e2f5ef] font-medium border-transparent hover:bg-white/10 hover:border-white/15 hover:text-white'
              }`}
            >
              <Icon
                className={`w-[17px] h-[17px] shrink-0 ${
                  isActive
                    ? 'text-[#0f6b57]'
                    : isExit
                      ? 'text-[#fca5a5]'
                      : 'text-[#8ce0cb]'
                }`}
              />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </aside>
    </>
  );
};
