import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearSmsLogsFromDb,
  deleteCashAdvanceFromDb,
  deleteEntryFromDb,
  deletePartyFromDb,
  deletePaymentFromDb,
  deleteTraderFromDb,
  initializeAndLoadAll,
  resetToDemoData,
  restoreFullBackupToDb,
  saveCashAdvanceToDb,
  saveEntryToDb,
  saveFullSnapshotToDb,
  savePartyToDb,
  savePaymentToDb,
  saveSettingsToDb,
  saveSmsLogToDb,
  saveTraderToDb,
} from './db/dairyDb';
import { DEFAULT_DATE, DEFAULT_SETTINGS } from './db/seedData';
import type {
  CashAdvance,
  CommonRateConfig,
  DairyBackupPayload,
  DairySettings,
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

  const [printSlipEntry, setPrintSlipEntry] = useState<MilkEntry | null>(null);
  const [isCompact, setIsCompact] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Keep latest snapshot in a ref so async background SMS log writes never overwrite concurrent saves
  const latestSnapshotRef = useRef({
    parties,
    traders,
    entries,
    cashAdvances,
    payments,
    settings,
    smsLogs,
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
    };
  }, [parties, traders, entries, cashAdvances, payments, settings, smsLogs]);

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
      setParties(snapshot.parties);
      setTraders(snapshot.traders);
      setEntries(snapshot.entries);
      setCashAdvances(snapshot.cashAdvances);
      setPayments(snapshot.payments);
      setSettings(snapshot.settings);
      setSmsLogs(snapshot.smsLogs ?? []);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const currentSnapshot = (overrides?: {
    parties?: Party[];
    traders?: Trader[];
    entries?: MilkEntry[];
    cashAdvances?: CashAdvance[];
    payments?: PaymentRecord[];
    settings?: DairySettings;
    smsLogs?: SmsLogRecord[];
  }) => ({
    parties: overrides?.parties ?? latestSnapshotRef.current.parties,
    traders: overrides?.traders ?? latestSnapshotRef.current.traders,
    entries: overrides?.entries ?? latestSnapshotRef.current.entries,
    cashAdvances:
      overrides?.cashAdvances ?? latestSnapshotRef.current.cashAdvances,
    payments: overrides?.payments ?? latestSnapshotRef.current.payments,
    settings: overrides?.settings ?? latestSnapshotRef.current.settings,
    smsLogs: overrides?.smsLogs ?? latestSnapshotRef.current.smsLogs,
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
        overrideConfig ?? getEffectiveSmsGateway(latestSnapshotRef.current.settings);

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
    setPayments(nextPayments);
    deletePaymentFromDb(id, currentSnapshot({ payments: nextPayments }));
    notify(
      target
        ? `Deleted ₹${target.amount.toFixed(2)} payment for ${target.partyName} — balance recalculated.`
        : 'Payment record deleted.',
      'info'
    );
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

    setSettings(nextSettings);
    setParties(nextParties);
    setTraders(nextTraders);
    saveFullSnapshotToDb(
      currentSnapshot({
        settings: nextSettings,
        parties: nextParties,
        traders: nextTraders,
      })
    );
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
    setParties(snapshot.parties);
    setTraders(snapshot.traders);
    setEntries(snapshot.entries);
    setCashAdvances(snapshot.cashAdvances);
    setPayments(snapshot.payments);
    setSettings(snapshot.settings);
    setSmsLogs(snapshot.smsLogs ?? []);
  };

  const handleResetDemoData = async () => {
    const snapshot = await resetToDemoData();
    setParties(snapshot.parties);
    setTraders(snapshot.traders);
    setEntries(snapshot.entries);
    setCashAdvances(snapshot.cashAdvances);
    setPayments(snapshot.payments);
    setSettings(snapshot.settings);
    setSmsLogs(snapshot.smsLogs ?? []);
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

  if (!loaded) {
    return (
      <div className="erp-shell-bg min-h-screen w-full flex items-center justify-center text-[#0b4a3d] font-semibold text-[15px]">
        Loading Brahmani Milk Dairy, Gundau...
      </div>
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

      {/* Sleek Emerald-to-Teal ERP Footer Bar */}
      <footer className="no-print h-[34px] bg-gradient-to-r from-[#0b4f41] via-[#0f5c4c] to-[#157560] border-t border-[#08382e] px-4 flex items-center justify-between gap-4 shrink-0 select-none">
        <span className="font-tagline text-white font-semibold text-[15px] sm:text-[16px] tracking-wide truncate">
          Pure Milk... Healthy Life...
        </span>
        <span className="text-[12px] font-medium text-[#c7ece2] whitespace-nowrap hidden sm:inline">
          {settings.dairyName}
        </span>
      </footer>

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
