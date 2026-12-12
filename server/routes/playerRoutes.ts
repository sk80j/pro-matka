import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  db,
  getAppSetting,
  applyLedgerMutation,
  reserveWithdrawalHold,
  recordAuditLog,
} from '../db.ts';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashToken,
  generateReferenceId,
  generateOtpCode,
  sanitizeMobile,
  isValidIndianMobile,
  maskAccountNumber,
  createRateLimiter,
  PLAYER_SESSION_COOKIE,
  PLAYER_SESSION_MAX_AGE_SECONDS,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  DEFAULT_ROLE_PERMISSIONS,
  SUPPORT_FORBIDDEN_PERMISSIONS,
  isSuperAdminRole,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
  verifyCookieCsrf,
  type AdminRole,
  type AdminPermission,
} from '../security.ts';
import { isApitxtConfigured, sendSmsOtpViaApitxt } from '../apitxt.ts';
import { saveUploadedImage, readConfinedImage, readBrandingAsset } from '../uploads.ts';
import {
  dispatchSecurityLoginNotification,
  getVapidPublicKey,
  isSafePushEndpoint,
  isWebPushConfigured,
} from '../notifications.ts';
import { subscribeLiveResultUpdates, subscribeAppearanceUpdates } from '../liveResultEvents.ts';
import { isDpbossSyncHealthy } from '../resultApiPoller.ts';
import { persistDomainsToPostgres } from '../../src/db/pgPersistence.ts';
import {
  computeMarketAvailability,
  formatResultDisplay,
  getActiveMarketCycleIST,
  getISTNow,
  getRateKeyForGame,
  validateSelection,
  GALI_DISAWAR_ALLOWED_GAMES,
  GALI_DISAWAR_ALLOWED_GAME_LABELS,
  GALI_DISAWAR_DIGIT_MIN_BET,
  GALI_DISAWAR_DIGIT_RATE,
  GALI_DISAWAR_JODI_MIN_BET,
  isGaliDisawarMarketIdentity,
  normalizeGaliDisawarGameType,
  validateGaliDisawarSelection,
  type GameType,
  type MarketStatusComputed,
  type TodayMarketResultState,
} from '../../src/shared/matkaRules.ts';
import {
  DEFAULT_APPEARANCE,
  type BrandingSlot,
  type PublicAppearanceConfig,
  type StoredAppearanceConfig,
} from '../../src/shared/appearanceCatalog.ts';

function getTodayMarketResultState(
  marketId: number,
  dateStr: string,
  isGaliDisawar: boolean
): TodayMarketResultState {
  const row = db
    .prepare(
      `SELECT open_pana, open_digit, close_pana, close_digit, jodi
       FROM market_results
       WHERE market_id = ? AND result_date = ? AND status = 'PUBLISHED'
       LIMIT 1`
    )
    .get(marketId, dateStr) as
    | {
        open_pana: string | null;
        open_digit: string | null;
        close_pana: string | null;
        close_digit: string | null;
        jodi: string | null;
      }
    | undefined;

  if (!row) {
    return { hasOpenResult: false, hasCloseResult: false, hasFinalResult: false };
  }

  if (isGaliDisawar) {
    const hasFinal = Boolean(row.jodi && /^\d{2}$/.test(row.jodi));
    return { hasOpenResult: hasFinal, hasCloseResult: hasFinal, hasFinalResult: hasFinal };
  }

  const hasOpenResult = Boolean(
    (row.open_pana && /^\d{3}$/.test(row.open_pana)) ||
      (row.open_digit && /^\d$/.test(row.open_digit))
  );
  const hasCloseResult = Boolean(
    (row.close_pana && /^\d{3}$/.test(row.close_pana)) ||
      (row.close_digit && /^\d$/.test(row.close_digit)) ||
      (row.jodi && /^\d{2}$/.test(row.jodi))
  );

  return {
    hasOpenResult,
    hasCloseResult,
    hasFinalResult: hasCloseResult,
  };
}

function getBlockedBetResponse(avail: MarketStatusComputed, marketName: string): { error: string; code: string } {
  const code = avail.blockReason || 'MARKET_CLOSED';
  switch (code) {
    case 'TIMING_NOT_SET':
      return {
        code,
        error: `Timing not set for ${marketName}. Betting will open once admin saves opening and closing times.`,
      };
    case 'TIMING_UNAVAILABLE':
      return {
        code,
        error: `Timing unavailable for ${marketName}. Betting is paused until DPBOSS timing sync is available.`,
      };
    case 'RESULT_PUBLISHED':
      return {
        code,
        error: `Result has already been published for ${marketName}. Betting is closed.`,
      };
    case 'MARKET_LOCKED':
      return {
        code,
        error: `${marketName} is locked. Betting is currently closed.`,
      };
    default:
      return {
        code,
        error: `${marketName} is currently closed for betting.`,
      };
  }
}

const VALID_BRANDING_SLOTS: BrandingSlot[] = ['inAppLogo', 'externalAppIcon', 'splashLogo', 'loginBanner'];

export function resolvePublicAppearance(): PublicAppearanceConfig {
  const stored = getAppSetting<StoredAppearanceConfig>('branding_appearance', DEFAULT_APPEARANCE);
  const assets: Record<BrandingSlot, string | null> = {
    inAppLogo: null,
    externalAppIcon: null,
    splashLogo: null,
    loginBanner: null,
  };
  for (const slot of VALID_BRANDING_SLOTS) {
    const fn = stored.assets?.[slot];
    const asset = readBrandingAsset(slot, fn);
    if (asset) {
      assets[slot] = `/api/branding/asset/${slot}?v=${encodeURIComponent(asset.sha256.slice(0, 12))}`;
    }
  }
  return {
    themeId: stored.themeId || DEFAULT_APPEARANCE.themeId,
    headingFontId: stored.headingFontId || DEFAULT_APPEARANCE.headingFontId,
    bodyFontId: stored.bodyFontId || DEFAULT_APPEARANCE.bodyFontId,
    fontScale: stored.fontScale || DEFAULT_APPEARANCE.fontScale,
    assets,
    updatedAt: stored.updatedAt || null,
  };
}

export interface AuthedUser {
  id: number;
  public_id: string;
  name: string;
  mobile: string;
  mobile_verified: number;
  balance_points: number;
  held_points?: number;
  admin_id?: number | null;
  referral_code_used?: string | null;
  status: string;
  blocked_reason: string | null;
  preferred_language: string;
  preferred_theme?: string | null;
  bank_holder_name: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  upi_id: string | null;
  created_at: string;
}

declare global {
  namespace Express {
    interface Request {
      playerUser?: AuthedUser;
      sessionTokenHash?: string;
    }
  }
}

export function requirePlayerAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  let token = '';
  let fromCookie = false;

  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req);
    if (cookies[PLAYER_SESSION_COOKIE]) {
      token = cookies[PLAYER_SESSION_COOKIE].trim();
      fromCookie = true;
    }
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  if (fromCookie && !verifyCookieCsrf(req)) {
    return res.status(403).json({ error: 'Cross-site request rejected. Please refresh and try again.' });
  }

  const tokenHash = hashToken(token);
  const session = db
    .prepare(
      `SELECT subject_id, expires_at FROM sessions
       WHERE token_hash = ? AND subject_type = 'USER' AND expires_at > datetime('now')`
    )
    .get(tokenHash) as { subject_id: number; expires_at: string } | undefined;

  if (!session) {
    if (fromCookie) {
      clearSessionCookie(req, res, PLAYER_SESSION_COOKIE);
    }
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }

  const user = db
    .prepare(
      `SELECT id, public_id, name, mobile, mobile_verified, balance_points,
              COALESCE(held_points, 0) as held_points, admin_id, referral_code_used,
              status, blocked_reason, preferred_language, preferred_theme,
              bank_holder_name, bank_name, bank_account_number, bank_ifsc, upi_id, created_at
       FROM users WHERE id = ?`
    )
    .get(session.subject_id) as AuthedUser | undefined;

  if (!user) {
    if (fromCookie) {
      clearSessionCookie(req, res, PLAYER_SESSION_COOKIE);
    }
    return res.status(401).json({ error: 'Account not found.' });
  }
  if (user.status === 'BLOCKED') {
    if (fromCookie) {
      clearSessionCookie(req, res, PLAYER_SESSION_COOKIE);
    }
    return res.status(403).json({
      error: user.blocked_reason
        ? `Account suspended: ${user.blocked_reason}`
        : 'Your account has been suspended. Please contact support.',
    });
  }

  req.playerUser = user;
  req.sessionTokenHash = tokenHash;
  return next();
}

type AppUserRole = 'user' | 'admin' | 'superadmin';

function resolveVerifiedAdminRoleForUser(req: Request, userMobile: string): AppUserRole {
  const cookies = parseCookies(req);
  const adminToken = (cookies[ADMIN_SESSION_COOKIE] || '').trim();
  if (!adminToken) return 'user';
  const adminSession = db
    .prepare(
      `SELECT subject_id FROM sessions
       WHERE token_hash = ? AND subject_type = 'ADMIN' AND expires_at > datetime('now')`
    )
    .get(hashToken(adminToken)) as { subject_id: number } | undefined;
  if (!adminSession) return 'user';

  const adminRow = db
    .prepare(`SELECT mobile, role, is_active FROM admin_users WHERE id = ?`)
    .get(adminSession.subject_id) as { mobile: string; role: AdminRole; is_active: number } | undefined;

  if (!adminRow || !adminRow.is_active || adminRow.mobile !== userMobile) {
    return 'user';
  }
  return isSuperAdminRole(adminRow.role) ? 'superadmin' : 'admin';
}

function serializeUser(u: AuthedUser, role: AppUserRole = 'user') {
  const heldPoints = Number(u.held_points || 0);
  const availableBalancePoints = Math.max(0, u.balance_points - heldPoints);
  return {
    id: u.id,
    publicId: u.public_id,
    name: u.name,
    mobile: u.mobile,
    role,
    mobileVerified: Boolean(u.mobile_verified),
    balancePoints: u.balance_points,
    heldPoints,
    availableBalancePoints,
    adminId: u.admin_id ?? null,
    referralCodeUsed: u.referral_code_used ?? null,
    status: u.status,
    preferredLanguage: u.preferred_language,
    bankDetails: u.bank_account_number
      ? {
          holderName: u.bank_holder_name || '',
          bankName: u.bank_name || '',
          accountNumberMasked: maskAccountNumber(u.bank_account_number),
          ifsc: u.bank_ifsc || '',
          upiId: u.upi_id || '',
          hasBankDetails: true,
        }
      : {
          holderName: u.bank_holder_name || '',
          bankName: u.bank_name || '',
          accountNumberMasked: '',
          ifsc: u.bank_ifsc || '',
          upiId: u.upi_id || '',
          hasBankDetails: false,
        },
    createdAt: u.created_at,
  };
}

function sanitizePublicUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return '';
  } catch {
    return '';
  }
}

export function createPlayerRouter() {
  const router = express.Router();

  const authLimiter = createRateLimiter({
    keyPrefix: 'player_auth',
    windowMs: 60_000,
    maxRequests: 20,
    message: 'Too many authentication attempts. Please wait one minute.',
  });

  const otpSendLimiter = createRateLimiter({
    keyPrefix: 'player_otp_send',
    windowMs: 10 * 60_000,
    maxRequests: 10,
    message: 'Too many OTP requests from this network. Please wait a few minutes and try again.',
  });

  const otpVerifyLimiter = createRateLimiter({
    keyPrefix: 'player_otp_verify',
    windowMs: 10 * 60_000,
    maxRequests: 20,
    message: 'Too many verification attempts. Please wait a few minutes and try again.',
  });

  const betLimiter = createRateLimiter({
    keyPrefix: 'player_bet',
    windowMs: 10_000,
    maxRequests: 15,
    message: 'Please wait a moment before submitting another bet.',
  });

  const OTP_RESEND_COOLDOWN_SECONDS = 60;
  const OTP_MAX_SENDS_PER_HOUR = 5;
  const OTP_MAX_VERIFY_ATTEMPTS = 5;
  const OTP_EXPIRES_IN_SECONDS = 300;
  const REGISTER_TOKEN_EXPIRES_IN_SECONDS = 600;

  // 1. Public App Configuration
  router.get('/config/public', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const upiConfig = getAppSetting<{
      upiId: string;
      payeeName: string;
      instructions: string;
      qrFilename: string | null;
      updatedAt: string | null;
    }>('manual_upi_config', {
      upiId: '',
      payeeName: 'PRO MATKA',
      instructions:
        'Pay via any UPI app, then enter your UTR / transaction ID and upload the payment screenshot for admin verification.',
      qrFilename: null,
      updatedAt: null,
    });

    const hasQrImage = Boolean(upiConfig.qrFilename && readConfinedImage('qr', upiConfig.qrFilename));
    const isConfigured = Boolean((upiConfig.upiId || '').trim() || hasQrImage);

    const featureFlags = getAppSetting<{ depositsEnabled: boolean; withdrawalsEnabled: boolean }>('feature_flags', {
      depositsEnabled: true,
      withdrawalsEnabled: true,
    });

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      appName: 'PRO MATKA',
      minBetPoints: getAppSetting<number>('min_bet_points', 10),
      maxBetPoints: getAppSetting<number>('max_bet_points', 50000),
      defaultLockMinutesBefore: getAppSetting<number>('default_lock_minutes_before', 20),
      minDepositPoints: getAppSetting<number>('min_deposit_points', 200),
      minWithdrawalPoints: getAppSetting<number>('min_withdrawal_points', 500),
      featureFlags: {
        depositsEnabled: featureFlags.depositsEnabled !== false,
        withdrawalsEnabled: featureFlags.withdrawalsEnabled !== false,
      },
      suggestedDeposits: getAppSetting<number[]>('suggested_deposits', [200, 500, 1000, 2000]),
      supportUrl: getAppSetting<string>('support_url', 'https://wa.me/919999999999'),
      supportLabel: getAppSetting<string>('support_label', 'Official PRO MATKA Concierge'),
      supportHours: getAppSetting<string>('support_hours', '9:00 AM – 11:30 PM IST'),
      supportEmail: getAppSetting<string>('support_email', ''),
      telegramUrl: sanitizePublicUrl(getAppSetting<string>('telegram_url', '')),
      whatsappUrl: sanitizePublicUrl(getAppSetting<string>('whatsapp_url', 'https://wa.me/919999999999')),
      homeNotice: getAppSetting<string>('home_notice', ''),
      homeNoticeHi: getAppSetting<string>('home_notice_hi', ''),
      announcementTicker: getAppSetting<string>('announcement_ticker', ''),
      announcementTickerHi: getAppSetting<string>('announcement_ticker_hi', ''),
      termsContent: getAppSetting<string>('terms_content', ''),
      privacyContent: getAppSetting<string>('privacy_content', ''),
      gameRulesContent: getAppSetting<string>('game_rules_content', ''),
      visibleSections: getAppSetting<Record<string, boolean>>('visible_sections', {
        quick_actions: true,
        notice_banner: true,
        starline_banner: true,
        main_markets: true,
      }),
      languages: getAppSetting<Array<{ code: string; name: string; nativeName: string; enabled: boolean }>>('languages', [
        { code: 'en', name: 'English', nativeName: 'English', enabled: true },
        { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', enabled: true },
      ]),
      manualUpi: {
        configured: isConfigured,
        upiId: upiConfig.upiId || '',
        payeeName: upiConfig.payeeName || 'PRO MATKA',
        instructions: upiConfig.instructions || '',
        hasQrImage,
        qrImageUrl: hasQrImage
          ? `/api/payment/qr-image?v=${encodeURIComponent(upiConfig.updatedAt || upiConfig.qrFilename || '1')}`
          : null,
      },
      appearance: resolvePublicAppearance(),
      smsOtpEnabled: isApitxtConfigured(),
      dailyResetTime: getAppSetting<string>('auto_result_schedule_time', '01:00'),
      serverTime: (() => {
        const now = getISTNow();
        const cycle = getActiveMarketCycleIST(getAppSetting<string>('auto_result_schedule_time', '01:00'));
        return {
          ...now,
          marketDate: cycle.marketDate,
          isBeforeDailyReset: cycle.isBeforeDailyReset,
          resetTimeHHMM: cycle.resetTimeHHMM,
        };
      })(),
    });
  });

  // Public referral code validation helper (rate-limited, non-sensitive)
  router.get('/referral/:code', authLimiter, (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,24}$/.test(code)) {
      return res.json({ valid: false });
    }
    const admin = db
      .prepare(`SELECT name, referral_code FROM admin_users WHERE UPPER(referral_code) = ? AND is_active = 1`)
      .get(code) as { name: string; referral_code: string } | undefined;
    if (!admin) {
      return res.json({ valid: false });
    }
    return res.json({ valid: true, referralCode: admin.referral_code, adminName: admin.name });
  });

  // Public admin-configured branding asset (in-app logo, external icon, splash logo, login banner)
  router.get('/branding/asset/:slot', (req, res) => {
    const slot = String(req.params.slot || '') as BrandingSlot;
    if (!VALID_BRANDING_SLOTS.includes(slot)) {
      return res.status(404).json({ error: 'Unknown branding asset slot.' });
    }
    const stored = getAppSetting<StoredAppearanceConfig>('branding_appearance', DEFAULT_APPEARANCE);
    const filename = stored.assets?.[slot] || null;
    const img = readBrandingAsset(slot, filename);
    if (!img) {
      return res.status(404).json({ error: 'Custom asset not configured.' });
    }
    res.setHeader('Content-Type', img.mimeType);
    res.setHeader('ETag', `"${img.sha256.slice(0, 16)}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(img.buffer);
  });

  // Public admin-configured UPI QR code image
  router.get('/payment/qr-image', (_req, res) => {
    const upiConfig = getAppSetting<{ qrFilename?: string | null }>('manual_upi_config', {});
    if (!upiConfig.qrFilename) {
      return res.status(404).json({ error: 'QR code image has not been uploaded yet.' });
    }
    const img = readConfinedImage('qr', upiConfig.qrFilename);
    if (!img) {
      return res.status(404).json({ error: 'QR code image not found.' });
    }
    res.setHeader('Content-Type', img.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(img.buffer);
  });

  // 2A. Send SMS OTP via APITxT (Server-side only; allowed strictly for Forgot Password recovery)
  router.post('/auth/otp/send', otpSendLimiter, async (req, res) => {
    try {
      const mobile = sanitizeMobile(req.body?.mobile);
      const rawPurpose = String(req.body?.purpose || '').trim().toUpperCase();
      const purpose = rawPurpose === 'RESET_PASSWORD' ? 'RESET_PASSWORD' : null;

      if (!isValidIndianMobile(mobile)) {
        return res.status(400).json({ error: 'Enter a valid 10-digit mobile number starting with 6–9.' });
      }
      if (!purpose) {
        return res.status(400).json({
          error: 'SMS OTP is only required for Forgot Password account recovery. New accounts register directly without OTP.',
          code: 'OTP_RESET_ONLY',
        });
      }

      const existingUser = db
        .prepare(`SELECT id, status, blocked_reason FROM users WHERE mobile = ?`)
        .get(mobile) as { id: number; status: string; blocked_reason: string | null } | undefined;

      if (!existingUser) {
        return res.status(404).json({
          error: 'No account found for this mobile number. Please create an account first.',
        });
      }
      if (existingUser.status === 'BLOCKED') {
        return res.status(403).json({
          error: existingUser.blocked_reason
            ? `Account suspended: ${existingUser.blocked_reason}`
            : 'Your account has been suspended. Please contact support.',
        });
      }

      // Enforce per-mobile resend cooldown (60 seconds)
      const latestRow = db
        .prepare(
          `SELECT CAST((julianday('now') - julianday(created_at)) * 86400 AS INTEGER) AS elapsed_sec
           FROM otp_codes
           WHERE mobile = ?
           ORDER BY id DESC
           LIMIT 1`
        )
        .get(mobile) as { elapsed_sec: number } | undefined;

      if (latestRow && typeof latestRow.elapsed_sec === 'number' && latestRow.elapsed_sec < OTP_RESEND_COOLDOWN_SECONDS) {
        const retryAfterSeconds = Math.max(1, OTP_RESEND_COOLDOWN_SECONDS - latestRow.elapsed_sec);
        res.setHeader('Retry-After', String(retryAfterSeconds));
        return res.status(429).json({
          error: `Please wait ${retryAfterSeconds} seconds before requesting another OTP.`,
          retryAfterSeconds,
          code: 'OTP_COOLDOWN',
        });
      }

      // Enforce per-mobile hourly SMS limit (max 5 OTPs per hour)
      const hourlyCountRow = db
        .prepare(
          `SELECT COUNT(*) AS c
           FROM otp_codes
           WHERE mobile = ? AND created_at > datetime('now', '-1 hour')`
        )
        .get(mobile) as { c: number };

      if (hourlyCountRow.c >= OTP_MAX_SENDS_PER_HOUR) {
        return res.status(429).json({
          error: 'Maximum OTP requests reached for this number. Please try again after 1 hour.',
          code: 'OTP_HOURLY_LIMIT',
        });
      }

      // Generate 6-digit cryptographic OTP and dispatch via APITxT server-side
      const otp = generateOtpCode();
      const delivery = await sendSmsOtpViaApitxt({ mobile10: mobile, otp });

      if (!delivery.ok) {
        const statusCode = delivery.httpStatus === 503 ? 503 : delivery.httpStatus === 504 ? 504 : 502;
        return res.status(statusCode).json({
          error: delivery.userError || 'Could not send SMS OTP. Please try again shortly.',
          code: delivery.httpStatus === 503 ? 'SMS_NOT_CONFIGURED' : 'SMS_DELIVERY_FAILED',
        });
      }

      // Store ONLY the salted scrypt hash of the OTP, invalidating any earlier active code for this mobile+purpose
      const codeHash = hashPassword(otp);
      const persistOtp = db.transaction(() => {
        db.prepare(
          `UPDATE otp_codes SET consumed = 1 WHERE mobile = ? AND purpose = ? AND consumed = 0`
        ).run(mobile, purpose);

        db.prepare(
          `INSERT INTO otp_codes (
            mobile, purpose, code_hash, attempts, consumed, expires_at, provider_request_id, ip_address
          ) VALUES (?, ?, ?, 0, 0, datetime('now', '+5 minutes'), ?, ?)`
        ).run(mobile, purpose, codeHash, delivery.requestId, req.ip || null);
      });
      persistOtp.immediate();

      recordAuditLog({
        actorType: 'SYSTEM',
        actorId: 'APITXT_OTP',
        actorName: 'SMS OTP Service',
        actorRole: 'SYSTEM',
        action: 'OTP_SENT',
        targetType: 'MOBILE',
        targetId: `******${mobile.slice(-4)}`,
        details: { purpose, providerRequestId: delivery.requestId },
        ipAddress: req.ip,
      });

      return res.json({
        success: true,
        mobile,
        purpose,
        resendAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
        expiresInSeconds: OTP_EXPIRES_IN_SECONDS,
        message: `A 6-digit verification code has been sent via SMS to +91 ${mobile.slice(0, 2)}******${mobile.slice(-2)}.`,
      });
    } catch (err) {
      console.error('[PRO MATKA] Send OTP error:', err);
      return res.status(500).json({ error: 'Unable to send verification code. Please try again.' });
    }
  });

  // 2B. Verify SMS OTP (Strictly for RESET_PASSWORD recovery; issues a single-use server verificationToken)
  router.post('/auth/otp/verify', otpVerifyLimiter, (req, res) => {
    try {
      const mobile = sanitizeMobile(req.body?.mobile);
      const rawPurpose = String(req.body?.purpose || '').trim().toUpperCase();
      const purpose = rawPurpose === 'RESET_PASSWORD' ? 'RESET_PASSWORD' : null;
      const otp = String(req.body?.otp || '').replace(/\D/g, '');

      if (!isValidIndianMobile(mobile)) {
        return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
      }
      if (!purpose) {
        return res.status(400).json({
          error: 'SMS OTP verification is exclusively for Forgot Password recovery.',
          code: 'OTP_RESET_ONLY',
        });
      }
      if (!/^\d{6}$/.test(otp)) {
        return res.status(400).json({ error: 'Enter the 6-digit verification code sent to your mobile.' });
      }

      const otpRow = db
        .prepare(
          `SELECT id, code_hash, attempts, consumed,
                  CASE WHEN expires_at <= datetime('now') THEN 1 ELSE 0 END AS is_expired
           FROM otp_codes
           WHERE mobile = ? AND purpose = ? AND consumed = 0
           ORDER BY id DESC
           LIMIT 1`
        )
        .get(mobile, purpose) as
        | { id: number; code_hash: string; attempts: number; consumed: number; is_expired: number }
        | undefined;

      if (!otpRow) {
        return res.status(400).json({
          error: 'No active verification code found. Please tap "Send OTP" to request a new code.',
          code: 'OTP_NOT_FOUND',
        });
      }

      if (otpRow.is_expired) {
        db.prepare(`UPDATE otp_codes SET consumed = 1 WHERE id = ?`).run(otpRow.id);
        return res.status(400).json({
          error: 'This verification code has expired. Please request a new OTP.',
          code: 'OTP_EXPIRED',
        });
      }

      if (otpRow.attempts >= OTP_MAX_VERIFY_ATTEMPTS) {
        db.prepare(`UPDATE otp_codes SET consumed = 1 WHERE id = ?`).run(otpRow.id);
        return res.status(429).json({
          error: 'Too many incorrect attempts. Please request a new verification code.',
          code: 'OTP_LOCKED',
        });
      }

      const isMatch = verifyPassword(otp, otpRow.code_hash);
      if (!isMatch) {
        const nextAttempts = otpRow.attempts + 1;
        const locked = nextAttempts >= OTP_MAX_VERIFY_ATTEMPTS;
        db.prepare(`UPDATE otp_codes SET attempts = ?, consumed = ? WHERE id = ?`).run(
          nextAttempts,
          locked ? 1 : 0,
          otpRow.id
        );

        if (locked) {
          return res.status(429).json({
            error: 'Maximum incorrect attempts reached. This code is locked—please request a new OTP.',
            code: 'OTP_LOCKED',
            attemptsRemaining: 0,
          });
        }

        const remaining = OTP_MAX_VERIFY_ATTEMPTS - nextAttempts;
        return res.status(400).json({
          error: `Incorrect OTP code. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`,
          code: 'OTP_INVALID',
          attemptsRemaining: remaining,
        });
      }

      // Issue a single-use server verification token bound strictly to this mobile number & purpose
      const verifyTx = db.transaction(() => {
        if (purpose === 'RESET_PASSWORD') {
          const user = db.prepare(`SELECT id, status, blocked_reason FROM users WHERE mobile = ?`).get(mobile) as
            | { id: number; status: string; blocked_reason: string | null }
            | undefined;
          if (!user) {
            throw new Error('USER_NOT_FOUND');
          }
          if (user.status === 'BLOCKED') {
            throw new Error(
              user.blocked_reason
                ? `BLOCKED:${user.blocked_reason}`
                : 'BLOCKED:Your account has been suspended. Please contact support.'
            );
          }
        }

        const verificationToken = generateSessionToken();
        const verificationTokenHash = hashToken(verificationToken);

        const updated = db
          .prepare(
            `UPDATE otp_codes
             SET consumed = 1,
                 verified_at = datetime('now'),
                 verified_token_hash = ?,
                 verified_expires_at = datetime('now', '+10 minutes')
             WHERE id = ? AND consumed = 0`
          )
          .run(verificationTokenHash, otpRow.id);

        if (updated.changes !== 1) {
          throw new Error('OTP_ALREADY_USED');
        }
        return verificationToken;
      });

      try {
        const verificationToken = verifyTx.immediate();
        return res.json({
          verified: true,
          mobile,
          purpose,
          verificationToken,
          expiresInSeconds: REGISTER_TOKEN_EXPIRES_IN_SECONDS,
          message:
            purpose === 'RESET_PASSWORD'
              ? 'Mobile number verified. Enter your new password below.'
              : 'Mobile number verified. Complete your password below to create your account.',
        });
      } catch (txErr: unknown) {
        const msg = txErr instanceof Error ? txErr.message : '';
        if (msg === 'OTP_ALREADY_USED') {
          return res.status(400).json({ error: 'This verification code has already been used. Please request a new OTP.' });
        }
        if (msg === 'USER_NOT_FOUND') {
          return res.status(404).json({ error: 'Account not found for this mobile number.' });
        }
        if (msg.startsWith('BLOCKED:')) {
          return res.status(403).json({ error: msg.slice(8) });
        }
        throw txErr;
      }
    } catch (err) {
      console.error('[PRO MATKA] Verify OTP error:', err);
      return res.status(500).json({ error: 'OTP verification failed. Please try again.' });
    }
  });

  // 2D. Reset Password (Requires Server-Verified RESET_PASSWORD SMS OTP Token + New Password)
  router.post('/auth/password-reset', authLimiter, async (req, res) => {
    try {
      const mobile = sanitizeMobile(req.body?.mobile);
      const password = String(req.body?.password || '');
      const confirmPassword = String(req.body?.confirmPassword ?? '');
      const verificationToken = String(req.body?.verificationToken || '').trim();

      if (!isValidIndianMobile(mobile)) {
        return res.status(400).json({ error: 'Enter a valid 10-digit mobile number starting with 6–9.' });
      }
      if (!verificationToken || verificationToken.length < 32) {
        return res.status(403).json({
          error: 'Please verify your mobile number via SMS OTP before resetting your password.',
          code: 'OTP_VERIFICATION_REQUIRED',
        });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      }
      if (password !== confirmPassword) {
        return res.status(400).json({ error: 'New password and confirm password do not match.' });
      }

      const passwordHash = hashPassword(password);
      const verificationTokenHash = hashToken(verificationToken);

      const resetTx = db.transaction(() => {
        const user = db.prepare(`SELECT id, name, status, blocked_reason FROM users WHERE mobile = ?`).get(mobile) as
          | { id: number; name: string; status: string; blocked_reason: string | null }
          | undefined;

        if (!user) {
          throw new Error('USER_NOT_FOUND');
        }
        if (user.status === 'BLOCKED') {
          throw new Error(
            user.blocked_reason
              ? `BLOCKED:${user.blocked_reason}`
              : 'BLOCKED:Your account has been suspended. Please contact support.'
          );
        }

        // Verify and atomically consume the single-use RESET_PASSWORD OTP verification token
        const verifiedOtp = db
          .prepare(
            `SELECT id FROM otp_codes
             WHERE mobile = ?
               AND purpose = 'RESET_PASSWORD'
               AND verified_token_hash = ?
               AND verified_at IS NOT NULL
               AND verified_expires_at > datetime('now')
             LIMIT 1`
          )
          .get(mobile, verificationTokenHash) as { id: number } | undefined;

        if (!verifiedOtp) {
          throw new Error('OTP_VERIFICATION_INVALID');
        }

        db.prepare(`UPDATE otp_codes SET verified_token_hash = NULL WHERE id = ?`).run(verifiedOtp.id);

        db.prepare(
          `UPDATE users
           SET password_hash = ?, mobile_verified = 1, updated_at = datetime('now')
           WHERE id = ?`
        ).run(passwordHash, user.id);

        // Revoke all existing sessions for security after a password reset
        db.prepare(`DELETE FROM sessions WHERE subject_type = 'USER' AND subject_id = ?`).run(user.id);

        return user;
      });

      let updatedUser: { id: number; name: string; status: string; blocked_reason: string | null };
      try {
        updatedUser = resetTx.immediate();
      } catch (txErr: unknown) {
        const msg = txErr instanceof Error ? txErr.message : '';
        if (msg === 'USER_NOT_FOUND') {
          return res.status(404).json({ error: 'Account not found for this mobile number.' });
        }
        if (msg.startsWith('BLOCKED:')) {
          return res.status(403).json({ error: msg.slice(8) });
        }
        if (msg === 'OTP_VERIFICATION_INVALID') {
          return res.status(403).json({
            error: 'Phone verification expired or invalid. Please verify your mobile number with a fresh SMS OTP.',
            code: 'OTP_VERIFICATION_REQUIRED',
          });
        }
        throw txErr;
      }

      recordAuditLog({
        actorType: 'USER',
        actorId: updatedUser.id,
        actorName: updatedUser.name,
        actorRole: 'PLAYER',
        action: 'USER_PASSWORD_RESET',
        targetType: 'USER',
        targetId: updatedUser.id,
        details: { mobileLast4: mobile.slice(-4), otpVerified: true },
        ipAddress: req.ip,
      });

      await persistDomainsToPostgres(['auth', 'logs']);

      return res.json({
        success: true,
        message: 'Your password has been updated. Please sign in with your mobile number and new password.',
      });
    } catch (err) {
      console.error('[PRO MATKA] Password reset error:', err);
      return res.status(500).json({ error: 'Unable to reset password. Please try again.' });
    }
  });

  // 2C. Streamlined Direct Registration (Full Name, Mobile Number, Password, Confirm Password — NO SMS OTP required)
  router.post('/auth/register', authLimiter, async (req, res) => {
    try {
      const rawName = String(req.body?.name || '').trim();
      const mobile = sanitizeMobile(req.body?.mobile);
      const password = String(req.body?.password || '');
      const confirmPassword = String(req.body?.confirmPassword ?? '');

      if (!rawName || rawName.length < 2 || rawName.length > 60) {
        return res.status(400).json({ error: 'Enter your full name (2 to 60 characters).' });
      }
      if (!isValidIndianMobile(mobile)) {
        return res.status(400).json({ error: 'Enter a valid 10-digit mobile number starting with 6–9.' });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      }
      if (password !== confirmPassword) {
        return res.status(400).json({ error: 'Password and confirm password do not match.' });
      }

      const name = rawName;
      const passwordHash = hashPassword(password);
      const publicId = `PM${crypto.randomInt(100000, 999999)}`;

      const registerTx = db.transaction(() => {
        const exists = db.prepare(`SELECT id FROM users WHERE mobile = ?`).get(mobile);
        if (exists) {
          throw new Error('MOBILE_EXISTS');
        }

        const info = db
          .prepare(
            `INSERT INTO users (public_id, name, mobile, password_hash, mobile_verified, balance_points, held_points, admin_id, referral_code_used, status)
             VALUES (?, ?, ?, ?, 1, 0, 0, NULL, NULL, 'ACTIVE')`
          )
          .run(publicId, name, mobile, passwordHash);

        const userId = Number(info.lastInsertRowid);
        const token = generateSessionToken();
        const tokenHash = hashToken(token);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

        db.prepare(
          `INSERT INTO sessions (token_hash, subject_type, subject_id, ip_address, user_agent, expires_at)
           VALUES (?, 'USER', ?, ?, ?, ?)`
        ).run(tokenHash, userId, req.ip || null, req.headers['user-agent'] || null, expiresAt);

        const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as AuthedUser;
        return { userId, token, user };
      });

      let created: { userId: number; token: string; user: AuthedUser };
      try {
        created = registerTx.immediate();
      } catch (txErr: unknown) {
        const msg = txErr instanceof Error ? txErr.message : '';
        if (msg === 'MOBILE_EXISTS') {
          return res.status(409).json({
            error: 'An account with this mobile number already exists. Please sign in.',
          });
        }
        throw txErr;
      }

      recordAuditLog({
        actorType: 'USER',
        actorId: created.userId,
        actorName: name,
        actorRole: 'PLAYER',
        action: 'USER_REGISTERED',
        targetType: 'USER',
        targetId: created.userId,
        details: {
          publicId,
          mobileLast4: mobile.slice(-4),
          directRegistration: true,
        },
        ipAddress: req.ip,
      });

      // Persist durably to Cloud SQL PostgreSQL before responding
      await persistDomainsToPostgres(['auth', 'logs']);

      setSessionCookie(req, res, PLAYER_SESSION_COOKIE, created.token, PLAYER_SESSION_MAX_AGE_SECONDS);
      return res.status(201).json({
        token: created.token,
        user: serializeUser(created.user),
      });
    } catch (err) {
      console.error('[PRO MATKA] Register error:', err);
      return res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
  });

  // 3. Unified Role-Aware Login with Mobile Number + Password (No SMS/OTP)
  router.post('/auth/login', authLimiter, (req, res) => {
    try {
      const mobile = sanitizeMobile(req.body?.mobile);
      const password = String(req.body?.password || '');

      if (!isValidIndianMobile(mobile)) {
        return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
      }
      if (!password) {
        return res.status(400).json({ error: 'Please enter your password.' });
      }

      // Check active Admin / SuperAdmin credentials first so privileged users can sign in cleanly from the main Login page
      const envPasscode = (process.env.ADMIN_OWNER_PASSCODE || '').trim();
      const envMobile = sanitizeMobile(process.env.ADMIN_OWNER_MOBILE || '9999999999');

      let matchedAdmin = db
        .prepare(`SELECT * FROM admin_users WHERE mobile = ?`)
        .get(mobile) as
        | {
            id: number;
            public_id: string;
            name: string;
            mobile: string;
            password_hash: string;
            role: AdminRole;
            permissions_json: string;
            is_active: number;
            referral_code: string | null;
            allocated_points: number;
            used_points: number;
            min_bet_points: number;
            max_bet_points: number;
          }
        | undefined;

      let adminPasswordValid = false;
      if (envPasscode && mobile === envMobile) {
        const a = Buffer.from(password);
        const b = Buffer.from(envPasscode);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          adminPasswordValid = true;
          if (!matchedAdmin) {
            const publicId = 'ADM-OWNER';
            const hash = hashPassword(envPasscode);
            const info = db
              .prepare(
                `INSERT INTO admin_users (public_id, name, mobile, password_hash, role, permissions_json, is_active)
                 VALUES (?, 'Platform Owner', ?, ?, 'OWNER', ?, 1)`
              )
              .run(publicId, mobile, hash, JSON.stringify(DEFAULT_ROLE_PERMISSIONS.OWNER));
            matchedAdmin = db.prepare(`SELECT * FROM admin_users WHERE id = ?`).get(Number(info.lastInsertRowid)) as typeof matchedAdmin;
          }
        }
      }

      if (!adminPasswordValid && matchedAdmin && matchedAdmin.is_active) {
        adminPasswordValid = verifyPassword(password, matchedAdmin.password_hash);
      }

      if (adminPasswordValid && matchedAdmin) {
        if (!matchedAdmin.is_active) {
          return res.status(403).json({ error: 'This administrator account has been disabled.' });
        }

        const adminToken = generateSessionToken();
        const adminTokenHash = hashToken(adminToken);
        const adminExpiresAt = new Date(Date.now() + ADMIN_SESSION_MAX_AGE_SECONDS * 1000).toISOString();

        db.prepare(
          `INSERT INTO sessions (token_hash, subject_type, subject_id, ip_address, user_agent, expires_at)
           VALUES (?, 'ADMIN', ?, ?, ?, ?)`
        ).run(adminTokenHash, matchedAdmin.id, req.ip || null, req.headers['user-agent'] || null, adminExpiresAt);

        setSessionCookie(req, res, ADMIN_SESSION_COOKIE, adminToken, ADMIN_SESSION_MAX_AGE_SECONDS);

        let adminPerms: AdminPermission[] = DEFAULT_ROLE_PERMISSIONS[matchedAdmin.role] || [];
        try {
          adminPerms = JSON.parse(matchedAdmin.permissions_json);
        } catch {
          adminPerms = DEFAULT_ROLE_PERMISSIONS[matchedAdmin.role] || [];
        }
        if (matchedAdmin.role === 'SUPPORT') {
          adminPerms = adminPerms.filter((p) => !SUPPORT_FORBIDDEN_PERMISSIONS.has(p));
        }
        if (matchedAdmin.role === 'ADMIN') {
          const allowed = new Set<AdminPermission>(DEFAULT_ROLE_PERMISSIONS.ADMIN);
          adminPerms = adminPerms.filter((p) => allowed.has(p));
        }

        const normalizedRole: AppUserRole = isSuperAdminRole(matchedAdmin.role) ? 'superadmin' : 'admin';
        const adminProfile = {
          id: matchedAdmin.id,
          publicId: matchedAdmin.public_id,
          name: matchedAdmin.name,
          mobile: matchedAdmin.mobile,
          role: matchedAdmin.role,
          isSuperAdmin: isSuperAdminRole(matchedAdmin.role),
          permissions: adminPerms,
          referralCode: matchedAdmin.referral_code || null,
          allocatedPoints: matchedAdmin.allocated_points ?? 0,
          usedPoints: matchedAdmin.used_points ?? 0,
          availablePoints: Math.max(0, (matchedAdmin.allocated_points ?? 0) - (matchedAdmin.used_points ?? 0)),
          minBetPoints: matchedAdmin.min_bet_points ?? 10,
          maxBetPoints: matchedAdmin.max_bet_points ?? 50000,
        };

        // If this admin also has an active player account on the same mobile, issue both sessions
        const pairedUser = db.prepare(`SELECT * FROM users WHERE mobile = ?`).get(mobile) as
          | (AuthedUser & { password_hash: string })
          | undefined;

        if (pairedUser && pairedUser.status !== 'BLOCKED') {
          const playerToken = generateSessionToken();
          const playerTokenHash = hashToken(playerToken);
          const playerExpiresAt = new Date(Date.now() + PLAYER_SESSION_MAX_AGE_SECONDS * 1000).toISOString();
          const sessionInsert = db
            .prepare(
              `INSERT INTO sessions (token_hash, subject_type, subject_id, ip_address, user_agent, expires_at)
               VALUES (?, 'USER', ?, ?, ?, ?)`
            )
            .run(playerTokenHash, pairedUser.id, req.ip || null, req.headers['user-agent'] || null, playerExpiresAt);

          try {
            dispatchSecurityLoginNotification({
              userId: pairedUser.id,
              sessionId: Number(sessionInsert.lastInsertRowid),
              userAgent: String(req.headers['user-agent'] || ''),
            });
          } catch (notifyErr) {
            console.error('[PRO MATKA] Non-fatal login confirmation notification error:', notifyErr);
          }

          setSessionCookie(req, res, PLAYER_SESSION_COOKIE, playerToken, PLAYER_SESSION_MAX_AGE_SECONDS);
          return res.json({
            token: playerToken,
            user: serializeUser(pairedUser, normalizedRole),
            adminToken,
            admin: adminProfile,
            role: normalizedRole,
          });
        }

        // Pure Admin / SuperAdmin account without a player account -> route directly into Admin Panel
        return res.json({
          adminOnly: true,
          adminToken,
          admin: adminProfile,
          role: normalizedRole,
        });
      }

      // Standard player login
      const user = db.prepare(`SELECT * FROM users WHERE mobile = ?`).get(mobile) as
        | (AuthedUser & { password_hash: string })
        | undefined;

      if (!user || !verifyPassword(password, user.password_hash)) {
        return res.status(401).json({ error: 'Invalid mobile number or password.' });
      }
      if (user.status === 'BLOCKED') {
        return res.status(403).json({
          error: user.blocked_reason
            ? `Account suspended: ${user.blocked_reason}`
            : 'Your account has been suspended. Please contact support.',
        });
      }

      const token = generateSessionToken();
      const tokenHash = hashToken(token);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const sessionInsert = db
        .prepare(
          `INSERT INTO sessions (token_hash, subject_type, subject_id, ip_address, user_agent, expires_at)
           VALUES (?, 'USER', ?, ?, ?, ?)`
        )
        .run(tokenHash, user.id, req.ip || null, req.headers['user-agent'] || null, expiresAt);

      try {
        dispatchSecurityLoginNotification({
          userId: user.id,
          sessionId: Number(sessionInsert.lastInsertRowid),
          userAgent: String(req.headers['user-agent'] || ''),
        });
      } catch (notifyErr) {
        console.error('[PRO MATKA] Non-fatal login confirmation notification error:', notifyErr);
      }

      // Ensure normal user login clears any stale admin session cookie on this browser
      clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
      setSessionCookie(req, res, PLAYER_SESSION_COOKIE, token, PLAYER_SESSION_MAX_AGE_SECONDS);
      return res.json({
        token,
        user: serializeUser(user, 'user'),
        role: 'user',
      });
    } catch (err) {
      console.error('[PRO MATKA] Login error:', err);
      return res.status(500).json({ error: 'Sign in failed. Please try again.' });
    }
  });

  // 4. Password Reset is handled by Admin via Telegram / WhatsApp contact
  router.post('/auth/reset-password', authLimiter, (_req, res) => {
    return res.status(403).json({
      error: 'Self-service password reset is disabled. Please contact the admin via Telegram or WhatsApp for password assistance.',
      telegramUrl: sanitizePublicUrl(getAppSetting<string>('telegram_url', '')),
      whatsappUrl: sanitizePublicUrl(getAppSetting<string>('whatsapp_url', 'https://wa.me/919999999999')),
    });
  });

  // 6. Current User Profile, Update, Logout
  router.get('/auth/me', requirePlayerAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const role = resolveVerifiedAdminRoleForUser(req, req.playerUser!.mobile);
    res.json({ user: serializeUser(req.playerUser!, role) });
  });

  router.patch('/auth/profile', requirePlayerAuth, (req, res) => {
    if (req.body?.preferredTheme !== undefined || req.body?.themeId !== undefined) {
      return res.status(403).json({
        error: 'Theme settings can only be changed by an authorized administrator.',
      });
    }

    const user = req.playerUser!;
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : user.name;
    const preferredLanguage =
      req.body?.preferredLanguage !== undefined
        ? String(req.body.preferredLanguage).trim()
        : user.preferred_language;

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
    }

    db.prepare(
      `UPDATE users SET name = ?, preferred_language = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(name, preferredLanguage, user.id);

    const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id) as AuthedUser;
    const role = resolveVerifiedAdminRoleForUser(req, updated.mobile);
    return res.json({ user: serializeUser(updated, role) });
  });

  router.post('/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const cookies = parseCookies(req);
    const fromCookie = !authHeader.startsWith('Bearer ') && Boolean(cookies[PLAYER_SESSION_COOKIE]);
    if (fromCookie && !verifyCookieCsrf(req)) {
      return res.status(403).json({ error: 'Cross-site request rejected.' });
    }
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : (cookies[PLAYER_SESSION_COOKIE] || '').trim();
    if (token) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ? AND subject_type = 'USER'`).run(hashToken(token));
    }
    const adminCookieToken = (cookies[ADMIN_SESSION_COOKIE] || '').trim();
    if (adminCookieToken) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ? AND subject_type = 'ADMIN'`).run(hashToken(adminCookieToken));
    }
    clearSessionCookie(req, res, PLAYER_SESSION_COOKIE);
    clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
    return res.json({ success: true });
  });

  // 7. Markets (Main + Starline + Gali Disawar) with latest results and server-computed status
  router.get('/markets', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const type = String(req.query.type || 'all'); // main | starline | gali | all
    let where = `WHERE is_enabled = 1 AND COALESCE(is_archived, 0) = 0`;
    if (type === 'main') where += ` AND is_starline = 0 AND COALESCE(is_gali_disawar, 0) = 0`;
    if (type === 'starline') where += ` AND is_starline = 1`;
    if (type === 'gali') where += ` AND COALESCE(is_gali_disawar, 0) = 1`;

    const rows = db
      .prepare(`SELECT * FROM markets ${where} ORDER BY display_order ASC, id ASC`)
      .all() as Array<{
      id: number;
      slug: string;
      name: string;
      name_hi: string;
      is_starline: number;
      is_gali_disawar?: number;
      open_time: string;
      close_time: string;
      open_result_time?: string | null;
      result_time?: string | null;
      lock_minutes_before?: number | null;
      open_bid_enabled: number;
      close_bid_enabled: number;
      is_enabled: number;
      manual_status: string;
      min_bet_points: number;
      max_bet_points: number;
      display_order: number;
      allowed_games_json: string;
      timing_source?: string | null;
      timing_synced_at?: string | null;
      auto_sync_enabled?: number | null;
    }>;

    const latestResultStmt = db.prepare(
      `SELECT result_date, open_pana, close_pana, jodi, published_at, updated_at
       FROM market_results
       WHERE market_id = ? AND status = 'PUBLISHED'
       ORDER BY result_date DESC, id DESC LIMIT 1`
    );

    const todayGldsRowStmt = db.prepare(
      `SELECT result_date, jodi, status, published_at, updated_at
       FROM market_results
       WHERE market_id = ? AND result_date = ?
       LIMIT 1`
    );

    const resetTimeHHMM = getAppSetting<string>('auto_result_schedule_time', '01:00');
    const cycle = getActiveMarketCycleIST(resetTimeHHMM);
    const nowInfo = {
      dateStr: cycle.marketDate,
      calendarDate: cycle.calendarDate,
      minutesOfDay: cycle.minutesOfDay,
      cycleMinutesOfDay: cycle.cycleMinutesOfDay,
      isBeforeDailyReset: cycle.isBeforeDailyReset,
      resetTimeHHMM: cycle.resetTimeHHMM,
      timeLabel: cycle.timeLabel,
    };
    const globalMinBet = getAppSetting<number>('min_bet_points', 10);
    const defaultLockMinutesBefore = getAppSetting<number>('default_lock_minutes_before', 20);
    const dpbossSyncHealthy = isDpbossSyncHealthy();

    const markets = rows.map((m) => {
      const isGaliDisawar = isGaliDisawarMarketIdentity(m);
      const latest = latestResultStmt.get(m.id) as
        | {
            result_date: string;
            open_pana: string | null;
            close_pana: string | null;
            jodi: string | null;
            published_at: string | null;
            updated_at?: string | null;
          }
        | undefined;
      const todayResult = getTodayMarketResultState(m.id, cycle.marketDate, isGaliDisawar);
      const availability = computeMarketAvailability(m, {
        nowMinutes: cycle.minutesOfDay,
        cycleMinutesOfDay: cycle.cycleMinutesOfDay,
        defaultLockMinutesBefore,
        todayResult,
        dpbossSyncHealthy,
      });

      let allowedGames: string[] = [];
      if (isGaliDisawar) {
        allowedGames = [...GALI_DISAWAR_ALLOWED_GAMES];
      } else {
        try {
          allowedGames = JSON.parse(m.allowed_games_json);
        } catch {
          allowedGames = [];
        }
      }

      let latestResult: {
        date: string;
        openPana: string | null;
        closePana: string | null;
        display: string;
        status?: 'PENDING' | 'PUBLISHED';
        publishedAt: string | null;
        updatedAt?: string | null;
      };

      if (isGaliDisawar) {
        const todayRow = todayGldsRowStmt.get(m.id, nowInfo.dateStr) as
          | {
              result_date: string;
              jodi: string | null;
              status: string;
              published_at: string | null;
              updated_at: string | null;
            }
          | undefined;

        if (todayRow && todayRow.status === 'PUBLISHED' && todayRow.jodi && /^\d{2}$/.test(todayRow.jodi)) {
          latestResult = {
            date: todayRow.result_date,
            openPana: null,
            closePana: null,
            display: todayRow.jodi,
            status: 'PUBLISHED',
            publishedAt: todayRow.published_at,
            updatedAt: todayRow.updated_at,
          };
        } else if (todayRow && todayRow.status !== 'PUBLISHED') {
          latestResult = {
            date: todayRow.result_date,
            openPana: null,
            closePana: null,
            display: 'Loading...',
            status: 'PENDING',
            publishedAt: null,
            updatedAt: todayRow.updated_at,
          };
        } else if (latest && latest.jodi && /^\d{2}$/.test(latest.jodi)) {
          latestResult = {
            date: latest.result_date,
            openPana: null,
            closePana: null,
            display: latest.jodi,
            status: 'PUBLISHED',
            publishedAt: latest.published_at,
            updatedAt: latest.updated_at || null,
          };
        } else {
          latestResult = {
            date: nowInfo.dateStr,
            openPana: null,
            closePana: null,
            display: 'Pending',
            status: 'PENDING',
            publishedAt: null,
            updatedAt: null,
          };
        }
      } else {
        latestResult = latest
          ? {
              date: latest.result_date,
              openPana: latest.open_pana,
              closePana: latest.close_pana,
              display: formatResultDisplay(latest.open_pana, latest.close_pana, Boolean(m.is_starline), latest.jodi),
              publishedAt: latest.published_at,
            }
          : {
              date: nowInfo.dateStr,
              openPana: null,
              closePana: null,
              display: formatResultDisplay(null, null, Boolean(m.is_starline)),
              publishedAt: null,
            };
      }

      return {
        id: m.id,
        slug: m.slug,
        name: m.name,
        nameHi: m.name_hi,
        isStarline: Boolean(m.is_starline),
        isGaliDisawar,
        openTime: m.open_time,
        closeTime: m.close_time,
        openResultTime: m.open_result_time || null,
        resultTime: m.result_time || null,
        lockMinutesBefore: availability.lockMinutesBefore ?? defaultLockMinutesBefore,
        minBetPoints: Math.max(globalMinBet, m.min_bet_points),
        maxBetPoints: m.max_bet_points,
        displayOrder: m.display_order,
        timingSource: m.timing_source || null,
        allowedGames,
        availability,
        todayResult,
        activeMarketDate: cycle.marketDate,
        latestResult,
      };
    });

    res.json({ markets, serverTime: nowInfo });
  });

  // 7a. Permanent Date-Wise Result History & Market Chart Archive (Player & Public)
  router.get('/results/history', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const marketIdRaw = Number(req.query.marketId);
    const category = String(req.query.category || 'ALL').trim().toUpperCase();
    const exactDate = String(req.query.date || '').trim();
    const fromDate = String(req.query.fromDate || '').trim();
    const toDate = String(req.query.toDate || '').trim();
    const search = String(req.query.q || '').trim();
    const limit = Math.max(10, Math.min(500, Math.floor(Number(req.query.limit) || 120)));

    let sql = `
      SELECT h.id, h.market_id, h.market_name, h.market_category, h.market_date,
             h.open_pana, h.open_digit, h.jodi, h.close_pana, h.close_digit,
             h.full_result, h.source_actor, h.published_at, h.updated_at,
             COALESCE(m.name_hi, h.market_name) AS market_name_hi
      FROM result_history h
      LEFT JOIN markets m ON m.id = h.market_id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (Number.isInteger(marketIdRaw) && marketIdRaw > 0) {
      sql += ` AND h.market_id = ?`;
      params.push(marketIdRaw);
    }
    if (['MAIN', 'STARLINE', 'GALI_DISAWAR'].includes(category)) {
      sql += ` AND h.market_category = ?`;
      params.push(category);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(exactDate)) {
      sql += ` AND h.market_date = ?`;
      params.push(exactDate);
    } else {
      if (/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
        sql += ` AND h.market_date >= ?`;
        params.push(fromDate);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
        sql += ` AND h.market_date <= ?`;
        params.push(toDate);
      }
    }
    if (search) {
      sql += ` AND (UPPER(h.market_name) LIKE ? OR h.full_result LIKE ? OR h.market_date LIKE ?)`;
      const like = `%${search.toUpperCase()}%`;
      params.push(like, like, like);
    }

    sql += ` ORDER BY h.market_date DESC, h.published_at DESC, h.id DESC LIMIT ?`;
    params.push(limit);

    const history = db.prepare(sql).all(...params);
    const availableMarkets = db
      .prepare(
        `SELECT id, name, name_hi,
                CASE WHEN is_starline = 1 THEN 'STARLINE'
                     WHEN COALESCE(is_gali_disawar, 0) = 1 THEN 'GALI_DISAWAR'
                     ELSE 'MAIN' END AS category
         FROM markets
         WHERE COALESCE(is_archived, 0) = 0 AND is_enabled = 1
         ORDER BY is_starline ASC, COALESCE(is_gali_disawar, 0) ASC, display_order ASC, id ASC`
      )
      .all();

    res.json({
      history,
      markets: availableMarkets,
      totalReturned: history.length,
    });
  });

  // 7b. Live result updates stream (Server-Sent Events)
  router.get('/results/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const unsubscribe = subscribeLiveResultUpdates((event) => {
      try {
        res.write(`event: result_update\ndata: ${JSON.stringify(event)}\n\n`);
      } catch {
        // client disconnected
      }
    });

    const unsubscribeAppearance = subscribeAppearanceUpdates((appearance) => {
      try {
        res.write(`event: appearance_update\ndata: ${JSON.stringify(appearance)}\n\n`);
      } catch {
        // client disconnected
      }
    });

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // client disconnected
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      unsubscribeAppearance();
    });
  });

  // 8. Game Rates
  router.get('/rates', (_req, res) => {
    const rates = db
      .prepare(`SELECT rate_key, label, label_hi, base_points, payout_points, is_enabled, updated_at FROM game_rates ORDER BY rowid ASC`)
      .all();
    res.json({ rates });
  });

  // 9. Atomic Bet Placement (with Idempotency Key, Server Timing, Validation & Single Debit)
  router.post('/bets/place', requirePlayerAuth, betLimiter, (req, res) => {
    try {
      const user = req.playerUser!;
      const marketId = Number(req.body?.marketId);
      const gameType = String(req.body?.gameType || '').toUpperCase() as GameType;
      const idempotencyKey = String(req.body?.idempotencyKey || '').trim();
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

      if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 120) {
        return res.status(400).json({ error: 'Missing submission idempotency key.' });
      }
      if (!Number.isInteger(marketId) || marketId <= 0) {
        return res.status(400).json({ error: 'Invalid market selected.' });
      }
      if (rawItems.length === 0 || rawItems.length > 100) {
        return res.status(400).json({ error: 'Add between 1 and 100 selections before submitting.' });
      }

      // Check idempotency first to prevent duplicate submissions
      const existingSub = db
        .prepare(`SELECT id, reference_id, total_points, item_count FROM bet_submissions WHERE idempotency_key = ? AND user_id = ?`)
        .get(idempotencyKey, user.id) as { id: number; reference_id: string; total_points: number; item_count: number } | undefined;

      if (existingSub) {
        const freshUser = db.prepare(`SELECT balance_points FROM users WHERE id = ?`).get(user.id) as { balance_points: number };
        return res.json({
          duplicatePrevented: true,
          referenceId: existingSub.reference_id,
          totalPoints: existingSub.total_points,
          itemCount: existingSub.item_count,
          newBalancePoints: freshUser.balance_points,
        });
      }

      const market = db.prepare(`SELECT * FROM markets WHERE id = ?`).get(marketId) as
        | {
            id: number;
            name: string;
            is_starline: number;
            is_gali_disawar?: number;
            open_time: string;
            close_time: string;
            open_result_time?: string | null;
            result_time?: string | null;
            lock_minutes_before?: number | null;
            open_bid_enabled: number;
            close_bid_enabled: number;
            is_enabled: number;
            manual_status: string;
            min_bet_points: number;
            max_bet_points: number;
            allowed_games_json: string;
            timing_source?: string | null;
            is_archived?: number | null;
          }
        | undefined;

      if (!market || market.is_archived) {
        return res.status(404).json({ error: 'Market not found.' });
      }
      if (isGaliDisawarMarketIdentity(market)) {
        const normalizedGlds = normalizeGaliDisawarGameType(gameType);
        if (!normalizedGlds) {
          return res.status(400).json({
            error: 'Invalid game type for Gali Disawar market. Only Jodi, Left Digit, and Right Digit are allowed.',
            code: 'INVALID_GALI_DISAWAR_GAME_TYPE',
            allowedGames: [...GALI_DISAWAR_ALLOWED_GAME_LABELS],
          });
        }
        return res.status(400).json({
          error: 'Gali Disawar bets must be placed through the Gali Disawar section (Jodi, Left Digit, or Right Digit only).',
          code: 'INVALID_MARKET_ENDPOINT',
          allowedGames: [...GALI_DISAWAR_ALLOWED_GAME_LABELS],
        });
      }

      const resetTimeHHMM = getAppSetting<string>('auto_result_schedule_time', '01:00');
      const cycle = getActiveMarketCycleIST(resetTimeHHMM);
      const defaultLockMinutesBefore = getAppSetting<number>('default_lock_minutes_before', 20);
      const todayResult = getTodayMarketResultState(market.id, cycle.marketDate, false);
      const dpbossSyncHealthy = isDpbossSyncHealthy();
      const avail = computeMarketAvailability(market, {
        nowMinutes: cycle.minutesOfDay,
        cycleMinutesOfDay: cycle.cycleMinutesOfDay,
        defaultLockMinutesBefore,
        todayResult,
        dpbossSyncHealthy,
      });
      if (!avail.isOpenForBetting) {
        return res.status(400).json(getBlockedBetResponse(avail, market.name));
      }

      let allowedGames: string[] = [];
      try {
        allowedGames = JSON.parse(market.allowed_games_json);
      } catch {
        allowedGames = [];
      }
      if (!allowedGames.includes(gameType)) {
        return res.status(400).json({ error: 'Selected game type is not enabled for this market.' });
      }

      const rateKey = getRateKeyForGame(gameType);
      const rate = db
        .prepare(`SELECT base_points, payout_points, is_enabled FROM game_rates WHERE rate_key = ?`)
        .get(rateKey) as { base_points: number; payout_points: number; is_enabled: number } | undefined;

      if (!rate || !rate.is_enabled) {
        return res.status(400).json({ error: 'This game format is currently disabled.' });
      }

      // Compute effective bet limits merging platform defaults, market limits, and the player's Admin limits
      const globalMinBet = getAppSetting<number>('min_bet_points', 10);
      const globalMaxBet = getAppSetting<number>('max_bet_points', 50000);
      let adminMinBet = 0;
      let adminMaxBet = Number.MAX_SAFE_INTEGER;
      if (user.admin_id) {
        const admLimits = db
          .prepare(`SELECT COALESCE(min_bet_points, 10) as min_bet_points, COALESCE(max_bet_points, 50000) as max_bet_points FROM admin_users WHERE id = ?`)
          .get(user.admin_id) as { min_bet_points: number; max_bet_points: number } | undefined;
        if (admLimits) {
          adminMinBet = admLimits.min_bet_points;
          adminMaxBet = admLimits.max_bet_points;
        }
      }

      const effectiveMinBet = Math.max(globalMinBet, market.min_bet_points, adminMinBet);
      const effectiveMaxBet = Math.max(effectiveMinBet, Math.min(globalMaxBet, market.max_bet_points, adminMaxBet));

      const validatedItems: Array<{
        selection: string;
        session: 'OPEN' | 'CLOSE' | 'FULL';
        stakePoints: number;
        potentialWin: number;
      }> = [];

      let totalPoints = 0;

      for (const raw of rawItems) {
        const stake = Number(raw?.stakePoints);
        if (!Number.isInteger(stake) || stake < effectiveMinBet) {
          return res.status(400).json({
            error: `Minimum bet is ${effectiveMinBet} points per selection (whole numbers only).`,
          });
        }
        if (stake > effectiveMaxBet) {
          return res.status(400).json({
            error: `Maximum bet per selection is ${effectiveMaxBet.toLocaleString('en-IN')} points.`,
          });
        }

        const check = validateSelection(gameType, String(raw?.selection || ''), String(raw?.session || ''), Boolean(market.is_starline));
        if (!check.valid) {
          return res.status(400).json({ error: check.error || 'Invalid number selection.' });
        }

        // Enforce Open vs Close session availability on server (including open-result lock)
        if ((check.normalizedSession === 'OPEN' || gameType === 'HALF_SANGAM') && !avail.openSessionAvailable) {
          const reason = avail.openBlockReason || 'OPEN_BETTING_CLOSED';
          return res.status(400).json({
            code: reason,
            error:
              reason === 'OPEN_RESULT_PUBLISHED'
                ? `Open result has already been published for ${market.name}. Open session betting is closed.`
                : `Open session bidding is closed for ${market.name}.`,
          });
        }
        if (check.normalizedSession === 'CLOSE' && !avail.closeSessionAvailable) {
          const reason = avail.closeBlockReason || 'CLOSE_BETTING_CLOSED';
          return res.status(400).json({
            code: reason,
            error:
              reason === 'RESULT_PUBLISHED'
                ? `Final result has already been published for ${market.name}. Betting is closed.`
                : `Close session bidding is closed for ${market.name}.`,
          });
        }
        if (check.normalizedSession === 'FULL' && !avail.openSessionAvailable) {
          const reason = avail.openBlockReason || 'OPEN_BETTING_CLOSED';
          return res.status(400).json({
            code: reason,
            error:
              reason === 'OPEN_RESULT_PUBLISHED'
                ? `Open result has already been published for ${market.name}. ${gameType.replace(/_/g, ' ')} betting is closed.`
                : `${gameType.replace(/_/g, ' ')} can only be played before Open session closes for ${market.name}.`,
          });
        }

        const potentialWin = Math.floor((stake / rate.base_points) * rate.payout_points);
        totalPoints += stake;
        validatedItems.push({
          selection: check.normalizedSelection,
          session: check.normalizedSession,
          stakePoints: stake,
          potentialWin,
        });
      }

      const placeTx = db.transaction(() => {
        // Re-check idempotency inside IMMEDIATE transaction
        const dup = db
          .prepare(`SELECT id, reference_id, total_points, item_count FROM bet_submissions WHERE idempotency_key = ?`)
          .get(idempotencyKey) as { id: number; reference_id: string; total_points: number; item_count: number } | undefined;
        if (dup) {
          const cur = db.prepare(`SELECT balance_points FROM users WHERE id = ?`).get(user.id) as { balance_points: number };
          return {
            duplicatePrevented: true,
            referenceId: dup.reference_id,
            totalPoints: dup.total_points,
            itemCount: dup.item_count,
            newBalancePoints: cur.balance_points,
          };
        }

        const submissionRef = generateReferenceId('BID');

        // Atomic balance check & single deduction
        const ledgerRes = applyLedgerMutation({
          userId: user.id,
          amountDelta: -totalPoints,
          entryType: 'BET_DEBIT',
          referenceId: submissionRef,
          description: `Bet placed — ${market.name} · ${gameType.replace(/_/g, ' ')} (${validatedItems.length} ${validatedItems.length === 1 ? 'selection' : 'selections'})`,
          actor: user.public_id,
        });

        const subInfo = db
          .prepare(
            `INSERT INTO bet_submissions (idempotency_key, reference_id, user_id, market_id, game_type, total_points, item_count)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(idempotencyKey, submissionRef, user.id, market.id, gameType, totalPoints, validatedItems.length);

        const submissionId = Number(subInfo.lastInsertRowid);
        const insertBet = db.prepare(
          `INSERT INTO bets (
            reference_id, submission_id, user_id, market_id, bet_date, game_type, rate_key,
            session, selection, stake_points, rate_base_snapshot, rate_payout_snapshot, potential_win_points, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
        );

        validatedItems.forEach((item, idx) => {
          const betRef = `${submissionRef}-${String(idx + 1).padStart(2, '0')}`;
          insertBet.run(
            betRef,
            submissionId,
            user.id,
            market.id,
            cycle.marketDate,
            gameType,
            rateKey,
            item.session,
            item.selection,
            item.stakePoints,
            rate.base_points,
            rate.payout_points,
            item.potentialWin
          );
        });

        return {
          duplicatePrevented: false,
          referenceId: submissionRef,
          totalPoints,
          itemCount: validatedItems.length,
          balanceBefore: ledgerRes.balanceBefore,
          newBalancePoints: ledgerRes.balanceAfter,
        };
      });

      const result = placeTx.immediate();
      void persistDomainsToPostgres(['bets', 'finance']);
      return res.status(201).json(result);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
        return res.status(400).json({
          error: 'Insufficient wallet balance for this bet. Please add points to your wallet.',
          code: 'INSUFFICIENT_BALANCE',
        });
      }
      console.error('[PRO MATKA] Bet placement error:', err);
      return res.status(500).json({ error: 'Unable to submit bet. Please try again.' });
    }
  });

  // 9b. Dedicated Gali Disawar Atomic Bet Placement (ONLY Left Digit, Right Digit, and Jodi)
  router.post('/gali-disawar/bets/place', requirePlayerAuth, betLimiter, (req, res) => {
    try {
      const user = req.playerUser!;
      const marketId = Number(req.body?.marketId);
      const rawGameType = String(req.body?.gameType || '').trim().toUpperCase();
      const idempotencyKey = String(req.body?.idempotencyKey || '').trim();
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

      if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 120) {
        return res.status(400).json({ error: 'Missing submission idempotency key.' });
      }
      if (!Number.isInteger(marketId) || marketId <= 0) {
        return res.status(400).json({ error: 'Invalid market selected.' });
      }
      const gameType = normalizeGaliDisawarGameType(rawGameType);
      if (!gameType) {
        return res.status(400).json({
          error: 'Invalid game type for Gali Disawar market. Only Jodi, Left Digit, and Right Digit are allowed.',
          code: 'INVALID_GALI_DISAWAR_GAME_TYPE',
          allowedGames: [...GALI_DISAWAR_ALLOWED_GAME_LABELS],
        });
      }

      if (rawItems.length === 0 || rawItems.length > 100) {
        return res.status(400).json({ error: 'Add between 1 and 100 selections before submitting.' });
      }

      // Idempotency check
      const existingSub = db
        .prepare(`SELECT id, reference_id, total_points, item_count FROM bet_submissions WHERE idempotency_key = ? AND user_id = ?`)
        .get(idempotencyKey, user.id) as
        | { id: number; reference_id: string; total_points: number; item_count: number }
        | undefined;

      if (existingSub) {
        const freshUser = db.prepare(`SELECT balance_points FROM users WHERE id = ?`).get(user.id) as { balance_points: number };
        return res.json({
          duplicatePrevented: true,
          referenceId: existingSub.reference_id,
          totalPoints: existingSub.total_points,
          itemCount: existingSub.item_count,
          newBalancePoints: freshUser.balance_points,
        });
      }

      const market = db.prepare(`SELECT * FROM markets WHERE id = ?`).get(marketId) as
        | {
            id: number;
            slug?: string;
            name: string;
            is_starline: number;
            is_gali_disawar?: number;
            open_time: string;
            close_time: string;
            open_result_time?: string | null;
            result_time?: string | null;
            lock_minutes_before?: number | null;
            open_bid_enabled: number;
            close_bid_enabled: number;
            is_enabled: number;
            manual_status: string;
            min_bet_points: number;
            max_bet_points: number;
            allowed_games_json?: string;
            timing_source?: string | null;
            is_archived?: number | null;
          }
        | undefined;

      if (!market || market.is_archived) {
        return res.status(404).json({ error: 'Market not found.' });
      }
      if (market.is_starline) {
        return res.status(400).json({ error: 'Starline markets cannot be played from the Gali Disawar section.' });
      }

      const resetTimeHHMM = getAppSetting<string>('auto_result_schedule_time', '01:00');
      const cycle = getActiveMarketCycleIST(resetTimeHHMM);
      const defaultLockMinutesBefore = getAppSetting<number>('default_lock_minutes_before', 20);
      const isGaliDisawar = isGaliDisawarMarketIdentity(market);
      if (isGaliDisawar && !GALI_DISAWAR_ALLOWED_GAMES.includes(gameType)) {
        return res.status(400).json({
          error: 'Invalid game type for Gali Disawar market. Only Jodi, Left Digit, and Right Digit are allowed.',
          code: 'INVALID_GALI_DISAWAR_GAME_TYPE',
          allowedGames: [...GALI_DISAWAR_ALLOWED_GAME_LABELS],
        });
      }
      const todayResult = getTodayMarketResultState(market.id, cycle.marketDate, isGaliDisawar);
      const dpbossSyncHealthy = isDpbossSyncHealthy();
      const avail = computeMarketAvailability(market, {
        nowMinutes: cycle.minutesOfDay,
        cycleMinutesOfDay: cycle.cycleMinutesOfDay,
        defaultLockMinutesBefore,
        todayResult,
        dpbossSyncHealthy,
      });
      if (!avail.isOpenForBetting) {
        return res.status(400).json(getBlockedBetResponse(avail, market.name));
      }
      if (!isGaliDisawar && (gameType === 'GALI_LEFT_DIGIT' || gameType === 'GALI_JODI') && !avail.openSessionAvailable) {
        const reason = avail.openBlockReason || 'OPEN_BETTING_CLOSED';
        return res.status(400).json({
          code: reason,
          error:
            reason === 'OPEN_RESULT_PUBLISHED'
              ? `Open result has already been published for ${market.name}. ${gameType === 'GALI_LEFT_DIGIT' ? 'Left Digit' : 'Jodi'} betting is closed.`
              : `${gameType === 'GALI_LEFT_DIGIT' ? 'Left Digit' : 'Jodi'} betting is closed for ${market.name}.`,
        });
      }

      // Resolve server-authoritative payout rate & minimum bet strictly per Gali Disawar rules
      let rateKey: string;
      let rateBase: number;
      let ratePayout: number;
      let ruleMinBet: number;

      if (gameType === 'GALI_LEFT_DIGIT' || gameType === 'GALI_RIGHT_DIGIT') {
        rateKey = gameType;
        rateBase = GALI_DISAWAR_DIGIT_RATE.basePoints; // 100
        ratePayout = GALI_DISAWAR_DIGIT_RATE.payoutPoints; // 900 (9x)
        ruleMinBet = GALI_DISAWAR_DIGIT_MIN_BET; // ₹50
      } else {
        // GALI_JODI: strictly read from existing JODI_DIGIT configuration — never assume a fallback rate
        const jodiRate = db
          .prepare(`SELECT base_points, payout_points, is_enabled FROM game_rates WHERE rate_key = 'JODI_DIGIT'`)
          .get() as { base_points: number; payout_points: number; is_enabled: number } | undefined;

        if (!jodiRate || !jodiRate.is_enabled || jodiRate.base_points <= 0 || jodiRate.payout_points <= 0) {
          return res.status(400).json({
            error: 'Jodi payout rate is not configured. Please ask admin to set JODI_DIGIT in Game Rates.',
          });
        }
        rateKey = 'JODI_DIGIT';
        rateBase = jodiRate.base_points;
        ratePayout = jodiRate.payout_points;
        ruleMinBet = GALI_DISAWAR_JODI_MIN_BET; // ₹10
      }

      // Merge Gali Disawar minimum bet with platform/market/admin limits
      const globalMinBet = getAppSetting<number>('min_bet_points', 10);
      const globalMaxBet = getAppSetting<number>('max_bet_points', 50000);
      let adminMinBet = 0;
      let adminMaxBet = Number.MAX_SAFE_INTEGER;
      if (user.admin_id) {
        const admLimits = db
          .prepare(`SELECT COALESCE(min_bet_points, 10) as min_bet_points, COALESCE(max_bet_points, 50000) as max_bet_points FROM admin_users WHERE id = ?`)
          .get(user.admin_id) as { min_bet_points: number; max_bet_points: number } | undefined;
        if (admLimits) {
          adminMinBet = admLimits.min_bet_points;
          adminMaxBet = admLimits.max_bet_points;
        }
      }

      const effectiveMinBet = Math.max(ruleMinBet, globalMinBet, market.min_bet_points, adminMinBet);
      const effectiveMaxBet = Math.max(effectiveMinBet, Math.min(globalMaxBet, market.max_bet_points, adminMaxBet));

      const validatedItems: Array<{
        selection: string;
        session: 'FULL';
        stakePoints: number;
        potentialWin: number;
      }> = [];

      let totalPoints = 0;

      for (const raw of rawItems) {
        const stake = Number(raw?.stakePoints);
        if (!Number.isInteger(stake) || stake < effectiveMinBet) {
          return res.status(400).json({
            error: `Minimum bet for ${gameType === 'GALI_JODI' ? 'Jodi' : gameType === 'GALI_LEFT_DIGIT' ? 'Left Digit' : 'Right Digit'} is ₹${effectiveMinBet} per selection (whole numbers only).`,
          });
        }
        if (stake > effectiveMaxBet) {
          return res.status(400).json({
            error: `Maximum bet per selection is ₹${effectiveMaxBet.toLocaleString('en-IN')}.`,
          });
        }

        const check = validateGaliDisawarSelection(gameType, String(raw?.selection ?? ''));
        if (!check.valid) {
          return res.status(400).json({ error: check.error || 'Invalid selection.' });
        }

        const potentialWin = Math.floor((stake / rateBase) * ratePayout);
        if (potentialWin <= 0) {
          return res.status(400).json({ error: 'Invalid payout calculation for this stake.' });
        }

        totalPoints += stake;
        validatedItems.push({
          selection: check.normalizedSelection,
          session: 'FULL',
          stakePoints: stake,
          potentialWin,
        });
      }

      const placeTx = db.transaction(() => {
        const dup = db
          .prepare(`SELECT id, reference_id, total_points, item_count FROM bet_submissions WHERE idempotency_key = ?`)
          .get(idempotencyKey) as
          | { id: number; reference_id: string; total_points: number; item_count: number }
          | undefined;
        if (dup) {
          const cur = db.prepare(`SELECT balance_points FROM users WHERE id = ?`).get(user.id) as { balance_points: number };
          return {
            duplicatePrevented: true,
            referenceId: dup.reference_id,
            totalPoints: dup.total_points,
            itemCount: dup.item_count,
            newBalancePoints: cur.balance_points,
          };
        }

        const submissionRef = generateReferenceId('GDB');
        const label =
          gameType === 'GALI_LEFT_DIGIT'
            ? 'Left Digit'
            : gameType === 'GALI_RIGHT_DIGIT'
            ? 'Right Digit'
            : 'Jodi';

        const ledgerRes = applyLedgerMutation({
          userId: user.id,
          amountDelta: -totalPoints,
          entryType: 'BET_DEBIT',
          referenceId: submissionRef,
          description: `Gali Disawar bet — ${market.name} · ${label} (${validatedItems.length} ${validatedItems.length === 1 ? 'selection' : 'selections'})`,
          actor: user.public_id,
        });

        const subInfo = db
          .prepare(
            `INSERT INTO bet_submissions (idempotency_key, reference_id, user_id, market_id, game_type, total_points, item_count)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(idempotencyKey, submissionRef, user.id, market.id, gameType, totalPoints, validatedItems.length);

        const submissionId = Number(subInfo.lastInsertRowid);
        const insertBet = db.prepare(
          `INSERT INTO bets (
            reference_id, submission_id, user_id, market_id, bet_date, game_type, rate_key,
            session, selection, stake_points, rate_base_snapshot, rate_payout_snapshot, potential_win_points, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
        );

        validatedItems.forEach((item, idx) => {
          const betRef = `${submissionRef}-${String(idx + 1).padStart(2, '0')}`;
          insertBet.run(
            betRef,
            submissionId,
            user.id,
            market.id,
            cycle.marketDate,
            gameType,
            rateKey,
            item.session,
            item.selection,
            item.stakePoints,
            rateBase,
            ratePayout,
            item.potentialWin
          );
        });

        return {
          duplicatePrevented: false,
          referenceId: submissionRef,
          totalPoints,
          itemCount: validatedItems.length,
          balanceBefore: ledgerRes.balanceBefore,
          newBalancePoints: ledgerRes.balanceAfter,
        };
      });

      const result = placeTx.immediate();
      void persistDomainsToPostgres(['bets', 'finance']);
      return res.status(201).json(result);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
        return res.status(400).json({
          error: 'Insufficient wallet balance for this bet. Please add points to your wallet.',
          code: 'INSUFFICIENT_BALANCE',
        });
      }
      console.error('[PRO MATKA] Gali Disawar bet placement error:', err);
      return res.status(500).json({ error: 'Unable to submit bet. Please try again.' });
    }
  });

  // 10. My Bids & Winning History
  router.get('/bets/my', requirePlayerAuth, (req, res) => {
    const status = String(req.query.status || 'ALL').toUpperCase();
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));

    const hasStatus = ['PENDING', 'WON', 'LOST'].includes(status);
    const rows = hasStatus
      ? db
          .prepare(
            `SELECT b.*, m.name as market_name, m.name_hi as market_name_hi, m.is_starline
             FROM bets b
             JOIN markets m ON m.id = b.market_id
             WHERE b.user_id = ? AND b.status = ?
             ORDER BY b.created_at DESC, b.id DESC
             LIMIT ?`
          )
          .all(req.playerUser!.id, status, limit)
      : db
          .prepare(
            `SELECT b.*, m.name as market_name, m.name_hi as market_name_hi, m.is_starline
             FROM bets b
             JOIN markets m ON m.id = b.market_id
             WHERE b.user_id = ?
             ORDER BY b.created_at DESC, b.id DESC
             LIMIT ?`
          )
          .all(req.playerUser!.id, limit);

    res.json({ bets: rows });
  });

  router.get('/bets/winnings', requirePlayerAuth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT b.*, m.name as market_name, m.name_hi as market_name_hi, m.is_starline
         FROM bets b
         JOIN markets m ON m.id = b.market_id
         WHERE b.user_id = ? AND b.status = 'WON'
         ORDER BY b.settled_at DESC, b.id DESC
         LIMIT 150`
      )
      .all(req.playerUser!.id);

    res.json({ winnings: rows });
  });

  // 11. Wallet Summary, Bank Details, Passbook
  router.get('/wallet/summary', requirePlayerAuth, (req, res) => {
    const userId = req.playerUser!.id;
    const deposits = db
      .prepare(`SELECT * FROM deposits WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
      .all(userId);
    const withdrawals = db
      .prepare(`SELECT * FROM withdrawals WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
      .all(userId);
    const ledger = db
      .prepare(`SELECT * FROM ledger_entries WHERE user_id = ? ORDER BY id DESC LIMIT 100`)
      .all(userId);

    const freshUser = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as AuthedUser;

    res.json({
      user: serializeUser(freshUser),
      deposits,
      withdrawals,
      ledger,
    });
  });

  router.get('/wallet/passbook', requirePlayerAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const entryType = String(req.query.type || 'ALL').toUpperCase();
    const validTypes = [
      'DEPOSIT',
      'WITHDRAWAL_HOLD',
      'WITHDRAWAL_APPROVED',
      'WITHDRAWAL_RELEASE',
      'WITHDRAWAL_REFUND',
      'BET_DEBIT',
      'BET_WIN_CREDIT',
      'ADMIN_CREDIT',
      'ADMIN_DEBIT',
    ];
    const rows = validTypes.includes(entryType)
      ? db
          .prepare(`SELECT * FROM ledger_entries WHERE user_id = ? AND entry_type = ? ORDER BY id DESC LIMIT 200`)
          .all(req.playerUser!.id, entryType)
      : db
          .prepare(`SELECT * FROM ledger_entries WHERE user_id = ? ORDER BY id DESC LIMIT 200`)
          .all(req.playerUser!.id);

    const freshUser = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.playerUser!.id) as AuthedUser | undefined;

    res.json({
      entries: rows,
      user: freshUser ? serializeUser(freshUser) : undefined,
    });
  });

  router.put('/wallet/bank', requirePlayerAuth, (req, res) => {
    const holderName = String(req.body?.holderName || '').trim();
    const bankName = String(req.body?.bankName || '').trim();
    const accountNumber = String(req.body?.accountNumber || '').replace(/\s+/g, '');
    const ifsc = String(req.body?.ifsc || '').trim().toUpperCase();
    const upiId = String(req.body?.upiId || '').trim();

    if (holderName.length < 2 || holderName.length > 80) {
      return res.status(400).json({ error: 'Enter a valid account holder name.' });
    }
    if (bankName.length < 2 || bankName.length > 80) {
      return res.status(400).json({ error: 'Enter a valid bank name.' });
    }
    if (!/^\d{9,18}$/.test(accountNumber)) {
      return res.status(400).json({ error: 'Bank account number must be 9 to 18 digits.' });
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
      return res.status(400).json({ error: 'Enter a valid 11-character IFSC code (e.g. HDFC0001234).' });
    }
    if (upiId && !/^[\w.\-]{2,64}@[a-zA-Z]{2,32}$/.test(upiId)) {
      return res.status(400).json({ error: 'Enter a valid UPI ID (e.g. name@okaxis) or leave blank.' });
    }

    db.prepare(
      `UPDATE users
       SET bank_holder_name = ?, bank_name = ?, bank_account_number = ?, bank_ifsc = ?, upi_id = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(holderName, bankName, accountNumber, ifsc, upiId || null, req.playerUser!.id);

    const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.playerUser!.id) as AuthedUser;
    return res.json({ success: true, user: serializeUser(updated) });
  });

  // 12. VIP & Manual UPI / QR Deposit Request (Requires UTR; optional payment screenshot; NEVER credits immediately)
  router.post('/wallet/deposit/initiate', requirePlayerAuth, (req, res) => {
    try {
      const featureFlags = getAppSetting<{ depositsEnabled: boolean; withdrawalsEnabled: boolean }>('feature_flags', {
        depositsEnabled: true,
        withdrawalsEnabled: true,
      });
      if (featureFlags.depositsEnabled === false) {
        return res.status(403).json({
          error: 'Deposit requests are temporarily disabled by platform administration.',
        });
      }

      const user = req.playerUser!;
      const amountPoints = Number(req.body?.amountPoints);
      const rawUtr = String(req.body?.utrNumber || req.body?.utrOrNote || '').trim().toUpperCase();
      const note = String(req.body?.note || '').trim().slice(0, 120);
      const screenshotDataUrl = String(req.body?.screenshotDataUrl || '').trim();
      const rawChannel = String(req.body?.paymentChannel || 'MANUAL_UPI').trim().toUpperCase();
      const allowedChannels = new Set(['PAYTM', 'GPAY', 'UPI_QR', 'MANUAL_UPI']);
      const paymentChannel = allowedChannels.has(rawChannel) ? rawChannel : 'MANUAL_UPI';
      const minDeposit = getAppSetting<number>('min_deposit_points', 200);

      const upiConfig = getAppSetting<{ upiId?: string; qrFilename?: string | null }>('manual_upi_config', {});
      const hasPaymentDestination = Boolean((upiConfig.upiId || '').trim() || upiConfig.qrFilename);
      if (!hasPaymentDestination) {
        return res.status(400).json({
          error: 'UPI payment details are not configured yet. Please contact support or wait for admin setup.',
        });
      }

      if (!Number.isInteger(amountPoints) || amountPoints < minDeposit) {
        return res.status(400).json({
          error: `Minimum deposit is ${minDeposit.toLocaleString('en-IN')} points.`,
        });
      }
      if (amountPoints > 500000) {
        return res.status(400).json({ error: 'Single deposit cannot exceed 5,00,000 points.' });
      }
      if (!/^[A-Z0-9]{6,32}$/.test(rawUtr)) {
        return res.status(400).json({
          error: 'Enter a valid UTR / Transaction ID (6 to 32 letters or digits, no spaces).',
        });
      }

      // Check for duplicate active/approved UTR before saving image
      const existingUtr = db
        .prepare(`SELECT id, status FROM deposits WHERE utr_number = ? AND status != 'DECLINED' LIMIT 1`)
        .get(rawUtr) as { id: number; status: string } | undefined;
      if (existingUtr) {
        return res.status(409).json({
          error: 'This UTR / Transaction ID has already been submitted. Duplicate payment claims are not allowed.',
        });
      }

      let savedScreenshotFilename: string | null = null;
      if (screenshotDataUrl) {
        try {
          const savedScreenshot = saveUploadedImage('receipts', screenshotDataUrl);
          savedScreenshotFilename = savedScreenshot.filename;
        } catch (uploadErr) {
          return res.status(400).json({
            error: uploadErr instanceof Error ? uploadErr.message : 'Invalid payment screenshot image.',
          });
        }
      }

      const refId = generateReferenceId('DEP');

      try {
        db.prepare(
          `INSERT INTO deposits (
            reference_id, user_id, amount_points, provider, payment_channel, utr_number, utr_or_note, screenshot_filename, status
          ) VALUES (?, ?, ?, 'MANUAL_UPI', ?, ?, ?, ?, 'PENDING_REVIEW')`
        ).run(refId, user.id, amountPoints, paymentChannel, rawUtr, note || rawUtr, savedScreenshotFilename);
      } catch (dbErr: unknown) {
        if (dbErr instanceof Error && dbErr.message.includes('UNIQUE')) {
          return res.status(409).json({
            error: 'This UTR / Transaction ID has already been submitted.',
          });
        }
        throw dbErr;
      }

      const auditEntry = recordAuditLog({
        actorType: 'USER',
        actorId: user.id,
        actorName: user.name,
        actorRole: 'PLAYER',
        action: 'SUBMIT_MANUAL_UPI_DEPOSIT',
        targetType: 'DEPOSIT',
        targetId: refId,
        details: {
          userPublicId: user.public_id,
          userMobile: user.mobile,
          amountPoints,
          utrNumber: rawUtr,
          paymentChannel,
          screenshot: savedScreenshotFilename,
        },
        ipAddress: req.ip,
      });

      return res.status(201).json({
        referenceId: refId,
        provider: 'MANUAL_UPI',
        paymentChannel,
        status: 'PENDING_REVIEW',
        utrNumber: rawUtr,
        auditLogId: auditEntry.id,
        auditHash: auditEntry.entryHash,
        submittedAt: auditEntry.createdAt,
        message:
          'UTR logged in the immutable admin audit ledger for swift verification. Funds will be credited upon admin approval.',
      });
    } catch (err) {
      console.error('[PRO MATKA] Manual UPI deposit error:', err);
      return res.status(500).json({ error: 'Unable to submit payment request.' });
    }
  });

  // 13. Player access to their own uploaded deposit receipt screenshot
  router.get('/wallet/deposits/:id/screenshot', requirePlayerAuth, (req, res) => {
    const depId = Number(req.params.id);
    const dep = db
      .prepare(`SELECT screenshot_filename FROM deposits WHERE id = ? AND user_id = ?`)
      .get(depId, req.playerUser!.id) as { screenshot_filename: string | null } | undefined;

    if (!dep || !dep.screenshot_filename) {
      return res.status(404).json({ error: 'Payment screenshot not found.' });
    }
    const img = readConfinedImage('receipts', dep.screenshot_filename);
    if (!img) {
      return res.status(404).json({ error: 'Payment screenshot file unavailable.' });
    }
    res.setHeader('Content-Type', img.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(img.buffer);
  });

  // 15. Withdrawal Request (Atomic reserve into held_points + queued for Admin review)
  router.post('/wallet/withdraw', requirePlayerAuth, (req, res) => {
    try {
      const featureFlags = getAppSetting<{ depositsEnabled: boolean; withdrawalsEnabled: boolean }>('feature_flags', {
        depositsEnabled: true,
        withdrawalsEnabled: true,
      });
      if (featureFlags.withdrawalsEnabled === false) {
        return res.status(403).json({
          error: 'Withdrawal requests are temporarily disabled by platform administration.',
        });
      }

      const user = req.playerUser!;
      const amountPoints = Number(req.body?.amountPoints);
      const minWithdrawal = getAppSetting<number>('min_withdrawal_points', 500);

      if (!Number.isInteger(amountPoints) || amountPoints < minWithdrawal) {
        return res.status(400).json({
          error: `Minimum withdrawal is ${minWithdrawal.toLocaleString('en-IN')} points.`,
        });
      }

      if (!user.bank_account_number || !user.bank_ifsc || !user.bank_holder_name || !user.bank_name) {
        return res.status(400).json({
          error: 'Please save your verified bank details in Wallet before requesting a withdrawal.',
        });
      }

      const withdrawTx = db.transaction(() => {
        const refId = generateReferenceId('WDR');
        const hold = reserveWithdrawalHold({
          userId: user.id,
          amountPoints,
          referenceId: refId,
          description: `Withdrawal hold reserved for ${user.bank_name} (${maskAccountNumber(user.bank_account_number!)})`,
          actor: user.public_id,
        });

        db.prepare(
          `INSERT INTO withdrawals (
            reference_id, user_id, amount_points, bank_holder_name, bank_name, bank_account_number, bank_ifsc, upi_id, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
        ).run(
          refId,
          user.id,
          amountPoints,
          user.bank_holder_name,
          user.bank_name,
          user.bank_account_number,
          user.bank_ifsc,
          user.upi_id || null
        );

        return {
          referenceId: refId,
          newBalancePoints: hold.balancePoints,
          heldPoints: hold.heldAfter,
          availableBalancePoints: hold.availableAfter,
        };
      });

      const result = withdrawTx.immediate();
      return res.status(201).json({
        success: true,
        ...result,
        message: 'Withdrawal request submitted. Points are reserved in hold pending Admin approval.',
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
        return res.status(400).json({ error: 'Insufficient available wallet balance for this withdrawal.' });
      }
      console.error('[PRO MATKA] Withdraw error:', err);
      return res.status(500).json({ error: 'Unable to submit withdrawal request.' });
    }
  });

  // 14. Player Push & In-App Notification Endpoints
  router.get('/notifications/vapid-public-key', requirePlayerAuth, (_req, res) => {
    const publicKey = getVapidPublicKey();
    res.json({ enabled: Boolean(publicKey), publicKey });
  });

  router.get('/notifications', requirePlayerAuth, (req, res) => {
    const userId = req.playerUser!.id;
    const notifications = db
      .prepare(
        `SELECT id, event_id, event_type, market_id, market_name, title, body, title_hi, body_hi, target_url, result_display, is_read, created_at
         FROM user_notifications
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT 50`
      )
      .all(userId);

    const unreadRow = db
      .prepare(`SELECT COUNT(*) as c FROM user_notifications WHERE user_id = ? AND is_read = 0`)
      .get(userId) as { c: number };

    const prefRow = db
      .prepare(
        `SELECT notifications_enabled, market_open_enabled, market_close_enabled,
                result_published_enabled, security_login_enabled, wallet_updates_enabled,
                permission_state, prompt_dismissed_at
         FROM user_notification_preferences
         WHERE user_id = ?`
      )
      .get(userId) as
      | {
          notifications_enabled: number;
          market_open_enabled: number;
          market_close_enabled: number;
          result_published_enabled: number;
          security_login_enabled: number;
          wallet_updates_enabled: number;
          permission_state: string;
          prompt_dismissed_at: string | null;
        }
      | undefined;

    const subRow = db
      .prepare(`SELECT COUNT(*) as c FROM push_subscriptions WHERE user_id = ? AND is_active = 1`)
      .get(userId) as { c: number };

    res.json({
      notifications,
      unreadCount: unreadRow.c,
      subscriptionCount: subRow.c,
      webPushEnabled: isWebPushConfigured(),
      preferences: {
        notificationsEnabled: prefRow ? Boolean(prefRow.notifications_enabled) : true,
        marketOpenEnabled: prefRow ? Boolean(prefRow.market_open_enabled) : true,
        marketCloseEnabled: prefRow ? Boolean(prefRow.market_close_enabled) : true,
        resultPublishedEnabled: prefRow ? Boolean(prefRow.result_published_enabled) : true,
        securityLoginEnabled: prefRow ? Boolean(prefRow.security_login_enabled) : true,
        walletUpdatesEnabled: prefRow ? Boolean(prefRow.wallet_updates_enabled) : true,
        permissionState: prefRow?.permission_state || 'default',
        promptDismissedAt: prefRow?.prompt_dismissed_at || null,
      },
    });
  });

  router.put('/notifications/preferences', requirePlayerAuth, (req, res) => {
    const userId = req.playerUser!.id;
    const existing = db
      .prepare(
        `SELECT notifications_enabled, market_open_enabled, market_close_enabled,
                result_published_enabled, security_login_enabled, wallet_updates_enabled,
                permission_state, prompt_dismissed_at
         FROM user_notification_preferences WHERE user_id = ?`
      )
      .get(userId) as
      | {
          notifications_enabled: number;
          market_open_enabled: number;
          market_close_enabled: number;
          result_published_enabled: number;
          security_login_enabled: number;
          wallet_updates_enabled: number;
          permission_state: string;
          prompt_dismissed_at: string | null;
        }
      | undefined;

    const notificationsEnabled =
      req.body?.notificationsEnabled !== undefined
        ? req.body.notificationsEnabled
          ? 1
          : 0
        : existing?.notifications_enabled ?? 1;
    const marketOpenEnabled =
      req.body?.marketOpenEnabled !== undefined
        ? req.body.marketOpenEnabled
          ? 1
          : 0
        : existing?.market_open_enabled ?? 1;
    const marketCloseEnabled =
      req.body?.marketCloseEnabled !== undefined
        ? req.body.marketCloseEnabled
          ? 1
          : 0
        : existing?.market_close_enabled ?? 1;
    const resultPublishedEnabled =
      req.body?.resultPublishedEnabled !== undefined
        ? req.body.resultPublishedEnabled
          ? 1
          : 0
        : existing?.result_published_enabled ?? 1;
    const securityLoginEnabled =
      req.body?.securityLoginEnabled !== undefined
        ? req.body.securityLoginEnabled
          ? 1
          : 0
        : existing?.security_login_enabled ?? 1;
    const walletUpdatesEnabled =
      req.body?.walletUpdatesEnabled !== undefined
        ? req.body.walletUpdatesEnabled
          ? 1
          : 0
        : existing?.wallet_updates_enabled ?? 1;
    const rawPerm = String(req.body?.permissionState ?? existing?.permission_state ?? 'default');
    const permissionState = ['default', 'granted', 'denied'].includes(rawPerm) ? rawPerm : 'default';
    const promptDismissedAt =
      req.body?.dismissPrompt === true
        ? new Date().toISOString()
        : existing?.prompt_dismissed_at || null;

    db.prepare(
      `INSERT INTO user_notification_preferences (
        user_id, notifications_enabled, market_open_enabled, market_close_enabled,
        result_published_enabled, security_login_enabled, wallet_updates_enabled,
        permission_state, prompt_dismissed_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        notifications_enabled = excluded.notifications_enabled,
        market_open_enabled = excluded.market_open_enabled,
        market_close_enabled = excluded.market_close_enabled,
        result_published_enabled = excluded.result_published_enabled,
        security_login_enabled = excluded.security_login_enabled,
        wallet_updates_enabled = excluded.wallet_updates_enabled,
        permission_state = excluded.permission_state,
        prompt_dismissed_at = excluded.prompt_dismissed_at,
        updated_at = datetime('now')`
    ).run(
      userId,
      notificationsEnabled,
      marketOpenEnabled,
      marketCloseEnabled,
      resultPublishedEnabled,
      securityLoginEnabled,
      walletUpdatesEnabled,
      permissionState,
      promptDismissedAt
    );

    // When a user disables notifications globally, immediately pause all device push subscriptions
    if (notificationsEnabled === 0) {
      db.prepare(`UPDATE push_subscriptions SET is_active = 0, updated_at = datetime('now') WHERE user_id = ?`).run(
        userId
      );
    }

    res.json({
      success: true,
      preferences: {
        notificationsEnabled: Boolean(notificationsEnabled),
        marketOpenEnabled: Boolean(marketOpenEnabled),
        marketCloseEnabled: Boolean(marketCloseEnabled),
        resultPublishedEnabled: Boolean(resultPublishedEnabled),
        securityLoginEnabled: Boolean(securityLoginEnabled),
        walletUpdatesEnabled: Boolean(walletUpdatesEnabled),
        permissionState,
        promptDismissedAt,
      },
    });
  });

  router.post('/notifications/subscribe', requirePlayerAuth, (req, res) => {
    const userId = req.playerUser!.id;
    const sub = req.body?.subscription || req.body;
    const endpoint = String(sub?.endpoint || '').trim();
    const p256dh = String(sub?.keys?.p256dh || '').trim();
    const auth = String(sub?.keys?.auth || '').trim();

    if (!isSafePushEndpoint(endpoint)) {
      return res.status(400).json({ error: 'Invalid or unsupported push subscription endpoint.' });
    }
    if (p256dh.length < 16 || p256dh.length > 256 || auth.length < 8 || auth.length > 128) {
      return res.status(400).json({ error: 'Invalid push encryption keys.' });
    }

    const userAgent = String(req.headers['user-agent'] || '').slice(0, 240);

    db.prepare(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, is_active, last_error, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, NULL, datetime('now'))
       ON CONFLICT(endpoint) DO UPDATE SET
         user_id = excluded.user_id,
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         user_agent = excluded.user_agent,
         is_active = 1,
         last_error = NULL,
         updated_at = datetime('now')`
    ).run(userId, endpoint, p256dh, auth, userAgent);

    db.prepare(
      `INSERT INTO user_notification_preferences (user_id, notifications_enabled, permission_state, updated_at)
       VALUES (?, 1, 'granted', datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         notifications_enabled = 1,
         permission_state = 'granted',
         updated_at = datetime('now')`
    ).run(userId);

    res.status(201).json({ success: true });
  });

  router.post('/notifications/unsubscribe', requirePlayerAuth, (req, res) => {
    const userId = req.playerUser!.id;
    const endpoint = String(req.body?.endpoint || '').trim();
    if (endpoint) {
      db.prepare(
        `UPDATE push_subscriptions SET is_active = 0, updated_at = datetime('now') WHERE user_id = ? AND endpoint = ?`
      ).run(userId, endpoint);
    } else {
      db.prepare(`UPDATE push_subscriptions SET is_active = 0, updated_at = datetime('now') WHERE user_id = ?`).run(
        userId
      );
    }
    res.json({ success: true });
  });

  router.post('/notifications/mark-read', requirePlayerAuth, (req, res) => {
    const userId = req.playerUser!.id;
    const notifId = Number(req.body?.id || req.body?.notificationId || 0);
    if (notifId > 0) {
      db.prepare(`UPDATE user_notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(notifId, userId);
    } else {
      db.prepare(`UPDATE user_notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`).run(userId);
    }
    res.json({ success: true });
  });

  return router;
}
