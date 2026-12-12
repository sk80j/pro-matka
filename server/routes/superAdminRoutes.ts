import crypto from 'node:crypto';
import express from 'express';
import {
  db,
  ensureUniqueReferralCode,
  getAppSetting,
  setAppSetting,
  recordAuditLog,
} from '../db.ts';
import {
  DEFAULT_ROLE_PERMISSIONS,
  generateReferenceId,
  hashPassword,
  isSafeResultApiUrl,
  isValidIndianMobile,
  sanitizeMobile,
} from '../security.ts';
import { requireAdminAuth, requireSuperAdmin } from './adminRoutes.ts';
import {
  getRecentExternalSyncLogs,
  getResultApiConfig,
  isResultApiKeyConfigured,
  isValidSyncTimezone,
  pollResultApiOnce,
  type ExternalSettlementMode,
  type ResultApiConfig,
} from '../resultApiPoller.ts';
import { isValidOpenBeforeClose } from '../dpbossMarketImporter.ts';
import { publishAndSettleResult } from '../settlement.ts';
import { getISTNow } from '../../src/shared/matkaRules.ts';

export function createSuperAdminRouter() {
  const router = express.Router();

  // Every route in this router is strictly protected by Admin auth + SuperAdmin role check
  router.use(requireAdminAuth, requireSuperAdmin);

  // 1. SuperAdmin Platform Overview
  router.get('/overview', (_req, res) => {
    const adminStats = db
      .prepare(
        `SELECT COUNT(*) as totalAdmins,
                SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as activeAdmins,
                SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) as disabledAdmins,
                COALESCE(SUM(allocated_points), 0) as totalAllocatedPoints,
                COALESCE(SUM(used_points), 0) as totalUsedPoints,
                COALESCE(SUM(MAX(0, allocated_points - used_points)), 0) as totalAvailablePoints
         FROM admin_users
         WHERE role = 'ADMIN'`
      )
      .get();

    const userStats = db
      .prepare(
        `SELECT COUNT(*) as totalUsers,
                SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END) as activeUsers,
                SUM(CASE WHEN status = 'BLOCKED' THEN 1 ELSE 0 END) as blockedUsers,
                SUM(CASE WHEN admin_id IS NOT NULL THEN 1 ELSE 0 END) as referredUsers,
                COALESCE(SUM(balance_points), 0) as totalWalletBalance,
                COALESCE(SUM(COALESCE(held_points, 0)), 0) as totalHeldPoints
         FROM users`
      )
      .get();

    const depositStats = db
      .prepare(
        `SELECT COUNT(*) as totalCount,
                SUM(CASE WHEN status IN ('PENDING', 'PENDING_REVIEW') THEN 1 ELSE 0 END) as pendingCount,
                COALESCE(SUM(CASE WHEN status IN ('PENDING', 'PENDING_REVIEW') THEN amount_points ELSE 0 END), 0) as pendingAmount,
                COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN amount_points ELSE 0 END), 0) as completedTotal
         FROM deposits`
      )
      .get();

    const withdrawalStats = db
      .prepare(
        `SELECT COUNT(*) as totalCount,
                SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pendingCount,
                COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_points ELSE 0 END), 0) as pendingAmount,
                COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN amount_points ELSE 0 END), 0) as approvedTotal
         FROM withdrawals`
      )
      .get();

    const marketStats = db
      .prepare(
        `SELECT COUNT(*) as totalMarkets,
                SUM(CASE WHEN is_enabled = 1 THEN 1 ELSE 0 END) as enabledMarkets,
                SUM(CASE WHEN is_starline = 1 THEN 1 ELSE 0 END) as starlineMarkets
         FROM markets`
      )
      .get();

    const betStats = db
      .prepare(
        `SELECT COUNT(*) as totalBets,
                SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pendingBets,
                COALESCE(SUM(stake_points), 0) as totalStake,
                COALESCE(SUM(CASE WHEN status = 'WON' THEN win_points ELSE 0 END), 0) as totalPayout
         FROM bets`
      )
      .get();

    const recentAllocations = db
      .prepare(
        `SELECT a.*, adm.name as admin_name, adm.public_id as admin_public_id, adm.referral_code as admin_referral_code
         FROM admin_point_allocations a
         JOIN admin_users adm ON adm.id = a.admin_id
         ORDER BY a.id DESC
         LIMIT 10`
      )
      .all();

    const recentLedger = db
      .prepare(
        `SELECT l.*, u.name as user_name, u.public_id as user_public_id, adm.name as admin_name
         FROM ledger_entries l
         JOIN users u ON u.id = l.user_id
         LEFT JOIN admin_users adm ON adm.id = u.admin_id
         ORDER BY l.id DESC
         LIMIT 12`
      )
      .all();

    res.json({
      adminStats,
      userStats,
      depositStats,
      withdrawalStats,
      marketStats,
      betStats,
      recentAllocations,
      recentLedger,
      serverTime: getISTNow(),
    });
  });

  // 2. Paginated & Searchable Admin Directory
  router.get('/admins', (req, res) => {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || 'ALL').toUpperCase();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(50, Math.max(5, Number(req.query.pageSize) || 10));
    const offset = (page - 1) * pageSize;

    let where = `WHERE a.role = 'ADMIN'`;
    const params: unknown[] = [];

    if (q) {
      where += ` AND (a.name LIKE ? OR a.mobile LIKE ? OR a.public_id LIKE ? OR a.referral_code LIKE ?)`;
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    if (status === 'ACTIVE') {
      where += ` AND a.is_active = 1`;
    } else if (status === 'DISABLED') {
      where += ` AND a.is_active = 0`;
    }

    const totalRow = db
      .prepare(`SELECT COUNT(*) as total FROM admin_users a ${where}`)
      .get(...params) as { total: number };

    const admins = db
      .prepare(
        `SELECT a.id, a.public_id, a.name, a.mobile, a.role, a.is_active,
                a.referral_code,
                COALESCE(a.allocated_points, 0) as allocated_points,
                COALESCE(a.used_points, 0) as used_points,
                MAX(0, COALESCE(a.allocated_points, 0) - COALESCE(a.used_points, 0)) as available_points,
                COALESCE(a.min_bet_points, 10) as min_bet_points,
                COALESCE(a.max_bet_points, 50000) as max_bet_points,
                a.created_at, a.updated_at,
                (SELECT COUNT(*) FROM users u WHERE u.admin_id = a.id) as user_count
         FROM admin_users a
         ${where}
         ORDER BY a.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset);

    res.json({
      admins,
      pagination: {
        page,
        pageSize,
        total: totalRow.total,
        totalPages: Math.max(1, Math.ceil(totalRow.total / pageSize)),
      },
    });
  });

  // 3. Create Admin Account (with auto-generated unique referral code & optional initial point allocation)
  router.post('/admins', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const mobile = sanitizeMobile(req.body?.mobile);
    const password = String(req.body?.password || '');
    const defaultMinBet = getAppSetting<number>('default_min_bet_points', 10);
    const defaultMaxBet = getAppSetting<number>('default_max_bet_points', 50000);
    const minBetPoints =
      req.body?.minBetPoints !== undefined ? Math.floor(Number(req.body.minBetPoints)) : defaultMinBet;
    const maxBetPoints =
      req.body?.maxBetPoints !== undefined ? Math.floor(Number(req.body.maxBetPoints)) : defaultMaxBet;
    const initialPoints = req.body?.initialPoints !== undefined ? Math.floor(Number(req.body.initialPoints)) : 0;
    const initialNote = String(req.body?.initialNote || 'Initial point allocation on admin creation').trim();

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Admin name must be between 2 and 60 characters.' });
    }
    if (!isValidIndianMobile(mobile)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number starting with 6–9.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Admin password must be at least 8 characters long.' });
    }
    if (!Number.isInteger(minBetPoints) || minBetPoints < 1 || !Number.isInteger(maxBetPoints) || maxBetPoints < minBetPoints) {
      return res.status(400).json({ error: 'Min/Max bet limits must be valid whole numbers (max >= min).' });
    }
    if (!Number.isInteger(initialPoints) || initialPoints < 0 || initialPoints > 100_000_000) {
      return res.status(400).json({ error: 'Initial points must be a non-negative whole number.' });
    }

    try {
      const tx = db.transaction(() => {
        const exists = db.prepare(`SELECT id FROM admin_users WHERE mobile = ?`).get(mobile);
        if (exists) {
          throw new Error('MOBILE_EXISTS');
        }

        const publicId = `ADM-${crypto.randomInt(1000, 9999)}`;
        const referralCode = ensureUniqueReferralCode('PM');
        const passwordHash = hashPassword(password);
        const permissions = DEFAULT_ROLE_PERMISSIONS.ADMIN;

        const info = db
          .prepare(
            `INSERT INTO admin_users (
              public_id, name, mobile, password_hash, role, permissions_json, is_active,
              referral_code, allocated_points, used_points, min_bet_points, max_bet_points
            ) VALUES (?, ?, ?, ?, 'ADMIN', ?, 1, ?, ?, 0, ?, ?)`
          )
          .run(
            publicId,
            name,
            mobile,
            passwordHash,
            JSON.stringify(permissions),
            referralCode,
            initialPoints,
            minBetPoints,
            maxBetPoints
          );

        const adminId = Number(info.lastInsertRowid);

        if (initialPoints > 0) {
          const allocRef = generateReferenceId('ALLOC');
          db.prepare(
            `INSERT INTO admin_point_allocations (
              reference_id, admin_id, superadmin_id, superadmin_name,
              amount_points, allocated_before, allocated_after, note
            ) VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
          ).run(
            allocRef,
            adminId,
            req.adminUser!.id,
            req.adminUser!.name,
            initialPoints,
            initialPoints,
            initialNote || 'Initial point allocation'
          );
        }

        recordAuditLog({
          actorType: 'ADMIN',
          actorId: req.adminUser!.id,
          actorName: req.adminUser!.name,
          actorRole: req.adminUser!.role,
          action: 'SUPERADMIN_CREATE_ADMIN',
          targetType: 'ADMIN_USER',
          targetId: publicId,
          details: { adminId, name, mobile, referralCode, initialPoints, minBetPoints, maxBetPoints },
          ipAddress: req.ip,
        });

        return {
          id: adminId,
          publicId,
          name,
          mobile,
          referralCode,
          allocatedPoints: initialPoints,
          usedPoints: 0,
          availablePoints: initialPoints,
          minBetPoints,
          maxBetPoints,
          isActive: true,
        };
      });

      const created = tx.immediate();
      return res.status(201).json({ success: true, admin: created });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'MOBILE_EXISTS') {
        return res.status(409).json({ error: 'An admin account with this mobile number already exists.' });
      }
      console.error('[PRO MATKA] SuperAdmin create admin error:', err);
      return res.status(500).json({ error: 'Unable to create admin account.' });
    }
  });

  // 4. Edit / Enable / Disable Admin Account
  router.put('/admins/:id', (req, res) => {
    const adminId = Number(req.params.id);
    if (!Number.isInteger(adminId) || adminId <= 0) {
      return res.status(400).json({ error: 'Invalid admin ID.' });
    }

    const existing = db
      .prepare(`SELECT * FROM admin_users WHERE id = ? AND role = 'ADMIN'`)
      .get(adminId) as
      | {
          id: number;
          public_id: string;
          name: string;
          mobile: string;
          is_active: number;
          min_bet_points: number;
          max_bet_points: number;
        }
      | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const mobile = req.body?.mobile !== undefined ? sanitizeMobile(req.body.mobile) : existing.mobile;
    const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;
    const minBetPoints =
      req.body?.minBetPoints !== undefined ? Math.floor(Number(req.body.minBetPoints)) : existing.min_bet_points;
    const maxBetPoints =
      req.body?.maxBetPoints !== undefined ? Math.floor(Number(req.body.maxBetPoints)) : existing.max_bet_points;

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Admin name must be between 2 and 60 characters.' });
    }
    if (!isValidIndianMobile(mobile)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit mobile number starting with 6–9.' });
    }
    if (!Number.isInteger(minBetPoints) || minBetPoints < 1 || !Number.isInteger(maxBetPoints) || maxBetPoints < minBetPoints) {
      return res.status(400).json({ error: 'Min/Max bet limits must be valid whole numbers (max >= min).' });
    }

    if (mobile !== existing.mobile) {
      const clash = db.prepare(`SELECT id FROM admin_users WHERE mobile = ? AND id != ?`).get(mobile, adminId);
      if (clash) {
        return res.status(409).json({ error: 'Another admin account already uses this mobile number.' });
      }
    }

    db.prepare(
      `UPDATE admin_users
       SET name = ?, mobile = ?, is_active = ?, min_bet_points = ?, max_bet_points = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(name, mobile, isActive, minBetPoints, maxBetPoints, adminId);

    if (!isActive) {
      db.prepare(`DELETE FROM sessions WHERE subject_type = 'ADMIN' AND subject_id = ?`).run(adminId);
    }

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'SUPERADMIN_UPDATE_ADMIN',
      targetType: 'ADMIN_USER',
      targetId: existing.public_id,
      details: { adminId, name, mobile, isActive: Boolean(isActive), minBetPoints, maxBetPoints },
      ipAddress: req.ip,
    });

    res.json({ success: true });
  });

  // 5. Allocate Points to Admin (Atomic DB Transaction + Allocation Ledger)
  router.post('/admins/:id/allocate-points', (req, res) => {
    const adminId = Number(req.params.id);
    const amountPoints = Number(req.body?.amountPoints);
    const note = String(req.body?.note || '').trim();

    if (!Number.isInteger(adminId) || adminId <= 0) {
      return res.status(400).json({ error: 'Invalid admin ID.' });
    }
    if (!Number.isInteger(amountPoints) || amountPoints <= 0 || amountPoints > 100_000_000) {
      return res.status(400).json({ error: 'Allocation amount must be a positive whole number of points.' });
    }
    if (note.length < 3 || note.length > 240) {
      return res.status(400).json({ error: 'Please enter an allocation note (3–240 characters).' });
    }

    try {
      const tx = db.transaction(() => {
        const target = db
          .prepare(
            `SELECT id, public_id, name, role, COALESCE(allocated_points, 0) as allocated_points, COALESCE(used_points, 0) as used_points
             FROM admin_users WHERE id = ? AND role = 'ADMIN'`
          )
          .get(adminId) as
          | {
              id: number;
              public_id: string;
              name: string;
              role: string;
              allocated_points: number;
              used_points: number;
            }
          | undefined;

        if (!target) {
          throw new Error('ADMIN_NOT_FOUND');
        }

        const allocatedBefore = target.allocated_points;
        const allocatedAfter = allocatedBefore + amountPoints;
        const refId = generateReferenceId('ALLOC');

        db.prepare(
          `UPDATE admin_users SET allocated_points = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(allocatedAfter, target.id);

        db.prepare(
          `INSERT INTO admin_point_allocations (
            reference_id, admin_id, superadmin_id, superadmin_name,
            amount_points, allocated_before, allocated_after, note
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          refId,
          target.id,
          req.adminUser!.id,
          req.adminUser!.name,
          amountPoints,
          allocatedBefore,
          allocatedAfter,
          note
        );

        recordAuditLog({
          actorType: 'ADMIN',
          actorId: req.adminUser!.id,
          actorName: req.adminUser!.name,
          actorRole: req.adminUser!.role,
          action: 'SUPERADMIN_ALLOCATE_POINTS',
          targetType: 'ADMIN_USER',
          targetId: target.public_id,
          details: {
            referenceId: refId,
            adminId: target.id,
            adminName: target.name,
            amountPoints,
            allocatedBefore,
            allocatedAfter,
            note,
          },
          ipAddress: req.ip,
        });

        return {
          referenceId: refId,
          allocatedBefore,
          allocatedAfter,
          usedPoints: target.used_points,
          availablePoints: Math.max(0, allocatedAfter - target.used_points),
        };
      });

      const out = tx.immediate();
      return res.status(201).json({ success: true, allocation: out });
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'ADMIN_NOT_FOUND') {
        return res.status(404).json({ error: 'Admin account not found.' });
      }
      console.error('[PRO MATKA] Point allocation error:', err);
      return res.status(500).json({ error: 'Unable to allocate points to admin.' });
    }
  });

  // 6. Reset Admin Credentials (secure scrypt hash + immediate session revocation)
  router.post('/admins/:id/reset-credentials', (req, res) => {
    const adminId = Number(req.params.id);
    const newPassword = String(req.body?.newPassword || '');
    const reason = String(req.body?.reason || '').trim();

    if (!Number.isInteger(adminId) || adminId <= 0) {
      return res.status(400).json({ error: 'Invalid admin ID.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }
    if (reason.length < 4) {
      return res.status(400).json({ error: 'Provide a brief reason for credential reset (min 4 characters).' });
    }

    const target = db
      .prepare(`SELECT id, public_id, name, mobile, role FROM admin_users WHERE id = ? AND role = 'ADMIN'`)
      .get(adminId) as { id: number; public_id: string; name: string; mobile: string; role: string } | undefined;

    if (!target) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    const passwordHash = hashPassword(newPassword);
    const resetTx = db.transaction(() => {
      db.prepare(`UPDATE admin_users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
        passwordHash,
        target.id
      );
      db.prepare(`DELETE FROM sessions WHERE subject_type = 'ADMIN' AND subject_id = ?`).run(target.id);

      recordAuditLog({
        actorType: 'ADMIN',
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        action: 'SUPERADMIN_RESET_ADMIN_CREDENTIALS',
        targetType: 'ADMIN_USER',
        targetId: target.public_id,
        details: { adminId: target.id, adminName: target.name, mobile: target.mobile, reason },
        ipAddress: req.ip,
      });
    });
    resetTx.immediate();

    return res.json({
      success: true,
      message: `Credentials reset for ${target.name}. All active sessions for this admin have been signed out.`,
    });
  });

  // 7. Paginated Point Allocation History
  router.get('/allocations', (req, res) => {
    const q = String(req.query.q || '').trim();
    const adminId = Number(req.query.adminId || 0);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(50, Math.max(5, Number(req.query.pageSize) || 12));
    const offset = (page - 1) * pageSize;

    let where = `WHERE 1=1`;
    const params: unknown[] = [];

    if (adminId > 0) {
      where += ` AND a.admin_id = ?`;
      params.push(adminId);
    }
    if (q) {
      where += ` AND (a.reference_id LIKE ? OR a.note LIKE ? OR adm.name LIKE ? OR adm.referral_code LIKE ? OR adm.public_id LIKE ?)`;
      const like = `%${q}%`;
      params.push(like, like, like, like, like);
    }

    const totalRow = db
      .prepare(
        `SELECT COUNT(*) as total
         FROM admin_point_allocations a
         JOIN admin_users adm ON adm.id = a.admin_id
         ${where}`
      )
      .get(...params) as { total: number };

    const allocations = db
      .prepare(
        `SELECT a.*, adm.name as admin_name, adm.public_id as admin_public_id, adm.referral_code as admin_referral_code
         FROM admin_point_allocations a
         JOIN admin_users adm ON adm.id = a.admin_id
         ${where}
         ORDER BY a.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset);

    res.json({
      allocations,
      pagination: {
        page,
        pageSize,
        total: totalRow.total,
        totalPages: Math.max(1, Math.ceil(totalRow.total / pageSize)),
      },
    });
  });

  // 8. SuperAdmin Platform Configuration (Market Lockout, Bet Limits, Feature Flags, External Sync, Payout Multipliers)
  router.get('/config', (_req, res) => {
    const featureFlags = getAppSetting<{ depositsEnabled: boolean; withdrawalsEnabled: boolean }>('feature_flags', {
      depositsEnabled: true,
      withdrawalsEnabled: true,
    });
    const resultApiConfig = getResultApiConfig();
    const rates = db.prepare(`SELECT * FROM game_rates ORDER BY rowid ASC`).all();
    const markets = db
      .prepare(
        `SELECT id, slug, name, name_hi, is_starline, COALESCE(is_gali_disawar, 0) as is_gali_disawar,
                open_time, close_time, open_result_time, result_time, lock_minutes_before,
                open_bid_enabled, close_bid_enabled, is_enabled, manual_status,
                min_bet_points, max_bet_points, display_order,
                external_source_key, COALESCE(auto_sync_enabled, 0) as auto_sync_enabled,
                timing_source, timing_synced_at
         FROM markets
         ORDER BY COALESCE(is_gali_disawar, 0) ASC, is_starline ASC, display_order ASC, id ASC`
      )
      .all();

    const syncLogs = getRecentExternalSyncLogs(50);

    const pendingDraftResults = db
      .prepare(
        `SELECT mr.id, mr.market_id, m.name as market_name, mr.result_date,
                mr.open_pana, mr.open_digit, mr.close_pana, mr.close_digit, mr.jodi,
                mr.status, mr.updated_by, mr.updated_at
         FROM market_results mr
         JOIN markets m ON m.id = mr.market_id
         WHERE mr.status = 'DRAFT'
           AND m.is_starline = 0
           AND COALESCE(m.is_gali_disawar, 0) = 0
         ORDER BY mr.result_date DESC, mr.id DESC
         LIMIT 50`
      )
      .all();

    res.json({
      config: {
        defaultMinBetPoints: getAppSetting<number>('default_min_bet_points', getAppSetting<number>('min_bet_points', 10)),
        defaultMaxBetPoints: getAppSetting<number>('default_max_bet_points', getAppSetting<number>('max_bet_points', 50000)),
        defaultLockMinutesBefore: getAppSetting<number>('default_lock_minutes_before', 20),
        minDepositPoints: getAppSetting<number>('min_deposit_points', 200),
        minWithdrawalPoints: getAppSetting<number>('min_withdrawal_points', 500),
        featureFlags: {
          depositsEnabled: featureFlags.depositsEnabled !== false,
          withdrawalsEnabled: featureFlags.withdrawalsEnabled !== false,
        },
        resultApiConfig,
        resultApiKeyConfigured: isResultApiKeyConfigured(),
      },
      rates,
      markets,
      syncLogs,
      pendingDraftResults,
    });
  });

  router.put('/config', (req, res) => {
    const body = req.body || {};
    const changed: Record<string, unknown> = {};

    const currentMinBet = getAppSetting<number>('default_min_bet_points', 10);
    const currentMaxBet = getAppSetting<number>('default_max_bet_points', 50000);

    const nextMinBet =
      body.defaultMinBetPoints !== undefined ? Math.floor(Number(body.defaultMinBetPoints)) : currentMinBet;
    const nextMaxBet =
      body.defaultMaxBetPoints !== undefined ? Math.floor(Number(body.defaultMaxBetPoints)) : currentMaxBet;

    if (!Number.isInteger(nextMinBet) || nextMinBet < 1 || !Number.isInteger(nextMaxBet) || nextMaxBet < nextMinBet) {
      return res.status(400).json({ error: 'Default min/max bet limits must be valid positive whole numbers (max >= min).' });
    }

    if (body.defaultLockMinutesBefore !== undefined) {
      const lockMins = Math.floor(Number(body.defaultLockMinutesBefore));
      if (!Number.isInteger(lockMins) || lockMins < 0 || lockMins > 180) {
        return res.status(400).json({ error: 'Lockout window before result must be between 0 and 180 minutes.' });
      }
      setAppSetting('default_lock_minutes_before', lockMins, req.adminUser!.name);
      changed.defaultLockMinutesBefore = lockMins;
    }

    if (body.defaultMinBetPoints !== undefined || body.defaultMaxBetPoints !== undefined) {
      setAppSetting('default_min_bet_points', nextMinBet, req.adminUser!.name);
      setAppSetting('default_max_bet_points', nextMaxBet, req.adminUser!.name);
      setAppSetting('min_bet_points', nextMinBet, req.adminUser!.name);
      setAppSetting('max_bet_points', nextMaxBet, req.adminUser!.name);
      changed.defaultMinBetPoints = nextMinBet;
      changed.defaultMaxBetPoints = nextMaxBet;
    }

    if (body.minDepositPoints !== undefined) {
      const v = Math.floor(Number(body.minDepositPoints));
      if (!Number.isInteger(v) || v < 1) {
        return res.status(400).json({ error: 'Minimum deposit must be a positive whole number.' });
      }
      setAppSetting('min_deposit_points', v, req.adminUser!.name);
      changed.minDepositPoints = v;
    }

    if (body.minWithdrawalPoints !== undefined) {
      const v = Math.floor(Number(body.minWithdrawalPoints));
      if (!Number.isInteger(v) || v < 1) {
        return res.status(400).json({ error: 'Minimum withdrawal must be a positive whole number.' });
      }
      setAppSetting('min_withdrawal_points', v, req.adminUser!.name);
      changed.minWithdrawalPoints = v;
    }

    if (body.featureFlags && typeof body.featureFlags === 'object') {
      const nextFlags = {
        depositsEnabled: Boolean(body.featureFlags.depositsEnabled),
        withdrawalsEnabled: Boolean(body.featureFlags.withdrawalsEnabled),
      };
      setAppSetting('feature_flags', nextFlags, req.adminUser!.name);
      changed.featureFlags = nextFlags;
    }

    if (body.resultApiConfig && typeof body.resultApiConfig === 'object') {
      const currentApi = getResultApiConfig();
      const endpointUrl =
        body.resultApiConfig.endpointUrl !== undefined
          ? String(body.resultApiConfig.endpointUrl).trim()
          : currentApi.endpointUrl;
      const enabled =
        body.resultApiConfig.enabled !== undefined ? Boolean(body.resultApiConfig.enabled) : currentApi.enabled;
      const pollIntervalSec =
        body.resultApiConfig.pollIntervalSec !== undefined
          ? Math.floor(Number(body.resultApiConfig.pollIntervalSec))
          : currentApi.pollIntervalSec;
      const timezone =
        body.resultApiConfig.timezone !== undefined
          ? String(body.resultApiConfig.timezone).trim()
          : currentApi.timezone;
      const settlementMode: ExternalSettlementMode =
        body.resultApiConfig.settlementMode === 'AUTO_PUBLISH'
          ? 'AUTO_PUBLISH'
          : body.resultApiConfig.settlementMode === 'DRAFT'
          ? 'DRAFT'
          : currentApi.settlementMode;

      if (endpointUrl && !isSafeResultApiUrl(endpointUrl)) {
        return res.status(400).json({
          error: 'Source URL must be a valid public HTTP(S) URL. Localhost or private network addresses are blocked.',
        });
      }
      if (enabled && !endpointUrl) {
        return res.status(400).json({ error: 'Provide a valid source URL before enabling automated sync.' });
      }
      if (!Number.isInteger(pollIntervalSec) || pollIntervalSec < 30 || pollIntervalSec > 86400) {
        return res.status(400).json({ error: 'Poll interval must be between 30 and 86,400 seconds.' });
      }
      if (!isValidSyncTimezone(timezone)) {
        return res.status(400).json({ error: 'Timezone must be Asia/Kolkata (IST).' });
      }

      const nextApi: ResultApiConfig = {
        ...currentApi,
        enabled,
        endpointUrl,
        pollIntervalSec,
        timezone,
        settlementMode,
      };
      setAppSetting('result_api_config', nextApi, req.adminUser!.name);
      changed.resultApiConfig = { enabled, endpointUrl, pollIntervalSec, timezone, settlementMode };
    }

    // Optional inline payout multipliers update
    if (Array.isArray(body.rates) && body.rates.length > 0) {
      const updateRate = db.prepare(
        `UPDATE game_rates SET base_points = ?, payout_points = ?, is_enabled = ?, updated_by = ?, updated_at = datetime('now')
         WHERE rate_key = ?`
      );
      const txRates = db.transaction(() => {
        for (const r of body.rates) {
          const base = Number(r.base_points ?? r.basePoints);
          const payout = Number(r.payout_points ?? r.payoutPoints);
          const enabled = r.is_enabled === false || r.isEnabled === false ? 0 : 1;
          if (!Number.isInteger(base) || base <= 0 || !Number.isInteger(payout) || payout <= 0) {
            throw new Error('INVALID_RATE');
          }
          updateRate.run(base, payout, enabled, req.adminUser!.name, String(r.rate_key ?? r.rateKey));
        }
      });
      try {
        txRates.immediate();
        changed.ratesUpdated = body.rates.length;
      } catch {
        return res.status(400).json({ error: 'Payout multipliers must be positive whole numbers.' });
      }
    }

    // Optional inline market schedule, lockout, and per-market external sync mapping updates
    if (Array.isArray(body.marketUpdates) && body.marketUpdates.length > 0) {
      const lookupMkt = db.prepare(
        `SELECT id, name, is_starline, COALESCE(is_gali_disawar, 0) as is_gali_disawar FROM markets WHERE id = ?`
      );
      const updateMkt = db.prepare(
        `UPDATE markets
         SET open_time = ?, close_time = ?, open_result_time = ?, result_time = ?,
             lock_minutes_before = ?, manual_status = ?, is_enabled = ?,
             external_source_key = ?, dpboss_source_name = ?, auto_sync_enabled = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      );
      const txMkts = db.transaction(() => {
        for (const m of body.marketUpdates) {
          const id = Number(m.id);
          if (!Number.isInteger(id) || id <= 0) {
            throw new Error('INVALID_MARKET_ID');
          }
          const existing = lookupMkt.get(id) as
            | { id: number; name: string; is_starline: number; is_gali_disawar: number }
            | undefined;
          if (!existing) continue;

          const openTime = String(m.open_time ?? m.openTime ?? '').trim();
          const closeTime = String(m.close_time ?? m.closeTime ?? '').trim();
          const openResultTime = m.open_result_time ?? m.openResultTime ?? null;
          const resultTime = m.result_time ?? m.resultTime ?? null;
          const lockRaw = m.lock_minutes_before ?? m.lockMinutesBefore;
          const lockMins =
            lockRaw === null || lockRaw === '' || lockRaw === undefined
              ? null
              : Math.max(0, Math.min(180, Math.floor(Number(lockRaw))));
          const manualStatus = ['AUTO', 'OPEN', 'CLOSED'].includes(String(m.manual_status ?? m.manualStatus))
            ? String(m.manual_status ?? m.manualStatus)
            : 'AUTO';
          const isEnabled = m.is_enabled === false || m.isEnabled === false || m.is_enabled === 0 ? 0 : 1;

          if (!/^\d{2}:\d{2}$/.test(openTime) || !/^\d{2}:\d{2}$/.test(closeTime)) {
            throw new Error('INVALID_MARKET_TIME');
          }

          const isExcludedFromExternalSync = Boolean(existing.is_starline || existing.is_gali_disawar);
          if (!isExcludedFromExternalSync && !isValidOpenBeforeClose(openTime, closeTime)) {
            throw new Error(`INVALID_OPEN_CLOSE_ORDER:${existing.name}`);
          }

          const rawExternalKey = String(m.external_source_key ?? m.externalSourceKey ?? '')
            .trim()
            .toUpperCase();
          const requestedAutoSync = Boolean(
            m.auto_sync_enabled === true ||
              m.auto_sync_enabled === 1 ||
              m.autoSyncEnabled === true ||
              m.autoSyncEnabled === 1
          );

          // Strictly forbid external auto-sync on Starline and Gali Disawar markets
          if (isExcludedFromExternalSync && requestedAutoSync) {
            throw new Error(`EXCLUDED_MARKET_SYNC:${existing.name}`);
          }

          const externalSourceKey = isExcludedFromExternalSync ? null : rawExternalKey || null;
          if (!isExcludedFromExternalSync && requestedAutoSync && !externalSourceKey) {
            throw new Error(`MISSING_EXTERNAL_KEY:${existing.name}`);
          }
          const autoSyncEnabled = isExcludedFromExternalSync ? 0 : requestedAutoSync ? 1 : 0;

          updateMkt.run(
            openTime,
            closeTime,
            openResultTime ? String(openResultTime).trim() : null,
            resultTime ? String(resultTime).trim() : null,
            lockMins,
            manualStatus,
            isEnabled,
            externalSourceKey,
            externalSourceKey,
            autoSyncEnabled,
            id
          );
        }
      });
      try {
        txMkts.immediate();
        changed.marketsUpdated = body.marketUpdates.length;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.startsWith('INVALID_OPEN_CLOSE_ORDER:')) {
          return res.status(400).json({
            error: `Open time must be earlier than close time for ${msg.split(':')[1]}.`,
          });
        }
        if (msg.startsWith('EXCLUDED_MARKET_SYNC:')) {
          return res.status(400).json({
            error: `External sync cannot be enabled for ${msg.split(':')[1]} (Starline and Gali Disawar markets are strictly admin-managed).`,
          });
        }
        if (msg.startsWith('MISSING_EXTERNAL_KEY:')) {
          return res.status(400).json({
            error: `Set an External Source Key for ${msg.split(':')[1]} before enabling Auto-Sync.`,
          });
        }
        return res.status(400).json({ error: 'Invalid market schedule format (use HH:MM 24-hour times).' });
      }
    }

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'SUPERADMIN_UPDATE_PLATFORM_CONFIG',
      targetType: 'PLATFORM_CONFIG',
      targetId: 'GLOBAL',
      details: changed,
      ipAddress: req.ip,
    });

    return res.json({ success: true });
  });

  // 9. Trigger External Market Timing & Result Sync Immediately
  router.post('/result-api/sync', async (req, res) => {
    const outcome = await pollResultApiOnce({
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      actorType: 'ADMIN',
      ipAddress: req.ip,
    });
    const statusCode = outcome.rateLimited ? 429 : outcome.ok ? 200 : outcome.status === 'UNAVAILABLE' ? 503 : 400;
    res.status(statusCode).json(outcome);
  });

  // 9b. One-Click Verify & Publish for a Synced DRAFT Main Market Result
  router.post('/result-api/drafts/:id/publish', (req, res) => {
    const resultId = Number(req.params.id);
    if (!Number.isInteger(resultId) || resultId <= 0) {
      return res.status(400).json({ error: 'Invalid draft result ID.' });
    }

    const row = db
      .prepare(
        `SELECT mr.id, mr.status, m.is_starline, COALESCE(m.is_gali_disawar, 0) as is_gali_disawar
         FROM market_results mr
         JOIN markets m ON m.id = mr.market_id
         WHERE mr.id = ?`
      )
      .get(resultId) as
      | { id: number; status: string; is_starline: number; is_gali_disawar: number }
      | undefined;

    if (!row) {
      return res.status(404).json({ error: 'Draft result not found.' });
    }
    if (row.is_starline || row.is_gali_disawar) {
      return res.status(400).json({ error: 'Starline and Gali Disawar results are managed in their dedicated Admin sections.' });
    }
    if (row.status === 'PUBLISHED') {
      return res.status(409).json({ error: 'This result is already published and settled.' });
    }

    try {
      const settlement = publishAndSettleResult({
        resultId,
        actorId: req.adminUser!.id,
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        actorType: 'ADMIN',
        ipAddress: req.ip,
      });
      return res.json({ ok: true, settlement });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to publish draft result.';
      return res.status(400).json({ ok: false, error: msg });
    }
  });

  // 10. Auto-creating markets from external sites is strictly disabled by policy
  router.post('/markets/import-dpboss', (_req, res) => {
    return res.status(403).json({
      ok: false,
      error:
        'Auto-creating markets from external sites is disabled. Only existing configured Main Markets with Auto-Sync enabled and a mapped External Source Key may be synced.',
    });
  });

  return router;
}
