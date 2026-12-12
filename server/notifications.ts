import { createRequire } from 'module';
import type * as WebPushType from 'web-push';
import { db, getAppSetting, recordAuditLog } from './db.ts';
import {
  computeMarketAvailability,
  formatHHMM12,
  getISTNow,
  type TodayMarketResultState,
} from '../src/shared/matkaRules.ts';
import { isDpbossSyncHealthy } from './resultApiPoller.ts';
import { DEFAULT_APPEARANCE, type StoredAppearanceConfig } from '../src/shared/appearanceCatalog.ts';
import { readConfinedImage } from './uploads.ts';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof WebPushType;

export type NotificationAudienceGroup =
  | 'ALL_ACTIVE'
  | 'VERIFIED_OR_DEPOSITED'
  | 'ACTIVE_PLAYERS_30D';

export type LifecycleNotificationEventType =
  | 'MARKET_OPEN'
  | 'MARKET_CLOSE'
  | 'RESULT_PUBLISHED'
  | 'SECURITY_LOGIN'
  | 'WALLET_UPDATE';

export interface NotificationSettings {
  marketOpenEnabled: boolean;
  marketCloseEnabled: boolean;
  resultPublishedEnabled: boolean;
  securityLoginEnabled: boolean;
  walletUpdatesEnabled: boolean;
  audienceGroup: NotificationAudienceGroup;
  updatedAt: string | null;
  updatedBy: string;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  marketOpenEnabled: true,
  marketCloseEnabled: true,
  resultPublishedEnabled: true,
  securityLoginEnabled: true,
  walletUpdatesEnabled: true,
  audienceGroup: 'ALL_ACTIVE',
  updatedAt: null,
  updatedBy: 'SYSTEM',
};

interface OptionalVapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

let vapidInitAttempted = false;
let activeVapidConfig: OptionalVapidConfig | null = null;

/**
 * Web Push is optional and activates automatically whenever VAPID_PUBLIC_KEY
 * and VAPID_PRIVATE_KEY are configured in the server environment.
 * Verified in-app notifications always operate cleanly regardless of VAPID state.
 */
function initOptionalWebPush(): OptionalVapidConfig | null {
  if (vapidInitAttempted) return activeVapidConfig;
  vapidInitAttempted = true;

  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = (process.env.VAPID_SUBJECT || 'mailto:support@promatka.app').trim();

  if (!envPublic || !envPrivate) {
    activeVapidConfig = null;
    return null;
  }

  try {
    webpush.setVapidDetails(envSubject, envPublic, envPrivate);
    activeVapidConfig = { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
  } catch {
    activeVapidConfig = null;
  }

  return activeVapidConfig;
}

export function isWebPushConfigured(): boolean {
  return initOptionalWebPush() !== null;
}

export function getVapidPublicKey(): string | null {
  return initOptionalWebPush()?.publicKey ?? null;
}

export function getNotificationSettings(): NotificationSettings {
  const raw = getAppSetting<Partial<NotificationSettings>>(
    'notification_settings',
    DEFAULT_NOTIFICATION_SETTINGS
  );
  return {
    marketOpenEnabled: raw.marketOpenEnabled !== false,
    marketCloseEnabled: raw.marketCloseEnabled !== false,
    resultPublishedEnabled: raw.resultPublishedEnabled !== false,
    securityLoginEnabled: raw.securityLoginEnabled !== false,
    walletUpdatesEnabled: raw.walletUpdatesEnabled !== false,
    audienceGroup:
      raw.audienceGroup === 'VERIFIED_OR_DEPOSITED' || raw.audienceGroup === 'ACTIVE_PLAYERS_30D'
        ? raw.audienceGroup
        : 'ALL_ACTIVE',
    updatedAt: raw.updatedAt || null,
    updatedBy: raw.updatedBy || 'SYSTEM',
  };
}

// Strict SSRF-safe validation for Web Push subscription endpoints
export function isSafePushEndpoint(rawEndpoint: string): boolean {
  try {
    const parsed = new URL(rawEndpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^127\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return rawEndpoint.length >= 20 && rawEndpoint.length <= 2048;
  } catch {
    return false;
  }
}

function getNotificationIconUrl(): string {
  const appearance = getAppSetting<StoredAppearanceConfig>('branding_appearance', DEFAULT_APPEARANCE);
  const extFile = appearance.assets?.externalAppIcon;
  if (extFile && readConfinedImage('branding', extFile)) {
    return `/api/branding/asset/externalAppIcon?v=${encodeURIComponent(appearance.updatedAt || extFile)}`;
  }
  const inAppFile = appearance.assets?.inAppLogo;
  if (inAppFile && readConfinedImage('branding', inAppFile)) {
    return `/api/branding/asset/inAppLogo?v=${encodeURIComponent(appearance.updatedAt || inAppFile)}`;
  }
  return '/assets/aistudio/Gemini_Generated_Image_7ti1rt7ti1rt7ti1_3275778d.png';
}

function getPreferenceColumn(eventType: LifecycleNotificationEventType): string {
  switch (eventType) {
    case 'MARKET_OPEN':
      return 'market_open_enabled';
    case 'MARKET_CLOSE':
      return 'market_close_enabled';
    case 'RESULT_PUBLISHED':
      return 'result_published_enabled';
    case 'SECURITY_LOGIN':
      return 'security_login_enabled';
    case 'WALLET_UPDATE':
      return 'wallet_updates_enabled';
  }
}

interface EligibleUserRow {
  id: number;
  preferred_language: string | null;
}

function queryEligibleUsers(
  eventType: 'MARKET_OPEN' | 'MARKET_CLOSE' | 'RESULT_PUBLISHED',
  audienceGroup: NotificationAudienceGroup
): EligibleUserRow[] {
  const prefColumn = getPreferenceColumn(eventType);

  let audienceWhere = `u.status = 'ACTIVE'`;
  if (audienceGroup === 'VERIFIED_OR_DEPOSITED') {
    audienceWhere += ` AND (u.balance_points > 0 OR EXISTS (SELECT 1 FROM deposits d WHERE d.user_id = u.id AND d.status = 'COMPLETED'))`;
  } else if (audienceGroup === 'ACTIVE_PLAYERS_30D') {
    audienceWhere += ` AND EXISTS (SELECT 1 FROM bets b WHERE b.user_id = u.id AND b.created_at >= datetime('now', '-30 days'))`;
  }

  return db
    .prepare(
      `SELECT u.id, u.preferred_language
       FROM users u
       LEFT JOIN user_notification_preferences p ON p.user_id = u.id
       WHERE ${audienceWhere}
         AND COALESCE(p.notifications_enabled, 1) = 1
         AND COALESCE(p.${prefColumn}, 1) = 1`
    )
    .all() as EligibleUserRow[];
}

function queryEligibleSingleUser(
  userId: number,
  eventType: 'SECURITY_LOGIN' | 'WALLET_UPDATE'
): EligibleUserRow | null {
  const prefColumn = getPreferenceColumn(eventType);
  const row = db
    .prepare(
      `SELECT u.id, u.preferred_language
       FROM users u
       LEFT JOIN user_notification_preferences p ON p.user_id = u.id
       WHERE u.id = ?
         AND u.status = 'ACTIVE'
         AND COALESCE(p.notifications_enabled, 1) = 1
         AND COALESCE(p.${prefColumn}, 1) = 1`
    )
    .get(userId) as EligibleUserRow | undefined;
  return row ?? null;
}

function summarizeUserAgent(rawUa: string | undefined): { en: string; hi: string } {
  const ua = (rawUa || '').toLowerCase();
  if (!ua) {
    return { en: 'Verified Device', hi: 'सत्यापित डिवाइस' };
  }
  if (/iphone|ipad|ipod/.test(ua)) {
    return { en: 'iOS Device', hi: 'iOS डिवाइस' };
  }
  if (/android/.test(ua)) {
    return { en: 'Android Device', hi: 'Android डिवाइस' };
  }
  if (/windows/.test(ua)) {
    return { en: 'Windows Browser', hi: 'Windows ब्राउज़र' };
  }
  if (/macintosh|mac os x/.test(ua)) {
    return { en: 'macOS Browser', hi: 'macOS ब्राउज़र' };
  }
  if (/linux/.test(ua)) {
    return { en: 'Linux Browser', hi: 'Linux ब्राउज़र' };
  }
  return { en: 'Web Browser', hi: 'वेब ब्राउज़र' };
}

function formatISTClockTime(date: Date): string {
  const istMs = date.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return formatHHMM12(`${hh}:${mm}`);
}

interface BilingualPushContent {
  titleEn: string;
  bodyEn: string;
  titleHi: string;
  bodyHi: string;
  tag: string;
  url: string;
  eventType: LifecycleNotificationEventType;
  marketId?: number | null;
  resultDisplay?: string | null;
}

async function deliverPushBatches(params: {
  eventId: number;
  users: EligibleUserRow[];
  content: BilingualPushContent;
}) {
  if (params.users.length === 0) return;

  // Web push is optional — if VAPID keys are not configured, notifications stay IN_APP_ONLY
  if (!initOptionalWebPush()) return;

  const userLangMap = new Map<number, string>();
  const userIds: number[] = [];
  for (const u of params.users) {
    userIds.push(u.id);
    userLangMap.set(u.id, (u.preferred_language || 'en').toLowerCase());
  }

  const placeholders = userIds.map(() => '?').join(',');
  const subs = db
    .prepare(
      `SELECT id, user_id, endpoint, p256dh, auth
       FROM push_subscriptions
       WHERE is_active = 1 AND user_id IN (${placeholders})`
    )
    .all(...userIds) as Array<{
    id: number;
    user_id: number;
    endpoint: string;
    p256dh: string;
    auth: string;
  }>;

  if (subs.length === 0) {
    return;
  }

  const iconUrl = getNotificationIconUrl();
  const payloadEn = JSON.stringify({
    title: params.content.titleEn,
    body: params.content.bodyEn,
    icon: iconUrl,
    badge: iconUrl,
    tag: params.content.tag,
    url: params.content.url,
    eventType: params.content.eventType,
    marketId: params.content.marketId ?? null,
    resultDisplay: params.content.resultDisplay ?? null,
  });
  const payloadHi = JSON.stringify({
    title: params.content.titleHi,
    body: params.content.bodyHi,
    icon: iconUrl,
    badge: iconUrl,
    tag: params.content.tag,
    url: params.content.url,
    eventType: params.content.eventType,
    marketId: params.content.marketId ?? null,
    resultDisplay: params.content.resultDisplay ?? null,
  });

  let sentCount = 0;
  let failedCount = 0;
  const errorSamples: string[] = [];

  const deactivateSub = db.prepare(
    `UPDATE push_subscriptions SET is_active = 0, last_error = ?, updated_at = datetime('now') WHERE id = ?`
  );
  const recordSubError = db.prepare(
    `UPDATE push_subscriptions SET last_error = ?, updated_at = datetime('now') WHERE id = ?`
  );

  await Promise.all(
    subs.map(async (sub) => {
      const lang = userLangMap.get(sub.user_id) || 'en';
      const bodyStr = lang === 'hi' ? payloadHi : payloadEn;
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          bodyStr,
          { TTL: 3600 }
        );
        sentCount += 1;
      } catch (err: unknown) {
        failedCount += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        const message = err instanceof Error ? err.message : 'Push delivery error';
        if (statusCode === 404 || statusCode === 410) {
          deactivateSub.run(`Expired subscription (${statusCode})`, sub.id);
        } else {
          recordSubError.run(message.slice(0, 200), sub.id);
        }
        if (errorSamples.length < 3) {
          errorSamples.push(statusCode ? `HTTP ${statusCode}` : message.slice(0, 80));
        }
      }
    })
  );

  const deliveryStatus =
    sentCount > 0 && failedCount === 0
      ? 'DELIVERED'
      : sentCount > 0 && failedCount > 0
      ? 'PARTIAL'
      : failedCount > 0
      ? 'FAILED'
      : 'IN_APP_ONLY';

  db.prepare(
    `UPDATE notification_events
     SET push_sent_count = ?, push_failed_count = ?, delivery_status = ?, error_summary = ?
     WHERE id = ?`
  ).run(
    sentCount,
    failedCount,
    deliveryStatus,
    errorSamples.length ? errorSamples.join('; ') : null,
    params.eventId
  );
}

/**
 * Core atomic, strictly deduplicated event persistence + push dispatch helper.
 * Relies on UNIQUE(notification_events.dedupe_key) and UNIQUE(user_notifications.event_id, user_id)
 * inside an immediate SQLite transaction to guarantee zero duplicate dispatches for any event lifecycle.
 */
function persistAndDispatchLifecycleEvent(params: {
  dedupeKey: string;
  eventType: LifecycleNotificationEventType;
  marketId: number | null;
  marketName: string;
  resultDate: string;
  versionRef: string;
  titleEn: string;
  bodyEn: string;
  titleHi: string;
  bodyHi: string;
  targetUrl: string;
  audienceGroup: string;
  targetUserId?: number | null;
  resultDisplay?: string | null;
  eligibleUsers: EligibleUserRow[];
}): { dispatched: boolean; reason?: string; eventId?: number } {
  const tx = db.transaction(() => {
    const insertEvent = db
      .prepare(
        `INSERT OR IGNORE INTO notification_events (
          dedupe_key, event_type, market_id, market_name, result_date, result_version_ref,
          title, body, title_hi, body_hi, target_url, audience_group, target_user_id,
          targeted_users_count, delivery_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'IN_APP_ONLY')`
      )
      .run(
        params.dedupeKey,
        params.eventType,
        params.marketId,
        params.marketName,
        params.resultDate,
        params.versionRef,
        params.titleEn,
        params.bodyEn,
        params.titleHi,
        params.bodyHi,
        params.targetUrl,
        params.audienceGroup,
        params.targetUserId ?? null,
        params.eligibleUsers.length
      );

    if (insertEvent.changes !== 1) {
      return null;
    }

    const eventId = Number(insertEvent.lastInsertRowid);
    const insertUserNotif = db.prepare(
      `INSERT OR IGNORE INTO user_notifications (
        event_id, user_id, event_type, market_id, market_name,
        title, body, title_hi, body_hi, target_url, result_display
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const storedMarketId = params.marketId ?? 0;
    for (const u of params.eligibleUsers) {
      insertUserNotif.run(
        eventId,
        u.id,
        params.eventType,
        storedMarketId,
        params.marketName,
        params.titleEn,
        params.bodyEn,
        params.titleHi,
        params.bodyHi,
        params.targetUrl,
        params.resultDisplay ?? null
      );
    }

    return eventId;
  });

  const eventId = tx.immediate();
  if (!eventId) {
    return { dispatched: false, reason: 'DUPLICATE_SUPPRESSED' };
  }

  void deliverPushBatches({
    eventId,
    users: params.eligibleUsers,
    content: {
      titleEn: params.titleEn,
      bodyEn: params.bodyEn,
      titleHi: params.titleHi,
      bodyHi: params.bodyHi,
      tag: params.dedupeKey,
      url: params.targetUrl,
      eventType: params.eventType,
      marketId: params.marketId,
      resultDisplay: params.resultDisplay ?? null,
    },
  }).catch((err) => {
    console.error(`[PRO MATKA] ${params.eventType} push dispatch error:`, err);
  });

  return { dispatched: true, eventId };
}

// 1. MARKET OPEN LIFECYCLE EVENT
export function dispatchMarketOpenNotification(params: {
  marketId: number;
  marketName: string;
  marketNameHi?: string | null;
  isStarline: boolean;
  isGaliDisawar?: boolean;
  openTime: string;
  closeTime: string;
  istDateStr?: string;
}): { dispatched: boolean; reason?: string; eventId?: number } {
  const settings = getNotificationSettings();
  if (!settings.marketOpenEnabled) {
    return { dispatched: false, reason: 'MARKET_OPEN_DISABLED' };
  }

  const istDate = params.istDateStr || getISTNow().dateStr;
  const dedupeKey = `MARKET_OPEN:${params.marketId}:${istDate}`;
  const nameHi = (params.marketNameHi || '').trim() || params.marketName;

  const openFmt = formatHHMM12(params.openTime);
  const closeFmt = formatHHMM12(params.closeTime);

  const titleEn = `PRO MATKA · ${params.marketName} Open`;
  const bodyEn =
    params.isStarline || params.isGaliDisawar
      ? `${params.marketName} is now open for bidding. Bidding closes at ${closeFmt} IST.`
      : `${params.marketName} is now open for bidding. Open Bid: ${openFmt} IST · Close Bid: ${closeFmt} IST.`;

  const titleHi = `PRO MATKA · ${nameHi} प्रारंभ`;
  const bodyHi =
    params.isStarline || params.isGaliDisawar
      ? `${nameHi} अब बोली के लिए खुला है। बोली समाप्त होने का समय: ${closeFmt} IST।`
      : `${nameHi} अब बोली के लिए खुला है। ओपन समय: ${openFmt} IST · क्लोज़ समय: ${closeFmt} IST।`;

  const targetUrl = `/?notify=market&marketId=${params.marketId}&starline=${
    params.isStarline ? 1 : 0
  }&galidisawar=${params.isGaliDisawar ? 1 : 0}`;

  const eligibleUsers = queryEligibleUsers('MARKET_OPEN', settings.audienceGroup);
  return persistAndDispatchLifecycleEvent({
    dedupeKey,
    eventType: 'MARKET_OPEN',
    marketId: params.marketId,
    marketName: params.marketName,
    resultDate: istDate,
    versionRef: `OPEN-${params.marketId}-${istDate}`,
    titleEn,
    bodyEn,
    titleHi,
    bodyHi,
    targetUrl,
    audienceGroup: settings.audienceGroup,
    eligibleUsers,
  });
}

// 2. MARKET CLOSE LIFECYCLE EVENT
export function dispatchMarketCloseNotification(params: {
  marketId: number;
  marketName: string;
  marketNameHi?: string | null;
  isStarline: boolean;
  isGaliDisawar?: boolean;
  istDateStr?: string;
}): { dispatched: boolean; reason?: string; eventId?: number } {
  const settings = getNotificationSettings();
  if (!settings.marketCloseEnabled) {
    return { dispatched: false, reason: 'MARKET_CLOSE_DISABLED' };
  }

  const istDate = params.istDateStr || getISTNow().dateStr;
  const dedupeKey = `MARKET_CLOSE:${params.marketId}:${istDate}`;
  const nameHi = (params.marketNameHi || '').trim() || params.marketName;

  const titleEn = `PRO MATKA · ${params.marketName} Closed`;
  const bodyEn = `Bidding for ${params.marketName} has closed for ${istDate}. Official results will be published upon declaration.`;

  const titleHi = `PRO MATKA · ${nameHi} बंद`;
  const bodyHi = `${istDate} के लिए ${nameHi} की बोली बंद हो चुकी है। आधिकारिक परिणाम घोषित होने पर प्रकाशित किए जाएंगे।`;

  const targetUrl = `/?notify=market_close&marketId=${params.marketId}&starline=${
    params.isStarline ? 1 : 0
  }&galidisawar=${params.isGaliDisawar ? 1 : 0}`;

  const eligibleUsers = queryEligibleUsers('MARKET_CLOSE', settings.audienceGroup);
  return persistAndDispatchLifecycleEvent({
    dedupeKey,
    eventType: 'MARKET_CLOSE',
    marketId: params.marketId,
    marketName: params.marketName,
    resultDate: istDate,
    versionRef: `CLOSE-${params.marketId}-${istDate}`,
    titleEn,
    bodyEn,
    titleHi,
    bodyHi,
    targetUrl,
    audienceGroup: settings.audienceGroup,
    eligibleUsers,
  });
}

// 3. LIVE OFFICIAL RESULT PUBLISHED LIFECYCLE EVENT
export function dispatchResultPublishedNotification(params: {
  resultId: number;
  marketId: number;
  marketName: string;
  marketNameHi?: string | null;
  isStarline: boolean;
  isGaliDisawar?: boolean;
  resultDate: string;
  openPana: string | null;
  closePana: string | null;
  jodi?: string | null;
  resultDisplay: string;
}): { dispatched: boolean; reason?: string; eventId?: number } {
  const settings = getNotificationSettings();
  if (!settings.resultPublishedEnabled) {
    return { dispatched: false, reason: 'RESULT_PUBLISHED_DISABLED' };
  }

  const op = params.openPana || 'NONE';
  const cp = params.closePana || 'NONE';
  const jd = params.jodi || 'NONE';
  const dedupeKey = `RESULT_PUBLISHED:${params.marketId}:${params.resultDate}:${op}:${cp}:${jd}`;
  const versionRef = `RES-${params.resultId}-${op}-${cp}-${jd}`;
  const nameHi = (params.marketNameHi || '').trim() || params.marketName;

  const titleEn = `PRO MATKA · ${params.marketName} Result Published`;
  const bodyEn = `The official result for ${params.marketName} (${params.resultDate}) has been published: ${params.resultDisplay}.`;

  const titleHi = `PRO MATKA · ${nameHi} परिणाम प्रकाशित`;
  const bodyHi = `${nameHi} (${params.resultDate}) का आधिकारिक परिणाम प्रकाशित हो गया है: ${params.resultDisplay}।`;

  const targetUrl = `/?notify=result&marketId=${params.marketId}&starline=${
    params.isStarline ? 1 : 0
  }&galidisawar=${params.isGaliDisawar ? 1 : 0}&date=${encodeURIComponent(params.resultDate)}`;

  const eligibleUsers = queryEligibleUsers('RESULT_PUBLISHED', settings.audienceGroup);
  return persistAndDispatchLifecycleEvent({
    dedupeKey,
    eventType: 'RESULT_PUBLISHED',
    marketId: params.marketId,
    marketName: params.marketName,
    resultDate: params.resultDate,
    versionRef,
    titleEn,
    bodyEn,
    titleHi,
    bodyHi,
    targetUrl,
    audienceGroup: settings.audienceGroup,
    resultDisplay: params.resultDisplay,
    eligibleUsers,
  });
}

// 4. SECURITY / VERIFIED LOGIN CONFIRMATION LIFECYCLE EVENT (Single User Only)
export function dispatchSecurityLoginNotification(params: {
  userId: number;
  sessionId: number;
  userAgent?: string;
}): { dispatched: boolean; reason?: string; eventId?: number } {
  const settings = getNotificationSettings();
  if (!settings.securityLoginEnabled) {
    return { dispatched: false, reason: 'SECURITY_LOGIN_DISABLED' };
  }

  const eligibleUser = queryEligibleSingleUser(params.userId, 'SECURITY_LOGIN');
  if (!eligibleUser) {
    return { dispatched: false, reason: 'USER_OPTED_OUT' };
  }

  const now = new Date();
  const istDate = getISTNow().dateStr;
  const istTime = formatISTClockTime(now);
  const device = summarizeUserAgent(params.userAgent);
  const dedupeKey = `SECURITY_LOGIN:${params.userId}:${params.sessionId}`;

  const titleEn = 'PRO MATKA · Account Sign-In Confirmed';
  const bodyEn = `A verified sign-in to your account was recorded on ${istDate} at ${istTime} IST (${device.en}). If this was not authorized by you, please contact support.`;

  const titleHi = 'PRO MATKA · अकाउंट साइन-इन की पुष्टि';
  const bodyHi = `आपके अकाउंट में ${istDate} को ${istTime} IST पर सत्यापित साइन-इन दर्ज किया गया है (${device.hi})। यदि यह आपने नहीं किया है, तो कृपया सहायता टीम से संपर्क करें।`;

  const targetUrl = '/?notify=profile&section=security';

  return persistAndDispatchLifecycleEvent({
    dedupeKey,
    eventType: 'SECURITY_LOGIN',
    marketId: null,
    marketName: 'Account Security',
    resultDate: istDate,
    versionRef: `LOGIN-${params.sessionId}`,
    titleEn,
    bodyEn,
    titleHi,
    bodyHi,
    targetUrl,
    audienceGroup: 'INDIVIDUAL_USER',
    targetUserId: params.userId,
    eligibleUsers: [eligibleUser],
  });
}

// 5. WALLET TRANSACTION LIFECYCLE EVENT (Single User Only — Deposit / Withdrawal Decisions)
export function dispatchWalletUpdateNotification(params: {
  userId: number;
  kind: 'DEPOSIT' | 'WITHDRAWAL';
  recordId: number;
  referenceId: string;
  amountPoints: number;
  decision: 'COMPLETED' | 'APPROVED' | 'DECLINED';
}): { dispatched: boolean; reason?: string; eventId?: number } {
  const settings = getNotificationSettings();
  if (!settings.walletUpdatesEnabled) {
    return { dispatched: false, reason: 'WALLET_UPDATES_DISABLED' };
  }

  const eligibleUser = queryEligibleSingleUser(params.userId, 'WALLET_UPDATE');
  if (!eligibleUser) {
    return { dispatched: false, reason: 'USER_OPTED_OUT' };
  }

  const istDate = getISTNow().dateStr;
  const amountFormatted = Number(params.amountPoints || 0).toLocaleString('en-IN');
  const dedupeKey = `WALLET_UPDATE:${params.kind}:${params.recordId}:${params.decision}`;

  let titleEn = '';
  let bodyEn = '';
  let titleHi = '';
  let bodyHi = '';

  if (params.kind === 'DEPOSIT' && params.decision === 'COMPLETED') {
    titleEn = 'PRO MATKA · Wallet Deposit Credited';
    bodyEn = `Your deposit of ₹${amountFormatted} (Ref: ${params.referenceId}) has been verified and credited to your wallet.`;
    titleHi = 'PRO MATKA · वॉलेट जमा राशि क्रेडिट';
    bodyHi = `आपकी ₹${amountFormatted} की जमा राशि (संदर्भ: ${params.referenceId}) सत्यापित कर आपके वॉलेट में क्रेडिट कर दी गई है।`;
  } else if (params.kind === 'DEPOSIT') {
    titleEn = 'PRO MATKA · Deposit Request Update';
    bodyEn = `Your deposit request of ₹${amountFormatted} (Ref: ${params.referenceId}) could not be approved. Please view your wallet history for details.`;
    titleHi = 'PRO MATKA · जमा अनुरोध अद्यतन';
    bodyHi = `आपका ₹${amountFormatted} का जमा अनुरोध (संदर्भ: ${params.referenceId}) स्वीकृत नहीं किया जा सका। विवरण के लिए कृपया वॉलेट इतिहास देखें।`;
  } else if (params.decision === 'APPROVED') {
    titleEn = 'PRO MATKA · Withdrawal Processed';
    bodyEn = `Your withdrawal request of ₹${amountFormatted} (Ref: ${params.referenceId}) has been approved and processed.`;
    titleHi = 'PRO MATKA · निकासी अनुरोध पूर्ण';
    bodyHi = `आपका ₹${amountFormatted} का निकासी अनुरोध (संदर्भ: ${params.referenceId}) स्वीकृत कर संसाधित कर दिया गया है।`;
  } else {
    titleEn = 'PRO MATKA · Withdrawal Request Update';
    bodyEn = `Your withdrawal request of ₹${amountFormatted} (Ref: ${params.referenceId}) was declined and the held balance has been returned to your wallet.`;
    titleHi = 'PRO MATKA · निकासी अनुरोध अद्यतन';
    bodyHi = `आपका ₹${amountFormatted} का निकासी अनुरोध (संदर्भ: ${params.referenceId}) अस्वीकृत किया गया है और रोकी गई राशि आपके वॉलेट में वापस कर दी गई है।`;
  }

  const targetUrl = `/?notify=wallet&tab=HISTORY&ref=${encodeURIComponent(params.referenceId)}`;

  return persistAndDispatchLifecycleEvent({
    dedupeKey,
    eventType: 'WALLET_UPDATE',
    marketId: null,
    marketName: 'Wallet Ledger',
    resultDate: istDate,
    versionRef: params.referenceId,
    titleEn,
    bodyEn,
    titleHi,
    bodyHi,
    targetUrl,
    audienceGroup: 'INDIVIDUAL_USER',
    targetUserId: params.userId,
    eligibleUsers: [eligibleUser],
  });
}

// Track open state in memory to emit MARKET_OPEN / MARKET_CLOSE strictly on genuine state transitions
const marketOpenSnapshot = new Map<number, boolean>();

function getTodayPublishedStateForNotifier(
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
  if (!row) return { hasOpenResult: false, hasCloseResult: false, hasFinalResult: false };
  if (isGaliDisawar) {
    const hasFinal = Boolean(row.jodi && /^\d{2}$/.test(row.jodi));
    return { hasOpenResult: hasFinal, hasCloseResult: hasFinal, hasFinalResult: hasFinal };
  }
  const hasOpenResult = Boolean(
    (row.open_pana && /^\d{3}$/.test(row.open_pana)) || (row.open_digit && /^\d$/.test(row.open_digit))
  );
  const hasCloseResult = Boolean(
    (row.close_pana && /^\d{3}$/.test(row.close_pana)) ||
      (row.close_digit && /^\d$/.test(row.close_digit)) ||
      (row.jodi && /^\d{2}$/.test(row.jodi))
  );
  return { hasOpenResult, hasCloseResult, hasFinalResult: hasCloseResult };
}

interface MarketMonitorRow {
  id: number;
  name: string;
  name_hi?: string | null;
  is_starline: number;
  is_gali_disawar?: number;
  open_time: string;
  close_time: string;
  open_result_time?: string | null;
  result_time?: string | null;
  lock_minutes_before?: number | null;
  timing_source?: string | null;
  timing_synced_at?: string | null;
  auto_sync_enabled?: number | null;
  open_bid_enabled: number;
  close_bid_enabled: number;
  is_enabled: number;
  manual_status: string;
}

export function syncMarketOpenSnapshot() {
  const nowInfo = getISTNow();
  const defaultLockMinutesBefore = getAppSetting<number>('default_lock_minutes_before', 20);
  const dpbossSyncHealthy = isDpbossSyncHealthy();
  const rows = db
    .prepare(
      `SELECT id, name, name_hi, is_starline, is_gali_disawar, open_time, close_time, open_result_time, result_time, lock_minutes_before, timing_source, timing_synced_at, auto_sync_enabled, open_bid_enabled, close_bid_enabled, is_enabled, manual_status
       FROM markets`
    )
    .all() as MarketMonitorRow[];

  for (const m of rows) {
    const todayResult = getTodayPublishedStateForNotifier(m.id, nowInfo.dateStr, Boolean(m.is_gali_disawar));
    const avail = computeMarketAvailability(m, {
      nowMinutes: nowInfo.minutesOfDay,
      defaultLockMinutesBefore,
      todayResult,
      dpbossSyncHealthy,
    });
    marketOpenSnapshot.set(m.id, avail.isOpenForBetting);
  }
}

export function checkMarketLifecycleTransitions(onlyMarketId?: number) {
  try {
    const nowInfo = getISTNow();
    const defaultLockMinutesBefore = getAppSetting<number>('default_lock_minutes_before', 20);
    const dpbossSyncHealthy = isDpbossSyncHealthy();
    const rows = (
      onlyMarketId
        ? db
            .prepare(
              `SELECT id, name, name_hi, is_starline, is_gali_disawar, open_time, close_time, open_result_time, result_time, lock_minutes_before, timing_source, timing_synced_at, auto_sync_enabled, open_bid_enabled, close_bid_enabled, is_enabled, manual_status
               FROM markets WHERE id = ?`
            )
            .all(onlyMarketId)
        : db
            .prepare(
              `SELECT id, name, name_hi, is_starline, is_gali_disawar, open_time, close_time, open_result_time, result_time, lock_minutes_before, timing_source, timing_synced_at, auto_sync_enabled, open_bid_enabled, close_bid_enabled, is_enabled, manual_status
               FROM markets`
            )
            .all()
    ) as MarketMonitorRow[];

    for (const m of rows) {
      const todayResult = getTodayPublishedStateForNotifier(m.id, nowInfo.dateStr, Boolean(m.is_gali_disawar));
      const avail = computeMarketAvailability(m, {
        nowMinutes: nowInfo.minutesOfDay,
        defaultLockMinutesBefore,
        todayResult,
        dpbossSyncHealthy,
      });
      const wasOpen = marketOpenSnapshot.get(m.id);
      marketOpenSnapshot.set(m.id, avail.isOpenForBetting);

      if (wasOpen === false && avail.isOpenForBetting) {
        const res = dispatchMarketOpenNotification({
          marketId: m.id,
          marketName: m.name,
          marketNameHi: m.name_hi,
          isStarline: Boolean(m.is_starline),
          isGaliDisawar: Boolean(m.is_gali_disawar),
          openTime: m.open_time,
          closeTime: m.close_time,
          istDateStr: nowInfo.dateStr,
        });
        if (res.dispatched) {
          recordAuditLog({
            actorType: 'SYSTEM',
            actorId: 'MARKET_MONITOR',
            actorName: 'Market Lifecycle Notifier',
            actorRole: 'SYSTEM',
            action: 'MARKET_OPEN_NOTIFICATION_SENT',
            targetType: 'MARKET',
            targetId: m.id,
            details: { marketName: m.name, istDate: nowInfo.dateStr, eventId: res.eventId },
          });
        }
      } else if (wasOpen === true && !avail.isOpenForBetting && m.is_enabled === 1) {
        const res = dispatchMarketCloseNotification({
          marketId: m.id,
          marketName: m.name,
          marketNameHi: m.name_hi,
          isStarline: Boolean(m.is_starline),
          isGaliDisawar: Boolean(m.is_gali_disawar),
          istDateStr: nowInfo.dateStr,
        });
        if (res.dispatched) {
          recordAuditLog({
            actorType: 'SYSTEM',
            actorId: 'MARKET_MONITOR',
            actorName: 'Market Lifecycle Notifier',
            actorRole: 'SYSTEM',
            action: 'MARKET_CLOSE_NOTIFICATION_SENT',
            targetType: 'MARKET',
            targetId: m.id,
            details: { marketName: m.name, istDate: nowInfo.dateStr, eventId: res.eventId },
          });
        }
      }
    }
  } catch (err) {
    console.error('[PRO MATKA] Market lifecycle transition check error:', err);
  }
}

// Backwards-compatible export alias for existing callers
export const checkMarketOpenTransitions = checkMarketLifecycleTransitions;

export function startMarketOpenMonitor() {
  initOptionalWebPush();
  syncMarketOpenSnapshot();
  setInterval(() => checkMarketLifecycleTransitions(), 30_000).unref();
}
