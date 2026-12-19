import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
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
import { SettingsScreen } from './components/SettingsScreen';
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
  if (code === 'auth/invalid-email') {
    return 'Email ID ka format sahi nahi hai.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Internet connection check karein (network error).';
  }
  if (code === 'auth/too-many-requests') {
    return 'Bahut baar galat koshish hui hai. Thodi der baad dobara try karein.';
  }
  return err instanceof Error ? err.message : 'Cloud login fail ho gaya.';
}

export default function App() {
  const [loaded, setLoaded] = useState(false);

  // Starts on Trader Entry inside the ERP Desktop Shell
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
  const [kilofatLedgers, setKilofatLedgers] = useState<KilofatLedgerPeriod[]>(
    []
  );

  const [printSlipEntry, setPrintSlipEntry] = useState<MilkEntry | null>(null);
  const [isCompact, setIsCompact] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // ==================== FIREBASE CLOUD SYNC STATE ====================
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

  // Keep latest snapshot in a ref so async background SMS log & cloud writes never overwrite concurrent saves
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
  }, [
    parties,
    traders,
    entries,
    cashAdvances,
    payments,
    settings,
    smsLogs,
    kilofatLedgers,
  ]);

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

  // Load IndexedDB / localStorage snapshot on startup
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
  // Apply real-time Firestore updates into React state & local IndexedDB (no re-upload loop)
  const handleRemoteStoreUpdate = useCallback(
    (store: SyncStoreName, items: unknown[]) => {
      if (store === 'settings') {
        if (items.length === 0) return;
        const nextSettings = normalizeSettings(items[0] as DairySettings);
        latestSnapshotRef.current = {
          ...latestSnapshotRef.current,
          settings: nextSettings,
        };
        setSettings(nextSettings);
        void applyRemoteStoreToDb('settings', [nextSettings]);
        return;
      }

      if (store === 'parties') {
        const next = items as Party[];
        latestSnapshotRef.current = {
          ...latestSnapshotRef.current,
          parties: next,
        };
        setParties(next);
        void applyRemoteStoreToDb('parties', next);
        return;
      }

      if (store === 'traders') {
        const next = items as Trader[];
        latestSnapshotRef.current = {
          ...latestSnapshotRef.current,
          traders: next,
        };
        setTraders(next);
        void applyRemoteStoreToDb('traders', next);
        return;
      }

      if (store === 'entries') {
        const next = items as MilkEntry[];
        latestSnapshotRef.current = {
          ...latestSnapshotRef.current,
          entries: next,
        };
        setEntries(next);
        void applyRemoteStoreToDb('entries', next);
        return;
      }

      if (store === 'cashAdvances') {
        const next = items as CashAdvance[];
        latestSnapshotRef.current = {
          ...latestSnapshotRef.current,
          cashAdvances: next,
        };
        setCashAdvances(next);
        void applyRemoteStoreToDb('cashAdvances', next);
        return;
      }

      if (store === 'payments') {
        const next = items as PaymentRecord[];
        latestSnapshotRef.current = {
          ...latestSnapshotRef.current,
          payments: next,
        };
        setPayments(next);
        void applyRemoteStoreToDb('payments', next);
        return;
      }

      if (store === 'kilofatLedgers') {
        const next = items as KilofatLedgerPeriod[];
        latestSnapshotRef.current = {
          ...latestSnapshotRef.current,
          kilofatLedgers: next,
        };
        setKilofatLedgers(next);
        void applyRemoteStoreToDb('kilofatLedgers', next);
        return;
      }

      if (store === 'smsLogs') {
        const next = [...(items as SmsLogRecord[])].sort((a, b) =>
          (b.timestamp || '').localeCompare(a.timestamp || '')
        );
        latestSnapshotRef.current = {
          ...latestSnapshotRef.current,
          smsLogs: next,
        };
        setSmsLogs(next);
        void applyRemoteStoreToDb('smsLogs', next);
      }
    },
    []
  );

  const connectCloudForUser = useCallback(async () => {
    if (cloudConnectingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    cloudConnectingRef.current = true;
    try {
      await flushPendingOps();
      const { hasData } = await fetchCloudSnapshot();
      // First PC setup: if cloud is empty, upload this PC's data first
      if (!hasData) {
        await pushFullSnapshotToCloud(latestSnapshotRef.current);
      }
      startCloudListeners(handleRemoteStoreUpdate);
      cloudListenersStartedRef.current = true;
    } catch (err) {
      cloudListenersStartedRef.current = false;
      const msg =
        err instanceof Error ? err.message : 'Cloud sync connect nahi ho paya.';
      notify(`Cloud Sync error: ${msg}`, 'error');
    } finally {
      cloudConnectingRef.current = false;
    }
  }, [handleRemoteStoreUpdate, notify]);

  // Start Firebase auth & real-time listener after local DB snapshot has loaded
  useEffect(() => {
    if (!loaded) return;

    const unsubStatus = subscribeSyncStatus((info) => {
      setSyncInfo(info);
    });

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
      notify(
        err instanceof Error ? err.message : 'Logout nahi ho paya.',
        'error'
      );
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
      await pushFullSnapshotToCloud(latestSnapshotRef.current, {
        replaceMissing: true,
      });
      notify('Is PC ka poora data Cloud par upload ho gaya!', 'success');
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Cloud upload fail ho gaya.',
        'error'
      );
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
      notify(
        err instanceof Error ? err.message : 'Cloud download fail ho gaya.',
        'error'
      );
    } finally {
      setCloudBusy(false);
    }
  };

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
    cashAdvances:
      overrides?.cashAdvances ?? latestSnapshotRef.current.cashAdvances,
    payments: overrides?.payments ?? latestSnapshotRef.current.payments,
    settings: overrides?.settings ?? latestSnapshotRef.current.settings,
    smsLogs: overrides?.smsLogs ?? latestSnapshotRef.current.smsLogs,
    kilofatLedgers:
      overrides?.kilofatLedgers ?? latestSnapshotRef.current.kilofatLedgers,
  });

  const recordSmsLog = useCallback((log: SmsLogRecord, replaceId?: string) => {
    const prevLogs = latestSnapshotRef.current.smsLogs;
    const nextLogs = replaceId
      ? prevLogs.map((item) => (item.id === replaceId ? log : item))
      : [log, ...prevLogs].slice(0, 500);

    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      smsLogs: nextLogs,
    };
    setSmsLogs(nextLogs);
    saveSmsLogToDb(log, {
      ...latestSnapshotRef.current,
      smsLogs: nextLogs,
    });
  }, []);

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

      const config =
        overrideConfig ??
        getEffectiveSmsGateway(latestSnapshotRef.current.settings);

      const phoneInfo = normalizeIndianPhone(mobile);
      if (!phoneInfo.valid) {
        if (!silentMissingPhone) {
          notify(
            `No valid 10-digit mobile number for ${partyName || partyCode}.`,
            'error'
          );
        }
        return;
      }

      const result = await sendSmsViaPhoneGateway({
        config,
        phone: phoneInfo.e164,
        message,
      });

      const logRecord: SmsLogRecord = {
        id:
          existingLogId ??
          `sms-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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

    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      entries: nextEntries,
    };
    setEntries(nextEntries);
    saveEntryToDb(entry, currentSnapshot({ entries: nextEntries }));
    notify(
      isUpdate
        ? `Updated slip for ${entry.partyName} (${entry.litre.toFixed(1)} L).`
        : `Saved ${entry.partyName} — ${entry.litre.toFixed(1)} L · ₹${entry.amount.toFixed(2)}`,
      'success'
    );

    // Non-blocking background SMS via Android Phone Wi-Fi Gateway
    if (!isUpdate) {
      const smsConfig = getEffectiveSmsGateway(settings);
      const shouldSend =
        smsConfig.enabled &&
        (entry.kind === 'purchase'
          ? smsConfig.autoSendPurchase
          : smsConfig.autoSendSale);

      if (shouldSend) {
        const unified = findUnifiedPartyByCode(entry.code, parties, traders);
        const mobile = unified?.phone || '';
        const phoneInfo = normalizeIndianPhone(mobile);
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
            entry.milkType === 'B'
              ? 'Buffalo'
              : entry.milkType === 'C'
                ? 'Cow'
                : 'SP';
          const template =
            entry.kind === 'purchase'
              ? smsConfig.templates.purchase
              : smsConfig.templates.sale;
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
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      entries: nextEntries,
    };
    setEntries(nextEntries);
    deleteEntryFromDb(id, currentSnapshot({ entries: nextEntries }));
    notify(
      target ? `Deleted entry for ${target.partyName}.` : 'Entry deleted.',
      'info'
    );
  };

  const handleSaveParty = (party: Party, isUpdate: boolean) => {
    const nextParties = isUpdate
      ? parties.map((p) => (p.id === party.id ? party : p))
      : [...parties, party];

    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      parties: nextParties,
    };
    setParties(nextParties);
    savePartyToDb(party, currentSnapshot({ parties: nextParties }));
    notify(
      isUpdate
        ? `Updated customer [${party.code}] ${party.name}.`
        : `Saved customer [${party.code}] ${party.name}.`,
      'success'
    );
  };

  const handleDeleteParty = (id: string) => {
    const target = parties.find((p) => p.id === id);
    const nextParties = parties.filter((p) => p.id !== id);
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      parties: nextParties,
    };
    setParties(nextParties);
    deletePartyFromDb(id, currentSnapshot({ parties: nextParties }));
    notify(
      target ? `Deleted customer ${target.name}.` : 'Customer deleted.',
      'info'
    );
  };

  const handleSaveTrader = (trader: Trader, isUpdate: boolean) => {
    const nextTraders = isUpdate
      ? traders.map((t) => (t.id === trader.id ? trader : t))
      : [...traders, trader];

    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      traders: nextTraders,
    };
    setTraders(nextTraders);
    saveTraderToDb(trader, currentSnapshot({ traders: nextTraders }));
    notify(
      isUpdate
        ? `Updated trader [${trader.code}] ${trader.name}.`
        : `Saved trader [${trader.code}] ${trader.name}.`,
      'success'
    );
  };

  const handleDeleteTrader = (id: string) => {
    const target = traders.find((t) => t.id === id);
    const nextTraders = traders.filter((t) => t.id !== id);
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      traders: nextTraders,
    };
    setTraders(nextTraders);
    deleteTraderFromDb(id, currentSnapshot({ traders: nextTraders }));
    notify(
      target ? `Deleted trader ${target.name}.` : 'Trader deleted.',
      'info'
    );
  };

  const handleSaveAdvance = (advance: CashAdvance, isUpdate: boolean) => {
    const nextAdvances = isUpdate
      ? cashAdvances.map((a) => (a.id === advance.id ? advance : a))
      : [...cashAdvances, advance];

    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      cashAdvances: nextAdvances,
    };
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
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      cashAdvances: nextAdvances,
    };
    setCashAdvances(nextAdvances);
    deleteCashAdvanceFromDb(id, currentSnapshot({ cashAdvances: nextAdvances }));
    notify('Cash advance entry deleted.', 'info');
  };

  const handleSavePayment = (payment: PaymentRecord) => {
    const nextPayments = [...payments, payment];
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      payments: nextPayments,
    };
    setPayments(nextPayments);
    savePaymentToDb(payment, currentSnapshot({ payments: nextPayments }));
    notify(
      `Saved ₹${payment.amount.toFixed(2)} (${payment.mode}) for [${payment.partyCode}] ${payment.partyName} — bill balance updated.`,
      'success'
    );

    // Non-blocking background SMS on Payment Save
    const smsConfig = getEffectiveSmsGateway(settings);
    if (smsConfig.enabled && smsConfig.autoSendPayment) {
      const unified = findUnifiedPartyByCode(payment.partyCode, parties, traders);
      const mobile = unified?.phone || '';
      const phoneInfo = normalizeIndianPhone(mobile);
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
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      payments: nextPayments,
    };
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

    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      kilofatLedgers: nextLedgers,
    };
    setKilofatLedgers(nextLedgers);
    void saveKilofatLedgerToDb(
      ledger,
      currentSnapshot({ kilofatLedgers: nextLedgers })
    );
    notify(
      exists ? 'Kilofat ledger updated.' : 'Kilofat ledger saved.',
      'success'
    );
  };

  const handleDeleteKilofatLedger = (ledgerId: string) => {
    const nextLedgers = latestSnapshotRef.current.kilofatLedgers.filter(
      (item) => item.id !== ledgerId
    );
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      kilofatLedgers: nextLedgers,
    };
    setKilofatLedgers(nextLedgers);
    void deleteKilofatLedgerFromDb(
      ledgerId,
      currentSnapshot({ kilofatLedgers: nextLedgers })
    );
    notify('Kilofat ledger deleted.', 'info');
  };

  const handleUpdateSettings = (nextSettings: DairySettings) => {
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      settings: nextSettings,
    };
    setSettings(nextSettings);
    saveSettingsToDb(nextSettings, currentSnapshot({ settings: nextSettings }));
  };
  const handleSendBillSms = useCallback(
    async (payload: BillSmsPayload) => {
      const smsConfig = getEffectiveSmsGateway(
        latestSnapshotRef.current.settings
      );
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
    latestSnapshotRef.current = {
      ...latestSnapshotRef.current,
      smsLogs: [],
    };
    setSmsLogs([]);
    clearSmsLogsFromDb(currentSnapshot({ smsLogs: [] }));
    notify('SMS History Log cleared.', 'info');
  }, [notify]);

  const handleBulkUpdateCommonRate = (commonRate: CommonRateConfig) => {
    const nextSettings: DairySettings = {
      ...settings,
      spDefaultRate: commonRate.spFixedRate || settings.spDefaultRate,
      commonRate: {
        ...commonRate,
        updatedAt: new Date().toISOString(),
      },
    };

    let updatedCount = 0;
    let preservedCustomCount = 0;

    const nextParties = parties.map((party) => {
      const isCustom =
        party.rateMode === 'custom' &&
        typeof party.customRateValue === 'number' &&
        party.customRateValue > 0;
      if (isCustom) {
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
      return {
        ...party,
        rateMode: 'common' as const,
        customRateType: undefined,
        customRateValue: undefined,
        fixedRate: syncedFixed,
      };
    });

    const nextTraders = traders.map((trader) => {
      const isCustom =
        trader.rateMode === 'custom' &&
        typeof trader.customRateValue === 'number' &&
        trader.customRateValue > 0;
      if (isCustom) {
        preservedCustomCount += 1;
        return trader;
      }
      updatedCount += 1;
      return {
        ...trader,
        rateMode: 'common' as const,
        customRateType: undefined,
        customRateValue: undefined,
      };
    });

    const nextSnapshot = currentSnapshot({
      settings: nextSettings,
      parties: nextParties,
      traders: nextTraders,
    });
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
    const nextSettings: DairySettings = {
      ...settings,
      manualRate: !settings.manualRate,
    };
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

  const handleMinimizeWindow = () => {
    const desktop = getDairyDesktop();
    if (desktop?.minimize) {
      desktop.minimize();
      return;
    }
    setIsCompact((prev) => !prev);
  };

  const handleToggleFullscreen = () => {
    const desktop = getDairyDesktop();
    if (desktop?.toggleMaximize) {
      desktop.toggleMaximize();
      return;
    }
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        notify('Fullscreen toggled inside preview.', 'info');
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleWindowClose = () => {
    const desktop = getDairyDesktop();
    if (desktop?.closeApp) {
      desktop.closeApp();
      return;
    }
    handleExitFromSidebar();
  };

  const handleExitFromSidebar = () => {
    if (activeScreen !== 'home') {
      setActiveScreen('home');
      notify('Returned to Dairy Home Dashboard.', 'info');
    } else {
      const desktop = getDairyDesktop();
      if (desktop?.closeApp) {
        desktop.closeApp();
      } else {
        notify('All dairy records are safely saved offline.', 'success');
      }
    }
  };
  const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
  const effectiveSyncState = !cloudUserEmail
    ? 'signed-out'
    : syncInfo.status === 'offline' ||
        (isOfflineNow && syncInfo.status !== 'synced')
      ? 'offline'
      : cloudBusy ||
          syncInfo.status === 'connecting' ||
          syncInfo.status === 'syncing'
        ? 'syncing'
        : syncInfo.status === 'error'
          ? 'error'
          : 'synced';

  if (!loaded || !authChecked) {
    return (
      <div className="erp-shell-bg min-h-screen w-full flex items-center justify-center text-[#0b4a3d] font-semibold text-[15px]">
        Loading Brahmani Milk Dairy, Gundau...
      </div>
    );
  }

  if (!cloudUserEmail) {
    return (
      <LoginScreen
        dairyName={settings.dairyName}
        onLoginSuccess={() => {
          notify('Login safal raha! Brahmani Milk Dairy me swagat hai.', 'success');
        }}
      />
    );
  }

  // ==================== SCREEN MODE A: MILK PURCHASE / MILK SALE WORKSPACE ====================
  if (activeScreen === 'milk-sale' || activeScreen === 'milk-purchase') {
    const kind = activeScreen === 'milk-sale' ? 'sale' : 'purchase';
    return (
      <div
        className={`dairy-canvas relative min-h-screen lg:h-screen w-full flex flex-col lg:overflow-hidden ${
          isCompact
            ? 'max-w-[1200px] mx-auto shadow-2xl border-x border-[#4eb973]'
            : ''
        }`}
      >
        <TopHeader
          dairyName={settings.dairyName}
          kind={kind}
          onNavigate={setActiveScreen}
          onMinimize={handleMinimizeWindow}
          onToggleFullscreen={handleToggleFullscreen}
          onExitToMain={() => setActiveScreen('trader-entry')}
          isCompact={isCompact}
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
            onOpenExitMenu={() => setActiveScreen('trader-entry')}
            onNotify={notify}
          />
        </main>

        <FooterBar
          dairyName={settings.dairyName}
          manualRate={settings.manualRate}
          onToggleManualRate={handleToggleManualRate}
        />

        {toast && (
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
        )}

        <SlipPrintModal
          dairyName={settings.dairyName}
          entry={printSlipEntry}
          onClose={() => setPrintSlipEntry(null)}
        />
      </div>
    );
  }

  // ==================== SCREEN MODE B: CODEWISE CUSTOMER BILL REPORT ====================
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
          onExit={() => setActiveScreen('trader-entry')}
        />
        {toast && (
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
        )}
      </>
    );
  }

  // ==================== SCREEN MODE C: PROFESSIONAL DESKTOP DAIRY ERP SHELL ====================
  return (
    <div
      className={`erp-shell-bg relative min-h-screen lg:h-screen w-full flex flex-col lg:overflow-hidden ${
        isCompact
          ? 'max-w-[1240px] mx-auto shadow-2xl border-x border-[#9cc7bc]'
          : ''
      }`}
    >
      {/* Clean Emerald-to-Teal ERP Header Banner */}
      <MainShellHeader
        dairyName={settings.dairyName}
        onMinimize={handleMinimizeWindow}
        onToggleFullscreen={handleToggleFullscreen}
        onExit={handleWindowClose}
      />

      {/* Responsive Workspace: Horizontal Top Menu (<1024px) / Vertical Left Sidebar (>=1024px) */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
        <MainSidebar
          activeScreen={activeScreen}
          onSelectScreen={setActiveScreen}
          onExitClick={handleExitFromSidebar}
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

          {activeScreen === 'report' && (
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

          {activeScreen === 'settings' && (
            <SettingsScreen
              settings={settings}
              smsLogs={smsLogs}
              onUpdateSettings={handleUpdateSettings}
              onSendTestSms={handleSendTestSms}
              onRetrySmsLog={handleRetrySmsLog}
              onClearSmsLogs={handleClearSmsLogs}
              onNotify={notify}
            />
          )}
        </main>
      </div>
      {/* Sleek Emerald-to-Teal ERP Footer Bar with Cloud Sync Button */}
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
            {effectiveSyncState === 'synced' && (
              <>
                <Cloud className="w-3.5 h-3.5" />
                <span>
                  Cloud Synced
                  {syncInfo.pendingCount > 0 ? ` (${syncInfo.pendingCount})` : ''}
                </span>
              </>
            )}
            {effectiveSyncState === 'syncing' && (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Syncing...</span>
              </>
            )}
            {effectiveSyncState === 'offline' && (
              <>
                <CloudOff className="w-3.5 h-3.5" />
                <span>
                  Offline
                  {syncInfo.pendingCount > 0 ? ` (${syncInfo.pendingCount})` : ''}
                </span>
              </>
            )}
            {effectiveSyncState === 'error' && (
              <>
                <CloudOff className="w-3.5 h-3.5" />
                <span>Sync Error</span>
              </>
            )}
            {effectiveSyncState === 'signed-out' && (
              <>
                <Cloud className="w-3.5 h-3.5" />
                <span>Cloud Sync: Login</span>
              </>
            )}
          </button>
          <span className="text-[12px] font-medium text-[#c7ece2] whitespace-nowrap hidden sm:inline">
            {settings.dairyName}
          </span>
        </div>
      </footer>

      {/* Firebase Cloud Sync Login / Status Modal */}
      {cloudModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setCloudModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-[#b9ddd4] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-[#0b4f41] to-[#157560] text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-[15px]">
                <Cloud className="w-4 h-4" />
                <span>2-PC Cloud Sync (Firebase)</span>
              </div>
              <button
                type="button"
                onClick={() => setCloudModalOpen(false)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
                aria-label="Close Cloud Sync dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 text-[13px] text-[#1f2937] space-y-3">
              {!cloudUserEmail ? (
                <form onSubmit={handleCloudLogin} className="space-y-3">
                  <p className="text-[12.5px] text-[#475569] leading-relaxed">
                    Dono PC par sirf ek baar same <strong>Firebase Email</strong> aur{' '}
                    <strong>Password</strong> se login karein. Uske baad saari
                    entries apne aap real-time sync hongi.
                  </p>

                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b4f41] mb-1">
                      Firebase Email ID
                    </label>
                    <input
                      type="email"
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1] focus:outline-none focus:border-[#0f5c4c]"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold text-[#0b4f41] mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Password dalein"
                      className="w-full px-3 py-2 rounded-lg border border-[#cbd5e1] focus:outline-none focus:border-[#0f5c4c]"
                      required
                    />
                  </div>

                  {loginError && (
                    <div className="px-3 py-2 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-[12px] font-medium">
                      {loginError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={cloudBusy}
                    className="w-full py-2.5 rounded-lg bg-[#0f5c4c] hover:bg-[#0b4f41] text-white font-bold transition disabled:opacity-60 cursor-pointer"
                  >
                    {cloudBusy ? 'Login ho raha hai...' : 'Login & Start Sync'}
                  </button>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-lg bg-[#f0fdf4] border border-[#bbf7d0] p-3 space-y-1">
                    <div className="font-bold text-[#065f46]">
                      Status:{' '}
                      {effectiveSyncState === 'synced'
                        ? 'Online & Synced'
                        : effectiveSyncState === 'syncing'
                          ? 'Syncing...'
                          : effectiveSyncState === 'offline'
                            ? 'Offline (Data local save hai)'
                            : 'Error'}
                    </div>
                    <div className="text-[12px] text-[#334155]">
                      Account: <strong>{cloudUserEmail}</strong>
                    </div>
                    <div className="text-[12px] text-[#334155]">
                      Last Synced:{' '}
                      <strong>{formatSyncTime(syncInfo.lastSyncedAt)}</strong>
                    </div>
                    <div className="text-[12px] text-[#334155]">
                      Pending offline changes:{' '}
                      <strong>{syncInfo.pendingCount}</strong>
                    </div>
                  </div>

                  {syncInfo.error && (
                    <div className="px-3 py-2 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-[12px]">
                      {syncInfo.error}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={handleManualSyncNow}
                      className="inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-[#0f5c4c] hover:bg-[#0b4f41] text-white font-semibold disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${cloudBusy ? 'animate-spin' : ''}`}
                      />
                      <span>Abhi Sync Karein</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={handleManualPushToCloud}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-[#eff6ff] hover:bg-[#dbeafe] text-[#1e40af] border border-[#bfdbfe] font-semibold text-[12px] disabled:opacity-60 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>PC → Cloud Bhejein</span>
                      </button>
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={handleManualPullFromCloud}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-[#f0fdf4] hover:bg-[#dcfce7] text-[#166534] border border-[#bbf7d0] font-semibold text-[12px] disabled:opacity-60 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Cloud → PC Layein</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={cloudBusy}
                      onClick={handleCloudLogout}
                      className="inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-[#fff1f2] hover:bg-[#ffe4e6] text-[#9f1239] border border-[#fecdd3] font-semibold disabled:opacity-60 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed bottom-11 right-5 z-50 px-4 py-2 rounded-[6px] shadow-lg border text-[13px] font-semibold ${
            toast.tone === 'error'
              ? 'bg-[#fff0f0] text-[#991b1b] border-[#fca5a5]'
              : toast.tone === 'success'
                ? 'bg-[#ecfdf5] text-[#065f46] border-[#6ee7b7]'
                : 'bg-[#eff6ff] text-[#1e40af] border-[#93c5fd]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
