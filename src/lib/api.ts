// Server-backed API client — session tokens stay strictly in memory (never localStorage/sessionStorage)

let playerBearerToken: string | null = null;
let adminBearerToken: string | null = null;

export function setPlayerToken(token: string | null) {
  playerBearerToken = token;
}

export function getPlayerToken(): string | null {
  return playerBearerToken;
}

export function setAdminToken(token: string | null) {
  adminBearerToken = token;
}

export function getAdminToken(): string | null {
  return adminBearerToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  retryAfterSeconds?: number;
  constructor(message: string, status: number, code?: string, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    auth?: 'player' | 'admin' | 'none';
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };

  if (options.auth === 'player' && playerBearerToken) {
    headers.Authorization = `Bearer ${playerBearerToken}`;
  } else if (options.auth === 'admin' && adminBearerToken) {
    headers.Authorization = `Bearer ${adminBearerToken}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data?.error || 'Request failed.',
      res.status,
      data?.code,
      typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined
    );
  }
  return data as T;
}

export async function fetchAuthenticatedImageUrl(
  path: string,
  auth: 'player' | 'admin'
): Promise<string> {
  const token = auth === 'admin' ? adminBearerToken : playerBearerToken;
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, { headers, credentials: 'same-origin' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data?.error || 'Could not load payment screenshot.', res.status);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export interface PlayerUser {
  id: number;
  publicId: string;
  name: string;
  mobile: string;
  role?: 'user' | 'admin' | 'superadmin';
  mobileVerified: boolean;
  balancePoints: number;
  heldPoints?: number;
  availableBalancePoints?: number;
  adminId?: number | null;
  referralCodeUsed?: string | null;
  status: string;
  preferredLanguage: string;
  bankDetails: {
    holderName: string;
    bankName: string;
    accountNumberMasked: string;
    ifsc: string;
    upiId: string;
    hasBankDetails: boolean;
  };
  createdAt: string;
}

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  enabled: boolean;
}

export interface PublicConfig {
  appName: string;
  minBetPoints: number;
  maxBetPoints?: number;
  defaultLockMinutesBefore?: number;
  minDepositPoints: number;
  minWithdrawalPoints: number;
  featureFlags?: {
    depositsEnabled: boolean;
    withdrawalsEnabled: boolean;
  };
  suggestedDeposits: number[];
  supportUrl: string;
  supportLabel: string;
  supportHours: string;
  supportEmail?: string;
  telegramUrl: string;
  whatsappUrl: string;
  homeNotice: string;
  homeNoticeHi: string;
  announcementTicker?: string;
  announcementTickerHi?: string;
  termsContent?: string;
  privacyContent?: string;
  gameRulesContent?: string;
  visibleSections: {
    quick_actions: boolean;
    notice_banner: boolean;
    starline_banner: boolean;
    main_markets: boolean;
  };
  languages: LanguageOption[];
  manualUpi: {
    configured: boolean;
    upiId: string;
    payeeName: string;
    instructions: string;
    hasQrImage: boolean;
    qrImageUrl: string | null;
  };
  appearance?: import('../shared/appearanceCatalog').PublicAppearanceConfig;
  smsOtpEnabled?: boolean;
  dailyResetTime?: string;
  serverTime: {
    dateStr: string;
    marketDate?: string;
    isBeforeDailyReset?: boolean;
    resetTimeHHMM?: string;
    minutesOfDay: number;
    timeLabel: string;
  };
}

export interface ResultHistoryRecord {
  id: number;
  market_id: number;
  market_name: string;
  market_name_hi?: string | null;
  market_category: 'MAIN' | 'STARLINE' | 'GALI_DISAWAR';
  market_date: string;
  open_pana: string | null;
  open_digit: string | null;
  jodi: string | null;
  close_pana: string | null;
  close_digit: string | null;
  full_result: string;
  source_actor: string;
  published_at: string;
  updated_at?: string;
}

export interface DailyCycleStatus {
  timezone: 'Asia/Kolkata';
  resetTimeHHMM: string;
  activeMarketDate: string;
  calendarDate: string;
  isBeforeDailyReset: boolean;
  lastDailyResetDate: string | null;
  lastDailyResetAt: string | null;
  timeLabel: string;
}

export interface MarketItem {
  id: number;
  slug: string;
  name: string;
  nameHi: string;
  isStarline: boolean;
  isGaliDisawar?: boolean;
  openTime: string;
  closeTime: string;
  minBetPoints: number;
  maxBetPoints: number;
  displayOrder: number;
  timingSource?: string | null;
  allowedGames: string[];
  activeMarketDate?: string;
  availability: {
    isOpenForBetting: boolean;
    openSessionAvailable: boolean;
    closeSessionAvailable: boolean;
    statusLabel: import('../shared/matkaRules').MarketStatusLabel;
    blockReason?: import('../shared/matkaRules').MarketBlockReason | null;
    openBlockReason?: import('../shared/matkaRules').MarketBlockReason | null;
    closeBlockReason?: import('../shared/matkaRules').MarketBlockReason | null;
  };
  latestResult: {
    date: string;
    openPana: string | null;
    closePana: string | null;
    display: string;
    status?: 'PENDING' | 'PUBLISHED';
    publishedAt: string | null;
    updatedAt?: string | null;
  };
}

export interface GameRateRow {
  rate_key: string;
  label: string;
  label_hi: string;
  base_points: number;
  payout_points: number;
  is_enabled: number;
  updated_at: string;
}

export interface BetRecord {
  id: number;
  reference_id: string;
  market_id: number;
  market_name: string;
  market_name_hi?: string;
  is_starline?: number;
  bet_date: string;
  game_type: string;
  session: string;
  selection: string;
  stake_points: number;
  rate_base_snapshot: number;
  rate_payout_snapshot: number;
  potential_win_points: number;
  status: 'PENDING' | 'WON' | 'LOST';
  win_points: number;
  result_display: string | null;
  calculation_details: string | null;
  settled_at: string | null;
  created_at: string;
}

export interface LedgerEntry {
  id: number;
  reference_id: string;
  entry_type: string;
  amount_points: number;
  balance_before: number;
  balance_after: number;
  description: string;
  actor: string;
  created_at: string;
}

export interface DepositRecord {
  id: number;
  reference_id: string;
  amount_points: number;
  provider: string;
  payment_channel?: string | null;
  provider_order_id: string | null;
  provider_payment_id: string | null;
  utr_number: string | null;
  screenshot_filename: string | null;
  utr_or_note: string | null;
  status: string;
  admin_reason: string | null;
  reviewed_by: string | null;
  reviewed_by_admin_id?: number | null;
  reviewed_at?: string | null;
  ledger_reference_id?: string | null;
  created_at: string;
}

export interface WithdrawalRecord {
  id: number;
  reference_id: string;
  amount_points: number;
  bank_holder_name: string;
  bank_name: string;
  bank_account_number: string;
  bank_ifsc: string;
  upi_id: string | null;
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
  admin_reason: string | null;
  payout_reference: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface AdminUser {
  id: number;
  publicId: string;
  name: string;
  mobile: string;
  role: 'SUPERADMIN' | 'OWNER' | 'ADMIN' | 'FINANCE' | 'SUPPORT';
  isSuperAdmin?: boolean;
  permissions: string[];
  referralCode?: string | null;
  allocatedPoints?: number;
  usedPoints?: number;
  availablePoints?: number;
  minBetPoints?: number;
  maxBetPoints?: number;
}

export type LifecycleNotificationEventType =
  | 'MARKET_OPEN'
  | 'MARKET_CLOSE'
  | 'RESULT_PUBLISHED'
  | 'SECURITY_LOGIN'
  | 'WALLET_UPDATE';

export interface PlayerNotificationItem {
  id: number;
  event_id: number;
  event_type: LifecycleNotificationEventType;
  market_id: number;
  market_name: string;
  title: string;
  body: string;
  title_hi?: string | null;
  body_hi?: string | null;
  target_url: string;
  result_display: string | null;
  is_read: number;
  created_at: string;
}

export interface PlayerNotificationPreferences {
  notificationsEnabled: boolean;
  marketOpenEnabled: boolean;
  marketCloseEnabled: boolean;
  resultPublishedEnabled: boolean;
  securityLoginEnabled: boolean;
  walletUpdatesEnabled: boolean;
  permissionState: 'default' | 'granted' | 'denied';
  promptDismissedAt: string | null;
}

export interface AdminNotificationSettings {
  marketOpenEnabled: boolean;
  marketCloseEnabled: boolean;
  resultPublishedEnabled: boolean;
  securityLoginEnabled: boolean;
  walletUpdatesEnabled: boolean;
  audienceGroup: 'ALL_ACTIVE' | 'VERIFIED_OR_DEPOSITED' | 'ACTIVE_PLAYERS_30D';
  updatedAt?: string;
}

export interface AdminNotificationLog {
  id: number;
  dedupe_key: string;
  event_type: LifecycleNotificationEventType;
  market_id: number | null;
  market_name: string;
  result_date: string;
  result_version_ref: string;
  title: string;
  body: string;
  title_hi?: string | null;
  body_hi?: string | null;
  target_url: string;
  audience_group: string;
  target_user_id?: number | null;
  targeted_users_count: number;
  push_sent_count: number;
  push_failed_count: number;
  delivery_status: string;
  error_summary: string | null;
  created_at: string;
}

