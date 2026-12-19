import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3, ChevronDown, Database, Home, IndianRupee, LogOut,
  Settings, ShoppingCart, Milk, FileText, Droplets,
} from 'lucide-react';
import type { ShellScreen } from '../types/dairy';
import { HEADER_MENU_GROUPS, type HeaderMenuGroup } from './TopHeader';

interface MainShellHeaderProps {
  dairyName: string;
  activeScreen?: ShellScreen;
  onNavigate?: (screen: ShellScreen) => void;
  onExit: () => void;
  onExitApp?: () => void;
  onMinimize?: () => void;
  onToggleFullscreen?: () => void;
}

const GROUP_ICON: Record<HeaderMenuGroup['id'], React.ComponentType<{className?: string}>> = {
  master: Database,
  purchase: Milk,
  sell: ShoppingCart,
  payment: IndianRupee,
  report: BarChart3,
  calculation: FileText,
};

export const MainShellHeader: React.FC<MainShellHeaderProps> = ({
  dairyName, activeScreen, onNavigate, onExit, onExitApp,
}) => {
  const [openMenuId, setOpenMenuId] = useState<HeaderMenuGroup['id'] | null>(null);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outside = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) setOpenMenuId(null);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', key);
    };
  }, []);

  const navigate = (screen: ShellScreen) => {
    setOpenMenuId(null);
    onNavigate?.(screen);
  };
  const exit = () => {
    setOpenMenuId(null);
    (onExitApp ?? onExit)();
  };
  const dateText = new Date().toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

  return (
    <header className="ssr-main-header relative z-30 shrink-0 no-print">
      <div className="ssr-brand-row flex items-center justify-between gap-3 px-4 py-2.5">
        <button
          type="button"
          onClick={() => navigate('home')}
          aria-label="Go to dashboard"
          className="flex min-w-0 items-center gap-2.5 text-left"
        >
          <span className="ssr-brand-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25">
            <Droplets className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[16px] font-bold leading-tight tracking-tight sm:text-[18px]">
              {dairyName || 'Brahmani Milk Dairy'}
            </span>
            <span className="mt-0.5 block text-[10px] font-medium tracking-[0.14em] text-blue-100/90">
              DAIRY MANAGEMENT
            </span>
          </span>
        </button>
        <div className="hidden shrink-0 items-center gap-3 text-[12px] font-medium text-blue-100 sm:flex">
          <span>{dateText}</span>
          <span className="h-4 border-l border-white/25" />
          <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1">Admin</span>
        </div>
      </div>

      <nav
        ref={navRef}
        aria-label="Main Dairy Menu"
        className="ssr-main-nav flex items-center gap-1 overflow-x-auto px-3 py-2"
      >
        <button
          type="button"
          onClick={() => navigate('home')}
          aria-current={activeScreen === 'home' ? 'page' : undefined}
          className={`ssr-nav-button ${activeScreen === 'home' ? 'is-active' : ''}`}
        >
          <Home className="h-4 w-4" />Home
        </button>
        {HEADER_MENU_GROUPS.map((group) => {
          const Icon = GROUP_ICON[group.id];
          const open = openMenuId === group.id;
          const active = group.items.some(item => item.screen === activeScreen);
          return (
            <div key={group.id} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenMenuId(current => current === group.id ? null : group.id)}
                className={`ssr-nav-button ${open || active ? 'is-active' : ''}`}
              >
                <Icon className="h-4 w-4" />{group.label}
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
              </button>
              {open && (
                <div className="ssr-menu-popover absolute left-0 top-[calc(100%+7px)] z-50 max-h-[70vh] min-w-[220px] overflow-y-auto rounded-lg py-1">
                  {group.items.map(item => (
                    <button
                      key={item.screen}
                      type="button"
                      onClick={() => navigate(item.screen)}
                      className={`ssr-menu-item block w-full px-4 py-2.5 text-left text-[13px] ${activeScreen === item.screen ? 'is-current' : ''}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => navigate('settings')}
          aria-current={activeScreen === 'settings' ? 'page' : undefined}
          className={`ssr-nav-button ${activeScreen === 'settings' ? 'is-active' : ''}`}
        >
          <Settings className="h-4 w-4" />Settings
        </button>
        <button type="button" onClick={exit} className="ssr-nav-button ssr-exit-button">
          <LogOut className="h-4 w-4" />Exit
        </button>
      </nav>
    </header>
  );
};
