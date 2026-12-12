import {
  pgTable,
  serial,
  text,
  integer,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const adminUsers = pgTable(
  'admin_users',
  {
    id: serial('id').primaryKey(),
    publicId: text('public_id').notNull().unique(),
    name: text('name').notNull(),
    mobile: text('mobile').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull(),
    permissionsJson: text('permissions_json').notNull(),
    isActive: integer('is_active').notNull().default(1),
    referralCode: text('referral_code'),
    allocatedPoints: integer('allocated_points').notNull().default(0),
    usedPoints: integer('used_points').notNull().default(0),
    minBetPoints: integer('min_bet_points').notNull().default(10),
    maxBetPoints: integer('max_bet_points').notNull().default(50000),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('pg_idx_admin_users_referral_code')
      .on(table.referralCode)
      .where(sql`${table.referralCode} IS NOT NULL`),
  ]
);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(),
    publicId: text('public_id').notNull().unique(),
    name: text('name').notNull(),
    mobile: text('mobile').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    mobileVerified: integer('mobile_verified').notNull().default(1),
    balancePoints: integer('balance_points').notNull().default(0),
    heldPoints: integer('held_points').notNull().default(0),
    status: text('status').notNull().default('ACTIVE'),
    blockedReason: text('blocked_reason'),
    preferredLanguage: text('preferred_language').notNull().default('en'),
    preferredTheme: text('preferred_theme'),
    adminId: integer('admin_id').references(() => adminUsers.id, { onDelete: 'set null' }),
    referralCodeUsed: text('referral_code_used'),
    bankHolderName: text('bank_holder_name'),
    bankName: text('bank_name'),
    bankAccountNumber: text('bank_account_number'),
    bankIfsc: text('bank_ifsc'),
    upiId: text('upi_id'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('pg_idx_users_admin_id').on(table.adminId)]
);

export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    subjectType: text('subject_type').notNull(),
    subjectId: integer('subject_id').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('pg_idx_sessions_hash').on(table.tokenHash)]
);

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedBy: text('updated_by'),
  updatedAt: text('updated_at').notNull(),
});

export const gameRates = pgTable('game_rates', {
  rateKey: text('rate_key').primaryKey(),
  label: text('label').notNull(),
  labelHi: text('label_hi').notNull(),
  basePoints: integer('base_points').notNull().default(10),
  payoutPoints: integer('payout_points').notNull(),
  isEnabled: integer('is_enabled').notNull().default(1),
  updatedBy: text('updated_by'),
  updatedAt: text('updated_at').notNull(),
});

export const markets = pgTable('markets', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  nameHi: text('name_hi').notNull(),
  isStarline: integer('is_starline').notNull().default(0),
  isGaliDisawar: integer('is_gali_disawar').notNull().default(0),
  openTime: text('open_time').notNull(),
  closeTime: text('close_time').notNull(),
  openResultTime: text('open_result_time'),
  resultTime: text('result_time'),
  lockMinutesBefore: integer('lock_minutes_before'),
  openBidEnabled: integer('open_bid_enabled').notNull().default(1),
  closeBidEnabled: integer('close_bid_enabled').notNull().default(1),
  isEnabled: integer('is_enabled').notNull().default(1),
  manualStatus: text('manual_status').notNull().default('AUTO'),
  minBetPoints: integer('min_bet_points').notNull().default(10),
  maxBetPoints: integer('max_bet_points').notNull().default(50000),
  displayOrder: integer('display_order').notNull().default(100),
  allowedGamesJson: text('allowed_games_json').notNull(),
  dpbossSourceName: text('dpboss_source_name'),
  externalSourceKey: text('external_source_key'),
  autoSyncEnabled: integer('auto_sync_enabled').notNull().default(0),
  timingSource: text('timing_source'),
  timingSyncedAt: text('timing_synced_at'),
  creationSource: text('creation_source').notNull().default('ADMIN'),
  isArchived: integer('is_archived').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const marketResults = pgTable(
  'market_results',
  {
    id: serial('id').primaryKey(),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'cascade' }),
    resultDate: text('result_date').notNull(),
    openPana: text('open_pana'),
    openDigit: text('open_digit'),
    closePana: text('close_pana'),
    closeDigit: text('close_digit'),
    jodi: text('jodi'),
    status: text('status').notNull().default('DRAFT'),
    scheduledPublishAt: text('scheduled_publish_at'),
    createdBy: text('created_by').notNull(),
    updatedBy: text('updated_by'),
    approvedBy: text('approved_by'),
    publishedBy: text('published_by'),
    publishedAt: text('published_at'),
    settlementSummaryJson: text('settlement_summary_json'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [uniqueIndex('pg_idx_market_results_unique_day').on(table.marketId, table.resultDate)]
);

export const resultHistory = pgTable(
  'result_history',
  {
    id: serial('id').primaryKey(),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'restrict' }),
    marketName: text('market_name').notNull(),
    marketCategory: text('market_category').notNull().default('MAIN'),
    marketDate: text('market_date').notNull(),
    openPana: text('open_pana'),
    openDigit: text('open_digit'),
    jodi: text('jodi'),
    closePana: text('close_pana'),
    closeDigit: text('close_digit'),
    fullResult: text('full_result').notNull(),
    sourceActor: text('source_actor').notNull(),
    publishedAt: text('published_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('pg_idx_result_history_market_date').on(table.marketId, table.marketDate),
    index('pg_idx_result_history_date').on(table.marketDate, table.marketId),
  ]
);

export const resultSettlementRuns = pgTable(
  'result_settlement_runs',
  {
    id: serial('id').primaryKey(),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'cascade' }),
    resultDate: text('result_date').notNull(),
    settlementPhase: text('settlement_phase').notNull(), // OPEN | CLOSE | GALI_FULL
    resultSignature: text('result_signature').notNull(),
    settledBetsCount: integer('settled_bets_count').notNull().default(0),
    wonBetsCount: integer('won_bets_count').notNull().default(0),
    totalPayoutPoints: integer('total_payout_points').notNull().default(0),
    actorName: text('actor_name').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('pg_idx_settlement_runs_idempotent').on(
      table.marketId,
      table.resultDate,
      table.settlementPhase
    ),
  ]
);

export const betSubmissions = pgTable('bet_submissions', {
  id: serial('id').primaryKey(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  referenceId: text('reference_id').notNull().unique(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  marketId: integer('market_id')
    .notNull()
    .references(() => markets.id, { onDelete: 'restrict' }),
  gameType: text('game_type').notNull(),
  totalPoints: integer('total_points').notNull(),
  itemCount: integer('item_count').notNull(),
  createdAt: text('created_at').notNull(),
});

export const bets = pgTable(
  'bets',
  {
    id: serial('id').primaryKey(),
    referenceId: text('reference_id').notNull().unique(),
    submissionId: integer('submission_id')
      .notNull()
      .references(() => betSubmissions.id, { onDelete: 'restrict' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'restrict' }),
    betDate: text('bet_date').notNull(),
    gameType: text('game_type').notNull(),
    rateKey: text('rate_key').notNull(),
    session: text('session').notNull(),
    selection: text('selection').notNull(),
    stakePoints: integer('stake_points').notNull(),
    rateBaseSnapshot: integer('rate_base_snapshot').notNull(),
    ratePayoutSnapshot: integer('rate_payout_snapshot').notNull(),
    potentialWinPoints: integer('potential_win_points').notNull(),
    status: text('status').notNull().default('PENDING'),
    winPoints: integer('win_points').notNull().default(0),
    resultDisplay: text('result_display'),
    calculationDetails: text('calculation_details'),
    settledAt: text('settled_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('pg_idx_bets_user').on(table.userId, table.createdAt),
    index('pg_idx_bets_market_date').on(table.marketId, table.betDate, table.status),
  ]
);

export const betCorrections = pgTable('bet_corrections', {
  id: serial('id').primaryKey(),
  betId: integer('bet_id')
    .notNull()
    .references(() => bets.id, { onDelete: 'restrict' }),
  adminId: integer('admin_id')
    .notNull()
    .references(() => adminUsers.id, { onDelete: 'restrict' }),
  adminName: text('admin_name').notNull(),
  originalSelection: text('original_selection').notNull(),
  correctedSelection: text('corrected_selection').notNull(),
  originalStatus: text('original_status').notNull(),
  correctedStatus: text('corrected_status').notNull(),
  reason: text('reason').notNull(),
  createdAt: text('created_at').notNull(),
});

export const deposits = pgTable(
  'deposits',
  {
    id: serial('id').primaryKey(),
    referenceId: text('reference_id').notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    amountPoints: integer('amount_points').notNull(),
    provider: text('provider').notNull().default('MANUAL_UPI'),
    paymentChannel: text('payment_channel').notNull().default('MANUAL_UPI'),
    providerOrderId: text('provider_order_id'),
    providerPaymentId: text('provider_payment_id'),
    utrNumber: text('utr_number'),
    utrOrNote: text('utr_or_note'),
    screenshotFilename: text('screenshot_filename'),
    status: text('status').notNull().default('PENDING_REVIEW'),
    adminReason: text('admin_reason'),
    reviewedBy: text('reviewed_by'),
    reviewedByAdminId: integer('reviewed_by_admin_id'),
    ledgerReferenceId: text('ledger_reference_id'),
    reviewedAt: text('reviewed_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('pg_idx_deposits_unique_active_utr')
      .on(table.utrNumber)
      .where(sql`${table.utrNumber} IS NOT NULL AND ${table.status} != 'DECLINED'`),
  ]
);

export const withdrawals = pgTable('withdrawals', {
  id: serial('id').primaryKey(),
  referenceId: text('reference_id').notNull().unique(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  amountPoints: integer('amount_points').notNull(),
  bankHolderName: text('bank_holder_name').notNull(),
  bankName: text('bank_name').notNull(),
  bankAccountNumber: text('bank_account_number').notNull(),
  bankIfsc: text('bank_ifsc').notNull(),
  upiId: text('upi_id'),
  status: text('status').notNull().default('PENDING'),
  adminReason: text('admin_reason'),
  payoutReference: text('payout_reference'),
  reviewedBy: text('reviewed_by'),
  reviewedAt: text('reviewed_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: serial('id').primaryKey(),
    referenceId: text('reference_id').notNull(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    entryType: text('entry_type').notNull(),
    amountPoints: integer('amount_points').notNull(),
    balanceBefore: integer('balance_before').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    description: text('description').notNull(),
    actor: text('actor').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('pg_idx_ledger_user').on(table.userId, table.createdAt),
    uniqueIndex('pg_idx_ledger_unique_win_credit')
      .on(table.referenceId, table.entryType)
      .where(sql`${table.entryType} = 'BET_WIN_CREDIT'`),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorType: text('actor_type').notNull(),
    actorId: text('actor_id').notNull(),
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    detailsJson: text('details_json').notNull(),
    ipAddress: text('ip_address'),
    prevHash: text('prev_hash'),
    entryHash: text('entry_hash'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('pg_idx_audit_created').on(table.createdAt)]
);

export const externalSyncLogs = pgTable(
  'external_sync_logs',
  {
    id: serial('id').primaryKey(),
    sourceUrl: text('source_url').notNull(),
    triggeredBy: text('triggered_by').notNull().default('SCHEDULER'),
    httpStatus: integer('http_status'),
    status: text('status').notNull(),
    settlementMode: text('settlement_mode').notNull().default('DRAFT'),
    fetchedCount: integer('fetched_count').notNull().default(0),
    matchedMarketsCount: integer('matched_markets_count').notNull().default(0),
    updatedTimingsCount: integer('updated_timings_count').notNull().default(0),
    draftedResultsCount: integer('drafted_results_count').notNull().default(0),
    publishedResultsCount: integer('published_results_count').notNull().default(0),
    settledBetsCount: integer('settled_bets_count').notNull().default(0),
    errorMessage: text('error_message'),
    detailsJson: text('details_json'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('pg_idx_external_sync_logs_created').on(table.createdAt)]
);

export const galiResultHistory = pgTable(
  'gali_result_history',
  {
    id: serial('id').primaryKey(),
    marketId: integer('market_id')
      .notNull()
      .references(() => markets.id, { onDelete: 'restrict' }),
    marketName: text('market_name').notNull(),
    resultDate: text('result_date').notNull(),
    action: text('action').notNull(),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    previousResult: text('previous_result'),
    newResult: text('new_result'),
    note: text('note'),
    adminId: integer('admin_id').notNull(),
    adminName: text('admin_name').notNull(),
    adminRole: text('admin_role').notNull(),
    ipAddress: text('ip_address'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('pg_idx_gali_result_history_market_date').on(table.marketId, table.resultDate)]
);

export const adminPointAllocations = pgTable(
  'admin_point_allocations',
  {
    id: serial('id').primaryKey(),
    referenceId: text('reference_id').notNull().unique(),
    adminId: integer('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'restrict' }),
    superadminId: integer('superadmin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'restrict' }),
    superadminName: text('superadmin_name').notNull(),
    amountPoints: integer('amount_points').notNull(),
    allocatedBefore: integer('allocated_before').notNull(),
    allocatedAfter: integer('allocated_after').notNull(),
    note: text('note').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('pg_idx_admin_allocations_admin').on(table.adminId, table.createdAt)]
);

export const adminUserPointCredits = pgTable(
  'admin_user_point_credits',
  {
    id: serial('id').primaryKey(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    referenceId: text('reference_id').notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    userPublicId: text('user_public_id').notNull(),
    userName: text('user_name').notNull(),
    userMobile: text('user_mobile').notNull(),
    adminId: integer('admin_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'restrict' }),
    adminName: text('admin_name').notNull(),
    adminRole: text('admin_role').notNull(),
    amountPoints: integer('amount_points').notNull(),
    balanceBefore: integer('balance_before').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('pg_idx_admin_user_point_credits_user').on(table.userId),
    index('pg_idx_admin_user_point_credits_admin').on(table.adminId),
  ]
);

export const userNotificationPreferences = pgTable('user_notification_preferences', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  notificationsEnabled: integer('notifications_enabled').notNull().default(1),
  marketOpenEnabled: integer('market_open_enabled').notNull().default(1),
  marketCloseEnabled: integer('market_close_enabled').notNull().default(1),
  resultPublishedEnabled: integer('result_published_enabled').notNull().default(1),
  securityLoginEnabled: integer('security_login_enabled').notNull().default(1),
  walletUpdatesEnabled: integer('wallet_updates_enabled').notNull().default(1),
  permissionState: text('permission_state').notNull().default('default'),
  promptDismissedAt: text('prompt_dismissed_at'),
  updatedAt: text('updated_at').notNull(),
});

export const notificationEvents = pgTable(
  'notification_events',
  {
    id: serial('id').primaryKey(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    eventType: text('event_type').notNull(),
    marketId: integer('market_id').references(() => markets.id, { onDelete: 'set null' }),
    marketName: text('market_name').notNull(),
    resultDate: text('result_date'),
    resultVersionRef: text('result_version_ref'),
    title: text('title').notNull(),
    body: text('body').notNull(),
    titleHi: text('title_hi'),
    bodyHi: text('body_hi'),
    targetUrl: text('target_url').notNull(),
    audienceGroup: text('audience_group').notNull().default('ALL_ACTIVE'),
    targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'cascade' }),
    targetedUsersCount: integer('targeted_users_count').notNull().default(0),
    pushSentCount: integer('push_sent_count').notNull().default(0),
    pushFailedCount: integer('push_failed_count').notNull().default(0),
    deliveryStatus: text('delivery_status').notNull().default('IN_APP_ONLY'),
    errorSummary: text('error_summary'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('pg_idx_notif_events_created').on(table.createdAt)]
);

export const userNotifications = pgTable(
  'user_notifications',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id').references(() => notificationEvents.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    marketId: integer('market_id').notNull().default(0),
    marketName: text('market_name').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    titleHi: text('title_hi'),
    bodyHi: text('body_hi'),
    targetUrl: text('target_url').notNull(),
    resultDisplay: text('result_display'),
    isRead: integer('is_read').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('pg_idx_user_notifs_user').on(table.userId, table.isRead, table.createdAt),
    uniqueIndex('pg_idx_user_notifs_event_user')
      .on(table.eventId, table.userId)
      .where(sql`${table.eventId} IS NOT NULL`),
  ]
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    isActive: integer('is_active').notNull().default(1),
    lastError: text('last_error'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('pg_idx_push_subs_user').on(table.userId, table.isActive)]
);
