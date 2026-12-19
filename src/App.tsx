import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  Lock,
  LogOut,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import {
  applyRemoteStoreToDb,
  clearSmsLogsFromDb,
  deleteCashAdvanceFromDb,
  deleteEntryFromDb,
  deleteKilofatLedgerFromDb,
  deletePartyFromDb,
  deletePaymentFromDb,
  deleteTraderFromDb,
  initializeAndLoadAll,
  normalizeSettings,
  replaceLocalWithCloudSnapshot,
  resetToDemoData,
  restoreFullBackupToDb,
  saveCashAdvanceToDb,
  saveEntryToDb,
  saveFullSnapshotToDb,
  saveKilofatLedgerToDb,
  savePartyToDb,
  savePaymentToDb,
  saveSettingsToDb,
  saveSmsLogToDb,
  saveTraderToDb,
} from './db/dairyDb';
import {
  fetchCloudSnapshot,
  flushPendingOps,
  pushFullSnapshotToCloud,
  signInToCloud,
  signOutFromCloud,
  startCloudListeners,
  stopCloudListeners,
  subscribeAuthState,
  subscribeSyncStatus,
  type SyncStatusInfo,
  type SyncStoreName,
} from './db/cloudSync';
import { DEFAULT_DATE, DEFAULT_SETTINGS } from './db/seedData';
import type {
  CashAdvance,
  CommonRateConfig,
  DairyBackupPayload,
  DairySettings,
  KilofatLedgerPeriod,
  MilkEntry,
  Party,
  PaymentRecord,
  ShellScreen,
  Shift,
  SmsGatewayConfig,
  SmsLogRecord,
  SmsTriggerType,
  Trader,
} from './types/dairy';
import { CashAdvanceView } from './components/CashAdvanceView';
import {
  CustomerBillReportView,
  type BillSmsPayload,
} from './components/CustomerBillReportView';
import { CustomerEntryView } from './components/CustomerEntryView';
import { FooterBar } from './components/FooterBar';
import { HomeDashboardView } from './components/HomeDashboardView';
import { KilofatLedgerScreen } from './components/KilofatLedgerScreen';
import { MainShellHeader } from './components/MainShellHeader';
import { MainSidebar } from './components/MainSidebar';
import { PaymentEntryView } from './components/PaymentEntryView';
import { PaymentSlipView } from './components/PaymentSlipView';
import { RateChartView } from './components/RateChartView';
import { ReportsBillingView } from './components/ReportsBillingView';
import { SettingsScreen, verifyDairyPin } from './components/SettingsScreen';
import { SlipPrintModal } from './components/SlipPrintModal';
import { TopHeader } from './components/TopHeader';
import { TraderEntryView } from './components/TraderEntryView';
import { TransactionWorkspace } from './components/TransactionWorkspace';
import { LoginScreen } from './components/LoginScreen';
import { formatDisplayDate } from './utils/dairyMath';
import {
  computePartyDynamicBalance,
  findUnifiedPartyByCode,
} from './utils/ledgerMath';
import {
  getEffectiveSmsGateway,
  normalizeIndianPhone,
  renderSmsTemplate,
  sendSmsViaPhoneGateway,
} from './utils/smsGateway';

interface ToastState {
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface DairyDesktopBridge {
  isElectron?: boolean;
  minimize?: () => void;
  toggleMaximize?: () => void;
  closeApp?: () => void;
  printPage?: () => void;
  platform?: string;
}

const REPORT_SCREENS: ShellScreen[] = [
  'report',
  'customer-list',
  'tunk-report',
  'purchase-summary',
  'sale-report',
  'milk-sale-bill',
  'sale-summary',
  'customer-payment-summary',
];

const REPORT_LABELS: Partial<Record<ShellScreen, string>> = {
  report: 'Reports & Billing',
  'customer-list': 'Customer List',
  'tunk-report': 'Tunk Report',
  'purchase-summary': 'Purchase Summary',
  'sale-report': 'Milk Sale Report',
  'milk-sale-bill': 'Milk Sale Bill',
  'sale-summary': 'Sale Summary',
  'customer-payment-summary': 'Customer Payment Summary',
};

function getDairyDesktop(): DairyDesktopBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { dairyDesktop?: DairyDesktopBridge })
    .dairyDesktop;
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Abhi nahi';
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

function getFriendlyAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Email ya Password galat hai. Firebase wala sahi Email aur Password dalein.';
  }
  if (code === 'auth/invalid-email') return 'Email ID ka format sahi nahi hai.';
  if (code === 'auth/network-request-failed') {
    return 'Internet connection check karein (network error).';
  }
  if (code === 'auth/too-many-requests') {
    return 'Bahut baar galat koshish hui hai. Thodi der baad dobara try karein.';
  }
  return err instanceof Error ? err.message : 'Cloud login fail ho gaya.';
}

function hasAnyCustomRate(record: Party | Trader): boolean {
  if (
    record.rateMode === 'custom' &&
    typeof record.customRateValue === 'number' &&
    record.customRateValue > 0
  ) {
    return true;
  }
  const perType = (
    record as unknown as {
      customRates?: Partial<Record<'B' | 'C' | 'SP', unknown>>;
    }
  ).customRates;
  if (!perType || typeof perType !== 'object') return false;
  return (['B', 'C', 'SP'] as const).some((k) => {
    const slot = perType[k];
    if (typeof slot === 'number') return slot > 0;
    if (slot && typeof slot === 'object') {
      const obj = slot as { rate?: unknown; value?: unknown };
      const num =
        typeof obj.rate === 'number'
          ? obj.rate
          : typeof obj.value === 'number'
            ? obj.value
            : 0;
      return num > 0;
    }
    return false;
  });
}

function AppLockScreen(props: {
  dairyName: string;
  unlockPin: string;
  unlockError: string | null;
  unlockBusy: boolean;
  onChangePin: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  onExit: () => void;
}) {
  const { dairyName, unlockPin, unlockError, unlockBusy, onChangePin, onSubmit, onExit } = props;
  return (
    <div className="erp-shell-bg min-h-screen w-full flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-xl bg-white border border-[#9fd3c3] shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-r from-[#0b4f41] to-[#157560] text-white px-5 py-4 flex items-center gap-2.5">
          <Lock className="w-5 h-5 text-[#86efac]" />
          <div>
            <h1 className="font-bold text-[16px] leading-tight">
              {dairyName || 'Brahmani Milk Dairy'}
            </h1>
            <p className="text-[12px] text-[#d1fae5]">App Lock — Enter PIN</p>
          </div>
        </div>
        <form onSubmit={onSubmit} className="p-5 space-y-3.5">
          <div>
            <label className="block text-[12.5px] font-semibold text-[#0b3d33] mb-1">
              4–6 Digit App Lock PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={unlockPin}
              onChange={(e) => onChangePin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="erp-input w-full h-[40px] px-3 text-center text-[20px] font-mono tracking-[0.4em]"
            />
          </div>
          {unlockError && (
            <div className="px-3 py-2 rounded bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-[12.5px] font-medium">
              {unlockError}
            </div>
          )}
          <button
            type="submit"
            disabled={unlockBusy}
            className="w-full h-[38px] rounded-[6px] bg-[#0f5c4c] hover:bg-[#0b473b] text-white font-bold cursor-pointer disabled:opacity-60"
          >
            {unlockBusy ? 'Checking...' : 'Unlock Software'}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="w-full h-[34px] rounded-[6px] bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-[13px] cursor-pointer"
          >
            Exit Software
          </button>
        </form>
      </div>
    </div>
  );
}

function ExitConfirmModal(props: {
  dairyName: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { dairyName, onCancel, onConfirm } = props;
  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-xl bg-white shadow-2xl border border-[#b9ddd4] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0f5c4c] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-[15px]">
            <LogOut className="w-4 h-4" />
            <span>Exit Software?</span>
          </div>
          <button type="button" onClick={onCancel} className="p-1 rounded hover:bg-white/15 cursor-pointer" aria-label="Cancel exit">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-4 text-[13px] text-slate-700">
          <p>
            Saara data offline save ho chuka hai. Kya aap <strong>{dairyName}</strong> band karna chahte hain?
          </p>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onCancel} className="px-4 h-[34px] rounded-[6px] bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold cursor-pointer">
              Cancel
            </button>
            <button type="button" autoFocus onClick={onConfirm} className="px-4 h-[34px] rounded-[6px] bg-[#b91c1c] hover:bg-[#991b1b] text-white font-bold cursor-pointer">
              Exit Software
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
function SpLedgerPanel({ entries }: { entries: MilkEntry[] }) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const { rows, stats } = useMemo(() => {
    const filtered = entries
      .filter((e) => e.milkType === 'SP')
      .filter((e) => (!fromDate || e.date >= fromDate) && (!toDate || e.date <= toDate))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

    let purLitre = 0;
    let purAmt = 0;
    let saleLitre = 0;
    let saleAmt = 0;

    const computedRows = filtered.map((e) => {
      if (e.kind === 'purchase') {
        purLitre += e.litre;
        purAmt += e.amount;
      } else {
        saleLitre += e.litre;
        saleAmt += e.amount;
      }
      const avgCost = purLitre > 0 ? purAmt / purLitre : 0;
      return {
        entry: e,
        runningStock: purLitre - saleLitre,
        runningAvgCost: avgCost,
      };
    });

    const weightedPurchaseRate = purLitre > 0 ? purAmt / purLitre : 0;
    const weightedSaleRate = saleLitre > 0 ? saleAmt / saleLitre : 0;
    const costOfSold = saleLitre * weightedPurchaseRate;
    return {
      rows: computedRows,
      stats: {
        purLitre,
        purAmt,
        saleLitre,
        saleAmt,
        weightedPurchaseRate,
        weightedSaleRate,
        netStock: purLitre - saleLitre,
        profit: saleAmt - costOfSold,
      },
    };
  }, [entries, fromDate, toDate]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#a8cfc4] rounded-[8px] shadow-xs overflow-hidden">
      <div className="bg-[#0f5c4c] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <h2 className="font-bold text-[16px]">SP Ledger — Weighted Average Cost</h2>
        <div className="flex items-center gap-2 text-[12.5px]">
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="bg-white text-slate-800 rounded px-2 h-[30px]" />
          <span>to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="bg-white text-slate-800 rounded px-2 h-[30px]" />
          {(fromDate || toDate) && (
            <button type="button" onClick={() => { setFromDate(''); setToDate(''); }} className="px-2.5 h-[30px] rounded bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer">
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="p-3 grid grid-cols-2 lg:grid-cols-4 gap-2.5 bg-[#f4faf8] border-b border-[#c2ddd5] shrink-0 text-[12.5px]">
        <div className="bg-white border border-[#b4d4ca] rounded p-2.5">
          <div className="text-slate-500">SP Purchase</div>
          <div className="font-bold text-[#0b3d33] text-[15px]">{stats.purLitre.toFixed(1)} L · ₹{stats.purAmt.toFixed(2)}</div>
          <div className="text-[11.5px] text-[#0f5c4c]">Avg Cost: ₹{stats.weightedPurchaseRate.toFixed(2)}/L</div>
        </div>
        <div className="bg-white border border-[#b4d4ca] rounded p-2.5">
          <div className="text-slate-500">SP Sale</div>
          <div className="font-bold text-[#0b3d33] text-[15px]">{stats.saleLitre.toFixed(1)} L · ₹{stats.saleAmt.toFixed(2)}</div>
          <div className="text-[11.5px] text-[#0f5c4c]">Avg Sale: ₹{stats.weightedSaleRate.toFixed(2)}/L</div>
        </div>
        <div className="bg-white border border-[#b4d4ca] rounded p-2.5">
          <div className="text-slate-500">Balance Stock</div>
          <div className="font-bold text-[#0b3d33] text-[15px]">{stats.netStock.toFixed(1)} L</div>
          <div className="text-[11.5px] text-slate-600">Value: ₹{(stats.netStock * stats.weightedPurchaseRate).toFixed(2)}</div>
        </div>
        <div className="bg-white border border-[#b4d4ca] rounded p-2.5">
          <div className="text-slate-500">Weighted Profit / Loss</div>
          <div className={`font-bold text-[15px] ${stats.profit >= 0 ? 'text-[#065f46]' : 'text-[#b91c1c]'}`}>₹{stats.profit.toFixed(2)}</div>
          <div className="text-[11.5px] text-slate-600">Sold × Avg Purchase Cost</div>
        </div>
      </div>

      <div className="dairy-scroll flex-1 overflow-auto">
        <table className="w-full border-collapse text-[13px] min-w-[700px]">
          <thead className="sticky top-0 bg-[#e2f3ee] text-[#093d32] border-b border-[#b4d4ca]">
            <tr>
              <th className="py-2 px-2.5 text-left">Date</th>
              <th className="py-2 px-2.5 text-left">Type</th>
              <th className="py-2 px-2.5 text-left">Party</th>
              <th className="py-2 px-2.5 text-right">Litre</th>
              <th className="py-2 px-2.5 text-right">Rate</th>
              <th className="py-2 px-2.5 text-right">Amount</th>
              <th className="py-2 px-2.5 text-right">Stock (L)</th>
              <th className="py-2 px-2.5 text-right">Avg Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ entry, runningStock, runningAvgCost }, idx) => (
              <tr key={entry.id} className={`border-b border-[#e4f0ec] ${idx % 2 === 0 ? 'bg-white' : 'bg-[#f8fcfb]'}`}>
                <td className="py-1.5 px-2.5 whitespace-nowrap">{formatDisplayDate(entry.date)} ({entry.shift[0]})</td>
                <td className="py-1.5 px-2.5 font-semibold">
                  <span className={entry.kind === 'purchase' ? 'text-[#0f5c4c]' : 'text-[#1e40af]'}>
                    {entry.kind === 'purchase' ? 'Purchase' : 'Sale'}
                  </span>
                </td>
                <td className="py-1.5 px-2.5">[{entry.code}] {entry.partyName}</td>
                <td className="py-1.5 px-2.5 text-right tabular-num">{entry.litre.toFixed(1)}</td>
                <td className="py-1.5 px-2.5 text-right tabular-num">₹{entry.rate.toFixed(2)}</td>
                <td className="py-1.5 px-2.5 text-right font-semibold tabular-num">₹{entry.amount.toFixed(2)}</td>
                <td className="py-1.5 px-2.5 text-right tabular-num">{runningStock.toFixed(1)}</td>
                <td className="py-1.5 px-2.5 text-right tabular-num">₹{runningAvgCost.toFixed(2)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-500">
                  Is date range mein koi SP milk entry nahi mili.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CloudSyncModal(props: {
  cloudUserEmail: string | null;
  effectiveSyncState: string;
  syncInfo: SyncStatusInfo;
  loginEmail: string;
  loginPassword: string;
  loginError: string | null;
  cloudBusy: boolean;
  onChangeEmail: (v: string) => void;
  onChangePassword: (v: string) => void;
  onLogin: (e: FormEvent) => void;
  onSyncNow: () => void;
  onPush: () => void;
  onPull: () => void;
  onLogout: () => void;
  onClose: () => void;
}) {
  const {
    cloudUserEmail,
    effectiveSyncState,
    syncInfo,
    loginEmail,
    loginPassword,
    loginError,
    cloudBusy,
    onChangeEmail,
    onChangePassword,
    onLogin,
    onSyncNow,
    onPush,
    onPull,
    onLogout,
    onClose,
  } = props;

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-[#b9ddd4] overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="bg-gradient-to-r from-[#0b4f41] to-[#157560] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-[15px]">
            <Cloud className="w-4 h-4" />
            <span>2-PC Cloud Sync (Firebase)</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/15 cursor-pointer" aria-label="Close Cloud Sync dialog">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 text-[13px] text-[#1f2937] space-y-3">
          {!cloudUserEmail ? (
            <form onSubmit={onLogin} className="space-y-3">
              <p className="text-[12.5px] text-[#475569]">
                Dono PC par same <strong>Firebase Email</strong> aur <strong>Password</strong> se login karein.
              </p>
              <input type="email" autoComplete="email" value={loginEmail} onChange={(e) => onChangeEmail(e.target.value)} placeholder="name@example.com" className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1]" required />
              <input type="password" autoComplete="current-password" value={loginPassword} onChange={(e) => onChangePassword(e.target.value)} placeholder="Password dalein" className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1]" required />
              {loginError && (
                <div className="px-3 py-2 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-[12px]">
                  {loginError}
                </div>
              )}
              <button type="submit" disabled={cloudBusy} className="w-full py-2.5 rounded-lg bg-[#0f5c4c] hover:bg-[#0b4f41] text-white font-bold cursor-pointer disabled:opacity-60">
                {cloudBusy ? 'Login ho raha hai...' : 'Login & Start Sync'}
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="rounded-lg bg-[#f0fdf4] border border-[#bbf7d0] p-3 space-y-1">
                <div className="font-bold text-[#065f46]">
                  Status: {effectiveSyncState === 'synced' ? 'Online & Synced' : effectiveSyncState === 'syncing' ? 'Syncing...' : effectiveSyncState === 'offline' ? 'Offline' : 'Error'}
                </div>
                <div className="text-[12px]">Account: <strong>{cloudUserEmail}</strong></div>
                <div className="text-[12px]">Last Synced: <strong>{formatSyncTime(syncInfo.lastSyncedAt)}</strong></div>
                <div className="text-[12px]">Pending: <strong>{syncInfo.pendingCount}</strong></div>
              </div>
              {syncInfo.error && (
                <div className="px-3 py-2 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-[12px]">
                  {syncInfo.error}
                </div>
              )}
              <button type="button" disabled={cloudBusy} onClick={onSyncNow} className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-[#0f5c4c] text-white font-semibold cursor-pointer disabled:opacity-60">
                <RefreshCw className={`w-4 h-4 ${cloudBusy ? 'animate-spin' : ''}`} />
                <span>Abhi Sync Karein</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={cloudBusy} onClick={onPush} className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-[#eff6ff] text-[#1e40af] border border-[#bfdbfe] font-semibold text-[12px] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>PC → Cloud</span>
                </button>
                <button type="button" disabled={cloudBusy} onClick={onPull} className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-[#f0fdf4] text-[#166534] border border-[#bbf7d0] font-semibold text-[12px] cursor-pointer">
                  <Download className="w-3.5 h-3.5" />
                  <span>Cloud → PC</span>
                </button>
              </div>
              <button type="button" disabled={cloudBusy} onClick={onLogout} className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-[#fff1f2] text-[#9f1239] border border-[#fecdd3] font-semibold cursor-pointer">
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
export default function App() {
  const [loaded, setLoaded] = useState(false);

  const [activeScreen, setActiveScreen] = useState<ShellScreen>('trader-entry');
  const [activeDate, setActiveDate] = useState<string>(DEFAULT_DATE);
  const [activeShift, setActiveShift] = useState<Shift>('Morning');

  const [parties, setParties] = useState<Party[]>([]);
  const [traders, setTraders] = useState<Trader[]>([]);
  const [entries, setEntries] = useState<MilkEntry[]>([]);
  const [cashAdvances, setCashAdvances] = useState<CashAdvance[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [settings, setSettings] = useState<DairySettings>(DEFAULT_SETTINGS);
  const [smsLogs, setSmsLogs] = useState<SmsLogRecord[]>([]);
  const [kilofatLedgers, setKilofatLedgers] = useState<KilofatLedgerPeriod[]>([]);

  const [printSlipEntry, setPrintSlipEntry] = useState<MilkEntry | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [appLocked, setAppLocked] = useState(false);
  const [unlockPin, setUnlockPin] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const initialLockCheckedRef = useRef(false);

  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [syncInfo, setSyncInfo] = useState<SyncStatusInfo>({
    status: 'signed-out',
    email: null,
    lastSyncedAt: null,
    pendingCount: 0,
    error: null,
  });
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);

  const cloudUserEmailRef = useRef<string | null>(null);
  const cloudConnectingRef = useRef(false);
  const cloudListenersStartedRef = useRef(false);

  useEffect(() => {
    cloudUserEmailRef.current = cloudUserEmail;
  }, [cloudUserEmail]);

  const latestSnapshotRef = useRef({
    parties,
    traders,
    entries,
    cashAdvances,
    payments,
    settings,
    smsLogs,
    kilofatLedgers,
  });

  useEffect(() => {
    latestSnapshotRef.current = {
      parties,
      traders,
      entries,
      cashAdvances,
      payments,
      settings,
      smsLogs,
      kilofatLedgers,
    };
  }, [parties, traders, entries, cashAdvances, payments, settings, smsLogs, kilofatLedgers]);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      setToast({ message, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let active = true;
    initializeAndLoadAll().then((snapshot) => {
      if (!active) return;
      const nextLedgers = snapshot.kilofatLedgers ?? [];
      latestSnapshotRef.current = {
        parties: snapshot.parties,
        traders: snapshot.traders,
        entries: snapshot.entries,
        cashAdvances: snapshot.cashAdvances,
        payments: snapshot.payments,
        settings: snapshot.settings,
        smsLogs: snapshot.smsLogs ?? [],
        kilofatLedgers: nextLedgers,
      };
      setParties(snapshot.parties);
      setTraders(snapshot.traders);
      setEntries(snapshot.entries);
      setCashAdvances(snapshot.cashAdvances);
      setPayments(snapshot.payments);
      setSettings(snapshot.settings);
      setSmsLogs(snapshot.smsLogs ?? []);
      setKilofatLedgers(nextLedgers);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded || initialLockCheckedRef.current) return;
    initialLockCheckedRef.current = true;
    if (settings.appLock?.enabled && settings.appLock?.pinHash) {
      setAppLocked(true);
    }
  }, [loaded, settings.appLock]);

  const handleRemoteStoreUpdate = useCallback(
    (store: SyncStoreName, items: unknown[]) => {
      if (store === 'settings') {
        if (items.length === 0) return;
        const nextSettings = normalizeSettings(items[0] as DairySettings);
        latestSnapshotRef.current = { ...latestSnapshotRef.current, settings: nextSettings };
        setSettings(nextSettings);
        void applyRemoteStoreToDb('settings', [nextSettings]);
        return;
      }
      if (store === 'parties') {
        const next = items as Party[];
        latestSnapshotRef.current = { ...latestSnapshotRef.current, parties: next };
        setParties(next);
        void applyRemoteStoreToDb('parties', next);
        return;
      }
      if (store === 'traders') {
        const next = items as Trader[];
        latestSnapshotRef.current = { ...latestSnapshotRef.current, traders: next };
        setTraders(next);
        void applyRemoteStoreToDb('traders', next);
        return;
      }
      if (store === 'entries') {
        const next = items as MilkEntry[];
        latestSnapshotRef.current = { ...latestSnapshotRef.current, entries: next };
        setEntries(next);
        void applyRemoteStoreToDb('entries', next);
        return;
      }
      if (store === 'cashAdvances') {
        const next = items as CashAdvance[];
        latestSnapshotRef.current = { ...latestSnapshotRef.current, cashAdvances: next };
        setCashAdvances(next);
        void applyRemoteStoreToDb('cashAdvances', next);
        return;
      }
      if (store === 'payments') {
        const next = items as PaymentRecord[];
        latestSnapshotRef.current = { ...latestSnapshotRef.current, payments: next };
        setPayments(next);
        void applyRemoteStoreToDb('payments', next);
        return;
      }
      if (store === 'kilofatLedgers') {
        const next = items as KilofatLedgerPeriod[];
        latestSnapshotRef.current = { ...latestSnapshotRef.current, kilofatLedgers: next };
        setKilofatLedgers(next);
        void applyRemoteStoreToDb('kilofatLedgers', next);
        return;
      }
      if (store === 'smsLogs') {
        const next = [...(items as SmsLogRecord[])].sort((a, b) =>
          (b.timestamp || '').localeCompare(a.timestamp || '')
        );
        latestSnapshotRef.current = { ...latestSnapshotRef.current, smsLogs: next };
        setSmsLogs(next);
        void applyRemoteStoreToDb('smsLogs', next);
      }
    },
    []
  );

  const connectCloudForUser = useCallback(async () => {
    if (cloudConnectingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    cloudConnectingRef.current = true;
    try {
      await flushPendingOps();
      const { hasData } = await fetchCloudSnapshot();
      if (!hasData) {
        await pushFullSnapshotToCloud(latestSnapshotRef.current);
      }
      startCloudListeners(handleRemoteStoreUpdate);
      cloudListenersStartedRef.current = true;
    } catch (err) {
      cloudListenersStartedRef.current = false;
      const msg = err instanceof Error ? err.message : 'Cloud sync connect nahi ho paya.';
      notify(`Cloud Sync error: ${msg}`, 'error');
    } finally {
      cloudConnectingRef.current = false;
    }
  }, [handleRemoteStoreUpdate, notify]);

  useEffect(() => {
    if (!loaded) return;

    const unsubStatus = subscribeSyncStatus((info) => setSyncInfo(info));
    const unsubAuth = subscribeAuthState((user) => {
      setAuthChecked(true);
      if (user) {
        const email = user.email ?? 'Logged in';
        setCloudUserEmail(email);
        cloudUserEmailRef.current = email;
        void connectCloudForUser();
      } else {
        setCloudUserEmail(null);
        cloudUserEmailRef.current = null;
        cloudListenersStartedRef.current = false;
        stopCloudListeners();
      }
    });

    const handleOnline = () => {
      if (cloudUserEmailRef.current && !cloudListenersStartedRef.current) {
        void connectCloudForUser();
      }
    };
    window.addEventListener('online', handleOnline);

    return () => {
      unsubStatus();
      unsubAuth();
      window.removeEventListener('online', handleOnline);
      cloudListenersStartedRef.current = false;
      stopCloudListeners();
    };
  }, [loaded, connectCloudForUser]);

  useEffect(() => {
    if (!cloudModalOpen && !exitModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (exitModalOpen) setExitModalOpen(false);
        else if (cloudModalOpen) setCloudModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cloudModalOpen, exitModalOpen]);

  const currentSnapshot = (overrides?: {
    parties?: Party[];
    traders?: Trader[];
    entries?: MilkEntry[];
    cashAdvances?: CashAdvance[];
    payments?: PaymentRecord[];
    settings?: DairySettings;
    smsLogs?: SmsLogRecord[];
    kilofatLedgers?: KilofatLedgerPeriod[];
  }) => ({
    parties: overrides?.parties ?? latestSnapshotRef.current.parties,
    traders: overrides?.traders ?? latestSnapshotRef.current.traders,
    entries: overrides?.entries ?? latestSnapshotRef.current.entries,
    cashAdvances: overrides?.cashAdvances ?? latestSnapshotRef.current.cashAdvances,
    payments: overrides?.payments ?? latestSnapshotRef.current.payments,
    settings: overrides?.settings ?? latestSnapshotRef.current.settings,
    smsLogs: overrides?.smsLogs ?? latestSnapshotRef.current.smsLogs,
    kilofatLedgers: overrides?.kilofatLedgers ?? latestSnapshotRef.current.kilofatLedgers,
  });

  const recordSmsLog = useCallback((log: SmsLogRecord, replaceId?: string) => {
    const prevLogs = latestSnapshotRef.current.smsLogs;
    const nextLogs = replaceId
      ? prevLogs.map((item) => (item.id === replaceId ? log : item))
      : [log, ...prevLogs].slice(0, 500);
    latestSnapshotRef.current = { ...latestSnapshotRef.current, smsLogs: nextLogs };
    setSmsLogs(nextLogs);
    saveSmsLogToDb(log, { ...latestSnapshotRef.current, smsLogs: nextLogs });
  }, []);
  const handleCloudLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!loginEmail.trim() || !loginPassword) {
      setLoginError('Email aur Password dono bharein.');
      return;
    }
    setCloudBusy(true);
    try {
      await signInToCloud(loginEmail, loginPassword);
      setLoginPassword('');
      notify('Cloud Login safal raha! Live sync shuru ho gaya hai.', 'success');
    } catch (err) {
      setLoginError(getFriendlyAuthError(err));
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudLogout = async () => {
    setCloudBusy(true);
    try {
      await signOutFromCloud();
      setCloudModalOpen(false);
      cloudListenersStartedRef.current = false;
      setLoginError(null);
      notify('Cloud Sync se logout ho gaya (local data safe hai).', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Logout nahi ho paya.', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleManualSyncNow = async () => {
    if (!cloudUserEmail) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      notify('Abhi internet band hai — offline data safe hai.', 'info');
      return;
    }
    setCloudBusy(true);
    try {
      await connectCloudForUser();
      notify('Cloud Sync refresh ho gaya!', 'success');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleManualPushToCloud = async () => {
    if (!cloudUserEmail) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      notify('Upload ke liye internet zaroori hai.', 'error');
      return;
    }
    const ok = window.confirm(
      'Kya aap is PC ka poora data Cloud par upload karna chahte hain? Cloud par maujood purana data is PC ke data se update/replace ho jayega.'
    );
    if (!ok) return;
    setCloudBusy(true);
    try {
      await pushFullSnapshotToCloud(latestSnapshotRef.current, { replaceMissing: true });
      notify('Is PC ka poora data Cloud par upload ho gaya!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cloud upload fail ho gaya.', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleManualPullFromCloud = async () => {
    if (!cloudUserEmail) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      notify('Download ke liye internet zaroori hai.', 'error');
      return;
    }
    setCloudBusy(true);
    try {
      const { hasData, data } = await fetchCloudSnapshot();
      if (!hasData) {
        notify('Cloud par abhi koi data nahi hai.', 'info');
        return;
      }
      const next = await replaceLocalWithCloudSnapshot({
        parties: data.parties,
        traders: data.traders,
        entries: data.entries,
        cashAdvances: data.cashAdvances,
        payments: data.payments,
        smsLogs: [...data.smsLogs].sort((a, b) =>
          (b.timestamp || '').localeCompare(a.timestamp || '')
        ),
        kilofatLedgers: data.kilofatLedgers ?? [],
        settings: data.settings ?? latestSnapshotRef.current.settings,
      });
      const normalizedNext = {
        parties: next.parties,
        traders: next.traders,
        entries: next.entries,
        cashAdvances: next.cashAdvances,
        payments: next.payments,
        settings: next.settings,
        smsLogs: next.smsLogs ?? [],
        kilofatLedgers: next.kilofatLedgers ?? [],
      };
      latestSnapshotRef.current = normalizedNext;
      setParties(normalizedNext.parties);
      setTraders(normalizedNext.traders);
      setEntries(normalizedNext.entries);
      setCashAdvances(normalizedNext.cashAdvances);
      setPayments(normalizedNext.payments);
      setSmsLogs(normalizedNext.smsLogs);
      setKilofatLedgers(normalizedNext.kilofatLedgers);
      setSettings(normalizedNext.settings);
      notify('Cloud se poora data PC par aa gaya!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cloud download fail ho gaya.', 'error');
    } finally {
      setCloudBusy(false);
    }
  };

  const dispatchSmsInBackground = useCallback(
    async (params: {
      trigger: SmsTriggerType;
      partyCode: string;
      partyName: string;
      mobile: string;
      message: string;
      overrideConfig?: SmsGatewayConfig;
      existingLogId?: string;
      silentMissingPhone?: boolean;
      entrySavedContext?: boolean;
    }) => {
      const {
        trigger,
        partyCode,
        partyName,
        mobile,
        message,
        overrideConfig,
        existingLogId,
        silentMissingPhone = false,
        entrySavedContext = false,
      } = params;
      const config = overrideConfig ?? getEffectiveSmsGateway(latestSnapshotRef.current.settings);
      const phoneInfo = normalizeIndianPhone(mobile);
      if (!phoneInfo.valid) {
        if (!silentMissingPhone) {
          notify(`No valid 10-digit mobile number for ${partyName || partyCode}.`, 'error');
        }
        return;
      }
      const result = await sendSmsViaPhoneGateway({ config, phone: phoneInfo.e164, message });
      const logRecord: SmsLogRecord = {
        id: existingLogId ?? `sms-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        trigger,
        partyCode,
        partyName,
        mobile: result.normalizedPhone || phoneInfo.e164,
        message,
        status: result.ok ? 'Sent' : 'Failed',
        errorDetail: result.errorDetail,
      };
      recordSmsLog(logRecord, existingLogId);
      if (result.ok) {
        notify(`SMS Sent to Phone (${logRecord.mobile})`, 'success');
      } else {
        notify(
          entrySavedContext
            ? 'Phone Offline - Entry Saved'
            : `Phone Offline - SMS Failed (${result.errorDetail || 'Check Wi-Fi Gateway'})`,
          'info'
        );
      }
    },
    [notify, recordSmsLog]
  );

  const handleSaveEntry = (entry: MilkEntry, isUpdate: boolean) => {
    const nextEntries = isUpdate
      ? entries.map((item) => (item.id === entry.id ? entry : item))
      : [...entries, entry];
    latestSnapshotRef.current = { ...latestSnapshotRef.current, entries: nextEntries };
    setEntries(nextEntries);
    saveEntryToDb(entry, currentSnapshot({ entries: nextEntries }));
    notify(
      isUpdate
        ? `Updated slip for ${entry.partyName} (${entry.litre.toFixed(1)} L).`
        : `Saved ${entry.partyName} — ${entry.litre.toFixed(1)} L · ₹${entry.amount.toFixed(2)}`,
      'success'
    );
    if (!isUpdate) {
      const smsConfig = getEffectiveSmsGateway(settings);
      const shouldSend =
        smsConfig.enabled &&
        (entry.kind === 'purchase' ? smsConfig.autoSendPurchase : smsConfig.autoSendSale);
      if (shouldSend) {
        const unified = findUnifiedPartyByCode(entry.code, parties, traders);
        const phoneInfo = normalizeIndianPhone(unified?.phone || '');
        if (phoneInfo.valid) {
          const balance = computePartyDynamicBalance({
            partyCode: entry.code,
            parties,
            traders,
            entries: nextEntries,
            payments,
            cashAdvances,
            billKind: entry.kind,
          });
          const milkTypeLabel =
            entry.milkType === 'B' ? 'Buffalo' : entry.milkType === 'C' ? 'Cow' : 'SP';
          const template =
            entry.kind === 'purchase' ? smsConfig.templates.purchase : smsConfig.templates.sale;
          const message = renderSmsTemplate(template, {
            dairyName: settings.dairyName,
            partyName: entry.partyName,
            partyCode: entry.code,
            date: formatDisplayDate(entry.date),
            shift: entry.shift,
            milkType: milkTypeLabel,
            litres: entry.litre.toFixed(1),
            fat: entry.fat.toFixed(1),
            rate: entry.rate.toFixed(2),
            amount: entry.amount.toFixed(2),
            paidAmount: balance.totalPaidAmount.toFixed(2),
            remainingBill: balance.remainingBill.toFixed(2),
          });
          void dispatchSmsInBackground({
            trigger: entry.kind,
            partyCode: entry.code,
            partyName: entry.partyName,
            mobile: phoneInfo.e164,
            message,
            silentMissingPhone: true,
            entrySavedContext: true,
          });
        }
      }
    }
  };

  const handleDeleteEntry = (id: string) => {
    const target = entries.find((e) => e.id === id);
    const nextEntries = entries.filter((e) => e.id !== id);
    latestSnapshotRef.current = { ...latestSnapshotRef.current, entries: nextEntries };
    setEntries(nextEntries);
    deleteEntryFromDb(id, currentSnapshot({ entries: nextEntries }));
    notify(target ? `Deleted entry for ${target.partyName}.` : 'Entry deleted.', 'info');
  };

  const handleSaveParty = (party: Party, isUpdate: boolean) => {
    const nextParties = isUpdate
      ? parties.map((p) => (p.id === party.id ? party : p))
      : [...parties, party];
    latestSnapshotRef.current = { ...latestSnapshotRef.current, parties: nextParties };
    setParties(nextParties);
    savePartyToDb(party, currentSnapshot({ parties: nextParties }));
    notify(
      isUpdate ? `Updated customer [${party.code}] ${party.name}.` : `Saved customer [${party.code}] ${party.name}.`,
      'success'
    );
  };

  const handleDeleteParty = (id: string) => {
    const target = parties.find((p) => p.id === id);
    const nextParties = parties.filter((p) => p.id !== id);
    latestSnapshotRef.current = { ...latestSnapshotRef.current, parties: nextParties };
    setParties(nextParties);
    deletePartyFromDb(id, currentSnapshot({ parties: nextParties }));
    notify(target ? `Deleted customer ${target.name}.` : 'Customer deleted.', 'info');
  };

  const handleSaveTrader = (trader: Trader, isUpdate: boolean) => {
    const nextTraders = isUpdate
      ? traders.map((t) => (t.id === trader.id ? trader : t))
      : [...traders, trader];
    latestSnapshotRef.current = { ...latestSnapshotRef.current, traders: nextTraders };
    setTraders(nextTraders);
    saveTraderToDb(trader, currentSnapshot({ traders: nextTraders }));
    notify(
      isUpdate ? `Updated trader [${trader.code}] ${trader.name}.` : `Saved trader [${trader.code}] ${trader.name}.`,
      'success'
    );
  };

  const handleDeleteTrader = (id: string) => {
    const target = traders.find((t) => t.id === id);
    const nextTraders = traders.filter((t) => t.id !== id);
    latestSnapshotRef.current = { ...latestSnapshotRef.current, traders: nextTraders };
    setTraders(nextTraders);
    deleteTraderFromDb(id, currentSnapshot({ traders: nextTraders }));
    notify(target ? `Deleted trader ${target.name}.` : 'Trader deleted.', 'info');
  };

  const handleSaveAdvance = (advance: CashAdvance, isUpdate: boolean) => {
    const nextAdvances = isUpdate
      ? cashAdvances.map((a) => (a.id === advance.id ? advance : a))
      : [...cashAdvances, advance];
    latestSnapshotRef.current = { ...latestSnapshotRef.current, cashAdvances: nextAdvances };
    setCashAdvances(nextAdvances);
    saveCashAdvanceToDb(advance, currentSnapshot({ cashAdvances: nextAdvances }));
    notify(
      isUpdate
        ? `Updated advance for ${advance.partyName}.`
        : `Saved ${advance.category} (₹${advance.amount.toFixed(2)}) for ${advance.partyName}.`,
      'success'
    );
  };

  const handleDeleteAdvance = (id: string) => {
    const nextAdvances = cashAdvances.filter((a) => a.id !== id);
    latestSnapshotRef.current = { ...latestSnapshotRef.current, cashAdvances: nextAdvances };
    setCashAdvances(nextAdvances);
    deleteCashAdvanceFromDb(id, currentSnapshot({ cashAdvances: nextAdvances }));
    notify('Cash advance entry deleted.', 'info');
  };
  const handleSavePayment = (payment: PaymentRecord) => {
    const nextPayments = [...payments, payment];
    latestSnapshotRef.current = { ...latestSnapshotRef.current, payments: nextPayments };
    setPayments(nextPayments);
    savePaymentToDb(payment, currentSnapshot({ payments: nextPayments }));
    notify(
      `Saved ₹${payment.amount.toFixed(2)} (${payment.mode}) for [${payment.partyCode}] ${payment.partyName} — bill balance updated.`,
      'success'
    );
    const smsConfig = getEffectiveSmsGateway(settings);
    if (smsConfig.enabled && smsConfig.autoSendPayment) {
      const unified = findUnifiedPartyByCode(payment.partyCode, parties, traders);
      const phoneInfo = normalizeIndianPhone(unified?.phone || '');
      if (phoneInfo.valid) {
        const balance = computePartyDynamicBalance({
          partyCode: payment.partyCode,
          parties,
          traders,
          entries,
          payments: nextPayments,
          cashAdvances,
          billKind: 'all',
        });
        const message = renderSmsTemplate(smsConfig.templates.payment, {
          dairyName: settings.dairyName,
          partyName: payment.partyName,
          partyCode: payment.partyCode,
          date: formatDisplayDate(payment.date),
          shift: '',
          milkType: '',
          litres: '',
          fat: '',
          rate: '',
          amount: balance.totalMilkAmount.toFixed(2),
          paidAmount: payment.amount.toFixed(2),
          remainingBill: balance.remainingBill.toFixed(2),
        });
        void dispatchSmsInBackground({
          trigger: 'payment',
          partyCode: payment.partyCode,
          partyName: payment.partyName,
          mobile: phoneInfo.e164,
          message,
          silentMissingPhone: true,
          entrySavedContext: true,
        });
      }
    }
  };

  const handleDeletePayment = (id: string) => {
    const target = payments.find((p) => p.id === id);
    const nextPayments = payments.filter((p) => p.id !== id);
    latestSnapshotRef.current = { ...latestSnapshotRef.current, payments: nextPayments };
    setPayments(nextPayments);
    deletePaymentFromDb(id, currentSnapshot({ payments: nextPayments }));
    notify(
      target
        ? `Deleted ₹${target.amount.toFixed(2)} payment for ${target.partyName} — balance recalculated.`
        : 'Payment record deleted.',
      'info'
    );
  };

  const handleSaveKilofatLedger = (ledger: KilofatLedgerPeriod) => {
    const prevLedgers = latestSnapshotRef.current.kilofatLedgers;
    const exists = prevLedgers.some((item) => item.id === ledger.id);
    const nextLedgers = exists
      ? prevLedgers.map((item) => (item.id === ledger.id ? ledger : item))
      : [...prevLedgers, ledger];
    latestSnapshotRef.current = { ...latestSnapshotRef.current, kilofatLedgers: nextLedgers };
    setKilofatLedgers(nextLedgers);
    void saveKilofatLedgerToDb(ledger, currentSnapshot({ kilofatLedgers: nextLedgers }));
    notify(exists ? 'Kilofat ledger updated.' : 'Kilofat ledger saved.', 'success');
  };

  const handleDeleteKilofatLedger = (ledgerId: string) => {
    const nextLedgers = latestSnapshotRef.current.kilofatLedgers.filter((item) => item.id !== ledgerId);
    latestSnapshotRef.current = { ...latestSnapshotRef.current, kilofatLedgers: nextLedgers };
    setKilofatLedgers(nextLedgers);
    void deleteKilofatLedgerFromDb(ledgerId, currentSnapshot({ kilofatLedgers: nextLedgers }));
    notify('Kilofat ledger deleted.', 'info');
  };

  const handleUpdateSettings = (nextSettings: DairySettings) => {
    latestSnapshotRef.current = { ...latestSnapshotRef.current, settings: nextSettings };
    setSettings(nextSettings);
    saveSettingsToDb(nextSettings, currentSnapshot({ settings: nextSettings }));
  };

  const handleSendBillSms = useCallback(
    async (payload: BillSmsPayload) => {
      const smsConfig = getEffectiveSmsGateway(latestSnapshotRef.current.settings);
      const message = renderSmsTemplate(smsConfig.templates.bill, {
        dairyName: latestSnapshotRef.current.settings.dairyName,
        partyName: payload.partyName,
        partyCode: payload.partyCode,
        date: payload.dateRangeText,
        shift: '',
        milkType: '',
        litres: payload.totalLitre.toFixed(1),
        fat: '',
        rate: '',
        amount: payload.totalMilkAmount.toFixed(2),
        paidAmount: payload.totalPaidAmount.toFixed(2),
        remainingBill: payload.remainingBill.toFixed(2),
      });
      await dispatchSmsInBackground({
        trigger: 'bill',
        partyCode: payload.partyCode,
        partyName: payload.partyName,
        mobile: payload.mobile,
        message,
        silentMissingPhone: false,
        entrySavedContext: false,
      });
    },
    [dispatchSmsInBackground]
  );

  const handleSendTestSms = useCallback(
    async (phone: string, overrideConfig: SmsGatewayConfig) => {
      const dairyName = latestSnapshotRef.current.settings.dairyName;
      const message = `${dairyName}: Test SMS via Android Phone Wi-Fi Gateway (${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}). Connection working!`;
      await dispatchSmsInBackground({
        trigger: 'test',
        partyCode: 'TEST',
        partyName: 'Test SMS',
        mobile: phone,
        message,
        overrideConfig,
        silentMissingPhone: false,
        entrySavedContext: false,
      });
    },
    [dispatchSmsInBackground]
  );

  const handleRetrySmsLog = useCallback(
    async (log: SmsLogRecord) => {
      await dispatchSmsInBackground({
        trigger: log.trigger,
        partyCode: log.partyCode,
        partyName: log.partyName,
        mobile: log.mobile,
        message: log.message,
        existingLogId: log.id,
        silentMissingPhone: false,
        entrySavedContext: false,
      });
    },
    [dispatchSmsInBackground]
  );

  const handleClearSmsLogs = useCallback(() => {
    latestSnapshotRef.current = { ...latestSnapshotRef.current, smsLogs: [] };
    setSmsLogs([]);
    clearSmsLogsFromDb(currentSnapshot({ smsLogs: [] }));
    notify('SMS History Log cleared.', 'info');
  }, [notify]);

  const handleBulkUpdateCommonRate = (commonRate: CommonRateConfig) => {
    const nextSettings: DairySettings = {
      ...settings,
      spDefaultRate: commonRate.spFixedRate || settings.spDefaultRate,
      commonRate: { ...commonRate, updatedAt: new Date().toISOString() },
    };
    let updatedCount = 0;
    let preservedCustomCount = 0;

    const nextParties = parties.map((party) => {
      if (hasAnyCustomRate(party)) {
        preservedCustomCount += 1;
        return party;
      }
      updatedCount += 1;
      const syncedFixed =
        party.defaultMilkType === 'SP'
          ? commonRate.spFixedRate
          : party.defaultMilkType === 'C'
            ? commonRate.cowFixedRate
            : commonRate.buffaloFixedRate;
      return { ...party, rateMode: 'common' as const, customRateType: undefined, customRateValue: undefined, fixedRate: syncedFixed };
    });

    const nextTraders = traders.map((trader) => {
      if (hasAnyCustomRate(trader)) {
        preservedCustomCount += 1;
        return trader;
      }
      updatedCount += 1;
      return { ...trader, rateMode: 'common' as const, customRateType: undefined, customRateValue: undefined };
    });

    const nextSnapshot = currentSnapshot({ settings: nextSettings, parties: nextParties, traders: nextTraders });
    latestSnapshotRef.current = nextSnapshot;
    setSettings(nextSettings);
    setParties(nextParties);
    setTraders(nextTraders);
    saveFullSnapshotToDb(nextSnapshot);
    notify(
      `Bulk updated Common Rate for ${updatedCount} accounts (${preservedCustomCount} Custom Rate accounts preserved).`,
      'success'
    );
  };

  const handleToggleManualRate = () => {
    const nextSettings: DairySettings = { ...settings, manualRate: !settings.manualRate };
    handleUpdateSettings(nextSettings);
    notify(
      nextSettings.manualRate
        ? 'COMMON / MANUAL RATE active — uses Custom or Common Fat/Fixed Rate.'
        : 'AUTO RATE CHART active — Common Rate parties use Fat × S.N.F. matrix.',
      'info'
    );
  };

  const handleRestoreBackup = async (payload: DairyBackupPayload) => {
    const snapshot = await restoreFullBackupToDb(payload);
    const normalizedSnapshot = {
      parties: snapshot.parties,
      traders: snapshot.traders,
      entries: snapshot.entries,
      cashAdvances: snapshot.cashAdvances,
      payments: snapshot.payments,
      settings: snapshot.settings,
      smsLogs: snapshot.smsLogs ?? [],
      kilofatLedgers: snapshot.kilofatLedgers ?? [],
    };
    latestSnapshotRef.current = normalizedSnapshot;
    setParties(normalizedSnapshot.parties);
    setTraders(normalizedSnapshot.traders);
    setEntries(normalizedSnapshot.entries);
    setCashAdvances(normalizedSnapshot.cashAdvances);
    setPayments(normalizedSnapshot.payments);
    setSettings(normalizedSnapshot.settings);
    setSmsLogs(normalizedSnapshot.smsLogs);
    setKilofatLedgers(normalizedSnapshot.kilofatLedgers);
  };

  const handleResetDemoData = async () => {
    const snapshot = await resetToDemoData();
    const normalizedSnapshot = {
      parties: snapshot.parties,
      traders: snapshot.traders,
      entries: snapshot.entries,
      cashAdvances: snapshot.cashAdvances,
      payments: snapshot.payments,
      settings: snapshot.settings,
      smsLogs: snapshot.smsLogs ?? [],
      kilofatLedgers: snapshot.kilofatLedgers ?? [],
    };
    latestSnapshotRef.current = normalizedSnapshot;
    setParties(normalizedSnapshot.parties);
    setTraders(normalizedSnapshot.traders);
    setEntries(normalizedSnapshot.entries);
    setCashAdvances(normalizedSnapshot.cashAdvances);
    setPayments(normalizedSnapshot.payments);
    setSettings(normalizedSnapshot.settings);
    setSmsLogs(normalizedSnapshot.smsLogs);
    setKilofatLedgers(normalizedSnapshot.kilofatLedgers);
    setActiveDate(DEFAULT_DATE);
    setActiveShift('Morning');
    notify('Sample Nov/Dec 2026 dairy dataset restored.', 'success');
  };

  const handleExportBackup = () => {
    try {
      const snap = latestSnapshotRef.current;
      const payload = {
        version: 2,
        exportedAt: new Date().toISOString(),
        parties: snap.parties,
        traders: snap.traders,
        entries: snap.entries,
        cashAdvances: snap.cashAdvances,
        payments: snap.payments,
        settings: snap.settings,
        smsLogs: snap.smsLogs,
        kilofatLedgers: snap.kilofatLedgers,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `brahmani-milk-dairy-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('JSON Backup file download ho gayi.', 'success');
    } catch {
      notify('Backup download nahi ho paya.', 'error');
    }
  };

  const handleFormatSoftware = async () => {
    const emptySnapshot = {
      parties: [] as Party[],
      traders: [] as Trader[],
      entries: [] as MilkEntry[],
      cashAdvances: [] as CashAdvance[],
      payments: [] as PaymentRecord[],
      settings: latestSnapshotRef.current.settings,
      smsLogs: [] as SmsLogRecord[],
      kilofatLedgers: [] as KilofatLedgerPeriod[],
    };
    latestSnapshotRef.current = emptySnapshot;
    setParties([]);
    setTraders([]);
    setEntries([]);
    setCashAdvances([]);
    setPayments([]);
    setSmsLogs([]);
    setKilofatLedgers([]);
    saveFullSnapshotToDb(emptySnapshot);

    if (cloudUserEmailRef.current && typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        await pushFullSnapshotToCloud(emptySnapshot, { replaceMissing: true });
      } catch {
        notify('Local data format ho gaya, lekin cloud update fail hua.', 'error');
        return;
      }
    }
    setActiveDate(DEFAULT_DATE);
    setActiveShift('Morning');
    setActiveScreen('home');
    notify(
      'Software format ho gaya — saare records delete ho gaye (Dairy Details aur PIN safe hain).',
      'success'
    );
  };
  const handleUnlockApp = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings.appLock?.pinHash) {
      setAppLocked(false);
      return;
    }
    if (!unlockPin.trim()) {
      setUnlockError('Apna PIN dalein.');
      return;
    }
    setUnlockBusy(true);
    setUnlockError(null);
    try {
      const ok = await verifyDairyPin(unlockPin, settings.appLock.pinHash);
      if (!ok) {
        setUnlockError('Galat PIN! Dobara koshish karein.');
        setUnlockPin('');
        return;
      }
      setUnlockPin('');
      setUnlockError(null);
      setAppLocked(false);
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleConfirmExit = () => {
    setExitModalOpen(false);
    const desktop = getDairyDesktop();
    if (desktop?.closeApp) desktop.closeApp();
    else notify('Saara dairy data safely offline save hai.', 'success');
  };

  const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
  const effectiveSyncState = !cloudUserEmail
    ? 'signed-out'
    : syncInfo.status === 'offline' || (isOfflineNow && syncInfo.status !== 'synced')
      ? 'offline'
      : cloudBusy || syncInfo.status === 'connecting' || syncInfo.status === 'syncing'
        ? 'syncing'
        : syncInfo.status === 'error'
          ? 'error'
          : 'synced';
  const isPinConfigured = Boolean(settings.appLock?.enabled && settings.appLock?.pinHash);

  if (!loaded || !authChecked) {
    return (
      <div className="erp-shell-bg min-h-screen w-full flex items-center justify-center text-[#0b4a3d] font-semibold text-[15px]">
        Loading {settings.dairyName || 'Brahmani Milk Dairy'}...
      </div>
    );
  }

  if (!cloudUserEmail) {
    return (
      <LoginScreen
        dairyName={settings.dairyName}
        onLoginSuccess={() => notify('Login safal raha! Brahmani Milk Dairy me swagat hai.', 'success')}
      />
    );
  }

  if (appLocked && isPinConfigured) {
    return (
      <AppLockScreen
        dairyName={settings.dairyName}
        unlockPin={unlockPin}
        unlockError={unlockError}
        unlockBusy={unlockBusy}
        onChangePin={setUnlockPin}
        onSubmit={handleUnlockApp}
        onExit={handleConfirmExit}
      />
    );
  }

  const exitConfirmModal = exitModalOpen && (
    <ExitConfirmModal
      dairyName={settings.dairyName}
      onCancel={() => setExitModalOpen(false)}
      onConfirm={handleConfirmExit}
    />
  );

  const toastNode = toast && (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed bottom-12 right-5 z-50 px-4 py-2 rounded-[6px] shadow-lg border text-[13px] font-semibold ${
        toast.tone === 'error'
          ? 'bg-[#fff0f0] text-[#991b1b] border-[#fca5a5]'
          : toast.tone === 'success'
            ? 'bg-[#ecfdf5] text-[#065f46] border-[#6ee7b7]'
            : 'bg-[#eff6ff] text-[#1e40af] border-[#93c5fd]'
      }`}
    >
      {toast.message}
    </div>
  );

  if (activeScreen === 'milk-sale' || activeScreen === 'milk-purchase') {
    const kind = activeScreen === 'milk-sale' ? 'sale' : 'purchase';
    return (
      <div className="dairy-canvas relative min-h-screen lg:h-screen w-full flex flex-col lg:overflow-hidden">
        <TopHeader
          dairyName={settings.dairyName}
          kind={kind}
          activeScreen={activeScreen}
          onNavigate={setActiveScreen}
          onExitToMain={() => setActiveScreen('home')}
          onExitApp={() => setExitModalOpen(true)}
        />
        <main className="relative flex-1 min-h-0 flex flex-col lg:overflow-hidden">
          <TransactionWorkspace
            kind={kind}
            activeDate={activeDate}
            onChangeDate={setActiveDate}
            activeShift={activeShift}
            onChangeShift={setActiveShift}
            entries={entries}
            parties={parties}
            traders={traders}
            settings={settings}
            onSaveEntry={handleSaveEntry}
            onDeleteEntry={handleDeleteEntry}
            onPrintSlip={(entry) => setPrintSlipEntry(entry)}
            onOpenExitMenu={() => setActiveScreen('home')}
            onNotify={notify}
          />
        </main>
        <FooterBar
          dairyName={settings.dairyName}
          manualRate={settings.manualRate}
          onToggleManualRate={handleToggleManualRate}
        />
        {exitConfirmModal}
        {toastNode}
        <SlipPrintModal dairyName={settings.dairyName} entry={printSlipEntry} onClose={() => setPrintSlipEntry(null)} />
      </div>
    );
  }

  if (activeScreen === 'customer-bill') {
    return (
      <>
        <CustomerBillReportView
          dairyName={settings.dairyName}
          entries={entries}
          parties={parties}
          traders={traders}
          cashAdvances={cashAdvances}
          payments={payments}
          onSendBillSms={handleSendBillSms}
          onExit={() => setActiveScreen('home')}
        />
        {exitConfirmModal}
        {toastNode}
      </>
    );
  }

  return (
    <div className="erp-shell-bg relative min-h-screen lg:h-screen w-full flex flex-col lg:overflow-hidden">
      <MainShellHeader
        dairyName={settings.dairyName}
        activeScreen={activeScreen}
        onNavigate={setActiveScreen}
        onExit={() => setExitModalOpen(true)}
        onExitApp={() => setExitModalOpen(true)}
      />

      <div className="relative z-10 flex-1 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
        <MainSidebar
          activeScreen={activeScreen}
          onSelectScreen={setActiveScreen}
          onExitClick={() => setExitModalOpen(true)}
        />

        <main className="flex-1 min-w-0 min-h-0 flex flex-col p-2 sm:p-2.5 lg:overflow-hidden">
          {activeScreen === 'home' && (
            <HomeDashboardView
              activeDate={activeDate}
              entries={entries}
              parties={parties}
              traders={traders}
              cashAdvances={cashAdvances}
              payments={payments}
              settings={settings}
              onNavigate={setActiveScreen}
            />
          )}
          {activeScreen === 'customer-entry' && (
            <CustomerEntryView
              parties={parties}
              onSaveParty={handleSaveParty}
              onDeleteParty={handleDeleteParty}
              onOpenRateSetup={() => setActiveScreen('rate-setup')}
              onNotify={notify}
            />
          )}
          {activeScreen === 'trader-entry' && (
            <TraderEntryView
              traders={traders}
              onSaveTrader={handleSaveTrader}
              onDeleteTrader={handleDeleteTrader}
              onOpenRateSetup={() => setActiveScreen('rate-setup')}
              onNotify={notify}
            />
          )}
          {activeScreen === 'rate-setup' && (
            <RateChartView
              settings={settings}
              parties={parties}
              traders={traders}
              onUpdateSettings={handleUpdateSettings}
              onBulkUpdateCommonRate={handleBulkUpdateCommonRate}
              onSaveParty={handleSaveParty}
              onSaveTrader={handleSaveTrader}
              onNotify={notify}
            />
          )}
          {activeScreen === 'payment-entry' && (
            <PaymentEntryView
              dairyName={settings.dairyName}
              parties={parties}
              traders={traders}
              entries={entries}
              payments={payments}
              cashAdvances={cashAdvances}
              onSavePayment={handleSavePayment}
              onDeletePayment={handleDeletePayment}
              onNotify={notify}
            />
          )}
          {activeScreen === 'cash-advance' && (
            <CashAdvanceView
              parties={parties}
              cashAdvances={cashAdvances}
              onSaveAdvance={handleSaveAdvance}
              onDeleteAdvance={handleDeleteAdvance}
              onNotify={notify}
            />
          )}
          {activeScreen === 'payment-slip' && (
            <PaymentSlipView
              dairyName={settings.dairyName}
              entries={entries}
              parties={parties}
              traders={traders}
              cashAdvances={cashAdvances}
              payments={payments}
              onSendBillSms={handleSendBillSms}
              onExit={() => setActiveScreen('home')}
              onNotify={notify}
            />
          )}
          {REPORT_SCREENS.includes(activeScreen) && (
            <div className="flex-1 min-h-0 flex flex-col gap-1.5 lg:overflow-hidden">
              {activeScreen !== 'report' && (
                <div className="no-print bg-[#e6f5f0] border border-[#9fd3c3] rounded-[6px] px-3 py-1 text-[12px] font-bold text-[#094538] shrink-0">
                  Selected Report: {REPORT_LABELS[activeScreen] ?? 'Reports'}
                </div>
              )}
              <ReportsBillingView
                dairyName={settings.dairyName}
                entries={entries}
                parties={parties}
                traders={traders}
                cashAdvances={cashAdvances}
                payments={payments}
                settings={settings}
                smsLogs={smsLogs}
                onSavePayment={handleSavePayment}
                onDeletePayment={handleDeletePayment}
                onRestoreBackup={handleRestoreBackup}
                onResetDemoData={handleResetDemoData}
                onOpenCustomerBill={() => setActiveScreen('customer-bill')}
                onOpenPaymentSlips={() => setActiveScreen('payment-slip')}
                onNotify={notify}
              />
            </div>
          )}
          {activeScreen === 'kilofat-ledger' && (
            <KilofatLedgerScreen
              dairyName={settings.dairyName}
              entries={entries}
              ledgers={kilofatLedgers}
              onSaveLedger={handleSaveKilofatLedger}
              onDeleteLedger={handleDeleteKilofatLedger}
              onBack={() => setActiveScreen('report')}
            />
          )}
          {activeScreen === 'sp-ledger' && <SpLedgerPanel entries={entries} />}
          {(activeScreen === 'settings' || activeScreen === 'sms-setting') && (
            <SettingsScreen
              mode={activeScreen === 'sms-setting' ? 'sms' : 'settings'}
              settings={settings}
              smsLogs={smsLogs}
              onUpdateSettings={handleUpdateSettings}
              onSendTestSms={handleSendTestSms}
              onRetrySmsLog={handleRetrySmsLog}
              onClearSmsLogs={handleClearSmsLogs}
              onFormatSoftware={handleFormatSoftware}
              onExportBackup={handleExportBackup}
              onLockNow={() => { setUnlockPin(''); setUnlockError(null); setAppLocked(true); }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <footer className="no-print h-[34px] bg-gradient-to-r from-[#0b4f41] via-[#0f5c4c] to-[#157560] border-t border-[#08382e] px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0 select-none">
        <span className="font-tagline text-white font-semibold text-[15px] sm:text-[16px] tracking-wide truncate">
          Pure Milk... Healthy Life...
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setCloudModalOpen(true)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
              effectiveSyncState === 'synced'
                ? 'bg-[#d1fae5] text-[#065f46] border-[#6ee7b7]'
                : effectiveSyncState === 'syncing'
                  ? 'bg-[#dbeafe] text-[#1e40af] border-[#93c5fd]'
                  : effectiveSyncState === 'offline'
                    ? 'bg-[#fef3c7] text-[#92400e] border-[#fcd34d]'
                    : effectiveSyncState === 'error'
                      ? 'bg-[#fee2e2] text-[#991b1b] border-[#fca5a5]'
                      : 'bg-white/90 text-[#0b4f41] border-white/60 hover:bg-white'
            }`}
          >
            {effectiveSyncState === 'synced' && <><Cloud className="w-3.5 h-3.5" /><span>Cloud Synced{syncInfo.pendingCount > 0 ? ` (${syncInfo.pendingCount})` : ''}</span></>}
            {effectiveSyncState === 'syncing' && <><RefreshCw className="w-3.5 h-3.5 animate-spin" /><span>Syncing...</span></>}
            {effectiveSyncState === 'offline' && <><CloudOff className="w-3.5 h-3.5" /><span>Offline{syncInfo.pendingCount > 0 ? ` (${syncInfo.pendingCount})` : ''}</span></>}
            {effectiveSyncState === 'error' && <><CloudOff className="w-3.5 h-3.5" /><span>Sync Error</span></>}
            {effectiveSyncState === 'signed-out' && <><Cloud className="w-3.5 h-3.5" /><span>Cloud Sync: Login</span></>}
          </button>
          <span className="text-[12px] font-medium text-[#c7ece2] whitespace-nowrap hidden sm:inline">{settings.dairyName}</span>
        </div>
      </footer>

      {cloudModalOpen && (
        <CloudSyncModal
          cloudUserEmail={cloudUserEmail}
          effectiveSyncState={effectiveSyncState}
          syncInfo={syncInfo}
          loginEmail={loginEmail}
          loginPassword={loginPassword}
          loginError={loginError}
          cloudBusy={cloudBusy}
          onChangeEmail={setLoginEmail}
          onChangePassword={setLoginPassword}
          onLogin={handleCloudLogin}
          onSyncNow={handleManualSyncNow}
          onPush={handleManualPushToCloud}
          onPull={handleManualPullFromCloud}
          onLogout={handleCloudLogout}
          onClose={() => setCloudModalOpen(false)}
        />
      )}

      {exitConfirmModal}
      {toastNode}
    </div>
  );
}
