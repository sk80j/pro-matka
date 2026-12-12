import { sql } from 'drizzle-orm';
import type { Request, Response, NextFunction } from 'express';
import { db } from '../../server/db.ts';
import { pgDb, isPostgresConfigured } from './index.ts';
import * as schema from './schema.ts';

type SyncDomain =
  | 'auth'
  | 'config'
  | 'markets'
  | 'results'
  | 'bets'
  | 'finance'
  | 'notifications'
  | 'logs'
  | 'all';

let hydratedOnce = false;
let hydrationInFlight: Promise<void> | null = null;
let syncQueue: Promise<void> = Promise.resolve();

function str(val: unknown, fallback = ''): string {
  return val === null || val === undefined ? fallback : String(val);
}

function nullableStr(val: unknown): string | null {
  return val === null || val === undefined ? null : String(val);
}

function num(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function nullableNum(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function nowIso(): string {
  return new Date().toISOString();
}

async function alignPgSequences() {
  const tablesWithSerialId = [
    'admin_users',
    'users',
    'sessions',
    'markets',
    'market_results',
    'result_history',
    'result_settlement_runs',
    'bet_submissions',
    'bets',
    'bet_corrections',
    'deposits',
    'withdrawals',
    'ledger_entries',
    'audit_logs',
    'external_sync_logs',
    'gali_result_history',
    'admin_point_allocations',
    'admin_user_point_credits',
    'notification_events',
    'user_notifications',
    'push_subscriptions',
  ];
  for (const tbl of tablesWithSerialId) {
    await pgDb.execute(
      sql.raw(
        `SELECT setval(pg_get_serial_sequence('${tbl}', 'id'), COALESCE((SELECT MAX(id) FROM ${tbl}), 1), (SELECT COUNT(*) > 0 FROM ${tbl}))`
      )
    );
  }
}

async function pushAdminUsersToPg() {
  const rows = db.prepare(`SELECT * FROM admin_users ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of rows) {
    await pgDb
      .insert(schema.adminUsers)
      .values({
        id: num(r.id),
        publicId: str(r.public_id),
        name: str(r.name),
        mobile: str(r.mobile),
        passwordHash: str(r.password_hash),
        role: str(r.role),
        permissionsJson: str(r.permissions_json, '[]'),
        isActive: num(r.is_active, 1),
        referralCode: nullableStr(r.referral_code),
        allocatedPoints: num(r.allocated_points, 0),
        usedPoints: num(r.used_points, 0),
        minBetPoints: num(r.min_bet_points, 10),
        maxBetPoints: num(r.max_bet_points, 50000),
        createdAt: str(r.created_at, nowIso()),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.adminUsers.id,
        set: {
          name: str(r.name),
          mobile: str(r.mobile),
          passwordHash: str(r.password_hash),
          role: str(r.role),
          permissionsJson: str(r.permissions_json, '[]'),
          isActive: num(r.is_active, 1),
          referralCode: nullableStr(r.referral_code),
          allocatedPoints: num(r.allocated_points, 0),
          usedPoints: num(r.used_points, 0),
          minBetPoints: num(r.min_bet_points, 10),
          maxBetPoints: num(r.max_bet_points, 50000),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }
}

async function pushUsersToPg() {
  const rows = db.prepare(`SELECT * FROM users ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of rows) {
    await pgDb
      .insert(schema.users)
      .values({
        id: num(r.id),
        uid: nullableStr(r.uid),
        publicId: str(r.public_id),
        name: str(r.name),
        mobile: str(r.mobile),
        passwordHash: str(r.password_hash),
        mobileVerified: num(r.mobile_verified, 1),
        balancePoints: num(r.balance_points, 0),
        heldPoints: num(r.held_points, 0),
        status: str(r.status, 'ACTIVE'),
        blockedReason: nullableStr(r.blocked_reason),
        preferredLanguage: str(r.preferred_language, 'en'),
        preferredTheme: nullableStr(r.preferred_theme),
        adminId: nullableNum(r.admin_id),
        referralCodeUsed: nullableStr(r.referral_code_used),
        bankHolderName: nullableStr(r.bank_holder_name),
        bankName: nullableStr(r.bank_name),
        bankAccountNumber: nullableStr(r.bank_account_number),
        bankIfsc: nullableStr(r.bank_ifsc),
        upiId: nullableStr(r.upi_id),
        createdAt: str(r.created_at, nowIso()),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.users.id,
        set: {
          uid: nullableStr(r.uid),
          name: str(r.name),
          mobile: str(r.mobile),
          passwordHash: str(r.password_hash),
          mobileVerified: num(r.mobile_verified, 1),
          balancePoints: num(r.balance_points, 0),
          heldPoints: num(r.held_points, 0),
          status: str(r.status, 'ACTIVE'),
          blockedReason: nullableStr(r.blocked_reason),
          preferredLanguage: str(r.preferred_language, 'en'),
          preferredTheme: nullableStr(r.preferred_theme),
          adminId: nullableNum(r.admin_id),
          referralCodeUsed: nullableStr(r.referral_code_used),
          bankHolderName: nullableStr(r.bank_holder_name),
          bankName: nullableStr(r.bank_name),
          bankAccountNumber: nullableStr(r.bank_account_number),
          bankIfsc: nullableStr(r.bank_ifsc),
          upiId: nullableStr(r.upi_id),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }
}

async function pushSessionsToPg() {
  const rows = db
    .prepare(`SELECT * FROM sessions WHERE expires_at > datetime('now') ORDER BY id ASC`)
    .all() as Record<string, unknown>[];
  for (const r of rows) {
    await pgDb
      .insert(schema.sessions)
      .values({
        id: num(r.id),
        tokenHash: str(r.token_hash),
        subjectType: str(r.subject_type),
        subjectId: num(r.subject_id),
        ipAddress: nullableStr(r.ip_address),
        userAgent: nullableStr(r.user_agent),
        expiresAt: str(r.expires_at),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }
}

async function pushConfigToPg() {
  const settingsRows = db.prepare(`SELECT * FROM app_settings`).all() as Record<string, unknown>[];
  for (const r of settingsRows) {
    await pgDb
      .insert(schema.appSettings)
      .values({
        key: str(r.key),
        valueJson: str(r.value_json, '{}'),
        updatedBy: nullableStr(r.updated_by),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: {
          valueJson: str(r.value_json, '{}'),
          updatedBy: nullableStr(r.updated_by),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }

  const rateRows = db.prepare(`SELECT * FROM game_rates`).all() as Record<string, unknown>[];
  for (const r of rateRows) {
    await pgDb
      .insert(schema.gameRates)
      .values({
        rateKey: str(r.rate_key),
        label: str(r.label),
        labelHi: str(r.label_hi),
        basePoints: num(r.base_points, 10),
        payoutPoints: num(r.payout_points, 95),
        isEnabled: num(r.is_enabled, 1),
        updatedBy: nullableStr(r.updated_by),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.gameRates.rateKey,
        set: {
          label: str(r.label),
          labelHi: str(r.label_hi),
          basePoints: num(r.base_points, 10),
          payoutPoints: num(r.payout_points, 95),
          isEnabled: num(r.is_enabled, 1),
          updatedBy: nullableStr(r.updated_by),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }
}

async function pushMarketsToPg() {
  const rows = db.prepare(`SELECT * FROM markets ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of rows) {
    await pgDb
      .insert(schema.markets)
      .values({
        id: num(r.id),
        slug: str(r.slug),
        name: str(r.name),
        nameHi: str(r.name_hi),
        isStarline: num(r.is_starline, 0),
        isGaliDisawar: num(r.is_gali_disawar, 0),
        openTime: str(r.open_time),
        closeTime: str(r.close_time),
        openResultTime: nullableStr(r.open_result_time),
        resultTime: nullableStr(r.result_time),
        lockMinutesBefore: nullableNum(r.lock_minutes_before),
        openBidEnabled: num(r.open_bid_enabled, 1),
        closeBidEnabled: num(r.close_bid_enabled, 1),
        isEnabled: num(r.is_enabled, 1),
        manualStatus: str(r.manual_status, 'AUTO'),
        minBetPoints: num(r.min_bet_points, 10),
        maxBetPoints: num(r.max_bet_points, 50000),
        displayOrder: num(r.display_order, 100),
        allowedGamesJson: str(r.allowed_games_json, '[]'),
        dpbossSourceName: nullableStr(r.dpboss_source_name),
        externalSourceKey: nullableStr(r.external_source_key),
        autoSyncEnabled: num(r.auto_sync_enabled, 0),
        timingSource: nullableStr(r.timing_source),
        timingSyncedAt: nullableStr(r.timing_synced_at),
        creationSource: str(r.creation_source, 'ADMIN'),
        isArchived: num(r.is_archived, 0),
        createdAt: str(r.created_at, nowIso()),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.markets.id,
        set: {
          slug: str(r.slug),
          name: str(r.name),
          nameHi: str(r.name_hi),
          isStarline: num(r.is_starline, 0),
          isGaliDisawar: num(r.is_gali_disawar, 0),
          openTime: str(r.open_time),
          closeTime: str(r.close_time),
          openResultTime: nullableStr(r.open_result_time),
          resultTime: nullableStr(r.result_time),
          lockMinutesBefore: nullableNum(r.lock_minutes_before),
          openBidEnabled: num(r.open_bid_enabled, 1),
          closeBidEnabled: num(r.close_bid_enabled, 1),
          isEnabled: num(r.is_enabled, 1),
          manualStatus: str(r.manual_status, 'AUTO'),
          minBetPoints: num(r.min_bet_points, 10),
          maxBetPoints: num(r.max_bet_points, 50000),
          displayOrder: num(r.display_order, 100),
          allowedGamesJson: str(r.allowed_games_json, '[]'),
          dpbossSourceName: nullableStr(r.dpboss_source_name),
          externalSourceKey: nullableStr(r.external_source_key),
          autoSyncEnabled: num(r.auto_sync_enabled, 0),
          timingSource: nullableStr(r.timing_source),
          timingSyncedAt: nullableStr(r.timing_synced_at),
          creationSource: str(r.creation_source, 'ADMIN'),
          isArchived: num(r.is_archived, 0),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }
}

async function pushResultsToPg() {
  const resultRows = db.prepare(`SELECT * FROM market_results ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of resultRows) {
    await pgDb
      .insert(schema.marketResults)
      .values({
        id: num(r.id),
        marketId: num(r.market_id),
        resultDate: str(r.result_date),
        openPana: nullableStr(r.open_pana),
        openDigit: nullableStr(r.open_digit),
        closePana: nullableStr(r.close_pana),
        closeDigit: nullableStr(r.close_digit),
        jodi: nullableStr(r.jodi),
        status: str(r.status, 'DRAFT'),
        scheduledPublishAt: nullableStr(r.scheduled_publish_at),
        createdBy: str(r.created_by, 'SYSTEM'),
        updatedBy: nullableStr(r.updated_by),
        approvedBy: nullableStr(r.approved_by),
        publishedBy: nullableStr(r.published_by),
        publishedAt: nullableStr(r.published_at),
        settlementSummaryJson: nullableStr(r.settlement_summary_json),
        createdAt: str(r.created_at, nowIso()),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.marketResults.id,
        set: {
          openPana: nullableStr(r.open_pana),
          openDigit: nullableStr(r.open_digit),
          closePana: nullableStr(r.close_pana),
          closeDigit: nullableStr(r.close_digit),
          jodi: nullableStr(r.jodi),
          status: str(r.status, 'DRAFT'),
          scheduledPublishAt: nullableStr(r.scheduled_publish_at),
          updatedBy: nullableStr(r.updated_by),
          approvedBy: nullableStr(r.approved_by),
          publishedBy: nullableStr(r.published_by),
          publishedAt: nullableStr(r.published_at),
          settlementSummaryJson: nullableStr(r.settlement_summary_json),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }

  const runRows = db.prepare(`SELECT * FROM result_settlement_runs ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of runRows) {
    await pgDb
      .insert(schema.resultSettlementRuns)
      .values({
        id: num(r.id),
        marketId: num(r.market_id),
        resultDate: str(r.result_date),
        settlementPhase: str(r.settlement_phase),
        resultSignature: str(r.result_signature),
        settledBetsCount: num(r.settled_bets_count, 0),
        wonBetsCount: num(r.won_bets_count, 0),
        totalPayoutPoints: num(r.total_payout_points, 0),
        actorName: str(r.actor_name, 'SYSTEM'),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }

  const historyRows = db.prepare(`SELECT * FROM result_history ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of historyRows) {
    await pgDb
      .insert(schema.resultHistory)
      .values({
        id: num(r.id),
        marketId: num(r.market_id),
        marketName: str(r.market_name),
        marketCategory: str(r.market_category, 'MAIN'),
        marketDate: str(r.market_date),
        openPana: nullableStr(r.open_pana),
        openDigit: nullableStr(r.open_digit),
        jodi: nullableStr(r.jodi),
        closePana: nullableStr(r.close_pana),
        closeDigit: nullableStr(r.close_digit),
        fullResult: str(r.full_result),
        sourceActor: str(r.source_actor, 'ADMIN'),
        publishedAt: str(r.published_at, nowIso()),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: [schema.resultHistory.marketId, schema.resultHistory.marketDate],
        set: {
          marketName: str(r.market_name),
          marketCategory: str(r.market_category, 'MAIN'),
          openPana: nullableStr(r.open_pana),
          openDigit: nullableStr(r.open_digit),
          jodi: nullableStr(r.jodi),
          closePana: nullableStr(r.close_pana),
          closeDigit: nullableStr(r.close_digit),
          fullResult: str(r.full_result),
          sourceActor: str(r.source_actor, 'ADMIN'),
          publishedAt: str(r.published_at, nowIso()),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }

  const galiRows = db.prepare(`SELECT * FROM gali_result_history ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of galiRows) {
    await pgDb
      .insert(schema.galiResultHistory)
      .values({
        id: num(r.id),
        marketId: num(r.market_id),
        marketName: str(r.market_name),
        resultDate: str(r.result_date),
        action: str(r.action),
        previousStatus: nullableStr(r.previous_status),
        newStatus: str(r.new_status),
        previousResult: nullableStr(r.previous_result),
        newResult: nullableStr(r.new_result),
        note: nullableStr(r.note),
        adminId: num(r.admin_id),
        adminName: str(r.admin_name),
        adminRole: str(r.admin_role),
        ipAddress: nullableStr(r.ip_address),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }
}

async function pushBetsToPg() {
  const subs = db.prepare(`SELECT * FROM bet_submissions ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of subs) {
    await pgDb
      .insert(schema.betSubmissions)
      .values({
        id: num(r.id),
        idempotencyKey: str(r.idempotency_key),
        referenceId: str(r.reference_id),
        userId: num(r.user_id),
        marketId: num(r.market_id),
        gameType: str(r.game_type),
        totalPoints: num(r.total_points),
        itemCount: num(r.item_count),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }

  const betRows = db.prepare(`SELECT * FROM bets ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of betRows) {
    await pgDb
      .insert(schema.bets)
      .values({
        id: num(r.id),
        referenceId: str(r.reference_id),
        submissionId: num(r.submission_id),
        userId: num(r.user_id),
        marketId: num(r.market_id),
        betDate: str(r.bet_date),
        gameType: str(r.game_type),
        rateKey: str(r.rate_key),
        session: str(r.session),
        selection: str(r.selection),
        stakePoints: num(r.stake_points),
        rateBaseSnapshot: num(r.rate_base_snapshot),
        ratePayoutSnapshot: num(r.rate_payout_snapshot),
        potentialWinPoints: num(r.potential_win_points),
        status: str(r.status, 'PENDING'),
        winPoints: num(r.win_points, 0),
        resultDisplay: nullableStr(r.result_display),
        calculationDetails: nullableStr(r.calculation_details),
        settledAt: nullableStr(r.settled_at),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.bets.id,
        set: {
          selection: str(r.selection),
          status: str(r.status, 'PENDING'),
          winPoints: num(r.win_points, 0),
          resultDisplay: nullableStr(r.result_display),
          calculationDetails: nullableStr(r.calculation_details),
          settledAt: nullableStr(r.settled_at),
        },
      });
  }

  const corrRows = db.prepare(`SELECT * FROM bet_corrections ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of corrRows) {
    await pgDb
      .insert(schema.betCorrections)
      .values({
        id: num(r.id),
        betId: num(r.bet_id),
        adminId: num(r.admin_id),
        adminName: str(r.admin_name),
        originalSelection: str(r.original_selection),
        correctedSelection: str(r.corrected_selection),
        originalStatus: str(r.original_status),
        correctedStatus: str(r.corrected_status),
        reason: str(r.reason),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }
}

async function pushFinanceToPg() {
  const depRows = db.prepare(`SELECT * FROM deposits ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of depRows) {
    await pgDb
      .insert(schema.deposits)
      .values({
        id: num(r.id),
        referenceId: str(r.reference_id),
        userId: num(r.user_id),
        amountPoints: num(r.amount_points),
        provider: str(r.provider, 'MANUAL_UPI'),
        paymentChannel: str(r.payment_channel, 'MANUAL_UPI'),
        providerOrderId: nullableStr(r.provider_order_id),
        providerPaymentId: nullableStr(r.provider_payment_id),
        utrNumber: nullableStr(r.utr_number),
        utrOrNote: nullableStr(r.utr_or_note),
        screenshotFilename: nullableStr(r.screenshot_filename),
        status: str(r.status, 'PENDING_REVIEW'),
        adminReason: nullableStr(r.admin_reason),
        reviewedBy: nullableStr(r.reviewed_by),
        reviewedByAdminId: nullableNum(r.reviewed_by_admin_id),
        ledgerReferenceId: nullableStr(r.ledger_reference_id),
        reviewedAt: nullableStr(r.reviewed_at),
        createdAt: str(r.created_at, nowIso()),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.deposits.id,
        set: {
          status: str(r.status, 'PENDING_REVIEW'),
          adminReason: nullableStr(r.admin_reason),
          reviewedBy: nullableStr(r.reviewed_by),
          reviewedByAdminId: nullableNum(r.reviewed_by_admin_id),
          ledgerReferenceId: nullableStr(r.ledger_reference_id),
          reviewedAt: nullableStr(r.reviewed_at),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }

  const wdRows = db.prepare(`SELECT * FROM withdrawals ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of wdRows) {
    await pgDb
      .insert(schema.withdrawals)
      .values({
        id: num(r.id),
        referenceId: str(r.reference_id),
        userId: num(r.user_id),
        amountPoints: num(r.amount_points),
        bankHolderName: str(r.bank_holder_name),
        bankName: str(r.bank_name),
        bankAccountNumber: str(r.bank_account_number),
        bankIfsc: str(r.bank_ifsc),
        upiId: nullableStr(r.upi_id),
        status: str(r.status, 'PENDING'),
        adminReason: nullableStr(r.admin_reason),
        payoutReference: nullableStr(r.payout_reference),
        reviewedBy: nullableStr(r.reviewed_by),
        reviewedAt: nullableStr(r.reviewed_at),
        createdAt: str(r.created_at, nowIso()),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.withdrawals.id,
        set: {
          status: str(r.status, 'PENDING'),
          adminReason: nullableStr(r.admin_reason),
          payoutReference: nullableStr(r.payout_reference),
          reviewedBy: nullableStr(r.reviewed_by),
          reviewedAt: nullableStr(r.reviewed_at),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }

  const ledgerRows = db.prepare(`SELECT * FROM ledger_entries ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of ledgerRows) {
    await pgDb
      .insert(schema.ledgerEntries)
      .values({
        id: num(r.id),
        referenceId: str(r.reference_id),
        userId: num(r.user_id),
        entryType: str(r.entry_type),
        amountPoints: num(r.amount_points),
        balanceBefore: num(r.balance_before),
        balanceAfter: num(r.balance_after),
        description: str(r.description),
        actor: str(r.actor),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }

  const allocRows = db
    .prepare(`SELECT * FROM admin_point_allocations ORDER BY id ASC`)
    .all() as Record<string, unknown>[];
  for (const r of allocRows) {
    await pgDb
      .insert(schema.adminPointAllocations)
      .values({
        id: num(r.id),
        referenceId: str(r.reference_id),
        adminId: num(r.admin_id),
        superadminId: num(r.superadmin_id),
        superadminName: str(r.superadmin_name),
        amountPoints: num(r.amount_points),
        allocatedBefore: num(r.allocated_before),
        allocatedAfter: num(r.allocated_after),
        note: str(r.note),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }

  const creditRows = db
    .prepare(`SELECT * FROM admin_user_point_credits ORDER BY id ASC`)
    .all() as Record<string, unknown>[];
  for (const r of creditRows) {
    await pgDb
      .insert(schema.adminUserPointCredits)
      .values({
        id: num(r.id),
        idempotencyKey: str(r.idempotency_key),
        referenceId: str(r.reference_id),
        userId: num(r.user_id),
        userPublicId: str(r.user_public_id),
        userName: str(r.user_name),
        userMobile: str(r.user_mobile),
        adminId: num(r.admin_id),
        adminName: str(r.admin_name),
        adminRole: str(r.admin_role),
        amountPoints: num(r.amount_points),
        balanceBefore: num(r.balance_before),
        balanceAfter: num(r.balance_after),
        note: str(r.note),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }
}

async function pushNotificationsToPg() {
  const prefRows = db.prepare(`SELECT * FROM user_notification_preferences`).all() as Record<string, unknown>[];
  for (const r of prefRows) {
    await pgDb
      .insert(schema.userNotificationPreferences)
      .values({
        userId: num(r.user_id),
        notificationsEnabled: num(r.notifications_enabled, 1),
        marketOpenEnabled: num(r.market_open_enabled, 1),
        marketCloseEnabled: num(r.market_close_enabled, 1),
        resultPublishedEnabled: num(r.result_published_enabled, 1),
        securityLoginEnabled: num(r.security_login_enabled, 1),
        walletUpdatesEnabled: num(r.wallet_updates_enabled, 1),
        permissionState: str(r.permission_state, 'default'),
        promptDismissedAt: nullableStr(r.prompt_dismissed_at),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.userNotificationPreferences.userId,
        set: {
          notificationsEnabled: num(r.notifications_enabled, 1),
          marketOpenEnabled: num(r.market_open_enabled, 1),
          marketCloseEnabled: num(r.market_close_enabled, 1),
          resultPublishedEnabled: num(r.result_published_enabled, 1),
          securityLoginEnabled: num(r.security_login_enabled, 1),
          walletUpdatesEnabled: num(r.wallet_updates_enabled, 1),
          permissionState: str(r.permission_state, 'default'),
          promptDismissedAt: nullableStr(r.prompt_dismissed_at),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }

  const eventRows = db.prepare(`SELECT * FROM notification_events ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of eventRows) {
    await pgDb
      .insert(schema.notificationEvents)
      .values({
        id: num(r.id),
        dedupeKey: str(r.dedupe_key),
        eventType: str(r.event_type),
        marketId: nullableNum(r.market_id),
        marketName: str(r.market_name),
        resultDate: nullableStr(r.result_date),
        resultVersionRef: nullableStr(r.result_version_ref),
        title: str(r.title),
        body: str(r.body),
        titleHi: nullableStr(r.title_hi),
        bodyHi: nullableStr(r.body_hi),
        targetUrl: str(r.target_url),
        audienceGroup: str(r.audience_group, 'ALL_ACTIVE'),
        targetUserId: nullableNum(r.target_user_id),
        targetedUsersCount: num(r.targeted_users_count, 0),
        pushSentCount: num(r.push_sent_count, 0),
        pushFailedCount: num(r.push_failed_count, 0),
        deliveryStatus: str(r.delivery_status, 'IN_APP_ONLY'),
        errorSummary: nullableStr(r.error_summary),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }

  const notifRows = db.prepare(`SELECT * FROM user_notifications ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of notifRows) {
    await pgDb
      .insert(schema.userNotifications)
      .values({
        id: num(r.id),
        eventId: nullableNum(r.event_id),
        userId: num(r.user_id),
        eventType: str(r.event_type),
        marketId: num(r.market_id, 0),
        marketName: str(r.market_name),
        title: str(r.title),
        body: str(r.body),
        titleHi: nullableStr(r.title_hi),
        bodyHi: nullableStr(r.body_hi),
        targetUrl: str(r.target_url),
        resultDisplay: nullableStr(r.result_display),
        isRead: num(r.is_read, 0),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.userNotifications.id,
        set: { isRead: num(r.is_read, 0) },
      });
  }

  const subRows = db.prepare(`SELECT * FROM push_subscriptions ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of subRows) {
    await pgDb
      .insert(schema.pushSubscriptions)
      .values({
        id: num(r.id),
        userId: num(r.user_id),
        endpoint: str(r.endpoint),
        p256dh: str(r.p256dh),
        auth: str(r.auth),
        userAgent: nullableStr(r.user_agent),
        isActive: num(r.is_active, 1),
        lastError: nullableStr(r.last_error),
        createdAt: str(r.created_at, nowIso()),
        updatedAt: str(r.updated_at, nowIso()),
      })
      .onConflictDoUpdate({
        target: schema.pushSubscriptions.endpoint,
        set: {
          isActive: num(r.is_active, 1),
          lastError: nullableStr(r.last_error),
          updatedAt: str(r.updated_at, nowIso()),
        },
      });
  }
}

async function pushLogsToPg() {
  const auditRows = db.prepare(`SELECT * FROM audit_logs ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of auditRows) {
    await pgDb
      .insert(schema.auditLogs)
      .values({
        id: num(r.id),
        actorType: str(r.actor_type),
        actorId: str(r.actor_id),
        actorName: str(r.actor_name),
        actorRole: str(r.actor_role),
        action: str(r.action),
        targetType: str(r.target_type),
        targetId: str(r.target_id),
        detailsJson: str(r.details_json, '{}'),
        ipAddress: nullableStr(r.ip_address),
        prevHash: nullableStr(r.prev_hash),
        entryHash: nullableStr(r.entry_hash),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }

  const syncRows = db.prepare(`SELECT * FROM external_sync_logs ORDER BY id ASC`).all() as Record<string, unknown>[];
  for (const r of syncRows) {
    await pgDb
      .insert(schema.externalSyncLogs)
      .values({
        id: num(r.id),
        sourceUrl: str(r.source_url),
        triggeredBy: str(r.triggered_by, 'SCHEDULER'),
        httpStatus: nullableNum(r.http_status),
        status: str(r.status),
        settlementMode: str(r.settlement_mode, 'DRAFT'),
        fetchedCount: num(r.fetched_count, 0),
        matchedMarketsCount: num(r.matched_markets_count, 0),
        updatedTimingsCount: num(r.updated_timings_count, 0),
        draftedResultsCount: num(r.drafted_results_count, 0),
        publishedResultsCount: num(r.published_results_count, 0),
        settledBetsCount: num(r.settled_bets_count, 0),
        errorMessage: nullableStr(r.error_message),
        detailsJson: nullableStr(r.details_json),
        createdAt: str(r.created_at, nowIso()),
      })
      .onConflictDoNothing();
  }
}

async function restoreFromPostgresToSqlite() {
  const [
    pgAdmins,
    pgUsers,
    pgSessions,
    pgSettings,
    pgRates,
    pgMarkets,
    pgResults,
    pgResultHistory,
    pgSettlementRuns,
    pgBetSubs,
    pgBets,
    pgBetCorrections,
    pgDeposits,
    pgWithdrawals,
    pgLedger,
    pgAudit,
    pgSyncLogs,
    pgGaliHistory,
    pgAllocations,
    pgAdminCredits,
    pgNotifPrefs,
    pgNotifEvents,
    pgUserNotifs,
    pgPushSubs,
  ] = await Promise.all([
    pgDb.select().from(schema.adminUsers),
    pgDb.select().from(schema.users),
    pgDb.select().from(schema.sessions),
    pgDb.select().from(schema.appSettings),
    pgDb.select().from(schema.gameRates),
    pgDb.select().from(schema.markets),
    pgDb.select().from(schema.marketResults),
    pgDb.select().from(schema.resultHistory),
    pgDb.select().from(schema.resultSettlementRuns),
    pgDb.select().from(schema.betSubmissions),
    pgDb.select().from(schema.bets),
    pgDb.select().from(schema.betCorrections),
    pgDb.select().from(schema.deposits),
    pgDb.select().from(schema.withdrawals),
    pgDb.select().from(schema.ledgerEntries),
    pgDb.select().from(schema.auditLogs),
    pgDb.select().from(schema.externalSyncLogs),
    pgDb.select().from(schema.galiResultHistory),
    pgDb.select().from(schema.adminPointAllocations),
    pgDb.select().from(schema.adminUserPointCredits),
    pgDb.select().from(schema.userNotificationPreferences),
    pgDb.select().from(schema.notificationEvents),
    pgDb.select().from(schema.userNotifications),
    pgDb.select().from(schema.pushSubscriptions),
  ]);

  const pgHasCoreData =
    pgUsers.length > 0 || pgAdmins.length > 0 || pgMarkets.length > 0 || pgLedger.length > 0;

  if (!pgHasCoreData) {
    // First-time migration from pre-existing local data into Cloud SQL PostgreSQL (non-destructive additive seed)
    await pushAdminUsersToPg();
    await pushUsersToPg();
    await pushSessionsToPg();
    await pushConfigToPg();
    await pushMarketsToPg();
    await pushResultsToPg();
    await pushBetsToPg();
    await pushFinanceToPg();
    await pushNotificationsToPg();
    await pushLogsToPg();
    await alignPgSequences();
    return;
  }

  // PostgreSQL is the authoritative single source of truth — merge all PG rows into SQLite runtime cache
  // without ever dropping tables or deleting non-conflicting records.
  db.pragma('foreign_keys = OFF');
  try {
    const hydrateTx = db.transaction(() => {
      const upsertAdmin = db.prepare(`
        INSERT INTO admin_users (
          id, public_id, name, mobile, password_hash, role, permissions_json, is_active,
          referral_code, allocated_points, used_points, min_bet_points, max_bet_points, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          mobile = excluded.mobile,
          password_hash = excluded.password_hash,
          role = excluded.role,
          permissions_json = excluded.permissions_json,
          is_active = excluded.is_active,
          referral_code = excluded.referral_code,
          allocated_points = excluded.allocated_points,
          used_points = excluded.used_points,
          min_bet_points = excluded.min_bet_points,
          max_bet_points = excluded.max_bet_points,
          updated_at = excluded.updated_at
      `);
      for (const a of pgAdmins) {
        upsertAdmin.run(
          a.id,
          a.publicId,
          a.name,
          a.mobile,
          a.passwordHash,
          a.role,
          a.permissionsJson,
          a.isActive,
          a.referralCode,
          a.allocatedPoints,
          a.usedPoints,
          a.minBetPoints,
          a.maxBetPoints,
          a.createdAt,
          a.updatedAt
        );
      }

      const upsertUser = db.prepare(`
        INSERT INTO users (
          id, uid, public_id, name, mobile, password_hash, mobile_verified, balance_points, held_points,
          status, blocked_reason, preferred_language, preferred_theme, admin_id, referral_code_used,
          bank_holder_name, bank_name, bank_account_number, bank_ifsc, upi_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          uid = excluded.uid,
          name = excluded.name,
          mobile = excluded.mobile,
          password_hash = excluded.password_hash,
          mobile_verified = excluded.mobile_verified,
          balance_points = excluded.balance_points,
          held_points = excluded.held_points,
          status = excluded.status,
          blocked_reason = excluded.blocked_reason,
          preferred_language = excluded.preferred_language,
          preferred_theme = excluded.preferred_theme,
          admin_id = excluded.admin_id,
          referral_code_used = excluded.referral_code_used,
          bank_holder_name = excluded.bank_holder_name,
          bank_name = excluded.bank_name,
          bank_account_number = excluded.bank_account_number,
          bank_ifsc = excluded.bank_ifsc,
          upi_id = excluded.upi_id,
          updated_at = excluded.updated_at
      `);
      for (const u of pgUsers) {
        upsertUser.run(
          u.id,
          u.uid,
          u.publicId,
          u.name,
          u.mobile,
          u.passwordHash,
          u.mobileVerified,
          u.balancePoints,
          u.heldPoints,
          u.status,
          u.blockedReason,
          u.preferredLanguage,
          u.preferredTheme,
          u.adminId,
          u.referralCodeUsed,
          u.bankHolderName,
          u.bankName,
          u.bankAccountNumber,
          u.bankIfsc,
          u.upiId,
          u.createdAt,
          u.updatedAt
        );
      }

      const upsertSession = db.prepare(`
        INSERT OR IGNORE INTO sessions (
          id, token_hash, subject_type, subject_id, ip_address, user_agent, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of pgSessions) {
        upsertSession.run(
          s.id,
          s.tokenHash,
          s.subjectType,
          s.subjectId,
          s.ipAddress,
          s.userAgent,
          s.expiresAt,
          s.createdAt
        );
      }

      const upsertSetting = db.prepare(`
        INSERT INTO app_settings (key, value_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value_json = excluded.value_json,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `);
      for (const st of pgSettings) {
        upsertSetting.run(st.key, st.valueJson, st.updatedBy, st.updatedAt);
      }

      const upsertRate = db.prepare(`
        INSERT INTO game_rates (rate_key, label, label_hi, base_points, payout_points, is_enabled, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(rate_key) DO UPDATE SET
          label = excluded.label,
          label_hi = excluded.label_hi,
          base_points = excluded.base_points,
          payout_points = excluded.payout_points,
          is_enabled = excluded.is_enabled,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `);
      for (const r of pgRates) {
        upsertRate.run(
          r.rateKey,
          r.label,
          r.labelHi,
          r.basePoints,
          r.payoutPoints,
          r.isEnabled,
          r.updatedBy,
          r.updatedAt
        );
      }

      const upsertMarket = db.prepare(`
        INSERT INTO markets (
          id, slug, name, name_hi, is_starline, is_gali_disawar, open_time, close_time,
          open_result_time, result_time, lock_minutes_before, open_bid_enabled, close_bid_enabled,
          is_enabled, manual_status, min_bet_points, max_bet_points, display_order, allowed_games_json,
          dpboss_source_name, external_source_key, auto_sync_enabled, timing_source, timing_synced_at,
          creation_source, is_archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          slug = excluded.slug,
          name = excluded.name,
          name_hi = excluded.name_hi,
          is_starline = excluded.is_starline,
          is_gali_disawar = excluded.is_gali_disawar,
          open_time = excluded.open_time,
          close_time = excluded.close_time,
          open_result_time = excluded.open_result_time,
          result_time = excluded.result_time,
          lock_minutes_before = excluded.lock_minutes_before,
          open_bid_enabled = excluded.open_bid_enabled,
          close_bid_enabled = excluded.close_bid_enabled,
          is_enabled = excluded.is_enabled,
          manual_status = excluded.manual_status,
          min_bet_points = excluded.min_bet_points,
          max_bet_points = excluded.max_bet_points,
          display_order = excluded.display_order,
          allowed_games_json = excluded.allowed_games_json,
          dpboss_source_name = excluded.dpboss_source_name,
          external_source_key = excluded.external_source_key,
          auto_sync_enabled = excluded.auto_sync_enabled,
          timing_source = excluded.timing_source,
          timing_synced_at = excluded.timing_synced_at,
          creation_source = excluded.creation_source,
          is_archived = excluded.is_archived,
          updated_at = excluded.updated_at
      `);
      for (const m of pgMarkets) {
        upsertMarket.run(
          m.id,
          m.slug,
          m.name,
          m.nameHi,
          m.isStarline,
          m.isGaliDisawar,
          m.openTime,
          m.closeTime,
          m.openResultTime,
          m.resultTime,
          m.lockMinutesBefore,
          m.openBidEnabled,
          m.closeBidEnabled,
          m.isEnabled,
          m.manualStatus,
          m.minBetPoints,
          m.maxBetPoints,
          m.displayOrder,
          m.allowedGamesJson,
          m.dpbossSourceName,
          m.externalSourceKey,
          m.autoSyncEnabled,
          m.timingSource,
          m.timingSyncedAt,
          m.creationSource || 'ADMIN',
          m.isArchived || 0,
          m.createdAt,
          m.updatedAt
        );
      }

      const upsertHistory = db.prepare(`
        INSERT INTO result_history (
          id, market_id, market_name, market_category, market_date,
          open_pana, open_digit, jodi, close_pana, close_digit,
          full_result, source_actor, published_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(market_id, market_date) DO UPDATE SET
          market_name = excluded.market_name,
          market_category = excluded.market_category,
          open_pana = excluded.open_pana,
          open_digit = excluded.open_digit,
          jodi = excluded.jodi,
          close_pana = excluded.close_pana,
          close_digit = excluded.close_digit,
          full_result = excluded.full_result,
          source_actor = excluded.source_actor,
          published_at = excluded.published_at,
          updated_at = excluded.updated_at
      `);
      for (const h of pgResultHistory) {
        upsertHistory.run(
          h.id,
          h.marketId,
          h.marketName,
          h.marketCategory,
          h.marketDate,
          h.openPana,
          h.openDigit,
          h.jodi,
          h.closePana,
          h.closeDigit,
          h.fullResult,
          h.sourceActor,
          h.publishedAt,
          h.updatedAt
        );
      }

      const upsertResult = db.prepare(`
        INSERT INTO market_results (
          id, market_id, result_date, open_pana, open_digit, close_pana, close_digit, jodi,
          status, scheduled_publish_at, created_by, updated_by, approved_by, published_by,
          published_at, settlement_summary_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          open_pana = excluded.open_pana,
          open_digit = excluded.open_digit,
          close_pana = excluded.close_pana,
          close_digit = excluded.close_digit,
          jodi = excluded.jodi,
          status = excluded.status,
          scheduled_publish_at = excluded.scheduled_publish_at,
          updated_by = excluded.updated_by,
          approved_by = excluded.approved_by,
          published_by = excluded.published_by,
          published_at = excluded.published_at,
          settlement_summary_json = excluded.settlement_summary_json,
          updated_at = excluded.updated_at
      `);
      for (const r of pgResults) {
        upsertResult.run(
          r.id,
          r.marketId,
          r.resultDate,
          r.openPana,
          r.openDigit,
          r.closePana,
          r.closeDigit,
          r.jodi,
          r.status,
          r.scheduledPublishAt,
          r.createdBy,
          r.updatedBy,
          r.approvedBy,
          r.publishedBy,
          r.publishedAt,
          r.settlementSummaryJson,
          r.createdAt,
          r.updatedAt
        );
      }

      const upsertRun = db.prepare(`
        INSERT OR IGNORE INTO result_settlement_runs (
          id, market_id, result_date, settlement_phase, result_signature,
          settled_bets_count, won_bets_count, total_payout_points, actor_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of pgSettlementRuns) {
        upsertRun.run(
          r.id,
          r.marketId,
          r.resultDate,
          r.settlementPhase,
          r.resultSignature,
          r.settledBetsCount,
          r.wonBetsCount,
          r.totalPayoutPoints,
          r.actorName,
          r.createdAt
        );
      }

      const upsertSub = db.prepare(`
        INSERT OR IGNORE INTO bet_submissions (
          id, idempotency_key, reference_id, user_id, market_id, game_type, total_points, item_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of pgBetSubs) {
        upsertSub.run(
          s.id,
          s.idempotencyKey,
          s.referenceId,
          s.userId,
          s.marketId,
          s.gameType,
          s.totalPoints,
          s.itemCount,
          s.createdAt
        );
      }

      const upsertBet = db.prepare(`
        INSERT INTO bets (
          id, reference_id, submission_id, user_id, market_id, bet_date, game_type, rate_key,
          session, selection, stake_points, rate_base_snapshot, rate_payout_snapshot,
          potential_win_points, status, win_points, result_display, calculation_details, settled_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          selection = excluded.selection,
          status = excluded.status,
          win_points = excluded.win_points,
          result_display = excluded.result_display,
          calculation_details = excluded.calculation_details,
          settled_at = excluded.settled_at
      `);
      for (const b of pgBets) {
        upsertBet.run(
          b.id,
          b.referenceId,
          b.submissionId,
          b.userId,
          b.marketId,
          b.betDate,
          b.gameType,
          b.rateKey,
          b.session,
          b.selection,
          b.stakePoints,
          b.rateBaseSnapshot,
          b.ratePayoutSnapshot,
          b.potentialWinPoints,
          b.status,
          b.winPoints,
          b.resultDisplay,
          b.calculationDetails,
          b.settledAt,
          b.createdAt
        );
      }

      const upsertCorrection = db.prepare(`
        INSERT OR IGNORE INTO bet_corrections (
          id, bet_id, admin_id, admin_name, original_selection, corrected_selection,
          original_status, corrected_status, reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const c of pgBetCorrections) {
        upsertCorrection.run(
          c.id,
          c.betId,
          c.adminId,
          c.adminName,
          c.originalSelection,
          c.correctedSelection,
          c.originalStatus,
          c.correctedStatus,
          c.reason,
          c.createdAt
        );
      }

      const upsertDeposit = db.prepare(`
        INSERT INTO deposits (
          id, reference_id, user_id, amount_points, provider, payment_channel, provider_order_id,
          provider_payment_id, utr_number, utr_or_note, screenshot_filename, status, admin_reason,
          reviewed_by, reviewed_by_admin_id, ledger_reference_id, reviewed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          admin_reason = excluded.admin_reason,
          reviewed_by = excluded.reviewed_by,
          reviewed_by_admin_id = excluded.reviewed_by_admin_id,
          ledger_reference_id = excluded.ledger_reference_id,
          reviewed_at = excluded.reviewed_at,
          updated_at = excluded.updated_at
      `);
      for (const d of pgDeposits) {
        upsertDeposit.run(
          d.id,
          d.referenceId,
          d.userId,
          d.amountPoints,
          d.provider,
          d.paymentChannel,
          d.providerOrderId,
          d.providerPaymentId,
          d.utrNumber,
          d.utrOrNote,
          d.screenshotFilename,
          d.status,
          d.adminReason,
          d.reviewedBy,
          d.reviewedByAdminId,
          d.ledgerReferenceId,
          d.reviewedAt,
          d.createdAt,
          d.updatedAt
        );
      }

      const upsertWithdrawal = db.prepare(`
        INSERT INTO withdrawals (
          id, reference_id, user_id, amount_points, bank_holder_name, bank_name, bank_account_number,
          bank_ifsc, upi_id, status, admin_reason, payout_reference, reviewed_by, reviewed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          admin_reason = excluded.admin_reason,
          payout_reference = excluded.payout_reference,
          reviewed_by = excluded.reviewed_by,
          reviewed_at = excluded.reviewed_at,
          updated_at = excluded.updated_at
      `);
      for (const w of pgWithdrawals) {
        upsertWithdrawal.run(
          w.id,
          w.referenceId,
          w.userId,
          w.amountPoints,
          w.bankHolderName,
          w.bankName,
          w.bankAccountNumber,
          w.bankIfsc,
          w.upiId,
          w.status,
          w.adminReason,
          w.payoutReference,
          w.reviewedBy,
          w.reviewedAt,
          w.createdAt,
          w.updatedAt
        );
      }

      const upsertLedger = db.prepare(`
        INSERT OR IGNORE INTO ledger_entries (
          id, reference_id, user_id, entry_type, amount_points, balance_before, balance_after,
          description, actor, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const l of pgLedger) {
        upsertLedger.run(
          l.id,
          l.referenceId,
          l.userId,
          l.entryType,
          l.amountPoints,
          l.balanceBefore,
          l.balanceAfter,
          l.description,
          l.actor,
          l.createdAt
        );
      }

      const upsertAudit = db.prepare(`
        INSERT OR IGNORE INTO audit_logs (
          id, actor_type, actor_id, actor_name, actor_role, action, target_type, target_id,
          details_json, ip_address, prev_hash, entry_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of pgAudit) {
        upsertAudit.run(
          a.id,
          a.actorType,
          a.actorId,
          a.actorName,
          a.actorRole,
          a.action,
          a.targetType,
          a.targetId,
          a.detailsJson,
          a.ipAddress,
          a.prevHash,
          a.entryHash,
          a.createdAt
        );
      }

      const upsertSyncLog = db.prepare(`
        INSERT OR IGNORE INTO external_sync_logs (
          id, source_url, triggered_by, http_status, status, settlement_mode, fetched_count,
          matched_markets_count, updated_timings_count, drafted_results_count, published_results_count,
          settled_bets_count, error_message, details_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of pgSyncLogs) {
        upsertSyncLog.run(
          s.id,
          s.sourceUrl,
          s.triggeredBy,
          s.httpStatus,
          s.status,
          s.settlementMode,
          s.fetchedCount,
          s.matchedMarketsCount,
          s.updatedTimingsCount,
          s.draftedResultsCount,
          s.publishedResultsCount,
          s.settledBetsCount,
          s.errorMessage,
          s.detailsJson,
          s.createdAt
        );
      }

      const upsertGali = db.prepare(`
        INSERT OR IGNORE INTO gali_result_history (
          id, market_id, market_name, result_date, action, previous_status, new_status,
          previous_result, new_result, note, admin_id, admin_name, admin_role, ip_address, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const g of pgGaliHistory) {
        upsertGali.run(
          g.id,
          g.marketId,
          g.marketName,
          g.resultDate,
          g.action,
          g.previousStatus,
          g.newStatus,
          g.previousResult,
          g.newResult,
          g.note,
          g.adminId,
          g.adminName,
          g.adminRole,
          g.ipAddress,
          g.createdAt
        );
      }

      const upsertAlloc = db.prepare(`
        INSERT OR IGNORE INTO admin_point_allocations (
          id, reference_id, admin_id, superadmin_id, superadmin_name, amount_points,
          allocated_before, allocated_after, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of pgAllocations) {
        upsertAlloc.run(
          a.id,
          a.referenceId,
          a.adminId,
          a.superadminId,
          a.superadminName,
          a.amountPoints,
          a.allocatedBefore,
          a.allocatedAfter,
          a.note,
          a.createdAt
        );
      }

      const upsertCredit = db.prepare(`
        INSERT OR IGNORE INTO admin_user_point_credits (
          id, idempotency_key, reference_id, user_id, user_public_id, user_name, user_mobile,
          admin_id, admin_name, admin_role, amount_points, balance_before, balance_after, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const c of pgAdminCredits) {
        upsertCredit.run(
          c.id,
          c.idempotencyKey,
          c.referenceId,
          c.userId,
          c.userPublicId,
          c.userName,
          c.userMobile,
          c.adminId,
          c.adminName,
          c.adminRole,
          c.amountPoints,
          c.balanceBefore,
          c.balanceAfter,
          c.note,
          c.createdAt
        );
      }

      const upsertNotifPref = db.prepare(`
        INSERT INTO user_notification_preferences (
          user_id, notifications_enabled, market_open_enabled, market_close_enabled,
          result_published_enabled, security_login_enabled, wallet_updates_enabled,
          permission_state, prompt_dismissed_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          notifications_enabled = excluded.notifications_enabled,
          market_open_enabled = excluded.market_open_enabled,
          market_close_enabled = excluded.market_close_enabled,
          result_published_enabled = excluded.result_published_enabled,
          security_login_enabled = excluded.security_login_enabled,
          wallet_updates_enabled = excluded.wallet_updates_enabled,
          permission_state = excluded.permission_state,
          prompt_dismissed_at = excluded.prompt_dismissed_at,
          updated_at = excluded.updated_at
      `);
      for (const p of pgNotifPrefs) {
        upsertNotifPref.run(
          p.userId,
          p.notificationsEnabled,
          p.marketOpenEnabled,
          p.marketCloseEnabled,
          p.resultPublishedEnabled,
          p.securityLoginEnabled,
          p.walletUpdatesEnabled,
          p.permissionState,
          p.promptDismissedAt,
          p.updatedAt
        );
      }

      const upsertNotifEvent = db.prepare(`
        INSERT OR IGNORE INTO notification_events (
          id, dedupe_key, event_type, market_id, market_name, result_date, result_version_ref,
          title, body, title_hi, body_hi, target_url, audience_group, target_user_id,
          targeted_users_count, push_sent_count, push_failed_count, delivery_status, error_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const e of pgNotifEvents) {
        upsertNotifEvent.run(
          e.id,
          e.dedupeKey,
          e.eventType,
          e.marketId,
          e.marketName,
          e.resultDate,
          e.resultVersionRef,
          e.title,
          e.body,
          e.titleHi,
          e.bodyHi,
          e.targetUrl,
          e.audienceGroup,
          e.targetUserId,
          e.targetedUsersCount,
          e.pushSentCount,
          e.pushFailedCount,
          e.deliveryStatus,
          e.errorSummary,
          e.createdAt
        );
      }

      const upsertUserNotif = db.prepare(`
        INSERT INTO user_notifications (
          id, event_id, user_id, event_type, market_id, market_name, title, body,
          title_hi, body_hi, target_url, result_display, is_read, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET is_read = excluded.is_read
      `);
      for (const n of pgUserNotifs) {
        upsertUserNotif.run(
          n.id,
          n.eventId,
          n.userId,
          n.eventType,
          n.marketId,
          n.marketName,
          n.title,
          n.body,
          n.titleHi,
          n.bodyHi,
          n.targetUrl,
          n.resultDisplay,
          n.isRead,
          n.createdAt
        );
      }

      const upsertPushSub = db.prepare(`
        INSERT INTO push_subscriptions (
          id, user_id, endpoint, p256dh, auth, user_agent, is_active, last_error, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(endpoint) DO UPDATE SET
          is_active = excluded.is_active,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at
      `);
      for (const p of pgPushSubs) {
        upsertPushSub.run(
          p.id,
          p.userId,
          p.endpoint,
          p.p256dh,
          p.auth,
          p.userAgent,
          p.isActive,
          p.lastError,
          p.createdAt,
          p.updatedAt
        );
      }
    });
    hydrateTx();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  // Push any newly seeded defaults (e.g., new settings keys) back additively without overwriting PG rows
  await pushAdminUsersToPg();
  await pushConfigToPg();
  await pushMarketsToPg();
  await alignPgSequences();
}

/**
 * Lazy on-first-request hydration from Cloud SQL PostgreSQL (no eager startup probes).
 * Runs once per process lifetime; PostgreSQL is the authoritative single source of truth.
 */
export async function ensurePgHydrated(): Promise<void> {
  if (hydratedOnce || !isPostgresConfigured()) return;
  if (!hydrationInFlight) {
    hydrationInFlight = restoreFromPostgresToSqlite()
      .then(() => {
        hydratedOnce = true;
      })
      .catch((err) => {
        console.error('[PRO MATKA] Cloud SQL PostgreSQL hydration error:', err);
        // Do not loop aggressively; allow next request to attempt cleanly only if needed
        hydrationInFlight = null;
      });
  }
  await hydrationInFlight;
}

/**
 * Serialized write-through persistence to Cloud SQL PostgreSQL.
 */
export function persistDomainsToPostgres(domains: SyncDomain[]): Promise<void> {
  if (!isPostgresConfigured()) return Promise.resolve();
  const domainSet = new Set(domains);
  const runAll = domainSet.has('all');

  const task = async () => {
    await ensurePgHydrated();
    if (runAll || domainSet.has('auth')) {
      await pushAdminUsersToPg();
      await pushUsersToPg();
      await pushSessionsToPg();
    }
    if (runAll || domainSet.has('config')) {
      await pushConfigToPg();
    }
    if (runAll || domainSet.has('markets')) {
      await pushMarketsToPg();
    }
    if (runAll || domainSet.has('results')) {
      await pushMarketsToPg();
      await pushResultsToPg();
    }
    if (runAll || domainSet.has('bets')) {
      await pushUsersToPg();
      await pushBetsToPg();
      await pushFinanceToPg();
    }
    if (runAll || domainSet.has('finance')) {
      await pushAdminUsersToPg();
      await pushUsersToPg();
      await pushFinanceToPg();
    }
    if (runAll || domainSet.has('notifications')) {
      await pushNotificationsToPg();
    }
    if (runAll || domainSet.has('logs')) {
      await pushLogsToPg();
    }
    await alignPgSequences();
  };

  syncQueue = syncQueue
    .then(task)
    .catch((err) => {
      console.error('[PRO MATKA] Cloud SQL PostgreSQL write-through error:', err);
    });
  return syncQueue;
}

/**
 * Express middleware:
 * 1) Ensures lazy hydration from Cloud SQL PostgreSQL before serving API routes.
 * 2) Persists state changes durably to Cloud SQL PostgreSQL on successful mutations.
 */
export function pgPersistenceMiddleware(req: Request, res: Response, next: NextFunction) {
  if (!isPostgresConfigured()) {
    return next();
  }

  const isMutation =
    req.method === 'POST' ||
    req.method === 'PUT' ||
    req.method === 'PATCH' ||
    req.method === 'DELETE';

  ensurePgHydrated()
    .then(() => {
      if (isMutation) {
        res.on('finish', () => {
          if (res.statusCode >= 200 && res.statusCode < 400) {
            const p = req.path || '';
            const domains: SyncDomain[] = ['logs'];
            if (p.includes('/auth') || p.includes('/profile') || p.includes('/users')) {
              domains.push('auth');
            }
            if (p.includes('/bets')) {
              domains.push('bets');
            }
            if (p.includes('/deposit') || p.includes('/withdraw') || p.includes('/wallet') || p.includes('/points') || p.includes('/credits')) {
              domains.push('finance');
            }
            if (p.includes('/result') || p.includes('/gali')) {
              domains.push('results', 'bets', 'finance', 'notifications');
            }
            if (p.includes('/market')) {
              domains.push('markets');
            }
            if (p.includes('/config') || p.includes('/setting') || p.includes('/rate') || p.includes('/appearance') || p.includes('/branding') || p.includes('/sync')) {
              domains.push('config', 'markets', 'results');
            }
            if (p.includes('/notification')) {
              domains.push('notifications');
            }
            if (domains.length === 1) {
              domains.push('all');
            }
            void persistDomainsToPostgres(domains);
          }
        });
      }
      return next();
    })
    .catch((err) => {
      console.error('[PRO MATKA] Persistence middleware error:', err);
      return next();
    });
}

/**
 * Atomic Firebase Auth user sync directly into Cloud SQL PostgreSQL via Drizzle.
 */
export async function syncFirebaseIdentityToPostgres(params: {
  uid: string;
  email?: string;
  name?: string;
  existingUserId?: number;
}) {
  if (!isPostgresConfigured()) return null;
  await ensurePgHydrated();

  if (params.existingUserId) {
    db.prepare(`UPDATE users SET uid = ?, updated_at = datetime('now') WHERE id = ?`).run(
      params.uid,
      params.existingUserId
    );
    await persistDomainsToPostgres(['auth']);
    const [row] = await pgDb
      .select()
      .from(schema.users)
      .where(sql`${schema.users.id} = ${params.existingUserId}`);
    return row ?? null;
  }

  const [existingByUid] = await pgDb
    .select()
    .from(schema.users)
    .where(sql`${schema.users.uid} = ${params.uid}`);
  return existingByUid ?? null;
}
