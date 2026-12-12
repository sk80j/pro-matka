// Server-side APITxT SMS OTP delivery client
// Official APITxT endpoint: POST https://apitxt.com/api/sendOTP
// Secrets (APITXT_API_KEY) remain strictly on the server and are never logged or sent to clients.

const APITXT_SEND_OTP_URL = 'https://apitxt.com/api/sendOTP';
const APITXT_TIMEOUT_MS = 12_000;

export interface ApitxtSendOtpResult {
  ok: boolean;
  requestId: string | null;
  providerMessage: string;
  userError?: string;
  httpStatus?: number;
}

export function isApitxtConfigured(): boolean {
  return Boolean((process.env.APITXT_API_KEY || '').trim());
}

/**
 * Formats a validated 10-digit Indian mobile number into APITxT's required country-code format (91XXXXXXXXXX).
 */
export function formatApitxtMobile(tenDigitIndianMobile: string): string {
  const digits = tenDigitIndianMobile.replace(/\D/g, '');
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

/**
 * Dispatches an OTP via APITxT's official POST https://apitxt.com/api/sendOTP endpoint
 * using application/x-www-form-urlencoded parameters (`authkey`, `mobile`, `otp`, `channel`,
 * plus optional `template_id` and `sender` when configured in server env).
 */
export async function sendSmsOtpViaApitxt(params: {
  mobile10: string;
  otp: string;
}): Promise<ApitxtSendOtpResult> {
  const apiKey = (process.env.APITXT_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      requestId: null,
      providerMessage: 'APITXT_API_KEY not configured',
      userError: 'SMS OTP service is not configured yet. Please set APITXT_API_KEY on the server.',
      httpStatus: 503,
    };
  }

  const formattedMobile = formatApitxtMobile(params.mobile10);
  const templateId = (process.env.APITXT_TEMPLATE_ID || '').trim();
  const senderId = (process.env.APITXT_SENDER_ID || '').trim();

  const body = new URLSearchParams({
    authkey: apiKey,
    mobile: formattedMobile,
    otp: params.otp,
    channel: 'sms',
  });

  if (templateId) {
    body.set('template_id', templateId);
  }
  if (senderId) {
    body.set('sender', senderId);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), APITXT_TIMEOUT_MS);

  try {
    const response = await fetch(APITXT_SEND_OTP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    const statusValue = String(parsed?.status || '').toLowerCase();
    const messageValue = typeof parsed?.message === 'string' ? parsed.message.trim() : '';
    const dataObj =
      parsed && typeof parsed.data === 'object' && parsed.data !== null
        ? (parsed.data as Record<string, unknown>)
        : null;
    const requestId =
      dataObj && typeof dataObj.request_id === 'string' && dataObj.request_id.trim()
        ? dataObj.request_id.trim()
        : null;

    if (response.ok && statusValue === 'success') {
      return {
        ok: true,
        requestId,
        providerMessage: messageValue || 'Sms OTP Sent Successfully',
        httpStatus: response.status,
      };
    }

    // Safe error mapping without ever leaking APITXT_API_KEY or raw request body
    let userError = 'Could not send SMS OTP right now. Please try again shortly.';
    if (response.status === 401 || response.status === 403) {
      userError = 'SMS provider authentication failed. Please contact the administrator.';
    } else if (response.status === 402) {
      userError = 'SMS service balance is exhausted. Please contact the administrator.';
    } else if (response.status === 400 || response.status === 422) {
      userError = messageValue
        ? `Unable to send SMS OTP: ${messageValue.slice(0, 140)}`
        : 'SMS delivery rejected by provider. Please verify the mobile number or template configuration.';
    }

    console.error('[PRO MATKA] APITxT OTP dispatch failed:', {
      httpStatus: response.status,
      providerStatus: statusValue || 'unknown',
      providerMessage: messageValue ? messageValue.slice(0, 160) : 'non-json-or-empty',
    });

    return {
      ok: false,
      requestId,
      providerMessage: messageValue || `HTTP ${response.status}`,
      userError,
      httpStatus: response.status,
    };
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.error('[PRO MATKA] APITxT network error:', isAbort ? 'timeout' : 'fetch_failed');
    return {
      ok: false,
      requestId: null,
      providerMessage: isAbort ? 'Provider request timed out' : 'Network error contacting SMS provider',
      userError: 'SMS gateway timed out. Please wait a moment and try again.',
      httpStatus: 504,
    };
  } finally {
    clearTimeout(timeout);
  }
}
