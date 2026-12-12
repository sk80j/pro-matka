import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  GALI_DISAWAR_ALLOWED_GAMES,
  getISTNow,
  isGaliDisawarMarketIdentity,
} from '../src/shared/matkaRules.ts';
import { generateReferralCode } from './security.ts';

export const DB_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
  : path.resolve(process.cwd(), 'data', 'app.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

function openLocalCacheDb(): Database.Database {
  try {
    const instance = new Database(DB_PATH);
    instance.pragma('journal_mode = WAL');
    instance.pragma('synchronous = FULL');
    instance.pragma('foreign_keys = ON');
    instance.pragma('busy_timeout = 5000');
    return instance;
  } catch (err) {
    console.warn('[PRO MATKA] Local cache WAL recovery triggered — re-opening cleanly for Cloud SQL hydration:', err);
    try { fs.rmSync(`${DB_PATH}-wal`, { force: true }); } catch {}
    try { fs.rmSync(`${DB_PATH}-shm`, { force: true }); } catch {}
    const recovered = new Database(DB_PATH);
    recovered.pragma('journal_mode = WAL');
    recovered.pragma('synchronous = FULL');
    recovered.pragma('foreign_keys = ON');
    recovered.pragma('busy_timeout = 5000');
    return recovered;
  }
}

export const db = openLocalCacheDb();

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      mobile TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      mobile_verified INTEGER NOT NULL DEFAULT 1,
      balance_points INTEGER NOT NULL DEFAULT 0 CHECK (balance_points >= 0),
      status TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | BLOCKED
      blocked_reason TEXT,
      preferred_language TEXT NOT NULL DEFAULT 'en',
      bank_holder_name TEXT,
      bank_name TEXT,
      bank_account_number TEXT,
      bank_ifsc TEXT,
      upi_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      mobile TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL, -- OWNER | ADMIN | FINANCE | SUPPORT
      permissions_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT UNIQUE NOT NULL,
      subject_type TEXT NOT NULL, -- USER | ADMIN
      subject_id INTEGER NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile TEXT NOT NULL,
      purpose TEXT NOT NULL, -- REGISTER | LOGIN | RESET
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      consumed INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS branding_assets (
      slot TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      data BLOB NOT NULL,
      updated_by_admin_id INTEGER,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS game_rates (
      rate_key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      label_hi TEXT NOT NULL,
      base_points INTEGER NOT NULL DEFAULT 10,
      payout_points INTEGER NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS markets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      name_hi TEXT NOT NULL,
      is_starline INTEGER NOT NULL DEFAULT 0,
      open_time TEXT NOT NULL, -- HH:MM IST
      close_time TEXT NOT NULL, -- HH:MM IST
      open_bid_enabled INTEGER NOT NULL DEFAULT 1,
      close_bid_enabled INTEGER NOT NULL DEFAULT 1,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      manual_status TEXT NOT NULL DEFAULT 'AUTO', -- AUTO | OPEN | CLOSED
      min_bet_points INTEGER NOT NULL DEFAULT 10,
      max_bet_points INTEGER NOT NULL DEFAULT 50000,
      display_order INTEGER NOT NULL DEFAULT 100,
      allowed_games_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS market_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      market_id INTEGER NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
      result_date TEXT NOT NULL, -- YYYY-MM-DD (IST)
      open_pana TEXT,
      open_digit TEXT,
      close_pana TEXT,
      close_digit TEXT,
      jodi TEXT,
      status TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT | SCHEDULED | PUBLISHED
      scheduled_publish_at TEXT, -- ISO timestamp
      created_by TEXT NOT NULL,
      updated_by TEXT,
      approved_by TEXT,
      published_by TEXT,
      published_at TEXT,
      settlement_summary_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(market_id, result_date)
    );

    CREATE TABLE IF NOT EXISTS bet_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT UNIQUE NOT NULL,
      reference_id TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      market_id INTEGER NOT NULL REFERENCES markets(id),
      game_type TEXT NOT NULL,
      total_points INTEGER NOT NULL,
      item_count INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_id TEXT UNIQUE NOT NULL,
      submission_id INTEGER NOT NULL REFERENCES bet_submissions(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      market_id INTEGER NOT NULL REFERENCES markets(id),
      bet_date TEXT NOT NULL, -- YYYY-MM-DD IST
      game_type TEXT NOT NULL,
      rate_key TEXT NOT NULL,
      session TEXT NOT NULL, -- OPEN | CLOSE | FULL
      selection TEXT NOT NULL,
      stake_points INTEGER NOT NULL,
      rate_base_snapshot INTEGER NOT NULL,
      rate_payout_snapshot INTEGER NOT NULL,
      potential_win_points INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | WON | LOST | CORRECTED
      win_points INTEGER NOT NULL DEFAULT 0,
      result_display TEXT,
      calculation_details TEXT,
      settled_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bet_corrections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bet_id INTEGER NOT NULL REFERENCES bets(id),
      admin_id INTEGER NOT NULL REFERENCES admin_users(id),
      admin_name TEXT NOT NULL,
      original_selection TEXT NOT NULL,
      corrected_selection TEXT NOT NULL,
      original_status TEXT NOT NULL,
      corrected_status TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS deposits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_id TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      amount_points INTEGER NOT NULL,
      provider TEXT NOT NULL DEFAULT 'MANUAL_UPI', -- MANUAL_UPI
      provider_order_id TEXT,
      provider_payment_id TEXT,
      utr_number TEXT,
      utr_or_note TEXT,
      screenshot_filename TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING_REVIEW', -- PENDING_REVIEW | COMPLETED | DECLINED
      admin_reason TEXT,
      reviewed_by TEXT,
      reviewed_by_admin_id INTEGER,
      ledger_reference_id TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS withdrawals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_id TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      amount_points INTEGER NOT NULL,
      bank_holder_name TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      bank_account_number TEXT NOT NULL,
      bank_ifsc TEXT NOT NULL,
      upi_id TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | DECLINED
      admin_reason TEXT,
      payout_reference TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      entry_type TEXT NOT NULL, -- DEPOSIT | WITHDRAWAL_HOLD | WITHDRAWAL_REFUND | BET_DEBIT | BET_WIN_CREDIT | ADMIN_CREDIT | ADMIN_DEBIT
      amount_points INTEGER NOT NULL, -- positive for credit, negative for debit
      balance_before INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      description TEXT NOT NULL,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_type TEXT NOT NULL, -- ADMIN | SYSTEM | USER
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_notification_preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      notifications_enabled INTEGER NOT NULL DEFAULT 1,
      market_open_enabled INTEGER NOT NULL DEFAULT 1,
      market_close_enabled INTEGER NOT NULL DEFAULT 1,
      result_published_enabled INTEGER NOT NULL DEFAULT 1,
      security_login_enabled INTEGER NOT NULL DEFAULT 1,
      wallet_updates_enabled INTEGER NOT NULL DEFAULT 1,
      permission_state TEXT NOT NULL DEFAULT 'default', -- default | granted | denied
      prompt_dismissed_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dedupe_key TEXT UNIQUE NOT NULL,
      event_type TEXT NOT NULL, -- MARKET_OPEN | MARKET_CLOSE | RESULT_PUBLISHED | SECURITY_LOGIN | WALLET_UPDATE
      market_id INTEGER REFERENCES markets(id) ON DELETE SET NULL,
      market_name TEXT NOT NULL,
      result_date TEXT,
      result_version_ref TEXT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      title_hi TEXT,
      body_hi TEXT,
      target_url TEXT NOT NULL,
      audience_group TEXT NOT NULL DEFAULT 'ALL_ACTIVE',
      target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      targeted_users_count INTEGER NOT NULL DEFAULT 0,
      push_sent_count INTEGER NOT NULL DEFAULT 0,
      push_failed_count INTEGER NOT NULL DEFAULT 0,
      delivery_status TEXT NOT NULL DEFAULT 'IN_APP_ONLY', -- DELIVERED | PARTIAL | IN_APP_ONLY | FAILED | DISABLED
      error_summary TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER REFERENCES notification_events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL, -- MARKET_OPEN | MARKET_CLOSE | RESULT_PUBLISHED | SECURITY_LOGIN | WALLET_UPDATE
      market_id INTEGER NOT NULL DEFAULT 0,
      market_name TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      title_hi TEXT,
      body_hi TEXT,
      target_url TEXT NOT NULL,
      result_display TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_hash ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_bets_user ON bets(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bets_market_date ON bets(market_id, bet_date, status);
    CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger_entries(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_results_market_date ON market_results(market_id, result_date);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id, is_active);
    CREATE INDEX IF NOT EXISTS idx_notif_events_created ON notification_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_user_notifs_user ON user_notifications(user_id, is_read, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_user_notifs_event_user
      ON user_notifications(event_id, user_id)
      WHERE event_id IS NOT NULL;
  `);

  // Safe idempotent column migrations for existing SQLite files
  const userCols = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
  const userColNames = new Set(userCols.map((c) => c.name));
  if (!userColNames.has('preferred_theme')) {
    db.exec(`ALTER TABLE users ADD COLUMN preferred_theme TEXT`);
  }
  if (!userColNames.has('admin_id')) {
    db.exec(`ALTER TABLE users ADD COLUMN admin_id INTEGER REFERENCES admin_users(id)`);
  }
  if (!userColNames.has('referral_code_used')) {
    db.exec(`ALTER TABLE users ADD COLUMN referral_code_used TEXT`);
  }
  if (!userColNames.has('held_points')) {
    db.exec(`ALTER TABLE users ADD COLUMN held_points INTEGER NOT NULL DEFAULT 0`);
  }
  if (!userColNames.has('uid')) {
    db.exec(`ALTER TABLE users ADD COLUMN uid TEXT`);
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_uid
    ON users(uid)
    WHERE uid IS NOT NULL;

    CREATE TABLE IF NOT EXISTS result_settlement_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      market_id INTEGER NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
      result_date TEXT NOT NULL,
      settlement_phase TEXT NOT NULL,
      result_signature TEXT NOT NULL,
      settled_bets_count INTEGER NOT NULL DEFAULT 0,
      won_bets_count INTEGER NOT NULL DEFAULT 0,
      total_payout_points INTEGER NOT NULL DEFAULT 0,
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(market_id, result_date, settlement_phase)
    );
  `);

  // Safe idempotent column migrations for admin_users (referral codes, point allocations, bet limits)
  const adminCols = db.prepare(`PRAGMA table_info(admin_users)`).all() as Array<{ name: string }>;
  const adminColNames = new Set(adminCols.map((c) => c.name));
  if (!adminColNames.has('referral_code')) {
    db.exec(`ALTER TABLE admin_users ADD COLUMN referral_code TEXT`);
  }
  if (!adminColNames.has('allocated_points')) {
    db.exec(`ALTER TABLE admin_users ADD COLUMN allocated_points INTEGER NOT NULL DEFAULT 0`);
  }
  if (!adminColNames.has('used_points')) {
    db.exec(`ALTER TABLE admin_users ADD COLUMN used_points INTEGER NOT NULL DEFAULT 0`);
  }
  if (!adminColNames.has('min_bet_points')) {
    db.exec(`ALTER TABLE admin_users ADD COLUMN min_bet_points INTEGER NOT NULL DEFAULT 10`);
  }
  if (!adminColNames.has('max_bet_points')) {
    db.exec(`ALTER TABLE admin_users ADD COLUMN max_bet_points INTEGER NOT NULL DEFAULT 50000`);
  }

  // Safe idempotent column migrations for markets (result times & configurable lockout minutes)
  const marketCols = db.prepare(`PRAGMA table_info(markets)`).all() as Array<{ name: string }>;
  const marketColNames = new Set(marketCols.map((c) => c.name));
  if (!marketColNames.has('open_result_time')) {
    db.exec(`ALTER TABLE markets ADD COLUMN open_result_time TEXT`);
  }
  if (!marketColNames.has('result_time')) {
    db.exec(`ALTER TABLE markets ADD COLUMN result_time TEXT`);
  }
  if (!marketColNames.has('lock_minutes_before')) {
    db.exec(`ALTER TABLE markets ADD COLUMN lock_minutes_before INTEGER`);
  }
  if (!marketColNames.has('dpboss_source_name')) {
    db.exec(`ALTER TABLE markets ADD COLUMN dpboss_source_name TEXT`);
  }
  if (!marketColNames.has('is_gali_disawar')) {
    db.exec(`ALTER TABLE markets ADD COLUMN is_gali_disawar INTEGER NOT NULL DEFAULT 0`);
  }
  if (!marketColNames.has('timing_synced_at')) {
    db.exec(`ALTER TABLE markets ADD COLUMN timing_synced_at TEXT`);
  }
  if (!marketColNames.has('timing_source')) {
    db.exec(`ALTER TABLE markets ADD COLUMN timing_source TEXT`);
    // Backfill previously DPBOSS-imported main markets that already have mapped dpboss_source_name + valid times
    db.exec(`
      UPDATE markets
      SET timing_source = 'DPBOSS', timing_synced_at = COALESCE(updated_at, datetime('now'))
      WHERE is_starline = 0
        AND COALESCE(is_gali_disawar, 0) = 0
        AND dpboss_source_name IS NOT NULL
        AND TRIM(dpboss_source_name) != ''
        AND LENGTH(TRIM(open_time)) = 5
        AND LENGTH(TRIM(close_time)) = 5
    `);
  }
  if (!marketColNames.has('external_source_key')) {
    db.exec(`ALTER TABLE markets ADD COLUMN external_source_key TEXT`);
    // Backfill external_source_key ONLY for existing Main Markets (never Starline or Gali Disawar)
    db.exec(`
      UPDATE markets
      SET external_source_key = UPPER(TRIM(dpboss_source_name))
      WHERE is_starline = 0
        AND COALESCE(is_gali_disawar, 0) = 0
        AND dpboss_source_name IS NOT NULL
        AND TRIM(dpboss_source_name) != ''
    `);
  }
  if (!marketColNames.has('auto_sync_enabled')) {
    db.exec(`ALTER TABLE markets ADD COLUMN auto_sync_enabled INTEGER NOT NULL DEFAULT 0`);
    // Enable auto_sync ONLY for existing Main Markets that already have a configured external_source_key
    db.exec(`
      UPDATE markets
      SET auto_sync_enabled = 1
      WHERE is_starline = 0
        AND COALESCE(is_gali_disawar, 0) = 0
        AND external_source_key IS NOT NULL
        AND TRIM(external_source_key) != ''
    `);
  }

  // Enforce strict policy: Starline and Gali Disawar markets are NEVER externally synced (always admin-managed)
  db.exec(`
    UPDATE markets
    SET auto_sync_enabled = 0,
        external_source_key = NULL,
        dpboss_source_name = NULL,
        timing_source = CASE
          WHEN COALESCE(is_gali_disawar, 0) = 1 THEN 'ADMIN_GLDS'
          WHEN is_starline = 1 THEN 'ADMIN_STARLINE'
          ELSE timing_source
        END
    WHERE is_starline = 1 OR COALESCE(is_gali_disawar, 0) = 1;

    CREATE TABLE IF NOT EXISTS result_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      market_id INTEGER NOT NULL REFERENCES markets(id) ON DELETE RESTRICT,
      market_name TEXT NOT NULL,
      market_category TEXT NOT NULL DEFAULT 'MAIN',
      market_date TEXT NOT NULL,
      open_pana TEXT,
      open_digit TEXT,
      jodi TEXT,
      close_pana TEXT,
      close_digit TEXT,
      full_result TEXT NOT NULL,
      source_actor TEXT NOT NULL,
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(market_id, market_date)
    );
    CREATE INDEX IF NOT EXISTS idx_result_history_date ON result_history(market_date DESC, market_id);

    CREATE TABLE IF NOT EXISTS external_sync_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_url TEXT NOT NULL,
      triggered_by TEXT NOT NULL DEFAULT 'SCHEDULER',
      http_status INTEGER,
      status TEXT NOT NULL,
      settlement_mode TEXT NOT NULL DEFAULT 'DRAFT',
      fetched_count INTEGER NOT NULL DEFAULT 0,
      matched_markets_count INTEGER NOT NULL DEFAULT 0,
      updated_timings_count INTEGER NOT NULL DEFAULT 0,
      drafted_results_count INTEGER NOT NULL DEFAULT 0,
      published_results_count INTEGER NOT NULL DEFAULT 0,
      settled_bets_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      details_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_external_sync_logs_created ON external_sync_logs(created_at DESC);
  `);

  // Safe additive columns for manual-only market creation & non-destructive archiving
  const postMarketCols = db.prepare(`PRAGMA table_info(markets)`).all() as Array<{ name: string }>;
  const postMarketColNames = new Set(postMarketCols.map((c) => c.name));
  if (!postMarketColNames.has('creation_source')) {
    db.exec(`ALTER TABLE markets ADD COLUMN creation_source TEXT NOT NULL DEFAULT 'ADMIN'`);
  }
  if (!postMarketColNames.has('is_archived')) {
    db.exec(`ALTER TABLE markets ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0`);
  }

  // Non-destructive cleanup of previously auto-imported DPBOSS markets (imported on 2026-12-08 / 2026-12-09):
  // - Archive & hide any auto-imported market that has linked bets/submissions (never break history)
  // - Hard-delete auto-imported markets with zero linked bets/submissions
  // Future Admin-created markets have creation_source = 'ADMIN' and created_at >= '2026-12-10', so they are never affected.
  db.exec(`
    UPDATE markets
    SET creation_source = 'AUTO_SYNC',
        is_archived = 1,
        is_enabled = 0,
        auto_sync_enabled = 0,
        manual_status = 'CLOSED'
    WHERE (
      creation_source = 'AUTO_SYNC'
      OR (
        created_at >= '2026-12-08'
        AND created_at < '2026-12-10'
        AND timing_source = 'DPBOSS'
        AND is_starline = 0
        AND COALESCE(is_gali_disawar, 0) = 0
      )
    )
    AND (
      EXISTS (SELECT 1 FROM bets b WHERE b.market_id = markets.id)
      OR EXISTS (SELECT 1 FROM bet_submissions bs WHERE bs.market_id = markets.id)
    );

    DELETE FROM markets
    WHERE (
      creation_source = 'AUTO_SYNC'
      OR (
        created_at >= '2026-12-08'
        AND created_at < '2026-12-10'
        AND timing_source = 'DPBOSS'
        AND is_starline = 0
        AND COALESCE(is_gali_disawar, 0) = 0
      )
    )
    AND NOT EXISTS (SELECT 1 FROM bets b WHERE b.market_id = markets.id)
    AND NOT EXISTS (SELECT 1 FROM bet_submissions bs WHERE bs.market_id = markets.id)
    AND NOT EXISTS (SELECT 1 FROM result_history rh WHERE rh.market_id = markets.id);

    -- Backfill permanent result_history non-destructively from all published market_results
    INSERT OR IGNORE INTO result_history (
      market_id, market_name, market_category, market_date,
      open_pana, open_digit, jodi, close_pana, close_digit,
      full_result, source_actor, published_at, updated_at
    )
    SELECT
      r.market_id,
      m.name,
      CASE
        WHEN COALESCE(m.is_gali_disawar, 0) = 1 THEN 'GALI_DISAWAR'
        WHEN m.is_starline = 1 THEN 'STARLINE'
        ELSE 'MAIN'
      END,
      r.result_date,
      r.open_pana,
      r.open_digit,
      r.jodi,
      r.close_pana,
      r.close_digit,
      CASE
        WHEN COALESCE(m.is_gali_disawar, 0) = 1 THEN COALESCE(r.jodi, '**')
        WHEN m.is_starline = 1 THEN COALESCE(r.open_pana, '***') || ' - ' || COALESCE(r.open_digit, '*')
        ELSE COALESCE(r.open_pana, '***') || ' - ' || COALESCE(r.jodi, COALESCE(r.open_digit, '*') || '*') || ' - ' || COALESCE(r.close_pana, '***')
      END,
      COALESCE(r.published_by, r.updated_by, r.created_by, 'ADMIN'),
      COALESCE(r.published_at, r.updated_at, r.created_at),
      COALESCE(r.updated_at, r.created_at)
    FROM market_results r
    JOIN markets m ON m.id = r.market_id
    WHERE r.status = 'PUBLISHED';
  `);

  // Safe idempotent startup cleanup: restrict ONLY Gali Disawar (GL / DS) markets to
  // ["GALI_JODI", "GALI_LEFT_DIGIT", "GALI_RIGHT_DIGIT"] without touching Main/Starline markets or historical bets/ledger.
  cleanupGaliDisawarMarketAllowedGames();

  // Safe idempotent column migrations for notification preferences & bilingual event logs
  const notifPrefCols = db
    .prepare(`PRAGMA table_info(user_notification_preferences)`)
    .all() as Array<{ name: string }>;
  const notifPrefColNames = new Set(notifPrefCols.map((c) => c.name));
  if (!notifPrefColNames.has('notifications_enabled')) {
    db.exec(`ALTER TABLE user_notification_preferences ADD COLUMN notifications_enabled INTEGER NOT NULL DEFAULT 1`);
  }
  if (!notifPrefColNames.has('market_close_enabled')) {
    db.exec(`ALTER TABLE user_notification_preferences ADD COLUMN market_close_enabled INTEGER NOT NULL DEFAULT 1`);
  }
  if (!notifPrefColNames.has('security_login_enabled')) {
    db.exec(`ALTER TABLE user_notification_preferences ADD COLUMN security_login_enabled INTEGER NOT NULL DEFAULT 1`);
  }
  if (!notifPrefColNames.has('wallet_updates_enabled')) {
    db.exec(`ALTER TABLE user_notification_preferences ADD COLUMN wallet_updates_enabled INTEGER NOT NULL DEFAULT 1`);
  }

  const notifEventCols = db
    .prepare(`PRAGMA table_info(notification_events)`)
    .all() as Array<{ name: string; notnull: number }>;
  const notifEventColNames = new Set(notifEventCols.map((c) => c.name));
  const marketIdColInfo = notifEventCols.find((c) => c.name === 'market_id');
  if (marketIdColInfo && marketIdColInfo.notnull === 1) {
    // Allow nullable market_id for account/wallet lifecycle events (SECURITY_LOGIN, WALLET_UPDATE)
    db.pragma('foreign_keys = OFF');
    try {
      const migrateEvents = db.transaction(() => {
        db.exec(`
          CREATE TABLE notification_events_v2 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            dedupe_key TEXT UNIQUE NOT NULL,
            event_type TEXT NOT NULL,
            market_id INTEGER REFERENCES markets(id) ON DELETE SET NULL,
            market_name TEXT NOT NULL,
            result_date TEXT,
            result_version_ref TEXT,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            title_hi TEXT,
            body_hi TEXT,
            target_url TEXT NOT NULL,
            audience_group TEXT NOT NULL DEFAULT 'ALL_ACTIVE',
            target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
            targeted_users_count INTEGER NOT NULL DEFAULT 0,
            push_sent_count INTEGER NOT NULL DEFAULT 0,
            push_failed_count INTEGER NOT NULL DEFAULT 0,
            delivery_status TEXT NOT NULL DEFAULT 'IN_APP_ONLY',
            error_summary TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          INSERT INTO notification_events_v2 (
            id, dedupe_key, event_type, market_id, market_name, result_date, result_version_ref,
            title, body, title_hi, body_hi, target_url, audience_group, target_user_id,
            targeted_users_count, push_sent_count, push_failed_count, delivery_status, error_summary, created_at
          )
          SELECT
            id, dedupe_key, event_type, market_id, market_name, result_date, result_version_ref,
            title, body,
            ${notifEventColNames.has('title_hi') ? 'title_hi' : 'NULL'},
            ${notifEventColNames.has('body_hi') ? 'body_hi' : 'NULL'},
            target_url, audience_group,
            ${notifEventColNames.has('target_user_id') ? 'target_user_id' : 'NULL'},
            targeted_users_count, push_sent_count, push_failed_count, delivery_status, error_summary, created_at
          FROM notification_events;
          DROP TABLE notification_events;
          ALTER TABLE notification_events_v2 RENAME TO notification_events;
          CREATE INDEX IF NOT EXISTS idx_notif_events_created ON notification_events(created_at DESC);
        `);
      });
      migrateEvents();
    } finally {
      db.pragma('foreign_keys = ON');
    }
  } else {
    if (!notifEventColNames.has('title_hi')) {
      db.exec(`ALTER TABLE notification_events ADD COLUMN title_hi TEXT`);
    }
    if (!notifEventColNames.has('body_hi')) {
      db.exec(`ALTER TABLE notification_events ADD COLUMN body_hi TEXT`);
    }
    if (!notifEventColNames.has('target_user_id')) {
      db.exec(`ALTER TABLE notification_events ADD COLUMN target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE`);
    }
  }

  const userNotifCols = db
    .prepare(`PRAGMA table_info(user_notifications)`)
    .all() as Array<{ name: string }>;
  const userNotifColNames = new Set(userNotifCols.map((c) => c.name));
  if (!userNotifColNames.has('title_hi')) {
    db.exec(`ALTER TABLE user_notifications ADD COLUMN title_hi TEXT`);
  }
  if (!userNotifColNames.has('body_hi')) {
    db.exec(`ALTER TABLE user_notifications ADD COLUMN body_hi TEXT`);
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_user_notifs_event_user
      ON user_notifications(event_id, user_id)
      WHERE event_id IS NOT NULL;
  `);

  // Safe idempotent column migrations & SQLite-enforced immutability for audit_logs
  const auditCols = db.prepare(`PRAGMA table_info(audit_logs)`).all() as Array<{ name: string }>;
  const auditColNames = new Set(auditCols.map((c) => c.name));
  if (!auditColNames.has('prev_hash')) {
    db.exec(`ALTER TABLE audit_logs ADD COLUMN prev_hash TEXT`);
  }
  if (!auditColNames.has('entry_hash')) {
    db.exec(`ALTER TABLE audit_logs ADD COLUMN entry_hash TEXT`);
  }

  db.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_audit_logs_immutable_update
    BEFORE UPDATE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Audit logs are strictly immutable and cannot be modified.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_audit_logs_immutable_delete
    BEFORE DELETE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Audit logs are strictly immutable and cannot be deleted.');
    END;
  `);

  // Immutable Gali Disawar (GL-DS) result history & correction audit trail (never deleted)
  db.exec(`
    CREATE TABLE IF NOT EXISTS gali_result_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      market_id INTEGER NOT NULL REFERENCES markets(id),
      market_name TEXT NOT NULL,
      result_date TEXT NOT NULL,
      action TEXT NOT NULL, -- SET_PENDING | PUBLISH | CORRECTION
      previous_status TEXT,
      new_status TEXT NOT NULL, -- PENDING | PUBLISHED
      previous_result TEXT,
      new_result TEXT,
      note TEXT,
      admin_id INTEGER NOT NULL,
      admin_name TEXT NOT NULL,
      admin_role TEXT NOT NULL,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_gali_result_history_market_date
    ON gali_result_history(market_id, result_date, id DESC);
  `);

  // SuperAdmin -> Admin point allocation ledger table
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_point_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_id TEXT UNIQUE NOT NULL,
      admin_id INTEGER NOT NULL REFERENCES admin_users(id),
      superadmin_id INTEGER NOT NULL REFERENCES admin_users(id),
      superadmin_name TEXT NOT NULL,
      amount_points INTEGER NOT NULL,
      allocated_before INTEGER NOT NULL,
      allocated_after INTEGER NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_referral_code
    ON admin_users(referral_code)
    WHERE referral_code IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_users_admin_id
    ON users(admin_id);

    CREATE INDEX IF NOT EXISTS idx_admin_allocations_admin
    ON admin_point_allocations(admin_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS admin_user_point_credits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT UNIQUE NOT NULL,
      reference_id TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      user_public_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_mobile TEXT NOT NULL,
      admin_id INTEGER NOT NULL REFERENCES admin_users(id),
      admin_name TEXT NOT NULL,
      admin_role TEXT NOT NULL,
      amount_points INTEGER NOT NULL,
      balance_before INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_admin_user_point_credits_user
    ON admin_user_point_credits(user_id, id DESC);

    CREATE INDEX IF NOT EXISTS idx_admin_user_point_credits_admin
    ON admin_user_point_credits(admin_id, id DESC);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_unique_win_credit
    ON ledger_entries(reference_id, entry_type)
    WHERE entry_type = 'BET_WIN_CREDIT';
  `);

  // Backfill unique referral codes for any existing admin accounts that do not have one yet
  const adminsWithoutCode = db
    .prepare(`SELECT id FROM admin_users WHERE referral_code IS NULL OR TRIM(referral_code) = ''`)
    .all() as Array<{ id: number }>;
  if (adminsWithoutCode.length > 0) {
    const updateCode = db.prepare(`UPDATE admin_users SET referral_code = ? WHERE id = ?`);
    for (const adm of adminsWithoutCode) {
      updateCode.run(ensureUniqueReferralCode(), adm.id);
    }
  }

  const depositCols = db.prepare(`PRAGMA table_info(deposits)`).all() as Array<{ name: string }>;
  const colNames = new Set(depositCols.map((c) => c.name));
  if (!colNames.has('utr_number')) {
    db.exec(`ALTER TABLE deposits ADD COLUMN utr_number TEXT`);
  }
  if (!colNames.has('screenshot_filename')) {
    db.exec(`ALTER TABLE deposits ADD COLUMN screenshot_filename TEXT`);
  }
  if (!colNames.has('reviewed_by_admin_id')) {
    db.exec(`ALTER TABLE deposits ADD COLUMN reviewed_by_admin_id INTEGER`);
  }
  if (!colNames.has('ledger_reference_id')) {
    db.exec(`ALTER TABLE deposits ADD COLUMN ledger_reference_id TEXT`);
  }
  if (!colNames.has('payment_channel')) {
    db.exec(`ALTER TABLE deposits ADD COLUMN payment_channel TEXT NOT NULL DEFAULT 'MANUAL_UPI'`);
  }
  // Safe idempotent column migrations for otp_codes (SMS OTP verification tokens & rate-limit tracking)
  const otpCols = db.prepare(`PRAGMA table_info(otp_codes)`).all() as Array<{ name: string }>;
  const otpColNames = new Set(otpCols.map((c) => c.name));
  if (!otpColNames.has('verified_at')) {
    db.exec(`ALTER TABLE otp_codes ADD COLUMN verified_at TEXT`);
  }
  if (!otpColNames.has('verified_token_hash')) {
    db.exec(`ALTER TABLE otp_codes ADD COLUMN verified_token_hash TEXT`);
  }
  if (!otpColNames.has('verified_expires_at')) {
    db.exec(`ALTER TABLE otp_codes ADD COLUMN verified_expires_at TEXT`);
  }
  if (!otpColNames.has('provider_request_id')) {
    db.exec(`ALTER TABLE otp_codes ADD COLUMN provider_request_id TEXT`);
  }
  if (!otpColNames.has('ip_address')) {
    db.exec(`ALTER TABLE otp_codes ADD COLUMN ip_address TEXT`);
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_otp_mobile_purpose_created
    ON otp_codes(mobile, purpose, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_otp_verified_token
    ON otp_codes(verified_token_hash);
  `);

  // Prevent the same UTR from being submitted/approved more than once (declined UTRs may be corrected & resubmitted)
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_unique_active_utr
    ON deposits(utr_number)
    WHERE utr_number IS NOT NULL AND status != 'DECLINED';
  `);

  // Clean up already-expired session rows without touching active player/admin sessions
  db.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`).run();

  seedInitialData();

  // Upgrade untouched SYSTEM default appearance to sunlit-gold (preserves any admin-customized theme)
  const existingAppRow = db
    .prepare(`SELECT value_json, updated_by FROM app_settings WHERE key = 'branding_appearance'`)
    .get() as { value_json: string; updated_by: string | null } | undefined;
  if (existingAppRow && existingAppRow.updated_by === 'SYSTEM') {
    try {
      const parsed = JSON.parse(existingAppRow.value_json);
      if (parsed && parsed.updatedBy === 'SYSTEM' && parsed.themeId === 'obsidian-gold') {
        parsed.themeId = 'sunlit-gold';
        parsed.headingFontId = 'plus-jakarta-sans';
        parsed.bodyFontId = 'plus-jakarta-sans';
        db.prepare(`UPDATE app_settings SET value_json = ? WHERE key = 'branding_appearance'`).run(
          JSON.stringify(parsed)
        );
      }
    } catch {
      // ignore malformed JSON
    }
  }
  // Migrate legacy default result_api_config from dpbossss.com -> https://dpbosswow.life/ and ensure IST + DRAFT defaults
  const existingSyncRow = db
    .prepare(`SELECT value_json, updated_by FROM app_settings WHERE key = 'result_api_config'`)
    .get() as { value_json: string; updated_by: string | null } | undefined;
  if (existingSyncRow) {
    try {
      const cfg = JSON.parse(existingSyncRow.value_json);
      let changed = false;
      if (
        !cfg.endpointUrl ||
        String(cfg.endpointUrl).trim().toLowerCase() === 'https://dpbossss.com/' ||
        String(cfg.endpointUrl).trim().toLowerCase() === 'https://dpbossss.com'
      ) {
        cfg.endpointUrl = (process.env.RESULT_SYNC_URL || 'https://dpbosswow.life/').trim();
        changed = true;
      }
      if (!cfg.timezone) {
        cfg.timezone = 'Asia/Kolkata';
        changed = true;
      }
      if (cfg.settlementMode !== 'DRAFT' && cfg.settlementMode !== 'AUTO_PUBLISH') {
        cfg.settlementMode = 'DRAFT';
        changed = true;
      }
      if (typeof cfg.manualRequired !== 'boolean') {
        cfg.manualRequired = cfg.lastStatus === 'UNAVAILABLE';
        changed = true;
      }
      if (cfg.lastSuccessAt === undefined) {
        cfg.lastSuccessAt = null;
        changed = true;
      }
      if (cfg.lastHttpStatus === undefined) {
        cfg.lastHttpStatus = null;
        changed = true;
      }
      if (changed) {
        db.prepare(`UPDATE app_settings SET value_json = ? WHERE key = 'result_api_config'`).run(
          JSON.stringify(cfg)
        );
      }
    } catch {
      // ignore malformed JSON
    }
  }
}

function seedInitialData() {
  // 1. Default App Settings
  const defaultSettings: Record<string, unknown> = {
    min_bet_points: 10,
    max_bet_points: 50000,
    default_min_bet_points: 10,
    default_max_bet_points: 50000,
    default_lock_minutes_before: 20,
    feature_flags: {
      depositsEnabled: true,
      withdrawalsEnabled: true,
    },
    result_api_config: {
      enabled: (process.env.RESULT_SYNC_ENABLED || 'true').trim().toLowerCase() !== 'false',
      endpointUrl: (process.env.RESULT_SYNC_URL || process.env.RESULT_API_ENDPOINT || 'https://dpbosswow.life/').trim(),
      pollIntervalSec: Math.max(
        30,
        Number(process.env.RESULT_SYNC_INTERVAL_SEC || process.env.RESULT_POLL_INTERVAL_SEC || 60) || 60
      ),
      timezone: 'Asia/Kolkata',
      settlementMode: 'DRAFT',
      lastPolledAt: null,
      lastSuccessAt: null,
      lastHttpStatus: null,
      lastStatus: 'IDLE',
      manualRequired: false,
      lastMessage: null,
    },
    min_deposit_points: 200,
    min_withdrawal_points: 500,
    suggested_deposits: [200, 500, 1000, 2000],
    support_url: 'https://wa.me/919999999999',
    support_label: 'Official PRO MATKA Concierge',
    support_hours: '9:00 AM – 11:30 PM IST',
    telegram_url: '',
    whatsapp_url: 'https://wa.me/919999999999',
    home_notice: 'Welcome to PRO MATKA. All results, rates, and settlements are verified on our central server. Play responsibly.',
    home_notice_hi: 'PRO MATKA में आपका स्वागत है। सभी परिणाम, दरें और सेटलमेंट हमारे सेंट्रल सर्वर पर सत्यापित होते हैं। जिम्मेदारी से खेलें।',
    visible_sections: {
      quick_actions: true,
      notice_banner: true,
      starline_banner: true,
      main_markets: true,
    },
    auto_result_schedule_time: '01:00', // Admin-configurable 1:00 AM IST default schedule
    manual_upi_config: {
      upiId: '',
      payeeName: 'PRO MATKA',
      instructions: 'Pay via any UPI app (GPay, PhonePe, Paytm, BHIM), then enter your 12-digit UTR / transaction ID and upload the payment screenshot for verification.',
      qrFilename: null,
      updatedAt: null,
    },
    branding_appearance: {
      themeId: 'sunlit-gold',
      headingFontId: 'plus-jakarta-sans',
      bodyFontId: 'plus-jakarta-sans',
      fontScale: 'standard',
      assets: {
        inAppLogo: null,
        externalAppIcon: null,
        splashLogo: null,
        loginBanner: null,
      },
      updatedAt: null,
      updatedBy: 'SYSTEM',
    },
    notification_settings: {
      marketOpenEnabled: true,
      resultPublishedEnabled: true,
      audienceGroup: 'ALL_ACTIVE',
      updatedAt: null,
      updatedBy: 'SYSTEM',
    },
    languages: [
      { code: 'en', name: 'English', nativeName: 'English', enabled: true },
      { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', enabled: true },
      { code: 'mr', name: 'Marathi', nativeName: 'मराठी', enabled: true },
      { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', enabled: true },
    ],
  };

  const insertSetting = db.prepare(
    `INSERT OR IGNORE INTO app_settings (key, value_json, updated_by) VALUES (?, ?, 'SYSTEM')`
  );
  for (const [key, val] of Object.entries(defaultSettings)) {
    insertSetting.run(key, JSON.stringify(val));
  }

  // 2. Default Game Rates
  const defaultRates = [
    ['SINGLE_DIGIT', 'Single Digit', 'सिंगल डिजिट', 10, 100],
    ['JODI_DIGIT', 'Jodi Digit', 'जोड़ी डिजिट', 10, 1000],
    ['SINGLE_PANA', 'Single Pana', 'सिंगल पाना', 10, 1500],
    ['DOUBLE_PANA', 'Double Pana', 'डबल पाना', 10, 3000],
    ['TRIPLE_PANA', 'Triple Pana', 'ट्रिपल पाना', 10, 9000],
    ['HALF_SANGAM', 'Half Sangam', 'हाफ संगम', 10, 10000],
    ['FULL_SANGAM', 'Full Sangam', 'फुल संगम', 10, 100000],
  ] as const;

  const insertRate = db.prepare(
    `INSERT OR IGNORE INTO game_rates (rate_key, label, label_hi, base_points, payout_points, is_enabled, updated_by)
     VALUES (?, ?, ?, ?, ?, 1, 'SYSTEM')`
  );
  for (const r of defaultRates) {
    insertRate.run(...r);
  }

  // 3. Seed realistic Main Markets + Starline Markets if none exist
  const marketCount = (db.prepare(`SELECT COUNT(*) as c FROM markets`).get() as { c: number }).c;
  if (marketCount === 0) {
    const allMainGames = JSON.stringify([
      'SINGLE_DIGIT',
      'SINGLE_DIGIT_BULK',
      'JODI_DIGIT',
      'JODI_DIGIT_BULK',
      'SINGLE_PANA',
      'DOUBLE_PANA',
      'TRIPLE_PANA',
      'HALF_SANGAM',
      'FULL_SANGAM',
    ]);
    const starlineGames = JSON.stringify([
      'SINGLE_DIGIT',
      'SINGLE_DIGIT_BULK',
      'SINGLE_PANA',
      'DOUBLE_PANA',
      'TRIPLE_PANA',
    ]);

    const insertMarket = db.prepare(`
      INSERT INTO markets (
        slug, name, name_hi, is_starline, open_time, close_time,
        open_bid_enabled, close_bid_enabled, is_enabled, manual_status,
        min_bet_points, max_bet_points, display_order, allowed_games_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 10, 50000, ?, ?)
    `);

    // Mix of OPEN and CLOSED markets so players can immediately test both active betting and disabled closed markets
    const mainMarkets = [
      ['kalyan-royal', 'KALYAN ROYAL', 'कल्याण रॉयल', '15:45', '17:45', 'OPEN', 1],
      ['milan-day', 'MILAN DAY', 'मिलन डे', '14:55', '16:55', 'OPEN', 2],
      ['rajdhani-night', 'RAJDHANI NIGHT', 'राजधानी नाइट', '21:20', '23:30', 'OPEN', 3],
      ['main-bazar', 'MAIN BAZAR', 'मेन बाज़ार', '21:35', '00:05', 'OPEN', 4],
      ['time-bazar', 'TIME BAZAR', 'टाइम बाज़ार', '13:00', '14:00', 'CLOSED', 5],
      ['madhur-morning', 'MADHUR MORNING', 'मधुर मॉर्निंग', '11:30', '12:30', 'CLOSED', 6],
    ] as const;

    for (const m of mainMarkets) {
      insertMarket.run(m[0], m[1], m[2], 0, m[3], m[4], 1, 1, m[5], m[6], allMainGames);
    }

    const starlineSlots = [
      ['starline-11am', 'STARLINE 11:00 AM', 'स्टारलाइन 11:00 AM', '11:00', '11:00', 'CLOSED', 101],
      ['starline-01pm', 'STARLINE 01:00 PM', 'स्टारलाइन 01:00 PM', '13:00', '13:00', 'CLOSED', 102],
      ['starline-03pm', 'STARLINE 03:00 PM', 'स्टारलाइन 03:00 PM', '15:00', '15:00', 'OPEN', 103],
      ['starline-05pm', 'STARLINE 05:00 PM', 'स्टारलाइन 05:00 PM', '17:00', '17:00', 'OPEN', 104],
      ['starline-07pm', 'STARLINE 07:00 PM', 'स्टारलाइन 07:00 PM', '19:00', '19:00', 'OPEN', 105],
      ['starline-09pm', 'STARLINE 09:00 PM', 'स्टारलाइन 09:00 PM', '21:00', '21:00', 'OPEN', 106],
    ] as const;

    for (const s of starlineSlots) {
      insertMarket.run(s[0], s[1], s[2], 1, s[3], s[4], 1, 0, s[5], s[6], starlineGames);
    }

    // Seed default Gali Disawar (GL / DS) markets with ONLY Jodi, Left Digit, and Right Digit
    const galiDisawarGames = JSON.stringify(GALI_DISAWAR_ALLOWED_GAMES);
    const insertGaliMarket = db.prepare(`
      INSERT INTO markets (
        slug, name, name_hi, is_starline, is_gali_disawar, open_time, close_time, result_time,
        timing_source, open_bid_enabled, close_bid_enabled, is_enabled, manual_status,
        min_bet_points, max_bet_points, display_order, allowed_games_json
      ) VALUES (?, ?, ?, 0, 1, ?, ?, ?, 'ADMIN_GLDS', 1, 1, 1, ?, 10, 50000, ?, ?)
    `);

    const defaultGaliMarkets = [
      ['glds-faridabad', 'FARIDABAD', 'फरीदाबाद', '09:00', '17:45', '18:00', 'AUTO', 501],
      ['glds-ghaziabad', 'GHAZIABAD', 'गाजियाबाद', '09:00', '20:15', '20:30', 'AUTO', 502],
      ['glds-gali', 'GALI', 'गली', '09:00', '23:15', '23:30', 'AUTO', 503],
      ['glds-disawar', 'DISAWAR', 'दिसावर', '09:00', '04:45', '05:00', 'AUTO', 504],
    ] as const;

    for (const g of defaultGaliMarkets) {
      insertGaliMarket.run(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7], galiDisawarGames);
    }

    // Seed published historical results for closed markets + partial open result on one active market
    const today = getISTNow().dateStr;
    const findMarket = db.prepare(`SELECT id FROM markets WHERE slug = ?`);
    const insertResult = db.prepare(`
      INSERT INTO market_results (
        market_id, result_date, open_pana, open_digit, close_pana, close_digit, jodi,
        status, created_by, approved_by, published_by, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', 'SYSTEM', 'SYSTEM', 'SYSTEM', datetime('now'))
    `);

    const seedResults: Array<[string, string, string, string | null, string | null, string | null]> = [
      ['time-bazar', '128', '1', '356', '4', '14'],
      ['madhur-morning', '249', '5', '170', '8', '58'],
      ['kalyan-royal', '368', '7', null, null, null],
      ['starline-11am', '147', '2', null, null, null],
      ['starline-01pm', '258', '5', null, null, null],
    ];

    for (const [slug, op, od, cp, cd, jodi] of seedResults) {
      const m = findMarket.get(slug) as { id: number } | undefined;
      if (m) {
        insertResult.run(m.id, today, op, od, cp, cd, jodi);
      }
    }
  }
}

/**
 * Safe idempotent migration cleanup for Gali Disawar (GL / DS) markets ONLY.
 * Ensures every Gali Disawar market has is_gali_disawar = 1 and allowed_games_json strictly set to
 * ["GALI_JODI", "GALI_LEFT_DIGIT", "GALI_RIGHT_DIGIT"] (Jodi, Left Digit, Right Digit).
 * Leaves Kalyan, Milan Day, Rajdhani Night, Main Bazar, Time Bazar, Starline, and all historical
 * bids/ledger records completely untouched.
 */
export function cleanupGaliDisawarMarketAllowedGames(): number {
  const canonicalJson = JSON.stringify(GALI_DISAWAR_ALLOWED_GAMES);
  const rows = db
    .prepare(
      `SELECT id, slug, name, is_starline, COALESCE(is_gali_disawar, 0) as is_gali_disawar, allowed_games_json
       FROM markets`
    )
    .all() as Array<{
    id: number;
    slug: string;
    name: string;
    is_starline: number;
    is_gali_disawar: number;
    allowed_games_json: string;
  }>;

  const updateStmt = db.prepare(
    `UPDATE markets
     SET is_gali_disawar = 1,
         allowed_games_json = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  );

  let updatedCount = 0;
  for (const row of rows) {
    if (!isGaliDisawarMarketIdentity(row)) continue;

    let parsed: unknown = null;
    try {
      parsed = JSON.parse(row.allowed_games_json);
    } catch {
      parsed = null;
    }

    const matchesCanonical =
      Array.isArray(parsed) &&
      parsed.length === GALI_DISAWAR_ALLOWED_GAMES.length &&
      GALI_DISAWAR_ALLOWED_GAMES.every((g, idx) => parsed[idx] === g);

    if (row.is_gali_disawar !== 1 || !matchesCanonical) {
      updateStmt.run(canonicalJson, row.id);
      updatedCount += 1;
    }
  }

  return updatedCount;
}

export function getAppSetting<T>(key: string, fallback: T): T {
  const row = db.prepare(`SELECT value_json FROM app_settings WHERE key = ?`).get(key) as
    | { value_json: string }
    | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export function setAppSetting(key: string, value: unknown, updatedBy: string) {
  db.prepare(
    `INSERT INTO app_settings (key, value_json, updated_by, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = datetime('now')`
  ).run(key, JSON.stringify(value), updatedBy);
}

function computeAuditEntryHash(fields: {
  prevHash: string;
  actorType: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  detailsJson: string;
  ipAddress: string | null;
  createdAt: string;
}): string {
  const canonical = [
    fields.prevHash,
    fields.actorType,
    fields.actorId,
    fields.actorName,
    fields.actorRole,
    fields.action,
    fields.targetType,
    fields.targetId,
    fields.detailsJson,
    fields.ipAddress || '',
    fields.createdAt,
  ].join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export function recordAuditLog(params: {
  actorType: 'ADMIN' | 'SYSTEM' | 'USER';
  actorId: string | number;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | number;
  details: Record<string, unknown>;
  ipAddress?: string;
}): { id: number; entryHash: string; prevHash: string; createdAt: string } {
  const detailsJson = JSON.stringify(params.details);
  const ipAddress = params.ipAddress || null;
  const createdAt = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const prevRow = db
    .prepare(`SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1`)
    .get() as { entry_hash: string | null } | undefined;
  const prevHash = prevRow?.entry_hash || 'GENESIS';

  const entryHash = computeAuditEntryHash({
    prevHash,
    actorType: params.actorType,
    actorId: String(params.actorId),
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: String(params.targetId),
    detailsJson,
    ipAddress,
    createdAt,
  });

  const info = db
    .prepare(
      `INSERT INTO audit_logs (
         actor_type, actor_id, actor_name, actor_role, action, target_type, target_id,
         details_json, ip_address, prev_hash, entry_hash, created_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.actorType,
      String(params.actorId),
      params.actorName,
      params.actorRole,
      params.action,
      params.targetType,
      String(params.targetId),
      detailsJson,
      ipAddress,
      prevHash,
      entryHash,
      createdAt
    );

  return {
    id: Number(info.lastInsertRowid),
    entryHash,
    prevHash,
    createdAt,
  };
}

export function verifyAuditLogChain(sampleLimit = 250): {
  immutableTriggersActive: boolean;
  verifiedEntries: number;
  chainIntact: boolean;
} {
  const triggerRows = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'trigger' AND tbl_name = 'audit_logs'
         AND name IN ('trg_audit_logs_immutable_update', 'trg_audit_logs_immutable_delete')`
    )
    .all() as Array<{ name: string }>;

  const rows = db
    .prepare(
      `SELECT id, actor_type, actor_id, actor_name, actor_role, action, target_type, target_id,
              details_json, ip_address, prev_hash, entry_hash, created_at
       FROM audit_logs
       WHERE entry_hash IS NOT NULL
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(sampleLimit) as Array<{
    id: number;
    actor_type: string;
    actor_id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    target_type: string;
    target_id: string;
    details_json: string;
    ip_address: string | null;
    prev_hash: string | null;
    entry_hash: string;
    created_at: string;
  }>;

  const ordered = rows.reverse();
  let chainIntact = true;
  for (let i = 0; i < ordered.length; i++) {
    const r = ordered[i];
    const expected = computeAuditEntryHash({
      prevHash: r.prev_hash || 'GENESIS',
      actorType: r.actor_type,
      actorId: r.actor_id,
      actorName: r.actor_name,
      actorRole: r.actor_role,
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      detailsJson: r.details_json,
      ipAddress: r.ip_address,
      createdAt: r.created_at,
    });
    if (expected !== r.entry_hash) {
      chainIntact = false;
      break;
    }
    if (i > 0 && ordered[i - 1].id === r.id - 1 && r.prev_hash !== ordered[i - 1].entry_hash) {
      chainIntact = false;
      break;
    }
  }

  return {
    immutableTriggersActive: triggerRows.length === 2,
    verifiedEntries: ordered.length,
    chainIntact,
  };
}

export function ensureUniqueReferralCode(prefix = 'PM'): string {
  const existsStmt = db.prepare(`SELECT 1 FROM admin_users WHERE UPPER(referral_code) = ?`);
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = generateReferralCode(prefix).toUpperCase();
    if (!existsStmt.get(candidate)) {
      return candidate;
    }
  }
  return `${prefix.toUpperCase()}${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

// Atomic balance mutation helper (must be called inside a db.transaction or creates its own)
export function applyLedgerMutation(params: {
  userId: number;
  amountDelta: number; // positive = credit, negative = debit
  entryType:
    | 'DEPOSIT'
    | 'WITHDRAWAL_HOLD'
    | 'WITHDRAWAL_APPROVED'
    | 'WITHDRAWAL_RELEASE'
    | 'WITHDRAWAL_REFUND'
    | 'BET_DEBIT'
    | 'BET_WIN_CREDIT'
    | 'RESULT_CORRECTION_CREDIT'
    | 'RESULT_CORRECTION_DEBIT'
    | 'ADMIN_CREDIT'
    | 'ADMIN_DEBIT';
  referenceId: string;
  description: string;
  actor: string;
}): { balanceBefore: number; balanceAfter: number; heldPoints: number } {
  const user = db
    .prepare(`SELECT id, balance_points, COALESCE(held_points, 0) as held_points FROM users WHERE id = ?`)
    .get(params.userId) as { id: number; balance_points: number; held_points: number } | undefined;
  if (!user) {
    throw new Error('USER_NOT_FOUND');
  }
  const balanceBefore = user.balance_points;
  const heldPoints = user.held_points || 0;
  const availableBefore = balanceBefore - heldPoints;
  const balanceAfter = balanceBefore + params.amountDelta;

  if (balanceAfter < 0 || (params.amountDelta < 0 && availableBefore + params.amountDelta < 0)) {
    throw new Error('INSUFFICIENT_BALANCE');
  }

  db.prepare(`UPDATE users SET balance_points = ?, updated_at = datetime('now') WHERE id = ?`).run(
    balanceAfter,
    params.userId
  );

  db.prepare(
    `INSERT INTO ledger_entries (reference_id, user_id, entry_type, amount_points, balance_before, balance_after, description, actor)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.referenceId,
    params.userId,
    params.entryType,
    params.amountDelta,
    balanceBefore,
    balanceAfter,
    params.description,
    params.actor
  );

  return { balanceBefore, balanceAfter, heldPoints };
}

// Reserve available points into held_points on withdrawal request (balance_points remains unchanged until approval)
export function reserveWithdrawalHold(params: {
  userId: number;
  amountPoints: number;
  referenceId: string;
  description: string;
  actor: string;
}): { balancePoints: number; heldBefore: number; heldAfter: number; availableBefore: number; availableAfter: number } {
  const user = db
    .prepare(`SELECT id, balance_points, COALESCE(held_points, 0) as held_points FROM users WHERE id = ?`)
    .get(params.userId) as { id: number; balance_points: number; held_points: number } | undefined;
  if (!user) {
    throw new Error('USER_NOT_FOUND');
  }
  const balancePoints = user.balance_points;
  const heldBefore = user.held_points || 0;
  const availableBefore = balancePoints - heldBefore;
  if (params.amountPoints <= 0 || availableBefore < params.amountPoints) {
    throw new Error('INSUFFICIENT_BALANCE');
  }
  const heldAfter = heldBefore + params.amountPoints;
  const availableAfter = balancePoints - heldAfter;

  db.prepare(`UPDATE users SET held_points = ?, updated_at = datetime('now') WHERE id = ?`).run(
    heldAfter,
    params.userId
  );

  db.prepare(
    `INSERT INTO ledger_entries (reference_id, user_id, entry_type, amount_points, balance_before, balance_after, description, actor)
     VALUES (?, ?, 'WITHDRAWAL_HOLD', ?, ?, ?, ?, ?)`
  ).run(
    params.referenceId,
    params.userId,
    -params.amountPoints,
    availableBefore,
    availableAfter,
    params.description,
    params.actor
  );

  return { balancePoints, heldBefore, heldAfter, availableBefore, availableAfter };
}

// Settle a pending withdrawal: APPROVED deducts both balance_points & held_points; DECLINED releases held_points
export function finalizeWithdrawalHold(params: {
  userId: number;
  amountPoints: number;
  referenceId: string;
  decision: 'APPROVED' | 'DECLINED';
  description: string;
  actor: string;
}): { balanceBefore: number; balanceAfter: number; heldBefore: number; heldAfter: number } {
  const user = db
    .prepare(`SELECT id, balance_points, COALESCE(held_points, 0) as held_points FROM users WHERE id = ?`)
    .get(params.userId) as { id: number; balance_points: number; held_points: number } | undefined;
  if (!user) {
    throw new Error('USER_NOT_FOUND');
  }

  const balanceBefore = user.balance_points;
  const heldBefore = user.held_points || 0;

  if (params.decision === 'APPROVED') {
    if (heldBefore >= params.amountPoints) {
      if (balanceBefore < params.amountPoints) {
        throw new Error('INSUFFICIENT_BALANCE');
      }
      const balanceAfter = balanceBefore - params.amountPoints;
      const heldAfter = heldBefore - params.amountPoints;
      db.prepare(
        `UPDATE users SET balance_points = ?, held_points = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(balanceAfter, heldAfter, params.userId);

      db.prepare(
        `INSERT INTO ledger_entries (reference_id, user_id, entry_type, amount_points, balance_before, balance_after, description, actor)
         VALUES (?, ?, 'WITHDRAWAL_APPROVED', ?, ?, ?, ?, ?)`
      ).run(
        params.referenceId,
        params.userId,
        -params.amountPoints,
        balanceBefore,
        balanceAfter,
        params.description,
        params.actor
      );
      return { balanceBefore, balanceAfter, heldBefore, heldAfter };
    }

    // Backward-compatible fallback for pre-migration pending withdrawals that already deducted balance_points
    db.prepare(
      `INSERT INTO ledger_entries (reference_id, user_id, entry_type, amount_points, balance_before, balance_after, description, actor)
       VALUES (?, ?, 'WITHDRAWAL_APPROVED', 0, ?, ?, ?, ?)`
    ).run(params.referenceId, params.userId, balanceBefore, balanceBefore, params.description, params.actor);
    return { balanceBefore, balanceAfter: balanceBefore, heldBefore, heldAfter: heldBefore };
  }

  // DECLINED
  if (heldBefore >= params.amountPoints) {
    const heldAfter = heldBefore - params.amountPoints;
    const availableBefore = balanceBefore - heldBefore;
    const availableAfter = balanceBefore - heldAfter;
    db.prepare(`UPDATE users SET held_points = ?, updated_at = datetime('now') WHERE id = ?`).run(
      heldAfter,
      params.userId
    );

    db.prepare(
      `INSERT INTO ledger_entries (reference_id, user_id, entry_type, amount_points, balance_before, balance_after, description, actor)
       VALUES (?, ?, 'WITHDRAWAL_RELEASE', ?, ?, ?, ?, ?)`
    ).run(
      params.referenceId,
      params.userId,
      params.amountPoints,
      availableBefore,
      availableAfter,
      params.description,
      params.actor
    );
    return { balanceBefore, balanceAfter: balanceBefore, heldBefore, heldAfter };
  }

  // Backward-compatible fallback for pre-migration pending withdrawals
  const refunded = applyLedgerMutation({
    userId: params.userId,
    amountDelta: params.amountPoints,
    entryType: 'WITHDRAWAL_REFUND',
    referenceId: params.referenceId,
    description: params.description,
    actor: params.actor,
  });
  return {
    balanceBefore: refunded.balanceBefore,
    balanceAfter: refunded.balanceAfter,
    heldBefore,
    heldAfter: heldBefore,
  };
}
