import { DEFAULT_SMS_GATEWAY, DEFAULT_SMS_TEMPLATES } from '../db/seedData';
import type { DairySettings, SmsGatewayConfig } from '../types/dairy';

export interface SmsTemplateVars {
  dairyName?: string;
  partyName?: string;
  partyCode?: string;
  date?: string;
  shift?: string;
  milkType?: string;
  litres?: string | number;
  fat?: string | number;
  rate?: string | number;
  amount?: string | number;
  paidAmount?: string | number;
  remainingBill?: string | number;
}

export interface NormalizedPhoneResult {
  valid: boolean;
  e164: string;
  tenDigit: string;
}

export interface SmsSendResult {
  ok: boolean;
  normalizedPhone: string;
  errorDetail?: string;
}

export const SMS_PLACEHOLDERS = [
  '{dairyName}',
  '{partyName}',
  '{partyCode}',
  '{date}',
  '{shift}',
  '{milkType}',
  '{litres}',
  '{fat}',
  '{rate}',
  '{amount}',
  '{paidAmount}',
  '{remainingBill}',
] as const;

export function getEffectiveSmsGateway(
  settings: DairySettings
): SmsGatewayConfig {
  return {
    ...DEFAULT_SMS_GATEWAY,
    ...(settings.smsGateway ?? {}),
    templates: {
      ...DEFAULT_SMS_TEMPLATES,
      ...(settings.smsGateway?.templates ?? {}),
    },
  };
}

/**
 * Validates and formats an Indian 10-digit mobile number into +91XXXXXXXXXX.
 * Accepts: "9876543210", "09876543210", "919876543210", "+91 98765-43210".
 */
export function normalizeIndianPhone(rawPhone?: string): NormalizedPhoneResult {
  if (!rawPhone) {
    return { valid: false, e164: '', tenDigit: '' };
  }
  const digits = rawPhone.replace(/\D/g, '');
  let tenDigit = '';

  if (digits.length === 10) {
    tenDigit = digits;
  } else if (digits.length === 11 && digits.startsWith('0')) {
    tenDigit = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    tenDigit = digits.slice(2);
  } else {
    return { valid: false, e164: '', tenDigit: '' };
  }

  return {
    valid: /^\d{10}$/.test(tenDigit),
    e164: `+91${tenDigit}`,
    tenDigit,
  };
}

export function renderSmsTemplate(
  template: string,
  vars: SmsTemplateVars
): string {
  const safe = (v?: string | number) =>
    v === undefined || v === null ? '' : String(v);

  return template
    .replace(/\{dairyName\}/g, safe(vars.dairyName))
    .replace(/\{partyName\}/g, safe(vars.partyName))
    .replace(/\{partyCode\}/g, safe(vars.partyCode))
    .replace(/\{date\}/g, safe(vars.date))
    .replace(/\{shift\}/g, safe(vars.shift))
    .replace(/\{milkType\}/g, safe(vars.milkType))
    .replace(/\{litres\}/g, safe(vars.litres))
    .replace(/\{fat\}/g, safe(vars.fat))
    .replace(/\{rate\}/g, safe(vars.rate))
    .replace(/\{amount\}/g, safe(vars.amount))
    .replace(/\{paidAmount\}/g, safe(vars.paidAmount))
    .replace(/\{remainingBill\}/g, safe(vars.remainingBill));
}

function isSafeHttpUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Non-blocking HTTP dispatch to a local Android Wi-Fi / Hotspot SMS Gateway app.
 * Never throws or blocks the UI thread; always resolves with { ok, normalizedPhone, errorDetail }.
 */
export async function sendSmsViaPhoneGateway(params: {
  config: SmsGatewayConfig;
  phone: string;
  message: string;
  timeoutMs?: number;
}): Promise<SmsSendResult> {
  const { config, phone, message, timeoutMs = 6000 } = params;

  const phoneInfo = normalizeIndianPhone(phone);
  if (!phoneInfo.valid) {
    return {
      ok: false,
      normalizedPhone: phone || '-',
      errorDetail: 'Invalid 10-digit mobile number',
    };
  }

  const baseUrl = config.gatewayUrl.trim();
  const authToken = config.authToken.trim();

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (config.requestFormat === 'traccar-json') {
      if (!isSafeHttpUrl(baseUrl)) {
        return {
          ok: false,
          normalizedPhone: phoneInfo.e164,
          errorDetail: 'Invalid Phone Gateway URL (must start with http:// or https://)',
        };
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = authToken;
      }

      const response = await fetch(baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: phoneInfo.e164,
          message,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        return {
          ok: false,
          normalizedPhone: phoneInfo.e164,
          errorDetail: `Phone gateway HTTP ${response.status}`,
        };
      }

      return { ok: true, normalizedPhone: phoneInfo.e164 };
    }

    // Custom HTTP GET/POST URL with customizable query parameters
    const rawPattern =
      config.customUrlPattern.trim() ||
      `${baseUrl.replace(/\/+$/, '')}?phone={phone}&message={message}`;

    const builtUrl = rawPattern
      .replace(/\+91\{phone\}/g, encodeURIComponent(phoneInfo.e164))
      .replace(/\{phone\}/g, encodeURIComponent(phoneInfo.e164))
      .replace(/\{phone10\}/g, encodeURIComponent(phoneInfo.tenDigit))
      .replace(/\{message\}/g, encodeURIComponent(message));

    if (!isSafeHttpUrl(builtUrl)) {
      return {
        ok: false,
        normalizedPhone: phoneInfo.e164,
        errorDetail: 'Invalid Custom Gateway URL pattern',
      };
    }

    const headers: Record<string, string> = {};
    if (authToken) {
      headers.Authorization = authToken;
    }

    const method = config.customHttpMethod === 'POST' ? 'POST' : 'GET';
    const response = await fetch(builtUrl, {
      method,
      headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        normalizedPhone: phoneInfo.e164,
        errorDetail: `Phone gateway HTTP ${response.status}`,
      };
    }

    return { ok: true, normalizedPhone: phoneInfo.e164 };
  } catch (err) {
    const isAbort =
      err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      normalizedPhone: phoneInfo.e164,
      errorDetail: isAbort
        ? 'Phone Gateway timed out (check Wi-Fi / Hotspot)'
        : 'Phone Offline or unreachable on Wi-Fi / Hotspot',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
