import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

// Password hashing via Node native scrypt (no plaintext storage)
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export const PLAYER_SESSION_COOKIE = 'pm_player_session';
export const ADMIN_SESSION_COOKIE = 'pm_admin_session';
export const PLAYER_SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 days
export const ADMIN_SESSION_MAX_AGE_SECONDS = 24 * 60 * 60; // 24 hours

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return forwardedProto === 'https';
}

function buildCookieString(
  req: Request,
  name: string,
  value: string,
  maxAgeSeconds: number,
  expiresEpochZero = false
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (expiresEpochZero) {
    parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (isSecureRequest(req)) {
    // AI Studio preview runs inside an HTTPS iframe; SameSite=None + Secure + Partitioned ensures reliable cookie delivery
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setSessionCookie(
  req: Request,
  res: Response,
  name: string,
  token: string,
  maxAgeSeconds: number
) {
  res.append('Set-Cookie', buildCookieString(req, name, token, maxAgeSeconds, false));
}

export function clearSessionCookie(req: Request, res: Response, name: string) {
  res.append('Set-Cookie', buildCookieString(req, name, '', 0, true));
}

export function verifyCookieCsrf(req: Request): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  if (String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const origin = String(req.headers.origin || '').trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function generateReferenceId(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  return `${prefix}-${ts}-${rand}`;
}

export function generateOtpCode(): string {
  const num = crypto.randomInt(100000, 1000000);
  return String(num);
}

export function sanitizeMobile(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export function isValidIndianMobile(mobile: string): boolean {
  return /^[6-9]\d{9}$/.test(mobile);
}

export function generateReferralCode(prefix = 'PM'): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix.toUpperCase()}${suffix}`;
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

// Strict SSRF-safe outbound HTTP(S) URL validation for server-side Result API polling
export function isSafeResultApiUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return false;

    // Block localhost, local domains, and numeric-only IPv4 obfuscations
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d+$/.test(host)
    ) {
      return false;
    }

    // Block IPv6 loopback, link-local, unique-local, and IPv4-mapped addresses
    if (host.includes(':')) {
      if (
        host === '::1' ||
        host === '::' ||
        host.startsWith('fc') ||
        host.startsWith('fd') ||
        host.startsWith('fe80') ||
        host.startsWith('::ffff:')
      ) {
        return false;
      }
    }

    // Block private, loopback, link-local, metadata, and CGNAT IPv4 ranges
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const octets = ipv4Match.slice(1).map(Number);
      if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return false;
      const [a, b] = octets;
      if (a === 0 || a === 10 || a === 127) return false;
      if (a === 169 && b === 254) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      if (a === 192 && b === 168) return false;
      if (a === 100 && b >= 64 && b <= 127) return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function maskAccountNumber(accountNumber: string): string {
  const clean = String(accountNumber || '').replace(/\s+/g, '');
  if (clean.length <= 4) return clean;
  return `${'•'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

// Sliding-window in-memory rate limiter for auth, OTP, betting, and payouts
interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

export function createRateLimiter(options: {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  message?: string;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = buckets.get(key);

    if (!bucket || now > bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    bucket.count += 1;
    if (bucket.count > options.maxRequests) {
      const retrySec = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: options.message || 'Too many requests. Please wait a moment and try again.',
      });
    }
    return next();
  };
}

// Periodic cleanup of expired rate limit buckets
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets.entries()) {
    if (now > v.resetAt) buckets.delete(k);
  }
}, 60_000).unref();

export type AdminRole = 'SUPERADMIN' | 'OWNER' | 'ADMIN' | 'FINANCE' | 'SUPPORT';

export function isSuperAdminRole(role: string | null | undefined): boolean {
  return role === 'OWNER' || role === 'SUPERADMIN';
}

export type AdminPermission =
  | 'view_dashboard'
  | 'view_users'
  | 'manage_users'
  | 'adjust_balances'
  | 'manage_markets'
  | 'manage_rates'
  | 'manage_results'
  | 'manage_payments'
  | 'manage_bets'
  | 'manage_settings'
  | 'manage_staff'
  | 'view_audit_logs';

export const DEFAULT_ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  SUPERADMIN: [
    'view_dashboard',
    'view_users',
    'manage_users',
    'adjust_balances',
    'manage_markets',
    'manage_rates',
    'manage_results',
    'manage_payments',
    'manage_bets',
    'manage_settings',
    'manage_staff',
    'view_audit_logs',
  ],
  OWNER: [
    'view_dashboard',
    'view_users',
    'manage_users',
    'adjust_balances',
    'manage_markets',
    'manage_rates',
    'manage_results',
    'manage_payments',
    'manage_bets',
    'manage_settings',
    'manage_staff',
    'view_audit_logs',
  ],
  ADMIN: [
    'view_dashboard',
    'view_users',
    'manage_users',
    'adjust_balances',
    'manage_payments',
    'manage_bets',
    'view_audit_logs',
  ],
  FINANCE: [
    'view_dashboard',
    'view_users',
    'adjust_balances',
    'manage_payments',
    'view_audit_logs',
  ],
  SUPPORT: [
    'view_dashboard',
    'view_users',
    'manage_users',
  ],
};

// Hard ceiling: Support role can NEVER change balances, rates, results, or payment decisions
export const SUPPORT_FORBIDDEN_PERMISSIONS = new Set<AdminPermission>([
  'adjust_balances',
  'manage_rates',
  'manage_results',
  'manage_payments',
  'manage_staff',
  'manage_settings',
]);

export function hasAdminPermission(
  role: AdminRole,
  configuredPermissions: AdminPermission[],
  required: AdminPermission
): boolean {
  if (isSuperAdminRole(role)) return true;
  if (role === 'SUPPORT' && SUPPORT_FORBIDDEN_PERMISSIONS.has(required)) {
    return false;
  }
  return configuredPermissions.includes(required);
}
