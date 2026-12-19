import React, { useMemo } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, FileText, Users } from 'lucide-react';
import type { CashAdvance, DairySettings, MilkEntry, Party, PaymentRecord, ShellScreen, Trader } from '../types/dairy';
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

const money = (value: number) => `₹ ${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const HomeDashboardView: React.FC<HomeDashboardViewProps> = ({
  activeDate, entries, parties, traders, cashAdvances, payments, settings,
}) => {
  const stats = useMemo(() => {
    const purchase = entries.filter(e => e.kind === 'purchase');
    const sale = entries.filter(e => e.kind === 'sale');
    const totalPurchase = purchase.reduce((sum, e) => sum + e.litre, 0);
    const totalSale = sale.reduce((sum, e) => sum + e.litre, 0);
    const purchaseAmount = purchase.reduce((sum, e) => sum + e.amount, 0);
    const saleAmount = sale.reduce((sum, e) => sum + e.amount, 0);
    const paid = payments.reduce((sum, p) => sum + p.amount, 0) + cashAdvances.reduce((sum, a) => sum + a.amount, 0);
    return { totalPurchase, totalSale, purchaseAmount, saleAmount, paid };
  }, [entries, payments, cashAdvances]);

  const recent = useMemo(() => [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6), [entries]);

  return (
    <section className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-[#d5e1f0] bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-[#e5edf7]">
        <div>
          <h2 className="text-xl font-bold text-[#102f5c]">Dashboard</h2>
          <p className="text-sm text-slate-500">Daily dairy operations at a glance</p>
        </div>
        <div className="text-sm text-slate-500">{formatDisplayDate(activeDate)} <span className="mx-1 text-slate-300">·</span> {settings.manualRate ? 'Manual rate' : 'Auto rate chart'}</div>
      </div>

      <div className="p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-[#d8e4f3] bg-[#f8fbff] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#31527d]"><ArrowDownToLine className="w-4 h-4"/> Milk Purchase</div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-[#0b326b]">{stats.totalPurchase.toFixed(1)} <span className="text-base font-semibold">Ltr</span></div>
            <div className="mt-1 text-xs text-slate-500">{money(stats.purchaseAmount)}</div>
          </div>
          <div className="rounded-xl border border-[#d8e4f3] bg-[#f8fbff] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#31527d]"><ArrowUpFromLine className="w-4 h-4"/> Milk Sell</div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-[#0b326b]">{stats.totalSale.toFixed(1)} <span className="text-base font-semibold">Ltr</span></div>
            <div className="mt-1 text-xs text-slate-500">{money(stats.saleAmount)}</div>
          </div>
          <div className="rounded-xl border border-[#d8e4f3] bg-[#f8fbff] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#31527d]"><Users className="w-4 h-4"/> Accounts & Payments</div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-[#0b326b]">{parties.length + traders.length}</div>
            <div className="mt-1 text-xs text-slate-500">{parties.length} customers · {traders.length} traders · {money(stats.paid)} paid</div>
          </div>
        </div>

        <div className="rounded-xl border border-[#d8e4f3] overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#f5f8fd] border-b border-[#d8e4f3]">
            <div className="flex items-center gap-2 font-semibold text-[#17365f]"><FileText className="w-4 h-4"/> Recent Entries</div>
            <span className="text-xs text-slate-500">Latest milk transactions</span>
          </div>
          {recent.length ? <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-white text-[#365477]"><tr className="border-b border-[#e5edf7] text-left"><th className="px-4 py-2 font-semibold">Date</th><th className="px-4 py-2 font-semibold">Type</th><th className="px-4 py-2 font-semibold">Party</th><th className="px-4 py-2 text-right font-semibold">Litre</th><th className="px-4 py-2 text-right font-semibold">Amount</th></tr></thead>
            <tbody>{recent.map(entry => <tr key={entry.id} className="border-b last:border-0 border-[#edf2f8] hover:bg-[#f8fbff]"><td className="px-4 py-2.5 text-slate-600">{formatDisplayDate(entry.date)}</td><td className="px-4 py-2.5"><span className="rounded-md bg-[#eaf2ff] px-2 py-1 text-xs font-semibold text-[#164785]">{entry.kind === 'purchase' ? 'Purchase' : 'Sell'}</span></td><td className="px-4 py-2.5 font-medium text-slate-800">{entry.partyName}</td><td className="px-4 py-2.5 text-right tabular-nums">{entry.litre.toFixed(1)}</td><td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#17365f]">{money(entry.amount)}</td></tr>)}</tbody>
          </table></div> : <div className="px-4 py-10 text-center text-sm text-slate-500">No milk entries available yet.</div>}
        </div>

        <div className="flex flex-wrap gap-2 text-xs text-slate-500">
          <span className="rounded-full bg-[#f2f6fc] px-3 py-1.5">Purchase and sale totals include all saved entries</span>
          <span className="rounded-full bg-[#f2f6fc] px-3 py-1.5">Customer payment and bill reports are available from the top menu</span>
        </div>
      </div>
    </section>
  );
};
