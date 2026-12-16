import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  History,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Smartphone,
  Trash2,
  Wifi,
  XCircle,
} from 'lucide-react';
import { DEFAULT_SMS_TEMPLATES } from '../db/seedData';
import type {
  DairySettings,
  SmsCustomHttpMethod,
  SmsGatewayConfig,
  SmsGatewayFormat,
  SmsLogRecord,
} from '../types/dairy';
import { handleFormEnterNavigation } from '../utils/keyboardNav';
import {
  getEffectiveSmsGateway,
  renderSmsTemplate,
  SMS_PLACEHOLDERS,
} from '../utils/smsGateway';

interface SettingsScreenProps {
  settings: DairySettings;
  smsLogs: SmsLogRecord[];
  onUpdateSettings: (next: DairySettings) => void;
  onSendTestSms: (
    phone: string,
    overrideConfig: SmsGatewayConfig
  ) => Promise<void>;
  onRetrySmsLog: (log: SmsLogRecord) => Promise<void>;
  onClearSmsLogs: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type SettingsTab = 'gateway' | 'templates' | 'logs';
type TemplateKey = keyof SmsGatewayConfig['templates'];

function formatLogTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  smsLogs,
  onUpdateSettings,
  onSendTestSms,
  onRetrySmsLog,
  onClearSmsLogs,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('gateway');
  const [smsDraft, setSmsDraft] = useState<SmsGatewayConfig>(() =>
    getEffectiveSmsGateway(settings)
  );
  const [showToken, setShowToken] = useState(false);

  const [testPhone, setTestPhone] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const gatewayFormRef = useRef<HTMLDivElement>(null);

  const [activeTemplateKey, setActiveTemplateKey] =
    useState<TemplateKey>('purchase');

  const [logSearch, setLogSearch] = useState('');
  const [logStatusFilter, setLogStatusFilter] = useState<
    'All' | 'Sent' | 'Failed'
  >('All');
  const [retryingId, setRetryingId] = useState<string | null>(null);

  useEffect(() => {
    setSmsDraft(getEffectiveSmsGateway(settings));
  }, [settings]);

  const sortedLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return [...smsLogs]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .filter((log) => {
        if (logStatusFilter !== 'All' && log.status !== logStatusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          log.partyName.toLowerCase().includes(q) ||
          log.partyCode.toLowerCase().includes(q) ||
          log.mobile.toLowerCase().includes(q) ||
          log.message.toLowerCase().includes(q)
        );
      });
  }, [smsLogs, logSearch, logStatusFilter]);

  const logStats = useMemo(() => {
    let sent = 0;
    let failed = 0;
    for (const l of smsLogs) {
      if (l.status === 'Sent') sent += 1;
      else failed += 1;
    }
    return { total: smsLogs.length, sent, failed };
  }, [smsLogs]);

  const handleSaveGateway = () => {
    const nextSettings: DairySettings = {
      ...settings,
      smsGateway: {
        ...smsDraft,
        gatewayUrl: smsDraft.gatewayUrl.trim(),
        authToken: smsDraft.authToken.trim(),
        customUrlPattern: smsDraft.customUrlPattern.trim(),
      },
    };
    onUpdateSettings(nextSettings);
    onNotify('Phone Wi-Fi SMS Gateway settings saved offline.', 'success');
  };

  const handleToggleMasterSms = () => {
    const nextConfig: SmsGatewayConfig = {
      ...smsDraft,
      enabled: !smsDraft.enabled,
    };
    setSmsDraft(nextConfig);
    onUpdateSettings({
      ...settings,
      smsGateway: nextConfig,
    });
    onNotify(
      nextConfig.enabled
        ? 'Auto SMS via Phone Wi-Fi Gateway ENABLED.'
        : 'Auto SMS via Phone Wi-Fi Gateway DISABLED.',
      'info'
    );
  };

  const handleTestSmsClick = async () => {
    if (!testPhone.trim()) {
      onNotify('Enter a 10-digit test mobile number first.', 'error');
      return;
    }
    setSendingTest(true);
    try {
      await onSendTestSms(testPhone.trim(), smsDraft);
    } finally {
      setSendingTest(false);
    }
  };

  const handleInsertPlaceholder = (token: string) => {
    setSmsDraft((prev) => ({
      ...prev,
      templates: {
        ...prev.templates,
        [activeTemplateKey]: `${prev.templates[activeTemplateKey]}${
          prev.templates[activeTemplateKey].endsWith(' ') ||
          !prev.templates[activeTemplateKey]
            ? ''
            : ' '
        }${token}`,
      },
    }));
  };

  const handleResetTemplates = () => {
    setSmsDraft((prev) => ({
      ...prev,
      templates: { ...DEFAULT_SMS_TEMPLATES },
    }));
    onNotify(
      'Default SMS templates restored. Click Save Settings to apply.',
      'info'
    );
  };

  const sampleVars = {
    dairyName: settings.dairyName,
    partyName: 'Rakesh suthar',
    partyCode: '74',
    date: '12/11/2026',
    shift: 'Morning',
    milkType: 'B',
    litres: '45.0',
    fat: '5.8',
    rate: '53.94',
    amount: '2427.30',
    paidAmount: '1500.00',
    remainingBill: '927.30',
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white border border-[#a8cfc4] rounded-[8px] shadow-xs overflow-hidden">
      {/* Header */}
      <div className="bg-[#0f5c4c] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Smartphone className="w-5 h-5 text-[#86efac] shrink-0" />
          <h2 className="font-bold text-[16px] tracking-tight whitespace-nowrap">
            Settings — Phone Wi-Fi SMS Gateway
          </h2>
          <span
            className={`px-2 py-0.5 rounded-[4px] text-[11.5px] font-bold whitespace-nowrap ${
              smsDraft.enabled
                ? 'bg-[#10b981]/25 text-[#d1fae5] border border-[#6ee7b7]/50'
                : 'bg-white/10 text-white/80 border border-white/20'
            }`}
          >
            {smsDraft.enabled ? 'Auto SMS: ON' : 'Auto SMS: OFF'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleSaveGateway}
          className="px-3.5 h-[32px] rounded-[5px] bg-[#ecfdf5] text-[#094538] border border-[#34d399] font-bold text-[13px] inline-flex items-center gap-1.5 hover:bg-white cursor-pointer whitespace-nowrap"
        >
          <Save className="w-4 h-4 shrink-0" />
          <span>Save Settings</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 p-3 sm:p-3.5 bg-[#f4faf8] flex flex-col gap-3 overflow-y-auto lg:overflow-hidden">
        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('gateway')}
              className={`px-3.5 h-[34px] rounded-[6px] border font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                activeTab === 'gateway'
                  ? 'bg-[#0f5c4c] text-white border-[#094538]'
                  : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
              }`}
            >
              <Wifi className="w-4 h-4 shrink-0" />
              <span>Phone Wi-Fi Gateway</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('templates')}
              className={`px-3.5 h-[34px] rounded-[6px] border font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                activeTab === 'templates'
                  ? 'bg-[#0f5c4c] text-white border-[#094538]'
                  : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>SMS Templates</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('logs')}
              className={`px-3.5 h-[34px] rounded-[6px] border font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                activeTab === 'logs'
                  ? 'bg-[#0f5c4c] text-white border-[#094538]'
                  : 'bg-white text-[#0b3d33] border-[#b4d4ca] hover:bg-[#e6f5f0]'
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span>Recent SMS Log ({logStats.total})</span>
            </button>
          </div>

          <div className="text-[12px] font-medium text-slate-600 flex items-center gap-2">
            <span className="text-[#0f5c4c] font-semibold">
              Sent: {logStats.sent}
            </span>
            <span>·</span>
            <span className="text-[#b91c1c] font-semibold">
              Failed: {logStats.failed}
            </span>
          </div>
        </div>

        {/* ==================== TAB 1: PHONE WI-FI GATEWAY SETUP ==================== */}
        {activeTab === 'gateway' && (
          <div className="flex-1 min-h-0 overflow-y-auto dairy-scroll pr-0.5 flex flex-col gap-3">
            {/* Master Enable / Disable Bar */}
            <section className="bg-white border border-[#b4d4ca] rounded-[7px] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-[7px] flex items-center justify-center shrink-0 border ${
                    smsDraft.enabled
                      ? 'bg-[#ecfdf5] text-[#0f5c4c] border-[#6ee7b7]'
                      : 'bg-slate-100 text-slate-500 border-slate-300'
                  }`}
                >
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[14.5px] text-[#0b3d33]">
                    PC-to-Android Phone Auto SMS (Local Wi-Fi / Hotspot)
                  </div>
                  <div className="text-[12.5px] text-slate-600">
                    Sends SMS silently in the background via your Android Local
                    HTTP SMS Gateway app whenever you save entries.
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleMasterSms}
                className={`px-4 h-[36px] rounded-[6px] font-bold text-[13px] cursor-pointer whitespace-nowrap border transition-colors ${
                  smsDraft.enabled
                    ? 'bg-[#0f5c4c] hover:bg-[#0b473b] text-white border-[#08382e]'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                }`}
              >
                {smsDraft.enabled ? 'Auto SMS: ENABLED' : 'Auto SMS: DISABLED'}
              </button>
            </section>

            {/* 2-Column Gateway Config + Auto-Send & Test SMS */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-3">
              {/* Left Card: Gateway Connection & Format */}
              <section className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden flex flex-col">
                <div className="bg-[#126b58] text-white px-3.5 py-2 font-bold text-[13.5px]">
                  Local Android SMS Gateway Connection
                </div>
                <div
                  ref={gatewayFormRef}
                  onKeyDown={(e) =>
                    handleFormEnterNavigation(e, gatewayFormRef.current)
                  }
                  className="p-3.5 space-y-3"
                >
                  <div>
                    <label className="block text-[12.5px] font-semibold text-[#0b3d33] mb-1">
                      Phone Gateway URL
                    </label>
                    <input
                      type="text"
                      value={smsDraft.gatewayUrl}
                      onChange={(e) =>
                        setSmsDraft({ ...smsDraft, gatewayUrl: e.target.value })
                      }
                      placeholder="http://192.168.43.1:8082"
                      className="erp-input w-full h-[34px] px-2.5 text-[13.5px] font-mono"
                    />
                    <p className="text-[11.5px] text-slate-500 mt-1">
                      Enter the Local IP &amp; Port shown inside your Android
                      Traccar SMS Gateway or HTTP SMS app (same Wi-Fi/Hotspot).
                    </p>
                  </div>

                  <div>
                    <label className="block text-[12.5px] font-semibold text-[#0b3d33] mb-1">
                      Authorization Token / Password (Optional)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type={showToken ? 'text' : 'password'}
                        value={smsDraft.authToken}
                        onChange={(e) =>
                          setSmsDraft({
                            ...smsDraft,
                            authToken: e.target.value,
                          })
                        }
                        placeholder="Optional secret key (sent as Authorization header)"
                        className="erp-input flex-1 min-w-0 h-[34px] px-2.5 text-[13.5px] font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowToken((p) => !p)}
                        aria-label={showToken ? 'Hide token' : 'Show token'}
                        className="erp-btn-secondary h-[34px] px-2.5 rounded-[5px] inline-flex items-center justify-center cursor-pointer"
                      >
                        {showToken ? (
                          <EyeOff className="w-4 h-4 text-slate-600" />
                        ) : (
                          <Eye className="w-4 h-4 text-slate-600" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12.5px] font-semibold text-[#0b3d33] mb-1">
                      Gateway Request Format
                    </label>
                    <select
                      value={smsDraft.requestFormat}
                      onChange={(e) =>
                        setSmsDraft({
                          ...smsDraft,
                          requestFormat: e.target.value as SmsGatewayFormat,
                        })
                      }
                      className="erp-input w-full h-[34px] px-2.5 text-[13.5px] font-semibold"
                    >
                      <option value="traccar-json">
                        1) Traccar / JSON POST (Recommended)
                      </option>
                      <option value="custom-url">
                        2) Custom HTTP GET / POST URL
                      </option>
                    </select>
                  </div>

                  {smsDraft.requestFormat === 'traccar-json' ? (
                    <div className="bg-[#f1faf6] border border-[#c2ddd5] rounded-[5px] p-2.5 text-[12px] text-[#0b3d33] font-mono leading-relaxed">
                      <div className="font-sans font-bold text-[#0f5c4c] mb-0.5">
                        JSON POST Payload Sent to Phone:
                      </div>
                      {`POST ${smsDraft.gatewayUrl || 'http://192.168.43.1:8082'}`}
                      <br />
                      {`{ "to": "+91{phone}", "message": "{message}" }`}
                    </div>
                  ) : (
                    <div className="space-y-2.5 bg-[#f8fafc] border border-[#cbd5e1] rounded-[6px] p-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] items-center gap-2">
                        <label className="text-[12.5px] font-semibold text-slate-800">
                          HTTP Method :
                        </label>
                        <select
                          value={smsDraft.customHttpMethod}
                          onChange={(e) =>
                            setSmsDraft({
                              ...smsDraft,
                              customHttpMethod: e.target
                                .value as SmsCustomHttpMethod,
                            })
                          }
                          className="erp-input h-[32px] px-2 text-[13px] font-semibold"
                        >
                          <option value="GET">HTTP GET</option>
                          <option value="POST">HTTP POST</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[12.5px] font-semibold text-slate-800 mb-1">
                          Custom URL Pattern (use {'{phone}'} and {'{message}'})
                        </label>
                        <input
                          type="text"
                          value={smsDraft.customUrlPattern}
                          onChange={(e) =>
                            setSmsDraft({
                              ...smsDraft,
                              customUrlPattern: e.target.value,
                            })
                          }
                          placeholder="http://192.168.43.1:8082/send?phone={phone}&message={message}"
                          className="erp-input w-full h-[32px] px-2.5 text-[12.5px] font-mono"
                        />
                        <p className="text-[11px] text-slate-500 mt-1">
                          {'{phone}'} sends +91XXXXXXXXXX, {'{phone10}'} sends
                          10-digit number without +91, {'{message}'} is
                          URL-encoded automatically.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Right Column: Auto-Send Triggers + Send Test SMS */}
              <div className="flex flex-col gap-3">
                <section className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
                  <div className="bg-[#126b58] text-white px-3.5 py-2 font-bold text-[13.5px]">
                    Auto-Send Triggers (Background)
                  </div>
                  <div className="p-3.5 space-y-2.5 text-[13.5px]">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={smsDraft.autoSendPurchase}
                        onChange={(e) =>
                          setSmsDraft({
                            ...smsDraft,
                            autoSendPurchase: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-[#0f5c4c] cursor-pointer"
                      />
                      <span className="font-medium text-slate-900">
                        Send SMS on Milk Purchase Save
                      </span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={smsDraft.autoSendSale}
                        onChange={(e) =>
                          setSmsDraft({
                            ...smsDraft,
                            autoSendSale: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-[#0f5c4c] cursor-pointer"
                      />
                      <span className="font-medium text-slate-900">
                        Send SMS on Milk Sale Save
                      </span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={smsDraft.autoSendPayment}
                        onChange={(e) =>
                          setSmsDraft({
                            ...smsDraft,
                            autoSendPayment: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-[#0f5c4c] cursor-pointer"
                      />
                      <span className="font-medium text-slate-900">
                        Send SMS on Payment Save
                      </span>
                    </label>
                  </div>
                </section>

                {/* Test SMS Verification Card */}
                <section className="bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden flex-1">
                  <div className="bg-[#1565c0] text-white px-3.5 py-2 font-bold text-[13.5px]">
                    Verify Phone Connection — Send Test SMS
                  </div>
                  <div className="p-3.5 space-y-2.5">
                    <p className="text-[12.5px] text-slate-600 leading-snug">
                      Connect this PC to your Android Hotspot / Wi-Fi, open the
                      SMS Gateway app on your phone, and send a test SMS below.
                    </p>
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <input
                        type="text"
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleTestSmsClick();
                          }
                        }}
                        placeholder="10-digit mobile (e.g. 9876543210)"
                        className="erp-input flex-1 min-w-[160px] h-[34px] px-2.5 text-[13.5px] font-semibold tabular-num"
                      />
                      <button
                        type="button"
                        disabled={sendingTest}
                        onClick={handleTestSmsClick}
                        className="erp-btn-primary h-[34px] px-4 rounded-[5px] font-semibold text-[13px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {sendingTest ? 'Sending...' : 'Send Test SMS'}
                        </span>
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: EDITABLE SMS TEMPLATES ==================== */}
        {activeTab === 'templates' && (
          <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto dairy-scroll pr-0.5">
            {/* Clickable Placeholders Bar */}
            <section className="bg-white border border-[#b4d4ca] rounded-[7px] p-3 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-[12.5px] font-bold text-[#0b3d33]">
                  Click a placeholder to insert into the selected template:
                </span>
                <button
                  type="button"
                  onClick={handleResetTemplates}
                  className="erp-btn-secondary px-2.5 h-[28px] rounded-[4px] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3 text-[#0f5c4c]" />
                  <span>Reset Defaults</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SMS_PLACEHOLDERS.map((placeholder) => (
                  <button
                    key={placeholder}
                    type="button"
                    onClick={() => handleInsertPlaceholder(placeholder)}
                    className="px-2 py-0.5 rounded-[4px] bg-[#edf7f4] hover:bg-[#d1fae5] text-[#0f5c4c] border border-[#a7f3d0] font-mono text-[11.5px] font-semibold cursor-pointer"
                  >
                    {placeholder}
                  </button>
                ))}
              </div>
            </section>

            {/* 4 Editable Template Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {(
                [
                  {
                    key: 'purchase',
                    title: 'Milk Purchase SMS Template',
                  },
                  {
                    key: 'sale',
                    title: 'Milk Sale SMS Template',
                  },
                  {
                    key: 'payment',
                    title: 'Payment Save SMS Template',
                  },
                  {
                    key: 'bill',
                    title: 'Customer Bill / Monthly Slip SMS Template',
                  },
                ] as { key: TemplateKey; title: string }[]
              ).map(({ key, title }) => {
                const isFocused = activeTemplateKey === key;
                const val = smsDraft.templates[key];
                const preview = renderSmsTemplate(val, sampleVars);
                return (
                  <section
                    key={key}
                    className={`bg-white border rounded-[7px] p-3 flex flex-col gap-2 ${
                      isFocused
                        ? 'border-[#0f5c4c] ring-1 ring-[#0f5c4c]/30'
                        : 'border-[#c2ddd5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold text-[13.5px] text-[#0b3d33]">
                        {title}
                      </label>
                      <span className="text-[11px] text-slate-500 tabular-num">
                        {preview.length} chars
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={val}
                      onFocus={() => setActiveTemplateKey(key)}
                      onChange={(e) =>
                        setSmsDraft((prev) => ({
                          ...prev,
                          templates: {
                            ...prev.templates,
                            [key]: e.target.value,
                          },
                        }))
                      }
                      className="erp-input p-2 text-[12.5px] leading-snug resize-none"
                    />
                    <div className="bg-[#f8faf9] border border-[#dcece6] rounded-[4px] px-2.5 py-1.5 text-[11.5px] text-slate-700 leading-snug">
                      <strong className="text-[#0f5c4c]">Preview: </strong>
                      {preview}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== TAB 3: RECENT SMS LOG ==================== */}
        {activeTab === 'logs' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 lg:overflow-hidden">
            {/* Search & Filter Bar */}
            <div className="bg-white border border-[#c2ddd5] rounded-[7px] px-3 py-2 flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search party name, mobile, or message..."
                  className="erp-input w-full h-[32px] pl-8 pr-3 text-[13px]"
                />
              </div>

              <select
                value={logStatusFilter}
                onChange={(e) =>
                  setLogStatusFilter(
                    e.target.value as 'All' | 'Sent' | 'Failed'
                  )
                }
                className="erp-input h-[32px] px-2.5 text-[13px] font-semibold"
              >
                <option value="All">All Status ({logStats.total})</option>
                <option value="Sent">Sent ({logStats.sent})</option>
                <option value="Failed">Failed ({logStats.failed})</option>
              </select>

              {smsLogs.length > 0 && (
                <button
                  type="button"
                  onClick={onClearSmsLogs}
                  className="px-3 h-[32px] rounded-[5px] bg-white hover:bg-[#fef2f2] text-[#b91c1c] border border-[#fca5a5] font-semibold text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Log</span>
                </button>
              )}
            </div>

            {/* SMS Log Table */}
            <section className="flex-1 min-h-[240px] lg:min-h-0 flex flex-col bg-white border border-[#b4d4ca] rounded-[7px] overflow-hidden">
              <div className="bg-[#126b58] px-3.5 py-2 text-white font-bold text-[13.5px] flex items-center justify-between gap-2 shrink-0">
                <span>Recent SMS Log</span>
                <span className="text-[12px] font-normal text-[#bbf7d0]">
                  Saved offline &amp; included in JSON Backup
                </span>
              </div>

              <div className="dairy-scroll flex-1 overflow-auto">
                <table className="w-full border-collapse text-[13px] min-w-[760px]">
                  <thead className="sticky top-0 z-10 bg-[#e2f3ee] text-[#093d32] border-b border-[#b4d4ca]">
                    <tr>
                      <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8e0d8] w-[15%]">
                        Time
                      </th>
                      <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8e0d8] w-[17%]">
                        Party Name
                      </th>
                      <th className="py-2 px-2.5 text-left font-bold border-r border-[#c8e0d8] w-[14%]">
                        Mobile Number
                      </th>
                      <th className="py-2 px-3 text-left font-bold border-r border-[#c8e0d8] w-[36%]">
                        Message
                      </th>
                      <th className="py-2 px-2.5 text-center font-bold border-r border-[#c8e0d8] w-[10%]">
                        Status
                      </th>
                      <th className="py-2 px-2 text-center font-bold w-[8%]">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedLogs.map((log, idx) => (
                      <tr
                        key={log.id}
                        className={`border-b border-[#e4f0ec] align-top ${
                          idx % 2 === 0 ? 'bg-white' : 'bg-[#f8fcfb]'
                        }`}
                      >
                        <td className="py-2 px-2.5 text-[12px] text-slate-600 tabular-num border-r border-[#ebf4f1] whitespace-nowrap">
                          {formatLogTimestamp(log.timestamp)}
                        </td>
                        <td className="py-2 px-2.5 border-r border-[#ebf4f1]">
                          <div className="font-semibold text-slate-900">
                            {log.partyName}
                          </div>
                          {log.partyCode && log.partyCode !== '-' && (
                            <div className="text-[11px] text-slate-500">
                              Code: {log.partyCode} · {log.trigger}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[12.5px] tabular-num text-slate-800 border-r border-[#ebf4f1] whitespace-nowrap">
                          {log.mobile}
                        </td>
                        <td className="py-2 px-3 text-[12.5px] text-slate-800 border-r border-[#ebf4f1] leading-snug">
                          <div>{log.message}</div>
                          {log.status === 'Failed' && log.errorDetail && (
                            <div className="text-[11px] text-[#b91c1c] mt-0.5 font-medium">
                              Error: {log.errorDetail}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center border-r border-[#ebf4f1] whitespace-nowrap">
                          {log.status === 'Sent' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#ecfdf5] text-[#065f46] border border-[#6ee7b7] text-[11.5px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Sent</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#fef2f2] text-[#991b1b] border border-[#fca5a5] text-[11.5px] font-bold">
                              <XCircle className="w-3 h-3" />
                              <span>Failed</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center">
                          {log.status === 'Failed' ? (
                            <button
                              type="button"
                              disabled={retryingId === log.id}
                              onClick={async () => {
                                setRetryingId(log.id);
                                try {
                                  await onRetrySmsLog(log);
                                } finally {
                                  setRetryingId(null);
                                }
                              }}
                              className="px-2.5 h-[26px] rounded-[4px] bg-[#1565c0] hover:bg-[#0d47a1] text-white font-semibold text-[11.5px] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-60"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${
                                  retryingId === log.id ? 'animate-spin' : ''
                                }`}
                              />
                              <span>Retry</span>
                            </button>
                          ) : (
                            <span className="text-[11.5px] text-slate-400">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}

                    {sortedLogs.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-10 text-center text-slate-500 text-[13.5px]"
                        >
                          No SMS history recorded yet. Send a Test SMS or enable
                          Auto SMS to start logging dispatches.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
