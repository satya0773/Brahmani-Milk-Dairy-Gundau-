import React, { useMemo } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Handshake,
  Home,
  IndianRupee,
  Milk,
  Settings2,
  ShoppingCart,
  Smartphone,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  CashAdvance,
  DairySettings,
  MilkEntry,
  Party,
  PaymentRecord,
  ShellScreen,
  Trader,
} from '../types/dairy';
import { formatDisplayDate } from '../utils/dairyMath';

interface HomeDashboardViewProps {
  activeDate: string;
  entries: MilkEntry[];
  parties: Party[];
  traders: Trader[];
  cashAdvances: CashAdvance[];
  payments: PaymentRecord[];
  settings: DairySettings;
  onNavigate: (screen: ShellScreen) => void;
}

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  activeDate,
  entries,
  parties,
  traders,
  cashAdvances,
  payments,
  settings,
  onNavigate,
}) => {
  const stats = useMemo(() => {
    const purchases = entries.filter((e) => e.kind === 'purchase');
    const sales = entries.filter((e) => e.kind === 'sale');
    const purchaseLitre = purchases.reduce((s, e) => s + e.litre, 0);
    const purchaseAmt = purchases.reduce((s, e) => s + e.amount, 0);
    const saleLitre = sales.reduce((s, e) => s + e.litre, 0);
    const saleAmt = sales.reduce((s, e) => s + e.amount, 0);
    const totalAdvance = cashAdvances.reduce((s, a) => s + a.amount, 0);
    const totalPayments = payments.reduce((s, p) => s + p.amount, 0);

    return {
      purchaseLitre,
      purchaseAmt,
      saleLitre,
      saleAmt,
      totalAdvance,
      totalPayments,
      totalPaidAll: totalAdvance + totalPayments,
      purchaseCount: purchases.length,
      saleCount: sales.length,
    };
  }, [entries, cashAdvances, payments]);

  const quickActions: {
    screen: ShellScreen;
    title: string;
    desc: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      screen: 'milk-purchase',
      title: 'Milk Purchase Entry',
      desc: 'Farmer collection with Fat/SNF & live Tunk Detail',
      Icon: Milk,
    },
    {
      screen: 'milk-sale',
      title: 'Milk Sale Entry',
      desc: 'Customer dispatch & thermal duplicate slip print',
      Icon: ShoppingCart,
    },
    {
      screen: 'payment-entry',
      title: 'Payment Entry',
      desc: 'Record payments with instant automatic bill deduction',
      Icon: Wallet,
    },
    {
      screen: 'customer-bill',
      title: 'Customer / Trader Bill',
      desc: 'Date-range codewise bill with auto payment deduction',
      Icon: FileText,
    },
    {
      screen: 'payment-slip',
      title: 'Monthly Bulk Payment Slips',
      desc: 'Generate & print all customer A4 slips at once',
      Icon: FileSpreadsheet,
    },
    {
      screen: 'customer-entry',
      title: 'Customer / Farmer Master',
      desc: `${parties.length} registered dairy accounts`,
      Icon: Users,
    },
    {
      screen: 'trader-entry',
      title: 'Trader Directory',
      desc: `${traders.length} registered wholesale traders`,
      Icon: Handshake,
    },
    {
      screen: 'cash-advance',
      title: 'Cash Advance & Feed',
      desc: 'Record farmer advances & cattle feed deductions',
      Icon: IndianRupee,
    },
    {
      screen: 'rate-setup',
      title: 'Rate Chart Setup',
      desc: settings.manualRate ? 'Mode: COMMON / MANUAL' : 'Mode: AUTO RATE CHART',
      Icon: Settings2,
    },
    {
      screen: 'settings',
      title: 'Phone SMS Gateway',
      desc: settings.smsGateway?.enabled
        ? 'Wi-Fi Auto SMS: ENABLED'
        : 'Wi-Fi Auto SMS: Disabled (Configure)',
      Icon: Smartphone,
    },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#a8cfc4] rounded-[8px] shadow-xs overflow-hidden">
      {/* Header */}
      <div className="bg-[#0f5c4c] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Home className="w-5 h-5 text-[#86efac] shrink-0" />
          <h2 className="font-bold text-[16px] tracking-tight whitespace-nowrap">
            Dairy Operations Overview
          </h2>
        </div>

        <div className="text-[12.5px] font-medium text-[#d1fae5] whitespace-nowrap">
          Active Date: {formatDisplayDate(activeDate)} ·{' '}
          {settings.manualRate ? 'MANUAL RATE' : 'AUTO RATE CHART'}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 p-3.5 sm:p-4 bg-[#f4faf8] flex flex-col gap-4 overflow-y-auto dairy-scroll">
        {/* Top 4 KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
          <div className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
            <div className="bg-[#0f5c4c] px-3 py-1.5 text-white font-semibold text-[13px]">
              Total Milk Purchase
            </div>
            <div className="p-3 tabular-num">
              <div className="text-[21px] font-bold text-[#0b3d33]">
                {stats.purchaseLitre.toFixed(1)} L
              </div>
              <div className="text-[12.5px] font-semibold text-[#1d4ed8] mt-0.5">
                ₹ {stats.purchaseAmt.toFixed(2)} · {stats.purchaseCount} slips
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
            <div className="bg-[#0d6b38] px-3 py-1.5 text-white font-semibold text-[13px]">
              Total Milk Sale
            </div>
            <div className="p-3 tabular-num">
              <div className="text-[21px] font-bold text-[#0a4726]">
                {stats.saleLitre.toFixed(1)} L
              </div>
              <div className="text-[12.5px] font-semibold text-[#0d6b38] mt-0.5">
                ₹ {stats.saleAmt.toFixed(2)} · {stats.saleCount} slips
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
            <div className="bg-[#1565c0] px-3 py-1.5 text-white font-semibold text-[13px]">
              Registered Accounts
            </div>
            <div className="p-3 tabular-num">
              <div className="text-[21px] font-bold text-[#1e3a8a]">
                {parties.length} Parties
              </div>
              <div className="text-[12.5px] font-medium text-slate-600 mt-0.5">
                {traders.length} Wholesale Traders
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
            <div className="bg-[#b91c1c] px-3 py-1.5 text-white font-semibold text-[13px]">
              Payments &amp; Advances Paid
            </div>
            <div className="p-3 tabular-num">
              <div className="text-[21px] font-bold text-[#991b1b]">
                ₹ {stats.totalPaidAll.toFixed(2)}
              </div>
              <div className="text-[12.5px] font-medium text-slate-600 mt-0.5">
                {payments.length} payments · {cashAdvances.length} advances
              </div>
            </div>
          </div>
        </div>

        {/* Quick Module Access Grid */}
        <div>
          <h3 className="text-[13.5px] font-bold text-[#0b3d33] mb-2.5">
            Quick Access Modules
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {quickActions.map(({ screen, title, desc, Icon }) => (
              <button
                key={screen}
                type="button"
                onClick={() => onNavigate(screen)}
                className="bg-white hover:bg-[#eaf7f3] border border-[#b4d4ca] hover:border-[#0f5c4c] rounded-[7px] p-3 text-left flex items-start gap-3 transition-colors cursor-pointer"
              >
                <div className="w-9 h-9 rounded-[6px] bg-[#e2f3ee] border border-[#b4d4ca] flex items-center justify-center shrink-0 text-[#0f5c4c]">
                  <Icon className="w-[18px] h-[18px]" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[13.5px] text-slate-900 leading-snug">
                    {title}
                  </div>
                  <div className="text-[12px] text-slate-600 mt-0.5 leading-snug">
                    {desc}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
