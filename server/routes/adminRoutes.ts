import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  db,
  getAppSetting,
  setAppSetting,
  applyLedgerMutation,
  finalizeWithdrawalHold,
  ensureUniqueReferralCode,
  recordAuditLog,
  verifyAuditLogChain,
} from '../db.ts';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashToken,
  generateReferenceId,
  sanitizeMobile,
  isValidIndianMobile,
  isSafeExternalUrl,
  createRateLimiter,
  DEFAULT_ROLE_PERMISSIONS,
  SUPPORT_FORBIDDEN_PERMISSIONS,
  hasAdminPermission,
  isSuperAdminRole,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
  verifyCookieCsrf,
  type AdminRole,
  type AdminPermission,
} from '../security.ts';
import {
  correctPublishedResult,
  getDailyCycleStatus,
  previewSettlement,
  publishAndSettleResult,
  runDailyMarketResetIfDue,
} from '../settlement.ts';
import { persistDomainsToPostgres } from '../../src/db/pgPersistence.ts';
import {
  ALL_PANA_SET,
  GALI_DISAWAR_ALLOWED_GAMES,
  formatResultDisplay,
  getISTNow,
  getPanaDigit,
  isGaliDisawarMarketIdentity,
  isValidHHMM,
} from '../../src/shared/matkaRules.ts';
import {
  saveUploadedImage,
  readConfinedImage,
  validateDataUrlImage,
  saveBrandingAsset,
  readBrandingAsset,
  deleteBrandingAsset,
} from '../uploads.ts';
import {
  checkMarketOpenTransitions,
  dispatchWalletUpdateNotification,
  getNotificationSettings,
  isWebPushConfigured,
  type NotificationAudienceGroup,
  type NotificationSettings,
} from '../notifications.ts';
import {
  BODY_FONTS,
  DEFAULT_APPEARANCE,
  FONT_SCALE_OPTIONS,
  HEADING_FONTS,
  PREMIUM_THEMES,
  type BrandingSlot,
  type FontScaleId,
  type StoredAppearanceConfig,
} from '../../src/shared/appearanceCatalog.ts';
import { createGaliDisawarAdminRouter } from './galiDisawarAdminRoutes.ts';
import { emitAppearanceUpdate } from '../liveResultEvents.ts';
import { resolvePublicAppearance } from './playerRoutes.ts';

const VALID_BRANDING_SLOTS: BrandingSlot[] = ['inAppLogo', 'externalAppIcon', 'splashLogo', 'loginBanner'];
const VALID_THEME_IDS = new Set(PREMIUM_THEMES.map((t) => t.id));
const VALID_HEADING_FONTS = new Set(HEADING_FONTS.map((f) => f.id));
const VALID_BODY_FONTS = new Set(BODY_FONTS.map((f) => f.id));
const VALID_FONT_SCALES = new Set<string>(FONT_SCALE_OPTIONS.map((s) => s.id));

function serializeAppearanceForAdmin(stored: StoredAppearanceConfig) {
  const assets: Record<BrandingSlot, string | null> = {
    inAppLogo: null,
    externalAppIcon: null,
    splashLogo: null,
    loginBanner: null,
  };
  for (const slot of VALID_BRANDING_SLOTS) {
    const fn = stored.assets?.[slot] || null;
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
    previousThemeId: stored.previousThemeId || null,
    previousHeadingFontId: stored.previousHeadingFontId || null,
    previousBodyFontId: stored.previousBodyFontId || null,
    previousFontScale: stored.previousFontScale || null,
    updatedAt: stored.updatedAt || null,
    updatedBy: stored.updatedBy || 'SYSTEM',
    updatedByAdminId: stored.updatedByAdminId ?? null,
  };
}

export interface AuthedAdmin {
  id: number;
  public_id: string;
  name: string;
  mobile: string;
  role: AdminRole;
  permissions: AdminPermission[];
  is_active: number;
  referral_code: string | null;
  allocated_points: number;
  used_points: number;
  min_bet_points: number;
  max_bet_points: number;
}

declare global {
  namespace Express {
    interface Request {
      adminUser?: AuthedAdmin;
      adminTokenHash?: string;
    }
  }
}

export function isTenantScopedAdmin(admin: AuthedAdmin): boolean {
  return admin.role === 'ADMIN';
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  // Prevent CSV formula injection in spreadsheet apps
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

const AUTHORIZED_ADMIN_ROLES = new Set<AdminRole>([
  'OWNER',
  'SUPERADMIN',
  'ADMIN',
  'FINANCE',
  'SUPPORT',
]);

export function getAuthenticatedAdminFromRequest(req: Request): {
  admin: AuthedAdmin;
  tokenHash: string;
  fromCookie: boolean;
} | null {
  const authHeader = req.headers.authorization || '';
  let token = '';
  let fromCookie = false;

  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req);
    if (cookies[ADMIN_SESSION_COOKIE]) {
      token = cookies[ADMIN_SESSION_COOKIE].trim();
      fromCookie = true;
    }
  }

  if (!token) return null;

  const tokenHash = hashToken(token);
  const session = db
    .prepare(
      `SELECT subject_id FROM sessions
       WHERE token_hash = ? AND subject_type = 'ADMIN' AND expires_at > datetime('now')`
    )
    .get(tokenHash) as { subject_id: number } | undefined;

  if (!session) return null;

  const row = db
    .prepare(
      `SELECT id, public_id, name, mobile, role, permissions_json, is_active,
              referral_code, COALESCE(allocated_points, 0) as allocated_points,
              COALESCE(used_points, 0) as used_points,
              COALESCE(min_bet_points, 10) as min_bet_points,
              COALESCE(max_bet_points, 50000) as max_bet_points
       FROM admin_users WHERE id = ?`
    )
    .get(session.subject_id) as
    | {
        id: number;
        public_id: string;
        name: string;
        mobile: string;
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

  if (!row || !row.is_active || !AUTHORIZED_ADMIN_ROLES.has(row.role)) {
    return null;
  }

  let permissions: AdminPermission[] = DEFAULT_ROLE_PERMISSIONS[row.role] || [];
  try {
    permissions = JSON.parse(row.permissions_json);
  } catch {
    permissions = DEFAULT_ROLE_PERMISSIONS[row.role] || [];
  }

  if (row.role === 'SUPPORT') {
    permissions = permissions.filter((p) => !SUPPORT_FORBIDDEN_PERMISSIONS.has(p));
  }
  if (row.role === 'ADMIN') {
    const adminAllowed = new Set<AdminPermission>(DEFAULT_ROLE_PERMISSIONS.ADMIN);
    permissions = permissions.filter((p) => adminAllowed.has(p));
  }

  return {
    admin: {
      id: row.id,
      public_id: row.public_id,
      name: row.name,
      mobile: row.mobile,
      role: row.role,
      permissions,
      is_active: row.is_active,
      referral_code: row.referral_code,
      allocated_points: row.allocated_points,
      used_points: row.used_points,
      min_bet_points: row.min_bet_points,
      max_bet_points: row.max_bet_points,
    },
    tokenHash,
    fromCookie,
  };
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const cookies = parseCookies(req);
  let token = '';
  let fromCookie = false;

  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (cookies[ADMIN_SESSION_COOKIE]) {
    token = cookies[ADMIN_SESSION_COOKIE].trim();
    fromCookie = true;
  }

  if (!token) {
    // If a normal player session cookie is present without an admin session, explicitly deny with 403
    if (cookies['pm_player_session']) {
      return res.status(403).json({ error: 'Access denied. Admin or SuperAdmin role is required.' });
    }
    return res.status(401).json({ error: 'Admin authentication required.' });
  }

  if (fromCookie && !verifyCookieCsrf(req)) {
    return res.status(403).json({ error: 'Cross-site request rejected. Please refresh and try again.' });
  }

  const tokenHash = hashToken(token);
  const session = db
    .prepare(
      `SELECT subject_id, subject_type FROM sessions
       WHERE token_hash = ? AND expires_at > datetime('now')`
    )
    .get(tokenHash) as { subject_id: number; subject_type: string } | undefined;

  if (!session) {
    if (fromCookie) {
      clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
    }
    return res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
  }

  if (session.subject_type !== 'ADMIN') {
    return res.status(403).json({ error: 'Access denied. Admin or SuperAdmin role is required.' });
  }

  const resolved = getAuthenticatedAdminFromRequest(req);
  if (!resolved) {
    if (fromCookie) {
      clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
    }
    return res.status(403).json({ error: 'Admin account is disabled or lacks required role.' });
  }

  req.adminUser = resolved.admin;
  req.adminTokenHash = resolved.tokenHash;
  return next();
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  const admin = req.adminUser;
  if (!admin) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  if (!isSuperAdminRole(admin.role)) {
    return res.status(403).json({ error: 'Access denied. SuperAdmin privileges are required for this action.' });
  }
  return next();
}

function requirePermission(perm: AdminPermission) {
  return (req: Request, res: Response, next: NextFunction) => {
    const admin = req.adminUser;
    if (!admin) {
      return res.status(401).json({ error: 'Admin authentication required.' });
    }
    if (!hasAdminPermission(admin.role, admin.permissions, perm)) {
      return res.status(403).json({
        error: `Access denied. Your ${admin.role} role does not have permission for this action.`,
      });
    }
    return next();
  };
}

function serializeAdminProfile(row: {
  id: number;
  public_id: string;
  name: string;
  mobile: string;
  role: AdminRole;
  permissions: AdminPermission[];
  referral_code?: string | null;
  allocated_points?: number;
  used_points?: number;
  min_bet_points?: number;
  max_bet_points?: number;
}) {
  const allocated = row.allocated_points ?? 0;
  const used = row.used_points ?? 0;
  return {
    id: row.id,
    publicId: row.public_id,
    name: row.name,
    mobile: row.mobile,
    role: row.role,
    isSuperAdmin: isSuperAdminRole(row.role),
    permissions: row.permissions,
    referralCode: row.referral_code || null,
    allocatedPoints: allocated,
    usedPoints: used,
    availablePoints: Math.max(0, allocated - used),
    minBetPoints: row.min_bet_points ?? 10,
    maxBetPoints: row.max_bet_points ?? 50000,
  };
}

export function createAdminRouter() {
  const router = express.Router();

  const adminLoginLimiter = createRateLimiter({
    keyPrefix: 'admin_login',
    windowMs: 60_000,
    maxRequests: 15,
    message: 'Too many admin sign-in attempts. Wait one minute.',
  });

  // 1. Check whether Owner setup is required (first-run bootstrap pattern; never expose admin mobile numbers)
  router.get('/status', (_req, res) => {
    const ownerExists = Boolean(
      db.prepare(`SELECT id FROM admin_users WHERE role = 'OWNER' LIMIT 1`).get()
    );
    const envPasscodeConfigured = Boolean((process.env.ADMIN_OWNER_PASSCODE || '').trim());

    res.json({
      requiresBootstrap: !ownerExists && !envPasscodeConfigured,
    });
  });

  // 2. One-Time Atomic First-Run Owner Claim/Bootstrap (locks itself once claimed or when env passcode is set)
  router.post('/bootstrap', adminLoginLimiter, (req, res) => {
    const envPasscode = (process.env.ADMIN_OWNER_PASSCODE || '').trim();
    if (envPasscode) {
      return res.status(403).json({
        error: 'Owner access is configured via server environment credentials. Sign in directly.',
      });
    }

    const name = String(req.body?.name || '').trim();
    const mobile = sanitizeMobile(req.body?.mobile);
    const password = String(req.body?.password || '');

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Enter an owner display name (2–60 characters).' });
    }
    if (!isValidIndianMobile(mobile)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number for the Owner account.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Owner password must be at least 8 characters.' });
    }

    try {
      const claimTx = db.transaction(() => {
        const existingOwner = db.prepare(`SELECT id FROM admin_users WHERE role = 'OWNER' LIMIT 1`).get();
        if (existingOwner) {
          throw new Error('ALREADY_CLAIMED');
        }

        const publicId = `ADM-${crypto.randomInt(1000, 9999)}`;
        const referralCode = ensureUniqueReferralCode('PM');
        const passwordHash = hashPassword(password);
        const info = db
          .prepare(
            `INSERT INTO admin_users (public_id, name, mobile, password_hash, role, permissions_json, is_active, referral_code)
             VALUES (?, ?, ?, ?, 'OWNER', ?, 1, ?)`
          )
          .run(publicId, name, mobile, passwordHash, JSON.stringify(DEFAULT_ROLE_PERMISSIONS.OWNER), referralCode);

        const adminId = Number(info.lastInsertRowid);
        const token = generateSessionToken();
        const tokenHash = hashToken(token);
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

        db.prepare(
          `INSERT INTO sessions (token_hash, subject_type, subject_id, ip_address, user_agent, expires_at)
           VALUES (?, 'ADMIN', ?, ?, ?, ?)`
        ).run(tokenHash, adminId, req.ip || null, req.headers['user-agent'] || null, expiresAt);

        recordAuditLog({
          actorType: 'ADMIN',
          actorId: adminId,
          actorName: name,
          actorRole: 'OWNER',
          action: 'OWNER_ACCOUNT_CLAIMED',
          targetType: 'ADMIN_USER',
          targetId: adminId,
          details: { publicId, mobile },
          ipAddress: req.ip,
        });

        return {
          token,
          admin: serializeAdminProfile({
            id: adminId,
            public_id: publicId,
            name,
            mobile,
            role: 'OWNER',
            permissions: DEFAULT_ROLE_PERMISSIONS.OWNER,
            referral_code: referralCode,
            allocated_points: 0,
            used_points: 0,
            min_bet_points: 10,
            max_bet_points: 50000,
          }),
        };
      });

      const out = claimTx.immediate();
      setSessionCookie(req, res, ADMIN_SESSION_COOKIE, out.token, ADMIN_SESSION_MAX_AGE_SECONDS);
      return res.status(201).json(out);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
        return res.status(409).json({ error: 'Owner account has already been set up. Please sign in.' });
      }
      console.error('[PRO MATKA] Admin bootstrap error:', err);
      return res.status(500).json({ error: 'Unable to complete owner setup.' });
    }
  });

  // 3. Admin Sign In (env passcode overrides owner fallback hash when configured)
  router.post('/login', adminLoginLimiter, (req, res) => {
    const mobile = sanitizeMobile(req.body?.mobile);
    const password = String(req.body?.password || '');

    if (!isValidIndianMobile(mobile) || !password) {
      return res.status(400).json({ error: 'Enter your registered admin mobile number and password.' });
    }

    const envPasscode = (process.env.ADMIN_OWNER_PASSCODE || '').trim();
    const envMobile = sanitizeMobile(process.env.ADMIN_OWNER_MOBILE || '9999999999');

    let adminRow = db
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
        }
      | undefined;

    // If server env passcode is set for the configured Owner mobile, verify it with timingSafeEqual
    let envMatched = false;
    if (envPasscode && mobile === envMobile) {
      const a = crypto.createHash('sha256').update(password).digest();
      const b = crypto.createHash('sha256').update(envPasscode).digest();
      if (crypto.timingSafeEqual(a, b)) {
        envMatched = true;
        if (!adminRow) {
          const publicId = `ADM-OWNER`;
          const info = db
            .prepare(
              `INSERT INTO admin_users (public_id, name, mobile, password_hash, role, permissions_json, is_active)
               VALUES (?, 'Platform Owner', ?, ?, 'OWNER', ?, 1)`
            )
            .run(publicId, envMobile, hashPassword(envPasscode), JSON.stringify(DEFAULT_ROLE_PERMISSIONS.OWNER));
          adminRow = db.prepare(`SELECT * FROM admin_users WHERE id = ?`).get(Number(info.lastInsertRowid)) as typeof adminRow;
        }
      } else if (adminRow && adminRow.role === 'OWNER') {
        // Env passcode always overrides any claimed fallback hash
        return res.status(401).json({ error: 'Invalid admin credentials.' });
      }
    }

    if (!envMatched) {
      if (!adminRow || !verifyPassword(password, adminRow.password_hash)) {
        return res.status(401).json({ error: 'Invalid admin mobile number or password.' });
      }
    }

    if (!adminRow || !adminRow.is_active) {
      return res.status(403).json({ error: 'This admin account is disabled.' });
    }

    let permissions: AdminPermission[] = DEFAULT_ROLE_PERMISSIONS[adminRow.role] || [];
    try {
      permissions = JSON.parse(adminRow.permissions_json);
    } catch {
      permissions = DEFAULT_ROLE_PERMISSIONS[adminRow.role] || [];
    }
    if (adminRow.role === 'SUPPORT') {
      permissions = permissions.filter((p) => !SUPPORT_FORBIDDEN_PERMISSIONS.has(p));
    }

    const token = generateSessionToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO sessions (token_hash, subject_type, subject_id, ip_address, user_agent, expires_at)
       VALUES (?, 'ADMIN', ?, ?, ?, ?)`
    ).run(tokenHash, adminRow.id, req.ip || null, req.headers['user-agent'] || null, expiresAt);

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: adminRow.id,
      actorName: adminRow.name,
      actorRole: adminRow.role,
      action: 'ADMIN_LOGIN',
      targetType: 'SESSION',
      targetId: adminRow.public_id,
      details: { mobile: adminRow.mobile },
      ipAddress: req.ip,
    });

    setSessionCookie(req, res, ADMIN_SESSION_COOKIE, token, ADMIN_SESSION_MAX_AGE_SECONDS);
    return res.json({
      token,
      admin: serializeAdminProfile({
        id: adminRow.id,
        public_id: adminRow.public_id,
        name: adminRow.name,
        mobile: adminRow.mobile,
        role: adminRow.role,
        permissions,
        referral_code: (adminRow as Record<string, unknown>).referral_code as string | null,
        allocated_points: Number((adminRow as Record<string, unknown>).allocated_points || 0),
        used_points: Number((adminRow as Record<string, unknown>).used_points || 0),
        min_bet_points: Number((adminRow as Record<string, unknown>).min_bet_points || 10),
        max_bet_points: Number((adminRow as Record<string, unknown>).max_bet_points || 50000),
      }),
    });
  });

  router.get('/me', requireAdminAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      admin: serializeAdminProfile(req.adminUser!),
    });
  });

  router.post('/logout', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const cookies = parseCookies(req);
    const fromCookie = !authHeader.startsWith('Bearer ') && Boolean(cookies[ADMIN_SESSION_COOKIE]);
    if (fromCookie && !verifyCookieCsrf(req)) {
      return res.status(403).json({ error: 'Cross-site request rejected.' });
    }
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : (cookies[ADMIN_SESSION_COOKIE] || '').trim();
    if (token) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ? AND subject_type = 'ADMIN'`).run(hashToken(token));
    }
    clearSessionCookie(req, res, ADMIN_SESSION_COOKIE);
    res.json({ success: true });
  });

  // 4. Dashboard Overview & Date-Filtered Reports (Tenant-scoped for ADMIN, platform-wide for SuperAdmin)
  router.get('/dashboard', requireAdminAuth, requirePermission('view_dashboard'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const fromDate = String(req.query.from || '').trim();
    const toDate = String(req.query.to || '').trim();
    const hasRange = /^\d{4}-\d{2}-\d{2}$/.test(fromDate) && /^\d{4}-\d{2}-\d{2}$/.test(toDate);

    const userStats = scoped
      ? db
          .prepare(
            `SELECT COUNT(*) as totalUsers,
                    SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END) as activeUsers,
                    SUM(CASE WHEN status = 'BLOCKED' THEN 1 ELSE 0 END) as blockedUsers,
                    COALESCE(SUM(balance_points), 0) as totalWalletLiability,
                    COALESCE(SUM(COALESCE(held_points, 0)), 0) as totalHeldPoints
             FROM users WHERE admin_id = ?`
          )
          .get(admin.id)
      : db
          .prepare(
            `SELECT COUNT(*) as totalUsers,
                    SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END) as activeUsers,
                    SUM(CASE WHEN status = 'BLOCKED' THEN 1 ELSE 0 END) as blockedUsers,
                    COALESCE(SUM(balance_points), 0) as totalWalletLiability,
                    COALESCE(SUM(COALESCE(held_points, 0)), 0) as totalHeldPoints
             FROM users`
          )
          .get();

    const betStats = scoped
      ? hasRange
        ? db
            .prepare(
              `SELECT COUNT(*) as totalBets,
                      COALESCE(SUM(b.stake_points), 0) as totalStake,
                      COALESCE(SUM(CASE WHEN b.status = 'WON' THEN b.win_points ELSE 0 END), 0) as totalPayout,
                      SUM(CASE WHEN b.status = 'PENDING' THEN 1 ELSE 0 END) as pendingBets
               FROM bets b JOIN users u ON u.id = b.user_id
               WHERE u.admin_id = ? AND b.bet_date BETWEEN ? AND ?`
            )
            .get(admin.id, fromDate, toDate)
        : db
            .prepare(
              `SELECT COUNT(*) as totalBets,
                      COALESCE(SUM(b.stake_points), 0) as totalStake,
                      COALESCE(SUM(CASE WHEN b.status = 'WON' THEN b.win_points ELSE 0 END), 0) as totalPayout,
                      SUM(CASE WHEN b.status = 'PENDING' THEN 1 ELSE 0 END) as pendingBets
               FROM bets b JOIN users u ON u.id = b.user_id
               WHERE u.admin_id = ?`
            )
            .get(admin.id)
      : hasRange
      ? db
          .prepare(
            `SELECT COUNT(*) as totalBets,
                    COALESCE(SUM(stake_points), 0) as totalStake,
                    COALESCE(SUM(CASE WHEN status = 'WON' THEN win_points ELSE 0 END), 0) as totalPayout,
                    SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pendingBets
             FROM bets WHERE bet_date BETWEEN ? AND ?`
          )
          .get(fromDate, toDate)
      : db
          .prepare(
            `SELECT COUNT(*) as totalBets,
                    COALESCE(SUM(stake_points), 0) as totalStake,
                    COALESCE(SUM(CASE WHEN status = 'WON' THEN win_points ELSE 0 END), 0) as totalPayout,
                    SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pendingBets
             FROM bets`
          )
          .get();

    const depositStats = scoped
      ? hasRange
        ? db
            .prepare(
              `SELECT COUNT(*) as totalCount,
                      COALESCE(SUM(CASE WHEN d.status = 'COMPLETED' THEN d.amount_points ELSE 0 END), 0) as completedTotal,
                      SUM(CASE WHEN d.status IN ('PENDING', 'PENDING_REVIEW') THEN 1 ELSE 0 END) as pendingCount
               FROM deposits d JOIN users u ON u.id = d.user_id
               WHERE u.admin_id = ? AND date(d.created_at) BETWEEN ? AND ?`
            )
            .get(admin.id, fromDate, toDate)
        : db
            .prepare(
              `SELECT COUNT(*) as totalCount,
                      COALESCE(SUM(CASE WHEN d.status = 'COMPLETED' THEN d.amount_points ELSE 0 END), 0) as completedTotal,
                      SUM(CASE WHEN d.status IN ('PENDING', 'PENDING_REVIEW') THEN 1 ELSE 0 END) as pendingCount
               FROM deposits d JOIN users u ON u.id = d.user_id
               WHERE u.admin_id = ?`
            )
            .get(admin.id)
      : hasRange
      ? db
          .prepare(
            `SELECT COUNT(*) as totalCount,
                    COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN amount_points ELSE 0 END), 0) as completedTotal,
                    SUM(CASE WHEN status IN ('PENDING', 'PENDING_REVIEW') THEN 1 ELSE 0 END) as pendingCount
             FROM deposits WHERE date(created_at) BETWEEN ? AND ?`
          )
          .get(fromDate, toDate)
      : db
          .prepare(
            `SELECT COUNT(*) as totalCount,
                    COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN amount_points ELSE 0 END), 0) as completedTotal,
                    SUM(CASE WHEN status IN ('PENDING', 'PENDING_REVIEW') THEN 1 ELSE 0 END) as pendingCount
             FROM deposits`
          )
          .get();

    const withdrawalStats = scoped
      ? hasRange
        ? db
            .prepare(
              `SELECT COUNT(*) as totalCount,
                      COALESCE(SUM(CASE WHEN w.status = 'APPROVED' THEN w.amount_points ELSE 0 END), 0) as approvedTotal,
                      SUM(CASE WHEN w.status = 'PENDING' THEN 1 ELSE 0 END) as pendingCount,
                      COALESCE(SUM(CASE WHEN w.status = 'PENDING' THEN w.amount_points ELSE 0 END), 0) as pendingAmount
               FROM withdrawals w JOIN users u ON u.id = w.user_id
               WHERE u.admin_id = ? AND date(w.created_at) BETWEEN ? AND ?`
            )
            .get(admin.id, fromDate, toDate)
        : db
            .prepare(
              `SELECT COUNT(*) as totalCount,
                      COALESCE(SUM(CASE WHEN w.status = 'APPROVED' THEN w.amount_points ELSE 0 END), 0) as approvedTotal,
                      SUM(CASE WHEN w.status = 'PENDING' THEN 1 ELSE 0 END) as pendingCount,
                      COALESCE(SUM(CASE WHEN w.status = 'PENDING' THEN w.amount_points ELSE 0 END), 0) as pendingAmount
               FROM withdrawals w JOIN users u ON u.id = w.user_id
               WHERE u.admin_id = ?`
            )
            .get(admin.id)
      : hasRange
      ? db
          .prepare(
            `SELECT COUNT(*) as totalCount,
                    COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_points ELSE 0 END), 0) as approvedTotal,
                    SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pendingCount,
                    COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_points ELSE 0 END), 0) as pendingAmount
             FROM withdrawals WHERE date(created_at) BETWEEN ? AND ?`
          )
          .get(fromDate, toDate)
      : db
          .prepare(
            `SELECT COUNT(*) as totalCount,
                    COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_points ELSE 0 END), 0) as approvedTotal,
                    SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pendingCount,
                    COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_points ELSE 0 END), 0) as pendingAmount
             FROM withdrawals`
          )
          .get();

    const dailyActivity = scoped
      ? db
          .prepare(
            `SELECT b.bet_date as day,
                    COUNT(*) as betCount,
                    COALESCE(SUM(b.stake_points), 0) as stakePoints,
                    COALESCE(SUM(b.win_points), 0) as payoutPoints
             FROM bets b JOIN users u ON u.id = b.user_id
             WHERE u.admin_id = ?
             GROUP BY b.bet_date
             ORDER BY b.bet_date DESC
             LIMIT 7`
          )
          .all(admin.id)
          .reverse()
      : db
          .prepare(
            `SELECT bet_date as day,
                    COUNT(*) as betCount,
                    COALESCE(SUM(stake_points), 0) as stakePoints,
                    COALESCE(SUM(win_points), 0) as payoutPoints
             FROM bets
             GROUP BY bet_date
             ORDER BY bet_date DESC
             LIMIT 7`
          )
          .all()
          .reverse();

    const recentLedger = scoped
      ? db
          .prepare(
            `SELECT l.*, u.name as user_name, u.public_id as user_public_id
             FROM ledger_entries l
             JOIN users u ON u.id = l.user_id
             WHERE u.admin_id = ?
             ORDER BY l.id DESC LIMIT 15`
          )
          .all(admin.id)
      : db
          .prepare(
            `SELECT l.*, u.name as user_name, u.public_id as user_public_id
             FROM ledger_entries l
             JOIN users u ON u.id = l.user_id
             ORDER BY l.id DESC LIMIT 15`
          )
          .all();

    const todayDate = getISTNow().dateStr;
    const todayBets = (scoped
      ? db
          .prepare(
            `SELECT COUNT(*) as todayBidsCount,
                    COALESCE(SUM(b.stake_points), 0) as todayBidsVolume,
                    COALESCE(SUM(CASE WHEN b.status = 'WON' THEN b.win_points ELSE 0 END), 0) as todaySettledPayouts
             FROM bets b JOIN users u ON u.id = b.user_id
             WHERE u.admin_id = ? AND b.bet_date = ?`
          )
          .get(admin.id, todayDate)
      : db
          .prepare(
            `SELECT COUNT(*) as todayBidsCount,
                    COALESCE(SUM(stake_points), 0) as todayBidsVolume,
                    COALESCE(SUM(CASE WHEN status = 'WON' THEN win_points ELSE 0 END), 0) as todaySettledPayouts
             FROM bets WHERE bet_date = ?`
          )
          .get(todayDate)) as {
      todayBidsCount: number;
      todayBidsVolume: number;
      todaySettledPayouts: number;
    };

    const pendingDepositsSummary = (scoped
      ? db
          .prepare(
            `SELECT COUNT(*) as pendingCount,
                    COALESCE(SUM(d.amount_points), 0) as pendingAmount
             FROM deposits d JOIN users u ON u.id = d.user_id
             WHERE u.admin_id = ? AND d.status IN ('PENDING', 'PENDING_REVIEW')`
          )
          .get(admin.id)
      : db
          .prepare(
            `SELECT COUNT(*) as pendingCount,
                    COALESCE(SUM(amount_points), 0) as pendingAmount
             FROM deposits WHERE status IN ('PENDING', 'PENDING_REVIEW')`
          )
          .get()) as { pendingCount: number; pendingAmount: number };

    res.json({
      userStats,
      betStats,
      depositStats: {
        ...(depositStats as Record<string, unknown>),
        pendingAmount: pendingDepositsSummary.pendingAmount || 0,
      },
      withdrawalStats,
      todayStats: {
        date: todayDate,
        bidsCount: todayBets.todayBidsCount || 0,
        bidsVolume: todayBets.todayBidsVolume || 0,
        settledPayouts: todayBets.todaySettledPayouts || 0,
        netMargin: (todayBets.todayBidsVolume || 0) - (todayBets.todaySettledPayouts || 0),
        pendingDepositsCount: pendingDepositsSummary.pendingCount || 0,
        pendingDepositsAmount: pendingDepositsSummary.pendingAmount || 0,
      },
      dailyActivity,
      recentLedger,
      adminWallet: {
        referralCode: admin.referral_code,
        allocatedPoints: admin.allocated_points,
        usedPoints: admin.used_points,
        availablePoints: Math.max(0, admin.allocated_points - admin.used_points),
        minBetPoints: admin.min_bet_points,
        maxBetPoints: admin.max_bet_points,
      },
      serverTime: getISTNow(),
    });
  });

  // 4b. Admin Own Settings (Referral Code, Allocated Points, Own Bet Limits) & Market Bet Summary
  router.get('/my-settings', requireAdminAuth, requirePermission('view_dashboard'), (req, res) => {
    const admin = req.adminUser!;
    const platformMinBet = getAppSetting<number>('default_min_bet_points', 10);
    const platformMaxBet = getAppSetting<number>('default_max_bet_points', 50000);
    const recentAllocations = db
      .prepare(
        `SELECT * FROM admin_point_allocations WHERE admin_id = ? ORDER BY id DESC LIMIT 20`
      )
      .all(admin.id);

    res.json({
      profile: serializeAdminProfile(admin),
      platformBounds: {
        minBetPoints: platformMinBet,
        maxBetPoints: platformMaxBet,
      },
      recentAllocations,
    });
  });

  router.put('/my-settings', requireAdminAuth, requirePermission('view_dashboard'), (req, res) => {
    const admin = req.adminUser!;
    const platformMinBet = getAppSetting<number>('default_min_bet_points', 10);
    const platformMaxBet = getAppSetting<number>('default_max_bet_points', 50000);
    const minBetPoints = Math.floor(Number(req.body?.minBetPoints));
    const maxBetPoints = Math.floor(Number(req.body?.maxBetPoints));

    if (!Number.isInteger(minBetPoints) || minBetPoints < platformMinBet) {
      return res.status(400).json({
        error: `Minimum bet cannot be lower than the platform minimum (${platformMinBet} points).`,
      });
    }
    if (!Number.isInteger(maxBetPoints) || maxBetPoints < minBetPoints || maxBetPoints > platformMaxBet) {
      return res.status(400).json({
        error: `Maximum bet must be between ${minBetPoints} and the platform maximum (${platformMaxBet.toLocaleString('en-IN')} points).`,
      });
    }

    db.prepare(
      `UPDATE admin_users SET min_bet_points = ?, max_bet_points = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(minBetPoints, maxBetPoints, admin.id);

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: admin.id,
      actorName: admin.name,
      actorRole: admin.role,
      action: 'ADMIN_UPDATE_BET_LIMITS',
      targetType: 'ADMIN_USER',
      targetId: admin.public_id,
      details: { minBetPoints, maxBetPoints },
      ipAddress: req.ip,
    });

    res.json({ success: true, minBetPoints, maxBetPoints });
  });

  router.get('/bet-summary', requireAdminAuth, requirePermission('view_dashboard'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const date = String(req.query.date || getISTNow().dateStr).trim();
    const useDate = /^\d{4}-\d{2}-\d{2}$/.test(date);

    let sql = `
      SELECT m.id as market_id, m.name as market_name, m.is_starline,
             COUNT(b.id) as bet_count,
             COALESCE(SUM(b.stake_points), 0) as total_stake,
             COALESCE(SUM(CASE WHEN b.status = 'WON' THEN b.win_points ELSE 0 END), 0) as total_payout,
             SUM(CASE WHEN b.status = 'PENDING' THEN 1 ELSE 0 END) as pending_count
      FROM bets b
      JOIN users u ON u.id = b.user_id
      JOIN markets m ON m.id = b.market_id
      WHERE 1=1
    `;
    const params: unknown[] = [];
    if (scoped) {
      sql += ` AND u.admin_id = ?`;
      params.push(admin.id);
    }
    if (useDate) {
      sql += ` AND b.bet_date = ?`;
      params.push(date);
    }
    sql += ` GROUP BY m.id, m.name, m.is_starline ORDER BY total_stake DESC`;

    const summary = db.prepare(sql).all(...params);
    res.json({ date: useDate ? date : 'ALL', summary });
  });

  // 5. Users Management (Strictly tenant-isolated for ADMIN)
  router.get('/users', requireAdminAuth, requirePermission('view_users'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || 'ALL').toUpperCase();

    let sql = `SELECT u.id, u.public_id, u.name, u.mobile, u.mobile_verified, u.balance_points,
                      COALESCE(u.held_points, 0) as held_points, u.admin_id, u.referral_code_used,
                      adm.name as admin_name, u.status, u.blocked_reason,
                      u.preferred_language, u.bank_holder_name, u.bank_name, u.bank_account_number, u.bank_ifsc, u.upi_id, u.created_at
               FROM users u
               LEFT JOIN admin_users adm ON adm.id = u.admin_id
               WHERE 1=1`;
    const params: unknown[] = [];

    if (scoped) {
      sql += ` AND u.admin_id = ?`;
      params.push(admin.id);
    }
    if (q) {
      sql += ` AND (u.name LIKE ? OR u.mobile LIKE ? OR u.public_id LIKE ?)`;
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    if (status === 'ACTIVE' || status === 'BLOCKED') {
      sql += ` AND u.status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY u.id DESC LIMIT 200`;

    const users = db.prepare(sql).all(...params);
    res.json({ users });
  });

  router.get('/users/:id', requireAdminAuth, requirePermission('view_users'), (req, res) => {
    const admin = req.adminUser!;
    const userId = Number(req.params.id);
    const user = db
      .prepare(
        `SELECT id, public_id, name, mobile, mobile_verified, balance_points,
                COALESCE(held_points, 0) as held_points, admin_id, referral_code_used,
                status, blocked_reason, preferred_language, bank_holder_name, bank_name,
                bank_account_number, bank_ifsc, upi_id, created_at
         FROM users WHERE id = ?`
      )
      .get(userId) as ({ admin_id: number | null } & Record<string, unknown>) | undefined;
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (isTenantScopedAdmin(admin) && user.admin_id !== admin.id) {
      return res.status(403).json({ error: 'Access denied. You can only view players registered under your referral code.' });
    }

    const bets = db
      .prepare(
        `SELECT b.*, m.name as market_name FROM bets b JOIN markets m ON m.id = b.market_id
         WHERE b.user_id = ? ORDER BY b.id DESC LIMIT 100`
      )
      .all(userId);
    const ledger = db
      .prepare(`SELECT * FROM ledger_entries WHERE user_id = ? ORDER BY id DESC LIMIT 100`)
      .all(userId);
    const deposits = db
      .prepare(`SELECT * FROM deposits WHERE user_id = ? ORDER BY id DESC LIMIT 50`)
      .all(userId);
    const withdrawals = db
      .prepare(`SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 50`)
      .all(userId);

    res.json({ user, bets, ledger, deposits, withdrawals });
  });

  router.post('/users/:id/block', requireAdminAuth, requirePermission('manage_users'), (req, res) => {
    const admin = req.adminUser!;
    const userId = Number(req.params.id);
    const action = String(req.body?.action || '').toUpperCase(); // BLOCK | UNBLOCK
    const reason = String(req.body?.reason || '').trim();

    if (!['BLOCK', 'UNBLOCK'].includes(action)) {
      return res.status(400).json({ error: 'Specify BLOCK or UNBLOCK.' });
    }
    if (reason.length < 4) {
      return res.status(400).json({ error: 'A clear reason (at least 4 characters) is mandatory.' });
    }

    const user = db.prepare(`SELECT id, public_id, name, status, admin_id FROM users WHERE id = ?`).get(userId) as
      | { id: number; public_id: string; name: string; status: string; admin_id: number | null }
      | undefined;
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (isTenantScopedAdmin(admin) && user.admin_id !== admin.id) {
      return res.status(403).json({ error: 'Access denied. You can only manage players registered under your referral code.' });
    }

    const nextStatus = action === 'BLOCK' ? 'BLOCKED' : 'ACTIVE';
    db.prepare(`UPDATE users SET status = ?, blocked_reason = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextStatus,
      action === 'BLOCK' ? reason : null,
      userId
    );

    if (action === 'BLOCK') {
      db.prepare(`DELETE FROM sessions WHERE subject_type = 'USER' AND subject_id = ?`).run(userId);
    }

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: admin.id,
      actorName: admin.name,
      actorRole: admin.role,
      action: action === 'BLOCK' ? 'BLOCK_USER' : 'UNBLOCK_USER',
      targetType: 'USER',
      targetId: user.public_id,
      details: { userId, userName: user.name, reason, previousStatus: user.status, nextStatus },
      ipAddress: req.ip,
    });

    res.json({ success: true, status: nextStatus });
  });

  // Admin-assisted password reset (SuperAdmin or owning Admin; blocked for SUPPORT)
  router.post('/users/:id/reset-password', requireAdminAuth, requirePermission('manage_users'), (req, res) => {
    const admin = req.adminUser!;
    if (admin.role === 'SUPPORT') {
      return res.status(403).json({ error: 'Support accounts cannot reset user passwords.' });
    }
    const userId = Number(req.params.id);
    const newPassword = String(req.body?.newPassword || '');
    const reason = String(req.body?.reason || '').trim();

    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }
    if (reason.length < 4) {
      return res.status(400).json({ error: 'Please provide a brief verification reason (min 4 characters).' });
    }

    const user = db.prepare(`SELECT id, public_id, name, mobile, admin_id FROM users WHERE id = ?`).get(userId) as
      | { id: number; public_id: string; name: string; mobile: string; admin_id: number | null }
      | undefined;
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (isTenantScopedAdmin(admin) && user.admin_id !== admin.id) {
      return res.status(403).json({ error: 'Access denied. You can only manage players registered under your referral code.' });
    }

    const newHash = hashPassword(newPassword);
    db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(newHash, user.id);
    // Invalidate all existing user sessions so the new password takes immediate effect
    db.prepare(`DELETE FROM sessions WHERE subject_type = 'USER' AND subject_id = ?`).run(user.id);

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: admin.id,
      actorName: admin.name,
      actorRole: admin.role,
      action: 'ADMIN_RESET_USER_PASSWORD',
      targetType: 'USER',
      targetId: user.public_id,
      details: { userId: user.id, mobile: user.mobile, reason },
      ipAddress: req.ip,
    });

    res.json({ success: true, message: `Password updated for ${user.name}. Existing sessions were signed out.` });
  });

  // Manual Balance Credit / Debit (Tenant-isolated + Admin available points check + Atomic DB Transaction)
  router.post('/users/:id/adjust-balance', requireAdminAuth, requirePermission('adjust_balances'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const userId = Number(req.params.id);
    const type = String(req.body?.type || '').toUpperCase(); // CREDIT | DEBIT
    const amountPoints = Number(req.body?.amountPoints);
    const reason = String(req.body?.reason || '').trim();

    if (!['CREDIT', 'DEBIT'].includes(type)) {
      return res.status(400).json({ error: 'Adjustment type must be CREDIT or DEBIT.' });
    }
    if (!Number.isInteger(amountPoints) || amountPoints <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive whole number of points.' });
    }
    if (reason.length < 5) {
      return res.status(400).json({ error: 'A detailed mandatory reason (minimum 5 characters) is required.' });
    }

    try {
      const tx = db.transaction(() => {
        const targetUser = db
          .prepare(`SELECT id, admin_id FROM users WHERE id = ?`)
          .get(userId) as { id: number; admin_id: number | null } | undefined;
        if (!targetUser) {
          throw new Error('USER_NOT_FOUND');
        }
        if (scoped && targetUser.admin_id !== admin.id) {
          throw new Error('FORBIDDEN_TENANT');
        }

        // Tenant Admins can only credit within their available allocated points (allocated_points - used_points)
        if (scoped && type === 'CREDIT') {
          const deductAdmin = db
            .prepare(
              `UPDATE admin_users
               SET used_points = COALESCE(used_points, 0) + ?, updated_at = datetime('now')
               WHERE id = ? AND (COALESCE(allocated_points, 0) - COALESCE(used_points, 0)) >= ?`
            )
            .run(amountPoints, admin.id, amountPoints);
          if (deductAdmin.changes !== 1) {
            throw new Error('ADMIN_INSUFFICIENT_POINTS');
          }
        }

        const refId = generateReferenceId('ADJ');
        const delta = type === 'CREDIT' ? amountPoints : -amountPoints;
        const ledger = applyLedgerMutation({
          userId,
          amountDelta: delta,
          entryType: type === 'CREDIT' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
          referenceId: refId,
          description: `Admin ${type.toLowerCase()} adjustment: ${reason}`,
          actor: `${admin.name} (${admin.role})`,
        });

        recordAuditLog({
          actorType: 'ADMIN',
          actorId: admin.id,
          actorName: admin.name,
          actorRole: admin.role,
          action: type === 'CREDIT' ? 'ADMIN_CREDIT_BALANCE' : 'ADMIN_DEBIT_BALANCE',
          targetType: 'USER',
          targetId: userId,
          details: {
            referenceId: refId,
            amountPoints,
            balanceBefore: ledger.balanceBefore,
            balanceAfter: ledger.balanceAfter,
            deductedFromAdminAllocation: scoped && type === 'CREDIT',
            reason,
          },
          ipAddress: req.ip,
        });

        return { referenceId: refId, ...ledger };
      });

      const out = tx.immediate();
      return res.json({ success: true, ...out });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'FORBIDDEN_TENANT') {
        return res.status(403).json({
          error: 'Access denied. You can only credit or manage users registered with your referral code.',
        });
      }
      if (err instanceof Error && err.message === 'ADMIN_INSUFFICIENT_POINTS') {
        return res.status(400).json({
          error: 'Insufficient allocated points available. Request a point allocation from SuperAdmin.',
        });
      }
      if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
        return res.status(400).json({ error: 'Cannot deduct more points than the user currently has available.' });
      }
      if (err instanceof Error && err.message === 'USER_NOT_FOUND') {
        return res.status(404).json({ error: 'User not found.' });
      }
      console.error('[PRO MATKA] Balance adjustment error:', err);
      return res.status(500).json({ error: 'Balance adjustment failed.' });
    }
  });

  // 5b. Dedicated Admin Add User Points (Idempotent, Optional Note, Audit Record, Tenant-Isolated)
  router.get('/point-credits', requireAdminAuth, requirePermission('adjust_balances'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const q = String(req.query.q || '').trim();
    const userIdFilter = Number(req.query.userId || 0);
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));

    let sql = `
      SELECT c.id, c.reference_id, c.user_id, c.user_public_id, c.user_name, c.user_mobile,
             c.admin_id, c.admin_name, c.admin_role, c.amount_points,
             c.balance_before, c.balance_after, c.note, c.created_at
      FROM admin_user_point_credits c
      JOIN users u ON u.id = c.user_id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (scoped) {
      sql += ` AND u.admin_id = ?`;
      params.push(admin.id);
    }
    if (Number.isInteger(userIdFilter) && userIdFilter > 0) {
      sql += ` AND c.user_id = ?`;
      params.push(userIdFilter);
    }
    if (q) {
      const like = `%${q}%`;
      sql += ` AND (c.user_name LIKE ? OR c.user_mobile LIKE ? OR c.user_public_id LIKE ? OR c.reference_id LIKE ? OR c.admin_name LIKE ? OR c.note LIKE ?)`;
      params.push(like, like, like, like, like, like);
    }
    sql += ` ORDER BY c.id DESC LIMIT ?`;
    params.push(limit);

    const credits = db.prepare(sql).all(...params);

    let adminAllocation: { allocatedPoints: number; usedPoints: number; availablePoints: number } | null = null;
    if (scoped) {
      const admRow = db
        .prepare(
          `SELECT COALESCE(allocated_points, 0) as allocated_points, COALESCE(used_points, 0) as used_points
           FROM admin_users WHERE id = ?`
        )
        .get(admin.id) as { allocated_points: number; used_points: number } | undefined;
      if (admRow) {
        adminAllocation = {
          allocatedPoints: admRow.allocated_points,
          usedPoints: admRow.used_points,
          availablePoints: Math.max(0, admRow.allocated_points - admRow.used_points),
        };
      }
    }

    res.json({ credits, adminAllocation });
  });

  router.post('/users/:id/add-points', requireAdminAuth, requirePermission('adjust_balances'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const userId = Number(req.params.id);
    const amountPoints = Number(req.body?.amountPoints);
    const note = String(req.body?.note ?? '').trim();
    const idempotencyKey = String(req.body?.idempotencyKey || '').trim();

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Please select a valid user.' });
    }
    if (!Number.isInteger(amountPoints) || amountPoints <= 0) {
      return res.status(400).json({ error: 'Points must be a positive whole number.' });
    }
    if (amountPoints > 10_000_000) {
      return res.status(400).json({ error: 'Single point credit cannot exceed 1,00,00,000 points.' });
    }
    if (note.length > 200) {
      return res.status(400).json({ error: 'Optional note cannot exceed 200 characters.' });
    }
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 120 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
      return res.status(400).json({ error: 'Missing or invalid request idempotency key.' });
    }

    try {
      const tx = db.transaction(() => {
        // Strict idempotency guard inside IMMEDIATE transaction to prevent duplicate credits
        const existing = db
          .prepare(
            `SELECT id, reference_id, user_id, user_public_id, user_name, user_mobile,
                    admin_id, admin_name, admin_role, amount_points,
                    balance_before, balance_after, note, created_at
             FROM admin_user_point_credits
             WHERE idempotency_key = ?
             LIMIT 1`
          )
          .get(idempotencyKey) as
          | {
              id: number;
              reference_id: string;
              user_id: number;
              user_public_id: string;
              user_name: string;
              user_mobile: string;
              admin_id: number;
              admin_name: string;
              admin_role: string;
              amount_points: number;
              balance_before: number;
              balance_after: number;
              note: string;
              created_at: string;
            }
          | undefined;

        if (existing) {
          if (existing.user_id !== userId || (scoped && existing.admin_id !== admin.id)) {
            throw new Error('IDEMPOTENCY_CONFLICT');
          }
          return {
            duplicatePrevented: true,
            referenceId: existing.reference_id,
            balanceBefore: existing.balance_before,
            balanceAfter: existing.balance_after,
            credit: existing,
          };
        }

        const targetUser = db
          .prepare(`SELECT id, public_id, name, mobile, admin_id, status FROM users WHERE id = ?`)
          .get(userId) as
          | {
              id: number;
              public_id: string;
              name: string;
              mobile: string;
              admin_id: number | null;
              status: string;
            }
          | undefined;

        if (!targetUser) {
          throw new Error('USER_NOT_FOUND');
        }
        if (scoped && targetUser.admin_id !== admin.id) {
          throw new Error('FORBIDDEN_TENANT');
        }

        // Tenant Admins can only credit within their available allocated points
        if (scoped) {
          const deductAdmin = db
            .prepare(
              `UPDATE admin_users
               SET used_points = COALESCE(used_points, 0) + ?, updated_at = datetime('now')
               WHERE id = ? AND (COALESCE(allocated_points, 0) - COALESCE(used_points, 0)) >= ?`
            )
            .run(amountPoints, admin.id, amountPoints);
          if (deductAdmin.changes !== 1) {
            throw new Error('ADMIN_INSUFFICIENT_POINTS');
          }
        }

        const refId = generateReferenceId('CRD');
        const description = note
          ? `Points added by Admin: ${note}`
          : 'Points added by Admin';

        const ledger = applyLedgerMutation({
          userId: targetUser.id,
          amountDelta: amountPoints,
          entryType: 'ADMIN_CREDIT',
          referenceId: refId,
          description,
          actor: `${admin.name} (${admin.role})`,
        });

        const insertRes = db
          .prepare(
            `INSERT INTO admin_user_point_credits (
              idempotency_key, reference_id, user_id, user_public_id, user_name, user_mobile,
              admin_id, admin_name, admin_role, amount_points, balance_before, balance_after, note
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            idempotencyKey,
            refId,
            targetUser.id,
            targetUser.public_id,
            targetUser.name,
            targetUser.mobile,
            admin.id,
            admin.name,
            admin.role,
            amountPoints,
            ledger.balanceBefore,
            ledger.balanceAfter,
            note
          );

        const created = db
          .prepare(
            `SELECT id, reference_id, user_id, user_public_id, user_name, user_mobile,
                    admin_id, admin_name, admin_role, amount_points,
                    balance_before, balance_after, note, created_at
             FROM admin_user_point_credits WHERE id = ?`
          )
          .get(Number(insertRes.lastInsertRowid));

        recordAuditLog({
          actorType: 'ADMIN',
          actorId: admin.id,
          actorName: admin.name,
          actorRole: admin.role,
          action: 'ADMIN_ADD_USER_POINTS',
          targetType: 'USER',
          targetId: targetUser.id,
          details: {
            referenceId: refId,
            userPublicId: targetUser.public_id,
            userName: targetUser.name,
            amountPoints,
            balanceBefore: ledger.balanceBefore,
            balanceAfter: ledger.balanceAfter,
            note: note || null,
            deductedFromAdminAllocation: scoped,
          },
          ipAddress: req.ip,
        });

        return {
          duplicatePrevented: false,
          referenceId: refId,
          balanceBefore: ledger.balanceBefore,
          balanceAfter: ledger.balanceAfter,
          credit: created,
        };
      });

      const out = tx.immediate();
      return res.status(out.duplicatePrevented ? 200 : 201).json({ success: true, ...out });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'IDEMPOTENCY_CONFLICT') {
        return res.status(409).json({ error: 'This request key was already used for a different transaction.' });
      }
      if (err instanceof Error && err.message === 'FORBIDDEN_TENANT') {
        return res.status(403).json({
          error: 'Access denied. You can only add points to users registered under your referral code.',
        });
      }
      if (err instanceof Error && err.message === 'ADMIN_INSUFFICIENT_POINTS') {
        return res.status(400).json({
          error: 'Insufficient allocated points available. Request a point allocation from SuperAdmin.',
        });
      }
      if (err instanceof Error && err.message === 'USER_NOT_FOUND') {
        return res.status(404).json({ error: 'User not found.' });
      }
      console.error('[PRO MATKA] Admin add user points error:', err);
      return res.status(500).json({ error: 'Unable to add points to user right now.' });
    }
  });

  // 6. Markets CRUD & Schedule Controls (Manual Admin-created Main Markets & Starline only)
  router.get('/markets', requireAdminAuth, requirePermission('view_dashboard'), (_req, res) => {
    const markets = db
      .prepare(
        `SELECT * FROM markets
         WHERE COALESCE(is_gali_disawar, 0) = 0
           AND COALESCE(is_archived, 0) = 0
         ORDER BY is_starline ASC, display_order ASC, id ASC`
      )
      .all();
    res.json({ markets });
  });

  router.post('/markets', requireAdminAuth, requirePermission('manage_markets'), (req, res) => {
    const name = String(req.body?.name || '').trim().toUpperCase();
    const nameHi = String(req.body?.nameHi || name).trim();
    const isStarline = req.body?.isStarline ? 1 : 0;
    const isGaliDisawar =
      !isStarline &&
      (Boolean(req.body?.isGaliDisawar) || isGaliDisawarMarketIdentity({ name, isStarline: Boolean(isStarline) }))
        ? 1
        : 0;
    const openTime = String(req.body?.openTime || '15:00').trim();
    const closeTime = String(req.body?.closeTime || '17:00').trim();
    const openBidEnabled = req.body?.openBidEnabled === false ? 0 : 1;
    const closeBidEnabled = isStarline ? 0 : req.body?.closeBidEnabled === false ? 0 : 1;
    const isEnabled = req.body?.isEnabled === false ? 0 : 1;
    const manualStatus = ['AUTO', 'OPEN', 'CLOSED'].includes(String(req.body?.manualStatus || 'AUTO'))
      ? String(req.body?.manualStatus || 'AUTO')
      : 'AUTO';
    const minBetPoints = Math.max(1, Number(req.body?.minBetPoints) || 10);
    const maxBetPoints = Math.max(minBetPoints, Number(req.body?.maxBetPoints) || 50000);
    const displayOrder = Number(req.body?.displayOrder) || 50;
    const allowedGames = isGaliDisawar
      ? [...GALI_DISAWAR_ALLOWED_GAMES]
      : Array.isArray(req.body?.allowedGames) && req.body.allowedGames.length > 0
      ? req.body.allowedGames
      : isStarline
      ? ['SINGLE_DIGIT', 'SINGLE_DIGIT_BULK', 'SINGLE_PANA', 'DOUBLE_PANA', 'TRIPLE_PANA']
      : ['SINGLE_DIGIT', 'SINGLE_DIGIT_BULK', 'JODI_DIGIT', 'JODI_DIGIT_BULK', 'SINGLE_PANA', 'DOUBLE_PANA', 'TRIPLE_PANA', 'HALF_SANGAM', 'FULL_SANGAM'];

    if (name.length < 2 || name.length > 50) {
      return res.status(400).json({ error: 'Market name must be between 2 and 50 characters.' });
    }
    if (!/^\d{2}:\d{2}$/.test(openTime) || !/^\d{2}:\d{2}$/.test(closeTime)) {
      return res.status(400).json({ error: 'Open and close times must be in HH:MM 24-hour format.' });
    }
    const isExcludedSync = Boolean(isStarline || isGaliDisawar);
    const [oh, om] = openTime.split(':').map(Number);
    const [ch, cm] = closeTime.split(':').map(Number);
    if (!isExcludedSync && oh * 60 + om >= ch * 60 + cm) {
      return res.status(400).json({ error: 'Open time must be earlier than close time for Main Markets.' });
    }
    const rawExternalKey = String(req.body?.externalSourceKey ?? req.body?.external_source_key ?? '')
      .trim()
      .toUpperCase();
    const externalSourceKey = isExcludedSync ? null : rawExternalKey || null;
    const autoSyncEnabled =
      !isExcludedSync && Boolean(req.body?.autoSyncEnabled ?? req.body?.auto_sync_enabled) && Boolean(externalSourceKey)
        ? 1
        : 0;

    const slug = `${isGaliDisawar ? 'glds-' : ''}${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-3)}`;
    const info = db
      .prepare(
        `INSERT INTO markets (
          slug, name, name_hi, is_starline, is_gali_disawar, open_time, close_time, timing_source,
          external_source_key, dpboss_source_name, auto_sync_enabled,
          open_bid_enabled, close_bid_enabled, is_enabled, manual_status,
          min_bet_points, max_bet_points, display_order, allowed_games_json,
          creation_source, is_archived
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ADMIN', 0)`
      )
      .run(
        slug,
        name,
        nameHi,
        isStarline,
        isGaliDisawar,
        openTime,
        closeTime,
        isGaliDisawar ? 'ADMIN_GLDS' : isStarline ? 'ADMIN_STARLINE' : null,
        externalSourceKey,
        externalSourceKey,
        autoSyncEnabled,
        openBidEnabled,
        closeBidEnabled,
        isEnabled,
        manualStatus,
        minBetPoints,
        maxBetPoints,
        displayOrder,
        JSON.stringify(allowedGames)
      );

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'CREATE_MARKET',
      targetType: 'MARKET',
      targetId: Number(info.lastInsertRowid),
      details: { name, isStarline, isGaliDisawar, openTime, closeTime, manualStatus, externalSourceKey, autoSyncEnabled, creationSource: 'ADMIN' },
      ipAddress: req.ip,
    });

    void persistDomainsToPostgres(['markets', 'logs']);
    res.status(201).json({ id: Number(info.lastInsertRowid), slug });
  });

  router.put('/markets/:id', requireAdminAuth, requirePermission('manage_markets'), (req, res) => {
    const marketId = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM markets WHERE id = ?`).get(marketId) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: 'Market not found.' });

    const name = String(req.body?.name ?? existing.name).trim().toUpperCase();
    const nameHi = String(req.body?.nameHi ?? existing.name_hi).trim();
    const openTime = String(req.body?.openTime ?? existing.open_time).trim();
    const closeTime = String(req.body?.closeTime ?? existing.close_time).trim();
    const openBidEnabled = req.body?.openBidEnabled !== undefined ? (req.body.openBidEnabled ? 1 : 0) : existing.open_bid_enabled;
    const closeBidEnabled = req.body?.closeBidEnabled !== undefined ? (req.body.closeBidEnabled ? 1 : 0) : existing.close_bid_enabled;
    const isEnabled = req.body?.isEnabled !== undefined ? (req.body.isEnabled ? 1 : 0) : existing.is_enabled;
    const manualStatus = ['AUTO', 'OPEN', 'CLOSED'].includes(String(req.body?.manualStatus ?? existing.manual_status))
      ? String(req.body?.manualStatus ?? existing.manual_status)
      : String(existing.manual_status);
    const minBetPoints = Math.max(1, Number(req.body?.minBetPoints ?? existing.min_bet_points));
    const maxBetPoints = Math.max(minBetPoints, Number(req.body?.maxBetPoints ?? existing.max_bet_points));
    const displayOrder = Number(req.body?.displayOrder ?? existing.display_order);
    const isGaliDisawar =
      !existing.is_starline &&
      (Boolean(req.body?.isGaliDisawar) ||
        isGaliDisawarMarketIdentity({
          is_gali_disawar: Number(existing.is_gali_disawar || 0),
          is_starline: Number(existing.is_starline || 0),
          name,
          slug: String(existing.slug || ''),
        }))
        ? 1
        : 0;
    const isExcludedSync = Boolean(existing.is_starline || isGaliDisawar);
    if (!/^\d{2}:\d{2}$/.test(openTime) || !/^\d{2}:\d{2}$/.test(closeTime)) {
      return res.status(400).json({ error: 'Open and close times must be in HH:MM 24-hour format.' });
    }
    const [oh, om] = openTime.split(':').map(Number);
    const [ch, cm] = closeTime.split(':').map(Number);
    if (!isExcludedSync && oh * 60 + om >= ch * 60 + cm) {
      return res.status(400).json({ error: 'Open time must be earlier than close time for Main Markets.' });
    }

    const allowedGamesJson = isGaliDisawar
      ? JSON.stringify(GALI_DISAWAR_ALLOWED_GAMES)
      : Array.isArray(req.body?.allowedGames)
      ? JSON.stringify(req.body.allowedGames)
      : String(existing.allowed_games_json);

    const nextExternalKeyRaw =
      req.body?.externalSourceKey !== undefined || req.body?.external_source_key !== undefined
        ? String(req.body?.externalSourceKey ?? req.body?.external_source_key ?? '').trim().toUpperCase()
        : String(existing.external_source_key ?? '').trim().toUpperCase();
    const externalSourceKey = isExcludedSync ? null : nextExternalKeyRaw || null;
    const requestedAutoSync =
      req.body?.autoSyncEnabled !== undefined || req.body?.auto_sync_enabled !== undefined
        ? Boolean(req.body?.autoSyncEnabled ?? req.body?.auto_sync_enabled)
        : Boolean(existing.auto_sync_enabled);
    if (isExcludedSync && requestedAutoSync) {
      return res.status(400).json({ error: 'Starline and Gali Disawar markets are strictly admin-managed and cannot use external auto-sync.' });
    }
    const autoSyncEnabled = !isExcludedSync && requestedAutoSync && Boolean(externalSourceKey) ? 1 : 0;

    db.prepare(
      `UPDATE markets
       SET name = ?, name_hi = ?, is_gali_disawar = ?, open_time = ?, close_time = ?,
           open_bid_enabled = ?, close_bid_enabled = ?, is_enabled = ?, manual_status = ?,
           min_bet_points = ?, max_bet_points = ?, display_order = ?, allowed_games_json = ?,
           external_source_key = ?, dpboss_source_name = ?, auto_sync_enabled = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      name,
      nameHi,
      isGaliDisawar,
      openTime,
      closeTime,
      openBidEnabled,
      closeBidEnabled,
      isEnabled,
      manualStatus,
      minBetPoints,
      maxBetPoints,
      displayOrder,
      allowedGamesJson,
      externalSourceKey,
      externalSourceKey,
      autoSyncEnabled,
      marketId
    );

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_MARKET',
      targetType: 'MARKET',
      targetId: marketId,
      details: {
        name,
        openTime,
        closeTime,
        isEnabled,
        manualStatus,
        minBetPoints,
        maxBetPoints,
        displayOrder,
        externalSourceKey,
        autoSyncEnabled,
      },
      ipAddress: req.ip,
    });

    // Notify eligible users once if this edit genuinely transitioned the market from closed -> open
    checkMarketOpenTransitions(marketId);

    void persistDomainsToPostgres(['markets', 'logs']);
    res.json({ success: true });
  });

  // 6b. Reorder Markets atomically
  router.post('/markets/reorder', requireAdminAuth, requirePermission('manage_markets'), (req, res) => {
    const rawOrder = Array.isArray(req.body?.order) ? req.body.order : [];
    const items: Array<{ id: number; displayOrder: number }> = [];
    for (const entry of rawOrder) {
      const id = Number(entry?.id);
      const displayOrder = Number(entry?.displayOrder);
      if (Number.isInteger(id) && id > 0 && Number.isFinite(displayOrder)) {
        items.push({ id, displayOrder: Math.max(0, Math.round(displayOrder)) });
      }
    }
    if (items.length === 0) {
      return res.status(400).json({ error: 'Provide at least one market ordering entry.' });
    }

    const stmt = db.prepare(`UPDATE markets SET display_order = ?, updated_at = datetime('now') WHERE id = ?`);
    const tx = db.transaction(() => {
      for (const item of items) {
        stmt.run(item.displayOrder, item.id);
      }
      recordAuditLog({
        actorType: 'ADMIN',
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        action: 'REORDER_MARKETS',
        targetType: 'MARKET',
        targetId: 'BATCH',
        details: { count: items.length, items },
        ipAddress: req.ip,
      });
    });
    tx.immediate();
    res.json({ success: true, updatedCount: items.length });
  });

  // 7. Game Rates Controls (Forbidden for Support)
  router.get('/rates', requireAdminAuth, requirePermission('view_dashboard'), (_req, res) => {
    const rates = db.prepare(`SELECT * FROM game_rates ORDER BY rowid ASC`).all();
    res.json({ rates });
  });

  router.put('/rates', requireAdminAuth, requirePermission('manage_rates'), (req, res) => {
    const rates = Array.isArray(req.body?.rates) ? req.body.rates : [];
    if (rates.length === 0) {
      return res.status(400).json({ error: 'Provide at least one rate update.' });
    }

    const updateStmt = db.prepare(
      `UPDATE game_rates SET base_points = ?, payout_points = ?, is_enabled = ?, updated_by = ?, updated_at = datetime('now')
       WHERE rate_key = ?`
    );

    const tx = db.transaction(() => {
      for (const r of rates) {
        const base = Number(r.base_points ?? r.basePoints);
        const payout = Number(r.payout_points ?? r.payoutPoints);
        const enabled = r.is_enabled === false || r.isEnabled === false ? 0 : 1;
        if (!Number.isInteger(base) || base <= 0 || !Number.isInteger(payout) || payout <= 0) {
          throw new Error('INVALID_RATE');
        }
        updateStmt.run(base, payout, enabled, req.adminUser!.name, String(r.rate_key ?? r.rateKey));
      }

      recordAuditLog({
        actorType: 'ADMIN',
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        action: 'UPDATE_GAME_RATES',
        targetType: 'GAME_RATES',
        targetId: 'ALL',
        details: { updatedCount: rates.length, rates },
        ipAddress: req.ip,
      });
    });

    try {
      tx.immediate();
      res.json({ success: true });
    } catch {
      res.status(400).json({ error: 'Rates must be positive whole numbers.' });
    }
  });

  // 8. Global App Settings (Support link, deposit suggestions, visible sections, 1:00 AM schedule, languages)
  router.get('/settings', requireAdminAuth, requirePermission('view_dashboard'), (_req, res) => {
    const rows = db.prepare(`SELECT key, value_json FROM app_settings`).all() as Array<{ key: string; value_json: string }>;
    const settings: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        settings[r.key] = JSON.parse(r.value_json);
      } catch {
        settings[r.key] = r.value_json;
      }
    }
    res.json({ settings });
  });

  router.put('/settings', requireAdminAuth, requirePermission('manage_settings'), (req, res) => {
    const payload = req.body || {};

    if (payload.support_url !== undefined) {
      const url = String(payload.support_url).trim();
      if (url && !isSafeExternalUrl(url)) {
        return res.status(400).json({ error: 'Support link must be a valid http(s), mailto, or tel URL.' });
      }
      payload.support_url = url;
    }
    if (payload.telegram_url !== undefined) {
      const url = String(payload.telegram_url).trim();
      if (url && !/^https?:\/\//i.test(url)) {
        return res.status(400).json({ error: 'Telegram link must start with https:// (e.g. https://t.me/yourhandle).' });
      }
      if (url && !isSafeExternalUrl(url)) {
        return res.status(400).json({ error: 'Enter a valid Telegram URL.' });
      }
      payload.telegram_url = url;
    }
    if (payload.whatsapp_url !== undefined) {
      const url = String(payload.whatsapp_url).trim();
      if (url && !/^https?:\/\//i.test(url)) {
        return res.status(400).json({ error: 'WhatsApp link must start with https:// (e.g. https://wa.me/919999999999).' });
      }
      if (url && !isSafeExternalUrl(url)) {
        return res.status(400).json({ error: 'Enter a valid WhatsApp URL.' });
      }
      payload.whatsapp_url = url;
    }

    if (payload.support_email !== undefined) {
      const email = String(payload.support_email).trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid support email address.' });
      }
      payload.support_email = email;
    }

    const boundedTextKeys = [
      'announcement_ticker',
      'announcement_ticker_hi',
      'terms_content',
      'privacy_content',
      'game_rules_content',
    ] as const;
    for (const k of boundedTextKeys) {
      if (payload[k] !== undefined) {
        payload[k] = String(payload[k] || '').trim().slice(0, 15000);
      }
    }

    const allowedKeys = [
      'min_bet_points',
      'min_deposit_points',
      'min_withdrawal_points',
      'suggested_deposits',
      'support_url',
      'support_label',
      'support_hours',
      'support_email',
      'telegram_url',
      'whatsapp_url',
      'home_notice',
      'home_notice_hi',
      'announcement_ticker',
      'announcement_ticker_hi',
      'terms_content',
      'privacy_content',
      'game_rules_content',
      'visible_sections',
      'auto_result_schedule_time',
      'languages',
    ];

    const changed: Record<string, unknown> = {};
    for (const key of allowedKeys) {
      if (payload[key] !== undefined) {
        setAppSetting(key, payload[key], req.adminUser!.name);
        changed[key] = payload[key];
      }
    }

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_APP_SETTINGS',
      targetType: 'APP_SETTINGS',
      targetId: 'GLOBAL',
      details: changed,
      ipAddress: req.ip,
    });

    res.json({ success: true });
  });

  // 8b. Branding, Logos, Themes & Fonts Controls
  router.get('/appearance', requireAdminAuth, requirePermission('manage_settings'), (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const stored = getAppSetting<StoredAppearanceConfig>('branding_appearance', DEFAULT_APPEARANCE);
    res.json({ appearance: serializeAppearanceForAdmin(stored) });
  });

  router.put('/appearance', requireAdminAuth, requirePermission('manage_settings'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const current = getAppSetting<StoredAppearanceConfig>('branding_appearance', DEFAULT_APPEARANCE);
    const body = req.body || {};

    // Option 1: Restore the previously published theme (preserving all custom uploaded logos)
    if (body.restorePreviousTheme === true) {
      const prevThemeId = current.previousThemeId;
      if (!prevThemeId || !VALID_THEME_IDS.has(prevThemeId)) {
        return res.status(400).json({ error: 'No previously saved theme is available to restore.' });
      }
      const restoredConfig: StoredAppearanceConfig = {
        ...current,
        themeId: prevThemeId,
        headingFontId:
          current.previousHeadingFontId && VALID_HEADING_FONTS.has(current.previousHeadingFontId)
            ? current.previousHeadingFontId
            : current.headingFontId,
        bodyFontId:
          current.previousBodyFontId && VALID_BODY_FONTS.has(current.previousBodyFontId)
            ? current.previousBodyFontId
            : current.bodyFontId,
        fontScale:
          current.previousFontScale && VALID_FONT_SCALES.has(current.previousFontScale)
            ? current.previousFontScale
            : current.fontScale,
        previousThemeId: current.themeId,
        previousHeadingFontId: current.headingFontId,
        previousBodyFontId: current.bodyFontId,
        previousFontScale: current.fontScale,
        updatedAt: new Date().toISOString(),
        updatedBy: req.adminUser!.name,
        updatedByAdminId: req.adminUser!.id,
      };
      setAppSetting('branding_appearance', restoredConfig, req.adminUser!.name);
      recordAuditLog({
        actorType: 'ADMIN',
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        action: 'RESTORE_PREVIOUS_THEME',
        targetType: 'BRANDING_APPEARANCE',
        targetId: 'GLOBAL',
        details: {
          restoredFromThemeId: current.themeId,
          restoredToThemeId: restoredConfig.themeId,
        },
        ipAddress: req.ip,
      });
      emitAppearanceUpdate(resolvePublicAppearance());
      return res.json({ success: true, appearance: serializeAppearanceForAdmin(restoredConfig) });
    }

    // Option 2: Reset all branding logos, theme, and fonts to defaults
    if (body.resetToDefaults === true) {
      for (const slot of VALID_BRANDING_SLOTS) {
        deleteBrandingAsset(slot);
      }
      const nextConfig: StoredAppearanceConfig = {
        ...DEFAULT_APPEARANCE,
        assets: { ...DEFAULT_APPEARANCE.assets },
        previousThemeId: current.themeId !== DEFAULT_APPEARANCE.themeId ? current.themeId : current.previousThemeId || null,
        previousHeadingFontId:
          current.themeId !== DEFAULT_APPEARANCE.themeId ? current.headingFontId : current.previousHeadingFontId || null,
        previousBodyFontId:
          current.themeId !== DEFAULT_APPEARANCE.themeId ? current.bodyFontId : current.previousBodyFontId || null,
        previousFontScale:
          current.themeId !== DEFAULT_APPEARANCE.themeId ? current.fontScale : current.previousFontScale || null,
        updatedAt: new Date().toISOString(),
        updatedBy: req.adminUser!.name,
        updatedByAdminId: req.adminUser!.id,
      };
      setAppSetting('branding_appearance', nextConfig, req.adminUser!.name);
      recordAuditLog({
        actorType: 'ADMIN',
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        action: 'UPDATE_BRANDING_APPEARANCE',
        targetType: 'BRANDING_APPEARANCE',
        targetId: 'GLOBAL',
        details: { resetToDefaults: true, previousThemeId: current.themeId },
        ipAddress: req.ip,
      });
      emitAppearanceUpdate(resolvePublicAppearance());
      return res.json({ success: true, appearance: serializeAppearanceForAdmin(nextConfig) });
    }

    const nextThemeId =
      body.themeId !== undefined ? String(body.themeId).trim() : current.themeId || DEFAULT_APPEARANCE.themeId;
    const nextHeadingFontId =
      body.headingFontId !== undefined
        ? String(body.headingFontId).trim()
        : current.headingFontId || DEFAULT_APPEARANCE.headingFontId;
    const nextBodyFontId =
      body.bodyFontId !== undefined
        ? String(body.bodyFontId).trim()
        : current.bodyFontId || DEFAULT_APPEARANCE.bodyFontId;
    const nextFontScale =
      body.fontScale !== undefined ? String(body.fontScale).trim() : current.fontScale || DEFAULT_APPEARANCE.fontScale;

    if (!VALID_THEME_IDS.has(nextThemeId)) {
      return res.status(400).json({ error: 'Selected theme is not valid.' });
    }
    if (!VALID_HEADING_FONTS.has(nextHeadingFontId)) {
      return res.status(400).json({ error: 'Selected heading font is not valid.' });
    }
    if (!VALID_BODY_FONTS.has(nextBodyFontId)) {
      return res.status(400).json({ error: 'Selected body font is not valid.' });
    }
    if (!VALID_FONT_SCALES.has(nextFontScale)) {
      return res.status(400).json({ error: 'Selected text scale is not valid.' });
    }

    // Validate ALL uploaded images up front BEFORE mutating DB or clearing any slot,
    // guaranteeing that a failed upload leaves previously saved working logos completely untouched.
    const validatedUploadSlots: Array<{ slot: BrandingSlot; dataUrl: string }> = [];
    if (body.uploads && typeof body.uploads === 'object') {
      for (const slot of VALID_BRANDING_SLOTS) {
        const dataUrl = body.uploads[slot];
        if (typeof dataUrl === 'string' && dataUrl.trim().length > 0) {
          try {
            validateDataUrlImage(dataUrl);
            validatedUploadSlots.push({ slot, dataUrl });
          } catch (err: unknown) {
            return res.status(400).json({
              error: err instanceof Error ? err.message : `Invalid image uploaded for ${slot}.`,
            });
          }
        }
      }
    }

    const nextAssets: Record<BrandingSlot, string | null> = {
      inAppLogo: current.assets?.inAppLogo || null,
      externalAppIcon: current.assets?.externalAppIcon || null,
      splashLogo: current.assets?.splashLogo || null,
      loginBanner: current.assets?.loginBanner || null,
    };

    const uploadedSlots: string[] = [];
    const uploadedHashes: Record<string, string> = {};
    const clearedSlots: string[] = [];

    if (Array.isArray(body.clearSlots)) {
      for (const rawSlot of body.clearSlots) {
        const slot = String(rawSlot) as BrandingSlot;
        if (VALID_BRANDING_SLOTS.includes(slot)) {
          deleteBrandingAsset(slot);
          nextAssets[slot] = null;
          clearedSlots.push(slot);
        }
      }
    }

    for (const item of validatedUploadSlots) {
      const saved = saveBrandingAsset(item.slot, item.dataUrl, {
        adminId: req.adminUser!.id,
        adminName: req.adminUser!.name,
      });
      nextAssets[item.slot] = saved.filename;
      uploadedSlots.push(item.slot);
      uploadedHashes[item.slot] = saved.sha256.slice(0, 12);
    }

    const themeChanged = nextThemeId !== (current.themeId || DEFAULT_APPEARANCE.themeId);
    const nextConfig: StoredAppearanceConfig = {
      themeId: nextThemeId,
      headingFontId: nextHeadingFontId,
      bodyFontId: nextBodyFontId,
      fontScale: nextFontScale as FontScaleId,
      assets: nextAssets,
      previousThemeId: themeChanged ? current.themeId || DEFAULT_APPEARANCE.themeId : current.previousThemeId || null,
      previousHeadingFontId: themeChanged
        ? current.headingFontId || DEFAULT_APPEARANCE.headingFontId
        : current.previousHeadingFontId || null,
      previousBodyFontId: themeChanged
        ? current.bodyFontId || DEFAULT_APPEARANCE.bodyFontId
        : current.previousBodyFontId || null,
      previousFontScale: themeChanged
        ? current.fontScale || DEFAULT_APPEARANCE.fontScale
        : current.previousFontScale || null,
      updatedAt: new Date().toISOString(),
      updatedBy: req.adminUser!.name,
      updatedByAdminId: req.adminUser!.id,
    };

    setAppSetting('branding_appearance', nextConfig, req.adminUser!.name);

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: uploadedSlots.length > 0 ? 'UPDATE_BRANDING_AND_LOGOS' : 'UPDATE_BRANDING_APPEARANCE',
      targetType: 'BRANDING_APPEARANCE',
      targetId: 'GLOBAL',
      details: {
        previousThemeId: current.themeId,
        themeId: nextConfig.themeId,
        headingFontId: nextConfig.headingFontId,
        bodyFontId: nextConfig.bodyFontId,
        fontScale: nextConfig.fontScale,
        uploadedSlots,
        uploadedHashes,
        clearedSlots,
      },
      ipAddress: req.ip,
    });

    emitAppearanceUpdate(resolvePublicAppearance());
    res.json({ success: true, appearance: serializeAppearanceForAdmin(nextConfig) });
  });

  // 8b-logo. Dedicated App Logo management accessible to existing Admin & SuperAdmin logins
  const requireLogoManager = (req: Request, res: Response, next: NextFunction) => {
    const admin = req.adminUser;
    if (!admin) {
      return res.status(401).json({ error: 'Admin authentication required.' });
    }
    const allowed =
      isSuperAdminRole(admin.role) ||
      admin.role === 'ADMIN' ||
      hasAdminPermission(admin.role, admin.permissions, 'manage_settings');
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to update the application logo.' });
    }
    return next();
  };

  router.get('/logo', requireAdminAuth, requireLogoManager, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const stored = getAppSetting<StoredAppearanceConfig>('branding_appearance', DEFAULT_APPEARANCE);
    const serialized = serializeAppearanceForAdmin(stored);
    return res.json({
      appearance: serialized,
      logoUrl: serialized.assets.inAppLogo,
      isCustomLogo: Boolean(serialized.assets.inAppLogo),
      updatedAt: serialized.updatedAt,
      updatedBy: serialized.updatedBy,
    });
  });

  router.put('/logo', requireAdminAuth, requireLogoManager, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const current = getAppSetting<StoredAppearanceConfig>('branding_appearance', DEFAULT_APPEARANCE);
    const body = req.body || {};

    if (body.revertToDefault === true) {
      const slotsToClear: BrandingSlot[] = ['inAppLogo', 'externalAppIcon', 'splashLogo'];
      for (const slot of slotsToClear) {
        deleteBrandingAsset(slot);
      }
      const nextConfig: StoredAppearanceConfig = {
        ...current,
        assets: {
          inAppLogo: null,
          externalAppIcon: null,
          splashLogo: null,
          loginBanner: current.assets?.loginBanner || null,
        },
        updatedAt: new Date().toISOString(),
        updatedBy: req.adminUser!.name,
        updatedByAdminId: req.adminUser!.id,
      };
      setAppSetting('branding_appearance', nextConfig, req.adminUser!.name);
      recordAuditLog({
        actorType: 'ADMIN',
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        action: 'REVERT_APP_LOGO_TO_DEFAULT',
        targetType: 'BRANDING_APPEARANCE',
        targetId: 'LOGO',
        details: { clearedSlots: slotsToClear },
        ipAddress: req.ip,
      });
      const publicAppearance = resolvePublicAppearance();
      emitAppearanceUpdate(publicAppearance);
      return res.json({
        success: true,
        appearance: serializeAppearanceForAdmin(nextConfig),
      });
    }

    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';
    if (!dataUrl) {
      return res.status(400).json({ error: 'Please select a PNG, JPEG, or WebP logo image to upload.' });
    }

    // Strict validation BEFORE any DB mutation so a failed upload never overwrites the existing logo
    try {
      validateDataUrlImage(dataUrl);
    } catch (err: unknown) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid logo image file.',
      });
    }

    const syncAllIcons = body.syncAllIcons !== false;
    const targetSlots: BrandingSlot[] = syncAllIcons
      ? ['inAppLogo', 'externalAppIcon', 'splashLogo']
      : ['inAppLogo'];

    const nextAssets: Record<BrandingSlot, string | null> = {
      inAppLogo: current.assets?.inAppLogo || null,
      externalAppIcon: current.assets?.externalAppIcon || null,
      splashLogo: current.assets?.splashLogo || null,
      loginBanner: current.assets?.loginBanner || null,
    };

    const uploadedHashes: Record<string, string> = {};
    for (const slot of targetSlots) {
      const saved = saveBrandingAsset(slot, dataUrl, {
        adminId: req.adminUser!.id,
        adminName: req.adminUser!.name,
      });
      nextAssets[slot] = saved.filename;
      uploadedHashes[slot] = saved.sha256.slice(0, 12);
    }

    const nextConfig: StoredAppearanceConfig = {
      ...current,
      assets: nextAssets,
      updatedAt: new Date().toISOString(),
      updatedBy: req.adminUser!.name,
      updatedByAdminId: req.adminUser!.id,
    };

    setAppSetting('branding_appearance', nextConfig, req.adminUser!.name);
    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_APP_LOGO',
      targetType: 'BRANDING_APPEARANCE',
      targetId: 'LOGO',
      details: { targetSlots, uploadedHashes, syncAllIcons },
      ipAddress: req.ip,
    });

    const publicAppearance = resolvePublicAppearance();
    emitAppearanceUpdate(publicAppearance);

    return res.json({
      success: true,
      appearance: serializeAppearanceForAdmin(nextConfig),
    });
  });

  // 8c. Market-Open & Result Push Notification Controls + Delivery Logs
  router.get('/notifications', requireAdminAuth, requirePermission('manage_settings'), (_req, res) => {
    const settings = getNotificationSettings();
    const activeSubs = db.prepare(`SELECT COUNT(*) as c FROM push_subscriptions WHERE is_active = 1`).get() as {
      c: number;
    };
    const eventStats = db
      .prepare(
        `SELECT COUNT(*) as totalEvents,
                COALESCE(SUM(push_sent_count), 0) as totalPushSent,
                COALESCE(SUM(push_failed_count), 0) as totalPushFailed,
                COALESCE(SUM(targeted_users_count), 0) as totalInAppTargeted
         FROM notification_events`
      )
      .get() as {
      totalEvents: number;
      totalPushSent: number;
      totalPushFailed: number;
      totalInAppTargeted: number;
    };

    const logs = db
      .prepare(
        `SELECT id, dedupe_key, event_type, market_id, market_name, result_date, result_version_ref,
                title, body, title_hi, body_hi, target_url, audience_group, target_user_id, targeted_users_count,
                push_sent_count, push_failed_count, delivery_status, error_summary, created_at
         FROM notification_events
         ORDER BY id DESC
         LIMIT 100`
      )
      .all();

    res.json({
      settings,
      stats: {
        activePushSubscriptions: activeSubs.c,
        vapidReady: isWebPushConfigured(),
        ...eventStats,
      },
      logs,
    });
  });

  router.put('/notifications/settings', requireAdminAuth, requirePermission('manage_settings'), (req, res) => {
    const current = getNotificationSettings();
    const marketOpenEnabled =
      req.body?.marketOpenEnabled !== undefined ? Boolean(req.body.marketOpenEnabled) : current.marketOpenEnabled;
    const marketCloseEnabled =
      req.body?.marketCloseEnabled !== undefined
        ? Boolean(req.body.marketCloseEnabled)
        : current.marketCloseEnabled;
    const resultPublishedEnabled =
      req.body?.resultPublishedEnabled !== undefined
        ? Boolean(req.body.resultPublishedEnabled)
        : current.resultPublishedEnabled;
    const securityLoginEnabled =
      req.body?.securityLoginEnabled !== undefined
        ? Boolean(req.body.securityLoginEnabled)
        : current.securityLoginEnabled;
    const walletUpdatesEnabled =
      req.body?.walletUpdatesEnabled !== undefined
        ? Boolean(req.body.walletUpdatesEnabled)
        : current.walletUpdatesEnabled;
    const rawGroup = String(req.body?.audienceGroup ?? current.audienceGroup);
    const validGroups: NotificationAudienceGroup[] = ['ALL_ACTIVE', 'VERIFIED_OR_DEPOSITED', 'ACTIVE_PLAYERS_30D'];
    if (!validGroups.includes(rawGroup as NotificationAudienceGroup)) {
      return res.status(400).json({ error: 'Invalid notification audience group.' });
    }

    const nextSettings: NotificationSettings = {
      marketOpenEnabled,
      marketCloseEnabled,
      resultPublishedEnabled,
      securityLoginEnabled,
      walletUpdatesEnabled,
      audienceGroup: rawGroup as NotificationAudienceGroup,
      updatedAt: new Date().toISOString(),
      updatedBy: req.adminUser!.name,
    };

    setAppSetting('notification_settings', nextSettings, req.adminUser!.name);

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_NOTIFICATION_SETTINGS',
      targetType: 'NOTIFICATION_SETTINGS',
      targetId: 'GLOBAL',
      details: {
        marketOpenEnabled: nextSettings.marketOpenEnabled,
        marketCloseEnabled: nextSettings.marketCloseEnabled,
        resultPublishedEnabled: nextSettings.resultPublishedEnabled,
        securityLoginEnabled: nextSettings.securityLoginEnabled,
        walletUpdatesEnabled: nextSettings.walletUpdatesEnabled,
        audienceGroup: nextSettings.audienceGroup,
      },
      ipAddress: req.ip,
    });

    res.json({ success: true, settings: nextSettings });
  });

  // 8d. Promotional Broadcasts Disabled by Event-Driven Policy
  router.post('/notifications/broadcast', requireAdminAuth, requirePermission('manage_settings'), (_req, res) => {
    return res.status(403).json({
      error:
        'Promotional broadcasts are disabled by policy. Notifications are strictly event-driven for verified lifecycle events (Market Open, Market Close, Live Results, Account Security, and Wallet Updates).',
    });
  });

  // 9. Bet Monitoring, Number Load / Exposure View & Immutable Correction Audit Trail
  router.get('/bets', requireAdminAuth, requirePermission('view_users'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const q = String(req.query.q || '').trim();
    const marketId = Number(req.query.marketId || 0);
    const status = String(req.query.status || 'ALL').toUpperCase();
    const gameType = String(req.query.gameType || 'ALL').toUpperCase();
    const date = String(req.query.date || '').trim();

    let sql = `SELECT b.*, u.name as user_name, u.mobile as user_mobile, u.public_id as user_public_id,
                      m.name as market_name
               FROM bets b
               JOIN users u ON u.id = b.user_id
               JOIN markets m ON m.id = b.market_id
               WHERE 1=1`;
    const params: unknown[] = [];

    if (scoped) {
      sql += ` AND u.admin_id = ?`;
      params.push(admin.id);
    }
    if (q) {
      sql += ` AND (b.reference_id LIKE ? OR u.name LIKE ? OR u.mobile LIKE ? OR b.selection LIKE ?)`;
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    if (marketId > 0) {
      sql += ` AND b.market_id = ?`;
      params.push(marketId);
    }
    if (['PENDING', 'WON', 'LOST'].includes(status)) {
      sql += ` AND b.status = ?`;
      params.push(status);
    }
    if (gameType !== 'ALL' && /^[A-Z_]{3,32}$/.test(gameType)) {
      sql += ` AND b.game_type = ?`;
      params.push(gameType);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      sql += ` AND b.bet_date = ?`;
      params.push(date);
    }
    sql += ` ORDER BY b.id DESC LIMIT 250`;

    const bets = db.prepare(sql).all(...params);
    const corrections = scoped
      ? db
          .prepare(
            `SELECT bc.* FROM bet_corrections bc
             JOIN bets b ON b.id = bc.bet_id
             JOIN users u ON u.id = b.user_id
             WHERE u.admin_id = ?
             ORDER BY bc.id DESC LIMIT 100`
          )
          .all(admin.id)
      : db.prepare(`SELECT * FROM bet_corrections ORDER BY id DESC LIMIT 100`).all();

    res.json({ bets, corrections });
  });

  // 9b. Live Number Load / Exposure Monitor (Total Stake & Potential Liability per Digit/Jodi/Pana before declaration)
  router.get('/bets/exposure', requireAdminAuth, requirePermission('view_users'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const marketId = Number(req.query.marketId || 0);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '').trim())
      ? String(req.query.date).trim()
      : getISTNow().dateStr;
    const gameType = String(req.query.gameType || 'ALL').toUpperCase();
    const session = String(req.query.session || 'ALL').toUpperCase();
    const statusFilter = String(req.query.status || 'PENDING').toUpperCase();

    let sql = `
      SELECT b.selection,
             b.game_type,
             b.session,
             b.market_id,
             m.name as market_name,
             COUNT(*) as bet_count,
             COUNT(DISTINCT b.user_id) as unique_players,
             COALESCE(SUM(b.stake_points), 0) as total_stake,
             COALESCE(SUM(CAST(ROUND((b.stake_points * 1.0 / CASE WHEN b.rate_base_snapshot > 0 THEN b.rate_base_snapshot ELSE 10 END) * b.rate_payout_snapshot) AS INTEGER)), 0) as potential_payout
      FROM bets b
      JOIN users u ON u.id = b.user_id
      JOIN markets m ON m.id = b.market_id
      WHERE b.bet_date = ?
    `;
    const params: unknown[] = [date];

    if (scoped) {
      sql += ` AND u.admin_id = ?`;
      params.push(admin.id);
    }
    if (marketId > 0) {
      sql += ` AND b.market_id = ?`;
      params.push(marketId);
    }
    if (gameType !== 'ALL' && /^[A-Z_]{3,32}$/.test(gameType)) {
      sql += ` AND b.game_type = ?`;
      params.push(gameType);
    }
    if (['OPEN', 'CLOSE'].includes(session)) {
      sql += ` AND b.session = ?`;
      params.push(session);
    }
    if (['PENDING', 'WON', 'LOST'].includes(statusFilter)) {
      sql += ` AND b.status = ?`;
      params.push(statusFilter);
    }

    sql += ` GROUP BY b.market_id, b.game_type, b.session, b.selection
             ORDER BY total_stake DESC, potential_payout DESC
             LIMIT 200`;

    const items = db.prepare(sql).all(...params) as Array<{
      selection: string;
      game_type: string;
      session: string;
      market_id: number;
      market_name: string;
      bet_count: number;
      unique_players: number;
      total_stake: number;
      potential_payout: number;
    }>;

    const totalStake = items.reduce((sum, i) => sum + Number(i.total_stake || 0), 0);
    const maxPotentialPayout = items.reduce((mx, i) => Math.max(mx, Number(i.potential_payout || 0)), 0);

    res.json({
      date,
      totalSelections: items.length,
      totalStake,
      maxPotentialPayout,
      items,
    });
  });

  // Never delete or silently overwrite bets: create a linked immutable correction audit entry
  router.post('/bets/:id/correct', requireAdminAuth, requirePermission('manage_bets'), (req, res) => {
    const admin = req.adminUser!;
    const betId = Number(req.params.id);
    const correctedSelection = String(req.body?.correctedSelection || '').trim();
    const reason = String(req.body?.reason || '').trim();

    if (!correctedSelection || reason.length < 5) {
      return res.status(400).json({ error: 'Provide corrected selection note and a mandatory reason (min 5 chars).' });
    }

    const bet = db
      .prepare(
        `SELECT b.id, b.reference_id, b.selection, b.status, u.admin_id as user_admin_id
         FROM bets b JOIN users u ON u.id = b.user_id WHERE b.id = ?`
      )
      .get(betId) as
      | { id: number; reference_id: string; selection: string; status: string; user_admin_id: number | null }
      | undefined;
    if (!bet) return res.status(404).json({ error: 'Bet record not found.' });
    if (isTenantScopedAdmin(admin) && bet.user_admin_id !== admin.id) {
      return res.status(403).json({ error: 'Access denied. You can only manage bets placed by your referred users.' });
    }

    db.prepare(
      `INSERT INTO bet_corrections (bet_id, admin_id, admin_name, original_selection, corrected_selection, original_status, corrected_status, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      bet.id,
      admin.id,
      admin.name,
      bet.selection,
      correctedSelection,
      bet.status,
      bet.status,
      reason
    );

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: admin.id,
      actorName: admin.name,
      actorRole: admin.role,
      action: 'RECORD_BET_CORRECTION',
      targetType: 'BET',
      targetId: bet.reference_id,
      details: {
        betId: bet.id,
        originalSelection: bet.selection,
        correctedSelection,
        reason,
        note: 'Original bet record preserved untouched.',
      },
      ipAddress: req.ip,
    });

    res.status(201).json({ success: true });
  });

  // 10. Results Management: Draft, Schedule (incl. 1:00 AM preset), Preview Settlement, Publish & Settle
  router.get('/results', requireAdminAuth, requirePermission('view_dashboard'), (req, res) => {
    const date = String(req.query.date || '').trim();
    const rows = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? db
          .prepare(
            `SELECT r.*, m.name as market_name, m.is_starline
             FROM market_results r
             JOIN markets m ON m.id = r.market_id
             WHERE r.result_date = ?
             ORDER BY r.updated_at DESC`
          )
          .all(date)
      : db
          .prepare(
            `SELECT r.*, m.name as market_name, m.is_starline
             FROM market_results r
             JOIN markets m ON m.id = r.market_id
             ORDER BY r.result_date DESC, r.updated_at DESC
             LIMIT 100`
          )
          .all();

    const dailyCycle = getDailyCycleStatus();
    res.json({
      results: rows,
      autoScheduleTime: dailyCycle.resetTimeHHMM,
      todayDate: dailyCycle.activeMarketDate,
      dailyCycle,
    });
  });

  // 10a. Update Daily IST Reset Time (default 01:00 Asia/Kolkata)
  router.put('/results/daily-reset-time', requireAdminAuth, requirePermission('manage_results'), (req, res) => {
    const resetTime = String(req.body?.resetTimeHHMM || req.body?.autoScheduleTime || '').trim();
    if (!isValidHHMM(resetTime)) {
      return res.status(400).json({ error: 'Enter a valid 24-hour IST reset time in HH:MM format (e.g. 01:00).' });
    }
    setAppSetting('auto_result_schedule_time', resetTime, req.adminUser!.name);
    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_DAILY_RESET_TIME',
      targetType: 'CONFIG',
      targetId: 'auto_result_schedule_time',
      details: { timezone: 'Asia/Kolkata', resetTimeHHMM: resetTime },
      ipAddress: req.ip,
    });
    const resetCheck = runDailyMarketResetIfDue({ actorName: `${req.adminUser!.name} (${req.adminUser!.role})` });
    void persistDomainsToPostgres(['config', 'logs']);
    res.json({ success: true, dailyCycle: getDailyCycleStatus(), resetCheck });
  });

  router.post('/results', requireAdminAuth, requirePermission('manage_results'), (req, res) => {
    const marketId = Number(req.body?.marketId);
    const resultDate = String(req.body?.resultDate || getDailyCycleStatus().activeMarketDate).trim();
    const openPana = req.body?.openPana ? String(req.body.openPana).trim() : null;
    const closePana = req.body?.closePana ? String(req.body.closePana).trim() : null;
    const rawJodi = req.body?.jodi ? String(req.body.jodi).trim() : null;
    const scheduledPublishAt = req.body?.scheduledPublishAt ? String(req.body.scheduledPublishAt).trim() : null;

    if (!Number.isInteger(marketId) || marketId <= 0) {
      return res.status(400).json({ error: 'Select a valid market.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(resultDate)) {
      return res.status(400).json({ error: 'Invalid result date (YYYY-MM-DD).' });
    }
    if (!openPana && !closePana && !rawJodi) {
      return res.status(400).json({ error: 'Enter at least an Open Pana, both Open and Close Panas, or a 2-digit Jodi.' });
    }
    if (openPana && !ALL_PANA_SET.has(openPana)) {
      return res.status(400).json({ error: `"${openPana}" is not a valid 3-digit Matka Pana.` });
    }
    if (closePana && !ALL_PANA_SET.has(closePana)) {
      return res.status(400).json({ error: `"${closePana}" is not a valid 3-digit Matka Pana.` });
    }
    if (rawJodi && !/^\d{2}$/.test(rawJodi)) {
      return res.status(400).json({ error: `"${rawJodi}" is not a valid 2-digit Jodi (00–99).` });
    }

    const market = db.prepare(`SELECT id, name, is_starline FROM markets WHERE id = ?`).get(marketId) as
      | { id: number; name: string; is_starline: number }
      | undefined;
    if (!market) return res.status(404).json({ error: 'Market not found.' });

    const finalClosePana = market.is_starline ? null : closePana;
    const directJodi = !market.is_starline && !openPana && !finalClosePana && rawJodi ? rawJodi : null;
    const openDigit = openPana ? getPanaDigit(openPana) : directJodi ? directJodi[0] : null;
    const closeDigit = finalClosePana ? getPanaDigit(finalClosePana) : directJodi ? directJodi[1] : null;
    const jodi = openDigit !== null && closeDigit !== null ? `${openDigit}${closeDigit}` : directJodi;
    const nextStatus = scheduledPublishAt ? 'SCHEDULED' : 'DRAFT';

    const existing = db
      .prepare(`SELECT id, status FROM market_results WHERE market_id = ? AND result_date = ?`)
      .get(marketId, resultDate) as { id: number; status: string } | undefined;

    let resultId: number;
    if (existing) {
      db.prepare(
        `UPDATE market_results
         SET open_pana = ?, open_digit = ?, close_pana = ?, close_digit = ?, jodi = ?,
             status = ?, scheduled_publish_at = ?, updated_by = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        openPana,
        openDigit,
        finalClosePana,
        closeDigit,
        jodi,
        nextStatus,
        scheduledPublishAt,
        req.adminUser!.name,
        existing.id
      );
      resultId = existing.id;
    } else {
      const info = db
        .prepare(
          `INSERT INTO market_results (
            market_id, result_date, open_pana, open_digit, close_pana, close_digit, jodi,
            status, scheduled_publish_at, created_by, updated_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          marketId,
          resultDate,
          openPana,
          openDigit,
          finalClosePana,
          closeDigit,
          jodi,
          nextStatus,
          scheduledPublishAt,
          req.adminUser!.name,
          req.adminUser!.name
        );
      resultId = Number(info.lastInsertRowid);
    }

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: scheduledPublishAt ? 'SCHEDULE_RESULT' : 'SAVE_RESULT_DRAFT',
      targetType: 'MARKET_RESULT',
      targetId: resultId,
      details: {
        marketId,
        marketName: market.name,
        resultDate,
        display: formatResultDisplay(openPana, finalClosePana, Boolean(market.is_starline), jodi),
        scheduledPublishAt,
      },
      ipAddress: req.ip,
    });

    void persistDomainsToPostgres(['results', 'logs']);
    res.json({
      success: true,
      resultId,
      status: nextStatus,
      display: formatResultDisplay(openPana, finalClosePana, Boolean(market.is_starline), jodi),
    });
  });

  router.get('/results/:id/preview', requireAdminAuth, requirePermission('manage_results'), (req, res) => {
    const resultId = Number(req.params.id);
    const row = db
      .prepare(`SELECT market_id, result_date, open_pana, close_pana, jodi FROM market_results WHERE id = ?`)
      .get(resultId) as
      | { market_id: number; result_date: string; open_pana: string | null; close_pana: string | null; jodi: string | null }
      | undefined;

    if (!row) return res.status(404).json({ error: 'Result record not found.' });

    const preview = previewSettlement({
      marketId: row.market_id,
      resultDate: row.result_date,
      openPana: row.open_pana,
      closePana: row.close_pana,
      jodi: row.jodi,
    });

    res.json({ preview });
  });

  router.post('/results/:id/publish', requireAdminAuth, requirePermission('manage_results'), (req, res) => {
    const resultId = Number(req.params.id);
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ error: 'Explicit confirmation is required before publishing and settling.' });
    }
    try {
      const summary = publishAndSettleResult({
        resultId,
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        actorType: 'ADMIN',
        ipAddress: req.ip,
      });
      res.json({ success: true, summary });
    } catch (err) {
      console.error('[PRO MATKA] Publish result error:', err);
      res.status(400).json({ error: 'Could not publish result.' });
    }
  });

  // 10b. Result Correction with Mandatory Reason & Atomic Reconciliation + Immutable History
  router.post('/results/:id/correct', requireAdminAuth, requirePermission('manage_results'), (req, res) => {
    const resultId = Number(req.params.id);
    const openPana = req.body?.openPana ? String(req.body.openPana).trim() : null;
    const closePana = req.body?.closePana ? String(req.body.closePana).trim() : null;
    const rawJodi = req.body?.jodi ? String(req.body.jodi).trim() : null;
    const reason = String(req.body?.reason || '').trim();

    if (req.body?.confirmed !== true) {
      return res.status(400).json({ error: 'Explicit confirmation is required before correcting a declared result.' });
    }
    if (reason.length < 8) {
      return res.status(400).json({ error: 'Provide a clear mandatory correction reason (minimum 8 characters).' });
    }
    if (!openPana && !closePana && !rawJodi) {
      return res.status(400).json({ error: 'Provide corrected Open Pana, Close Pana, or 2-digit Jodi.' });
    }
    if (openPana && !ALL_PANA_SET.has(openPana)) {
      return res.status(400).json({ error: `"${openPana}" is not a valid 3-digit Matka Pana.` });
    }
    if (closePana && !ALL_PANA_SET.has(closePana)) {
      return res.status(400).json({ error: `"${closePana}" is not a valid 3-digit Matka Pana.` });
    }
    if (rawJodi && !/^\d{2}$/.test(rawJodi)) {
      return res.status(400).json({ error: `"${rawJodi}" is not a valid 2-digit Jodi (00–99).` });
    }

    try {
      const summary = correctPublishedResult({
        resultId,
        openPana,
        closePana,
        jodi: rawJodi,
        reason,
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        ipAddress: req.ip,
      });
      res.json({ success: true, summary });
    } catch (err) {
      console.error('[PRO MATKA] Result correction error:', err);
      res.status(400).json({ error: 'Could not apply result correction.' });
    }
  });

  router.get('/results/history', requireAdminAuth, requirePermission('view_dashboard'), (req, res) => {
    const marketIdRaw = Number(req.query.marketId);
    const category = String(req.query.category || 'ALL').trim().toUpperCase();
    const exactDate = String(req.query.date || '').trim();
    const fromDate = String(req.query.fromDate || '').trim();
    const toDate = String(req.query.toDate || '').trim();
    const limit = Math.max(10, Math.min(500, Math.floor(Number(req.query.limit) || 150)));

    let archiveSql = `
      SELECT h.id, h.market_id, h.market_name, h.market_category, h.market_date,
             h.open_pana, h.open_digit, h.jodi, h.close_pana, h.close_digit,
             h.full_result, h.source_actor, h.published_at, h.updated_at
      FROM result_history h
      WHERE 1=1
    `;
    const archiveParams: unknown[] = [];

    if (Number.isInteger(marketIdRaw) && marketIdRaw > 0) {
      archiveSql += ` AND h.market_id = ?`;
      archiveParams.push(marketIdRaw);
    }
    if (['MAIN', 'STARLINE', 'GALI_DISAWAR'].includes(category)) {
      archiveSql += ` AND h.market_category = ?`;
      archiveParams.push(category);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(exactDate)) {
      archiveSql += ` AND h.market_date = ?`;
      archiveParams.push(exactDate);
    } else {
      if (/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
        archiveSql += ` AND h.market_date >= ?`;
        archiveParams.push(fromDate);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
        archiveSql += ` AND h.market_date <= ?`;
        archiveParams.push(toDate);
      }
    }
    archiveSql += ` ORDER BY h.market_date DESC, h.published_at DESC, h.id DESC LIMIT ?`;
    archiveParams.push(limit);

    const archive = db.prepare(archiveSql).all(...archiveParams);

    const history = db
      .prepare(
        `SELECT id, actor_name, actor_role, action, target_id, details_json, created_at
         FROM audit_logs
         WHERE target_type = 'MARKET_RESULT'
         ORDER BY id DESC
         LIMIT 60`
      )
      .all();

    res.json({ history, archive, dailyCycle: getDailyCycleStatus() });
  });

  // 11. Deposits & Withdrawals Review (Tenant-isolated for ADMIN, parameterized SQL, atomic hold settlement)
  router.get('/withdrawals', requireAdminAuth, requirePermission('manage_payments'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const status = String(req.query.status || 'ALL').toUpperCase();
    const validStatus = ['PENDING', 'APPROVED', 'DECLINED'].includes(status);

    let sql = `SELECT w.*, u.name as user_name, u.mobile as user_mobile, u.public_id as user_public_id
               FROM withdrawals w
               JOIN users u ON u.id = w.user_id
               WHERE 1=1`;
    const params: unknown[] = [];

    if (scoped) {
      sql += ` AND u.admin_id = ?`;
      params.push(admin.id);
    }
    if (validStatus) {
      sql += ` AND w.status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY CASE WHEN w.status = 'PENDING' THEN 0 ELSE 1 END, w.id DESC LIMIT 200`;

    const rows = db.prepare(sql).all(...params);
    res.json({ withdrawals: rows });
  });

  router.post('/withdrawals/:id/decision', requireAdminAuth, requirePermission('manage_payments'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const id = Number(req.params.id);
    const decision = String(req.body?.decision || '').toUpperCase(); // APPROVED | DECLINED
    const reason = String(req.body?.reason || '').trim();
    const payoutReference = String(req.body?.payoutReference || '').trim();

    if (!['APPROVED', 'DECLINED'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be APPROVED or DECLINED.' });
    }
    if (reason.length < 4) {
      return res.status(400).json({ error: 'Please provide a clear reason or note (min 4 characters).' });
    }

    try {
      const tx = db.transaction(() => {
        const w = db
          .prepare(
            `SELECT w.*, u.admin_id as user_admin_id
             FROM withdrawals w JOIN users u ON u.id = w.user_id
             WHERE w.id = ?`
          )
          .get(id) as
          | {
              id: number;
              reference_id: string;
              user_id: number;
              amount_points: number;
              status: string;
              user_admin_id: number | null;
            }
          | undefined;
        if (!w) throw new Error('NOT_FOUND');
        if (scoped && w.user_admin_id !== admin.id) throw new Error('FORBIDDEN_TENANT');
        if (w.status !== 'PENDING') throw new Error('ALREADY_REVIEWED');

        // Atomic conditional status transition first
        const upd = db
          .prepare(
            `UPDATE withdrawals
             SET status = ?, admin_reason = ?, payout_reference = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
             WHERE id = ? AND status = 'PENDING'`
          )
          .run(decision, reason, payoutReference || null, admin.name, w.id);
        if (upd.changes !== 1) throw new Error('ALREADY_REVIEWED');

        // APPROVED decrements BOTH balance_points & held_points; DECLINED releases held_points back to available
        const settled = finalizeWithdrawalHold({
          userId: w.user_id,
          amountPoints: w.amount_points,
          referenceId: w.reference_id,
          decision: decision as 'APPROVED' | 'DECLINED',
          description:
            decision === 'APPROVED'
              ? `Withdrawal approved${payoutReference ? ` (Ref: ${payoutReference})` : ''}: ${reason}`
              : `Withdrawal declined & hold released: ${reason}`,
          actor: `${admin.name} (${admin.role})`,
        });

        recordAuditLog({
          actorType: 'ADMIN',
          actorId: admin.id,
          actorName: admin.name,
          actorRole: admin.role,
          action: decision === 'APPROVED' ? 'APPROVE_WITHDRAWAL' : 'DECLINE_WITHDRAWAL',
          targetType: 'WITHDRAWAL',
          targetId: w.reference_id,
          details: {
            withdrawalId: w.id,
            userId: w.user_id,
            amountPoints: w.amount_points,
            balanceBefore: settled.balanceBefore,
            balanceAfter: settled.balanceAfter,
            heldBefore: settled.heldBefore,
            heldAfter: settled.heldAfter,
            reason,
            payoutReference,
          },
          ipAddress: req.ip,
        });

        return {
          userId: w.user_id,
          recordId: w.id,
          referenceId: w.reference_id,
          amountPoints: w.amount_points,
        };
      });

      const committedWithdrawal = tx.immediate();
      try {
        dispatchWalletUpdateNotification({
          userId: committedWithdrawal.userId,
          kind: 'WITHDRAWAL',
          recordId: committedWithdrawal.recordId,
          referenceId: committedWithdrawal.referenceId,
          amountPoints: committedWithdrawal.amountPoints,
          decision: decision as 'APPROVED' | 'DECLINED',
        });
      } catch (notifyErr) {
        console.error('[PRO MATKA] Non-fatal withdrawal notification error:', notifyErr);
      }
      res.json({ success: true });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Withdrawal request not found.' });
      }
      if (err instanceof Error && err.message === 'FORBIDDEN_TENANT') {
        return res.status(403).json({
          error: 'Access denied. You can only review withdrawals for players under your referral code.',
        });
      }
      if (err instanceof Error && err.message === 'ALREADY_REVIEWED') {
        return res.status(409).json({ error: 'This withdrawal request has already been processed.' });
      }
      console.error('[PRO MATKA] Withdrawal decision error:', err);
      res.status(500).json({ error: 'Failed to process withdrawal decision.' });
    }
  });

  // Admin Manual UPI & QR Configuration (Forbidden for Support)
  router.get('/upi-config', requireAdminAuth, requirePermission('manage_payments'), (_req, res) => {
    const cfg = getAppSetting<{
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
    const hasQrImage = Boolean(cfg.qrFilename && readConfinedImage('qr', cfg.qrFilename));
    res.json({
      config: {
        ...cfg,
        hasQrImage,
        qrImageUrl: hasQrImage
          ? `/api/payment/qr-image?v=${encodeURIComponent(cfg.updatedAt || cfg.qrFilename || '1')}`
          : null,
      },
    });
  });

  router.put('/upi-config', requireAdminAuth, requireSuperAdmin, (req, res) => {
    const current = getAppSetting<{
      upiId: string;
      payeeName: string;
      instructions: string;
      qrFilename: string | null;
      updatedAt: string | null;
    }>('manual_upi_config', {
      upiId: '',
      payeeName: 'PRO MATKA',
      instructions: '',
      qrFilename: null,
      updatedAt: null,
    });

    const upiId = String(req.body?.upiId ?? current.upiId).trim();
    const payeeName = String(req.body?.payeeName ?? current.payeeName).trim().slice(0, 80);
    const instructions = String(req.body?.instructions ?? current.instructions).trim().slice(0, 500);
    const qrImageDataUrl = req.body?.qrImageDataUrl ? String(req.body.qrImageDataUrl).trim() : '';
    const clearQr = req.body?.clearQr === true;

    if (upiId && !/^[\w.\-]{2,64}@[a-zA-Z0-9.\-]{2,32}$/.test(upiId)) {
      return res.status(400).json({ error: 'Enter a valid UPI ID (e.g. promatka@okhdfcbank).' });
    }

    let nextQrFilename = clearQr ? null : current.qrFilename;
    if (qrImageDataUrl) {
      try {
        const saved = saveUploadedImage('qr', qrImageDataUrl);
        nextQrFilename = saved.filename;
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid QR image file.' });
      }
    }

    const updatedAt = new Date().toISOString();
    const nextConfig = {
      upiId,
      payeeName: payeeName || 'PRO MATKA',
      instructions,
      qrFilename: nextQrFilename,
      updatedAt,
    };

    setAppSetting('manual_upi_config', nextConfig, req.adminUser!.name);

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_MANUAL_UPI_CONFIG',
      targetType: 'PAYMENT_CONFIG',
      targetId: 'MANUAL_UPI',
      details: { upiId, payeeName: nextConfig.payeeName, hasQrImage: Boolean(nextQrFilename) },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      config: {
        ...nextConfig,
        hasQrImage: Boolean(nextQrFilename),
        qrImageUrl: nextQrFilename ? `/api/payment/qr-image?v=${encodeURIComponent(updatedAt)}` : null,
      },
    });
  });

  router.get('/deposits', requireAdminAuth, requirePermission('manage_payments'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const status = String(req.query.status || 'ALL').toUpperCase();
    const validStatus = ['PENDING', 'PENDING_REVIEW', 'COMPLETED', 'DECLINED', 'FAILED'].includes(status);

    let sql = `SELECT d.*, u.name as user_name, u.mobile as user_mobile, u.public_id as user_public_id,
                      CASE
                        WHEN d.utr_number IS NOT NULL AND TRIM(d.utr_number) != '' THEN (
                          SELECT COUNT(*) FROM deposits d2
                          WHERE UPPER(TRIM(COALESCE(d2.utr_number, ''))) = UPPER(TRIM(d.utr_number))
                        )
                        ELSE 0
                      END as duplicate_utr_count
               FROM deposits d
               JOIN users u ON u.id = d.user_id
               WHERE 1=1`;
    const params: unknown[] = [];

    if (scoped) {
      sql += ` AND u.admin_id = ?`;
      params.push(admin.id);
    }
    if (validStatus) {
      sql += ` AND d.status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY CASE WHEN d.status IN ('PENDING', 'PENDING_REVIEW') THEN 0 ELSE 1 END, d.id DESC LIMIT 200`;

    const rows = db.prepare(sql).all(...params);
    res.json({ deposits: rows });
  });

  // Admin screenshot review endpoint (authenticated, tenant-scoped for ADMIN, forbidden for Support)
  router.get('/deposits/:id/screenshot', requireAdminAuth, requirePermission('manage_payments'), (req, res) => {
    const admin = req.adminUser!;
    const depId = Number(req.params.id);
    const dep = db
      .prepare(
        `SELECT d.screenshot_filename, u.admin_id as user_admin_id
         FROM deposits d JOIN users u ON u.id = d.user_id
         WHERE d.id = ?`
      )
      .get(depId) as { screenshot_filename: string | null; user_admin_id: number | null } | undefined;

    if (!dep || !dep.screenshot_filename) {
      return res.status(404).json({ error: 'Payment screenshot not found for this request.' });
    }
    if (isTenantScopedAdmin(admin) && dep.user_admin_id !== admin.id) {
      return res.status(403).json({ error: 'Access denied. You can only view receipts for your referred players.' });
    }
    const img = readConfinedImage('receipts', dep.screenshot_filename);
    if (!img) {
      return res.status(404).json({ error: 'Screenshot file missing from storage.' });
    }
    res.setHeader('Content-Type', img.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(img.buffer);
  });

  router.post('/deposits/:id/decision', requireAdminAuth, requirePermission('manage_payments'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const id = Number(req.params.id);
    const decision = String(req.body?.decision || '').toUpperCase(); // COMPLETED | DECLINED
    const reason = String(req.body?.reason || '').trim();
    const paymentRef = String(req.body?.paymentRef || '').trim();

    if (!['COMPLETED', 'DECLINED'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be COMPLETED or DECLINED.' });
    }
    if (reason.length < 4) {
      return res.status(400).json({ error: 'Provide a mandatory verification reason (min 4 characters).' });
    }

    try {
      const tx = db.transaction(() => {
        const dep = db
          .prepare(
            `SELECT d.*, u.admin_id as user_admin_id
             FROM deposits d JOIN users u ON u.id = d.user_id
             WHERE d.id = ?`
          )
          .get(id) as
          | {
              id: number;
              reference_id: string;
              user_id: number;
              amount_points: number;
              utr_number: string | null;
              status: string;
              user_admin_id: number | null;
            }
          | undefined;
        if (!dep) throw new Error('NOT_FOUND');
        if (scoped && dep.user_admin_id !== admin.id) throw new Error('FORBIDDEN_TENANT');
        if (dep.status !== 'PENDING' && dep.status !== 'PENDING_REVIEW') {
          throw new Error('ALREADY_REVIEWED');
        }

        // If a tenant Admin is approving a deposit, atomically deduct from their available allocated points FIRST
        if (decision === 'COMPLETED' && scoped) {
          const deductAdmin = db
            .prepare(
              `UPDATE admin_users
               SET used_points = COALESCE(used_points, 0) + ?, updated_at = datetime('now')
               WHERE id = ? AND (COALESCE(allocated_points, 0) - COALESCE(used_points, 0)) >= ?`
            )
            .run(dep.amount_points, admin.id, dep.amount_points);
          if (deductAdmin.changes !== 1) {
            throw new Error('ADMIN_INSUFFICIENT_POINTS');
          }
        }

        // Atomic conditional state transition: guarantees this deposit can NEVER be approved more than once
        const effectiveRef = paymentRef || dep.utr_number || null;
        const ledgerRef = decision === 'COMPLETED' ? dep.reference_id : null;
        const updateRes = db
          .prepare(
            `UPDATE deposits
             SET status = ?, admin_reason = ?, provider_payment_id = COALESCE(?, provider_payment_id),
                 reviewed_by = ?, reviewed_by_admin_id = ?, ledger_reference_id = ?,
                 reviewed_at = datetime('now'), updated_at = datetime('now')
             WHERE id = ? AND status IN ('PENDING', 'PENDING_REVIEW')`
          )
          .run(decision, reason, effectiveRef, admin.name, admin.id, ledgerRef, dep.id);

        if (updateRes.changes !== 1) {
          throw new Error('ALREADY_REVIEWED');
        }

        if (decision === 'COMPLETED') {
          applyLedgerMutation({
            userId: dep.user_id,
            amountDelta: dep.amount_points,
            entryType: 'DEPOSIT',
            referenceId: dep.reference_id,
            description: `Manual UPI deposit approved${effectiveRef ? ` (UTR: ${effectiveRef})` : ''}: ${reason}`,
            actor: `${admin.name} (${admin.role})`,
          });
        }

        recordAuditLog({
          actorType: 'ADMIN',
          actorId: admin.id,
          actorName: admin.name,
          actorRole: admin.role,
          action: decision === 'COMPLETED' ? 'APPROVE_DEPOSIT' : 'DECLINE_DEPOSIT',
          targetType: 'DEPOSIT',
          targetId: dep.reference_id,
          details: {
            depositId: dep.id,
            userId: dep.user_id,
            amountPoints: dep.amount_points,
            utrNumber: dep.utr_number,
            reason,
            paymentRef: effectiveRef,
            ledgerReferenceId: ledgerRef,
            deductedFromAdminAllocation: decision === 'COMPLETED' && scoped,
          },
          ipAddress: req.ip,
        });

        return {
          userId: dep.user_id,
          recordId: dep.id,
          referenceId: dep.reference_id,
          amountPoints: dep.amount_points,
        };
      });

      const committedDeposit = tx.immediate();
      try {
        dispatchWalletUpdateNotification({
          userId: committedDeposit.userId,
          kind: 'DEPOSIT',
          recordId: committedDeposit.recordId,
          referenceId: committedDeposit.referenceId,
          amountPoints: committedDeposit.amountPoints,
          decision: decision as 'COMPLETED' | 'DECLINED',
        });
      } catch (notifyErr) {
        console.error('[PRO MATKA] Non-fatal deposit notification error:', notifyErr);
      }
      res.json({ success: true });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        return res.status(404).json({ error: 'Deposit not found.' });
      }
      if (err instanceof Error && err.message === 'FORBIDDEN_TENANT') {
        return res.status(403).json({
          error: 'Access denied. You can only approve or decline deposits for players under your referral code.',
        });
      }
      if (err instanceof Error && err.message === 'ADMIN_INSUFFICIENT_POINTS') {
        return res.status(400).json({
          error: 'Insufficient allocated points available to approve this deposit. Contact SuperAdmin for a point top-up.',
        });
      }
      if (err instanceof Error && err.message === 'ALREADY_REVIEWED') {
        return res.status(409).json({ error: 'Deposit has already been finalized.' });
      }
      console.error('[PRO MATKA] Deposit decision error:', err);
      res.status(500).json({ error: 'Could not update deposit.' });
    }
  });

  // 12. Staff & Role Management (SuperAdmin Only)
  router.get('/staff', requireAdminAuth, requireSuperAdmin, (_req, res) => {
    const staff = db
      .prepare(
        `SELECT id, public_id, name, mobile, role, permissions_json, is_active,
                referral_code, allocated_points, used_points, min_bet_points, max_bet_points, created_at
         FROM admin_users ORDER BY id ASC`
      )
      .all();
    res.json({ staff, defaultPermissions: DEFAULT_ROLE_PERMISSIONS });
  });

  router.post('/staff', requireAdminAuth, requireSuperAdmin, (req, res) => {
    const name = String(req.body?.name || '').trim();
    const mobile = sanitizeMobile(req.body?.mobile);
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || 'SUPPORT').toUpperCase() as AdminRole;
    let permissions: AdminPermission[] = Array.isArray(req.body?.permissions)
      ? req.body.permissions
      : DEFAULT_ROLE_PERMISSIONS[role] || [];

    if (!['ADMIN', 'FINANCE', 'SUPPORT'].includes(role)) {
      return res.status(400).json({ error: 'Role must be ADMIN, FINANCE, or SUPPORT.' });
    }
    if (name.length < 2 || !isValidIndianMobile(mobile) || password.length < 8) {
      return res.status(400).json({ error: 'Provide valid name, 10-digit mobile, and password (min 8 chars).' });
    }

    // Hard security invariant: Support can NEVER be granted financial/rate/result permissions
    if (role === 'SUPPORT') {
      permissions = permissions.filter((p) => !SUPPORT_FORBIDDEN_PERMISSIONS.has(p));
    }

    const exists = db.prepare(`SELECT id FROM admin_users WHERE mobile = ?`).get(mobile);
    if (exists) {
      return res.status(409).json({ error: 'An admin account with this mobile already exists.' });
    }

    const publicId = `ADM-${crypto.randomInt(1000, 9999)}`;
    const referralCode = ensureUniqueReferralCode('PM');
    const info = db
      .prepare(
        `INSERT INTO admin_users (public_id, name, mobile, password_hash, role, permissions_json, is_active, referral_code)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(publicId, name, mobile, hashPassword(password), role, JSON.stringify(permissions), referralCode);

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'CREATE_ADMIN_STAFF',
      targetType: 'ADMIN_USER',
      targetId: publicId,
      details: { name, mobile, role, referralCode, permissions },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: Number(info.lastInsertRowid), publicId, referralCode });
  });

  router.patch('/staff/:id', requireAdminAuth, requireSuperAdmin, (req, res) => {
    const id = Number(req.params.id);
    const target = db.prepare(`SELECT * FROM admin_users WHERE id = ?`).get(id) as
      | { id: number; public_id: string; role: AdminRole; is_active: number; permissions_json: string }
      | undefined;
    if (!target) return res.status(404).json({ error: 'Staff member not found.' });
    if (isSuperAdminRole(target.role)) {
      return res.status(403).json({ error: 'Cannot disable or downgrade a SuperAdmin / Owner account.' });
    }

    const nextActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : target.is_active;
    let nextPerms: AdminPermission[] = Array.isArray(req.body?.permissions)
      ? req.body.permissions
      : JSON.parse(target.permissions_json);

    if (target.role === 'SUPPORT') {
      nextPerms = nextPerms.filter((p) => !SUPPORT_FORBIDDEN_PERMISSIONS.has(p));
    }

    db.prepare(`UPDATE admin_users SET is_active = ?, permissions_json = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextActive,
      JSON.stringify(nextPerms),
      id
    );

    if (!nextActive) {
      db.prepare(`DELETE FROM sessions WHERE subject_type = 'ADMIN' AND subject_id = ?`).run(id);
    }

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'UPDATE_ADMIN_STAFF',
      targetType: 'ADMIN_USER',
      targetId: target.public_id,
      details: { isActive: Boolean(nextActive), permissions: nextPerms },
      ipAddress: req.ip,
    });

    res.json({ success: true });
  });

  // 13. Immutable Audit Logs & CSV Report Export (Tenant-scoped for ADMIN, enriched with live Deposit verification state)
  router.get('/audit-logs', requireAdminAuth, requirePermission('view_audit_logs'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const q = String(req.query.q || '').trim();
    const category = String(req.query.category || 'ALL').trim().toUpperCase();

    let sql = `
      SELECT a.*,
             d.id AS deposit_id,
             d.status AS deposit_status,
             d.amount_points AS deposit_amount_points,
             d.utr_number AS deposit_utr_number,
             d.payment_channel AS deposit_payment_channel,
             d.screenshot_filename AS deposit_screenshot_filename,
             d.reviewed_by AS deposit_reviewed_by,
             d.reviewed_at AS deposit_reviewed_at,
             u.name AS deposit_user_name,
             u.mobile AS deposit_user_mobile,
             u.public_id AS deposit_user_public_id
      FROM audit_logs a
      LEFT JOIN deposits d ON a.target_type = 'DEPOSIT' AND d.reference_id = a.target_id
      LEFT JOIN users u ON u.id = d.user_id
      WHERE 1=1
    `;
    const params: unknown[] = [];
    if (scoped) {
      sql += ` AND (
        (a.actor_type = 'ADMIN' AND a.actor_id = ?)
        OR (a.target_type = 'DEPOSIT' AND u.admin_id = ?)
      )`;
      params.push(String(admin.id), admin.id);
    }
    if (category === 'DEPOSITS') {
      sql += ` AND (a.target_type = 'DEPOSIT' OR a.action IN ('SUBMIT_MANUAL_UPI_DEPOSIT', 'APPROVE_DEPOSIT', 'DECLINE_DEPOSIT'))`;
    } else if (category === 'WITHDRAWALS') {
      sql += ` AND (a.target_type = 'WITHDRAWAL' OR a.action LIKE '%WITHDRAW%')`;
    } else if (category === 'MARKETS') {
      sql += ` AND (a.target_type IN ('MARKET', 'GAME_RATES') OR a.action LIKE '%MARKET%' OR a.action LIKE '%RATE%')`;
    } else if (category === 'RESULTS') {
      sql += ` AND (a.target_type = 'MARKET_RESULT' OR a.action LIKE '%RESULT%')`;
    } else if (category === 'USERS') {
      sql += ` AND (a.target_type = 'USER' OR a.action LIKE '%USER%' OR a.action LIKE '%BALANCE%' OR a.action LIKE '%POINT%')`;
    } else if (category === 'CONTENT') {
      sql += ` AND (a.target_type IN ('APP_SETTINGS', 'NOTIFICATION_SETTINGS', 'NOTIFICATION_BROADCAST') OR a.action LIKE '%SETTING%' OR a.action LIKE '%BROADCAST%')`;
    } else if (category === 'APPEARANCE') {
      sql += ` AND (a.target_type IN ('APPEARANCE', 'BRANDING') OR a.action LIKE '%APPEARANCE%' OR a.action LIKE '%LOGO%')`;
    } else if (category === 'STAFF') {
      sql += ` AND (a.target_type = 'ADMIN_STAFF' OR a.action LIKE '%STAFF%' OR a.action LIKE '%ADMIN%')`;
    }
    if (q) {
      sql += ` AND (
        a.action LIKE ? OR a.actor_name LIKE ? OR a.target_id LIKE ?
        OR a.details_json LIKE ? OR COALESCE(d.utr_number, '') LIKE ?
        OR COALESCE(u.mobile, '') LIKE ? OR COALESCE(u.public_id, '') LIKE ?
      )`;
      const like = `%${q}%`;
      params.push(like, like, like, like, like, like, like);
    }
    sql += ` ORDER BY a.id DESC LIMIT 200`;

    const rows = db.prepare(sql).all(...params);
    const integrity = verifyAuditLogChain(250);
    res.json({ logs: rows, integrity });
  });

  router.get('/export', requireAdminAuth, requirePermission('view_dashboard'), (req, res) => {
    const admin = req.adminUser!;
    const scoped = isTenantScopedAdmin(admin);
    const type = String(req.query.type || 'bets').toLowerCase();
    let headers: string[] = [];
    let rows: Record<string, unknown>[] = [];

    if (type === 'audit') {
      if (!hasAdminPermission(admin.role, admin.permissions, 'view_audit_logs')) {
        return res.status(403).json({ error: 'Access denied: requires view_audit_logs permission.' });
      }
      headers = ['ID', 'Timestamp', 'Actor', 'Role', 'Action', 'Target Type', 'Target ID', 'Details', 'IP'];
      rows = scoped
        ? (db
            .prepare(
              `SELECT id, created_at, actor_name, actor_role, action, target_type, target_id, details_json, ip_address
               FROM audit_logs WHERE actor_type = 'ADMIN' AND actor_id = ? ORDER BY id DESC LIMIT 2000`
            )
            .all(String(admin.id)) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT id, created_at, actor_name, actor_role, action, target_type, target_id, details_json, ip_address
               FROM audit_logs ORDER BY id DESC LIMIT 2000`
            )
            .all() as Record<string, unknown>[]);
    } else if (type === 'deposits') {
      if (!hasAdminPermission(admin.role, admin.permissions, 'manage_payments')) {
        return res.status(403).json({ error: 'Access denied: requires manage_payments permission.' });
      }
      headers = ['Reference ID', 'User ID', 'Amount Points', 'Channel', 'UTR Number', 'Status', 'Reason', 'Reviewed By', 'Created At'];
      rows = scoped
        ? (db
            .prepare(
              `SELECT d.reference_id, d.user_id, d.amount_points, d.payment_channel, d.utr_number, d.status, d.admin_reason, d.reviewed_by, d.created_at
               FROM deposits d JOIN users u ON u.id = d.user_id
               WHERE u.admin_id = ? ORDER BY d.id DESC LIMIT 2000`
            )
            .all(admin.id) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT reference_id, user_id, amount_points, payment_channel, utr_number, status, admin_reason, reviewed_by, created_at
               FROM deposits ORDER BY id DESC LIMIT 2000`
            )
            .all() as Record<string, unknown>[]);
    } else if (type === 'users') {
      headers = ['Public ID', 'Name', 'Mobile', 'Balance Points', 'Held Points', 'Status', 'Created At'];
      rows = scoped
        ? (db
            .prepare(
              `SELECT public_id, name, mobile, balance_points, COALESCE(held_points, 0) as held_points, status, created_at
               FROM users WHERE admin_id = ? ORDER BY id DESC`
            )
            .all(admin.id) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT public_id, name, mobile, balance_points, COALESCE(held_points, 0) as held_points, status, created_at
               FROM users ORDER BY id DESC`
            )
            .all() as Record<string, unknown>[]);
    } else if (type === 'ledger') {
      headers = ['Reference ID', 'User ID', 'Type', 'Amount Points', 'Before', 'After', 'Description', 'Actor', 'Timestamp'];
      rows = scoped
        ? (db
            .prepare(
              `SELECT l.reference_id, l.user_id, l.entry_type, l.amount_points, l.balance_before, l.balance_after, l.description, l.actor, l.created_at
               FROM ledger_entries l JOIN users u ON u.id = l.user_id
               WHERE u.admin_id = ? ORDER BY l.id DESC LIMIT 2000`
            )
            .all(admin.id) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT reference_id, user_id, entry_type, amount_points, balance_before, balance_after, description, actor, created_at
               FROM ledger_entries ORDER BY id DESC LIMIT 2000`
            )
            .all() as Record<string, unknown>[]);
    } else if (type === 'withdrawals') {
      if (!hasAdminPermission(admin.role, admin.permissions, 'manage_payments')) {
        return res.status(403).json({ error: 'Access denied: requires manage_payments permission.' });
      }
      headers = ['Reference ID', 'User ID', 'Amount Points', 'Bank Name', 'IFSC', 'Status', 'Reason', 'Reviewed By', 'Created At'];
      rows = scoped
        ? (db
            .prepare(
              `SELECT w.reference_id, w.user_id, w.amount_points, w.bank_name, w.bank_ifsc, w.status, w.admin_reason, w.reviewed_by, w.created_at
               FROM withdrawals w JOIN users u ON u.id = w.user_id
               WHERE u.admin_id = ? ORDER BY w.id DESC LIMIT 2000`
            )
            .all(admin.id) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT reference_id, user_id, amount_points, bank_name, bank_ifsc, status, admin_reason, reviewed_by, created_at
               FROM withdrawals ORDER BY id DESC LIMIT 2000`
            )
            .all() as Record<string, unknown>[]);
    } else {
      headers = ['Reference ID', 'Date', 'User ID', 'Market ID', 'Game Type', 'Session', 'Selection', 'Stake', 'Status', 'Win Points', 'Created At'];
      rows = scoped
        ? (db
            .prepare(
              `SELECT b.reference_id, b.bet_date, b.user_id, b.market_id, b.game_type, b.session, b.selection, b.stake_points, b.status, b.win_points, b.created_at
               FROM bets b JOIN users u ON u.id = b.user_id
               WHERE u.admin_id = ? ORDER BY b.id DESC LIMIT 2000`
            )
            .all(admin.id) as Record<string, unknown>[])
        : (db
            .prepare(
              `SELECT reference_id, bet_date, user_id, market_id, game_type, session, selection, stake_points, status, win_points, created_at
               FROM bets ORDER BY id DESC LIMIT 2000`
            )
            .all() as Record<string, unknown>[]);
    }

    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => Object.values(r).map(escapeCsvCell).join(',')),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="pro-matka-${type}-${getISTNow().dateStr}.csv"`);
    res.send(csvLines.join('\n'));
  });

  // Dedicated Gali Disawar (GL-DS) Admin Management Routes
  router.use('/gali-disawar', createGaliDisawarAdminRouter());

  return router;
}
