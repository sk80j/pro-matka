import express, { type Request, type Response, type NextFunction } from 'express';
import { db, getAppSetting, recordAuditLog } from '../db.ts';
import { hasAdminPermission, isSuperAdminRole } from '../security.ts';
import { previewSettlement, publishAndSettleResult } from '../settlement.ts';
import { emitLiveResultUpdate } from '../liveResultEvents.ts';
import { persistDomainsToPostgres } from '../../src/db/pgPersistence.ts';
import {
  GALI_DISAWAR_ALLOWED_GAMES,
  GALI_DISAWAR_ALLOWED_GAME_LABELS,
  getActiveMarketCycleIST,
  getISTNow,
} from '../../src/shared/matkaRules.ts';
import { requireAdminAuth } from './adminRoutes.ts';

const GLDS_ALLOWED_GAMES_JSON = JSON.stringify(GALI_DISAWAR_ALLOWED_GAMES);

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TWO_DIGIT_REGEX = /^\d{2}$/;

function normalizeGameName(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function canonicalGldsKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyGldsName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `glds-${base || 'game'}`;
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function requireGaliDisawarAdmin(req: Request, res: Response, next: NextFunction) {
  const adm = req.adminUser;
  if (!adm) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  const allowed =
    isSuperAdminRole(adm.role) ||
    adm.role === 'ADMIN' ||
    hasAdminPermission(adm.role, adm.permissions, 'manage_markets') ||
    hasAdminPermission(adm.role, adm.permissions, 'manage_results');

  if (!allowed) {
    return res.status(403).json({
      error: 'Access denied. Only Admin or SuperAdmin can manage Gali Disawar (GL-DS).',
    });
  }
  return next();
}

export function createGaliDisawarAdminRouter() {
  const router = express.Router();

  // Strictly enforce Admin / SuperAdmin authentication and role checks on every GL-DS admin route
  router.use(requireAdminAuth, requireGaliDisawarAdmin);

  // 1. Overview: All GL-DS games, selected-date status, recent results, and immutable audit/correction history
  router.get('/overview', (req, res) => {
    const serverDate = getActiveMarketCycleIST(getAppSetting<string>('auto_result_schedule_time', '01:00')).marketDate;
    const rawDate = String(req.query.date || serverDate).trim();
    const targetDate = isValidCalendarDate(rawDate) ? rawDate : serverDate;

    const gamesRows = db
      .prepare(
        `SELECT id, slug, name, name_hi, open_time, close_time, result_time,
                is_enabled, manual_status, min_bet_points, max_bet_points,
                display_order, created_at, updated_at
         FROM markets
         WHERE COALESCE(is_gali_disawar, 0) = 1
           AND COALESCE(is_archived, 0) = 0
         ORDER BY display_order ASC, id ASC`
      )
      .all() as Array<{
      id: number;
      slug: string;
      name: string;
      name_hi: string;
      open_time: string;
      close_time: string;
      result_time: string | null;
      is_enabled: number;
      manual_status: string;
      min_bet_points: number;
      max_bet_points: number;
      display_order: number;
      created_at: string;
      updated_at: string;
    }>;

    const dateResultStmt = db.prepare(
      `SELECT id, result_date, jodi, status, updated_by, updated_at, published_by, published_at
       FROM market_results
       WHERE market_id = ? AND result_date = ?
       LIMIT 1`
    );

    const latestPublishedStmt = db.prepare(
      `SELECT id, result_date, jodi, status, updated_by, updated_at, published_by, published_at
       FROM market_results
       WHERE market_id = ? AND status = 'PUBLISHED' AND jodi IS NOT NULL
       ORDER BY result_date DESC, id DESC
       LIMIT 1`
    );

    const games = gamesRows.map((g) => {
      const dateRes = dateResultStmt.get(g.id, targetDate) as
        | {
            id: number;
            result_date: string;
            jodi: string | null;
            status: string;
            updated_by: string | null;
            updated_at: string;
            published_by: string | null;
            published_at: string | null;
          }
        | undefined;

      const latestPub = latestPublishedStmt.get(g.id) as
        | {
            id: number;
            result_date: string;
            jodi: string | null;
            status: string;
            updated_by: string | null;
            updated_at: string;
            published_by: string | null;
            published_at: string | null;
          }
        | undefined;

      const dateStatus: 'PENDING' | 'PUBLISHED' =
        dateRes && dateRes.status === 'PUBLISHED' && dateRes.jodi && TWO_DIGIT_REGEX.test(dateRes.jodi)
          ? 'PUBLISHED'
          : 'PENDING';

      return {
        id: g.id,
        slug: g.slug,
        name: g.name,
        nameHi: g.name_hi,
        openTime: g.open_time || '',
        closeTime: g.close_time || '',
        resultTime: g.result_time || g.close_time || '',
        hasTimingSet: HHMM_REGEX.test(g.open_time || '') && HHMM_REGEX.test(g.close_time || ''),
        isEnabled: Boolean(g.is_enabled),
        manualStatus: g.manual_status,
        displayOrder: g.display_order,
        allowedGames: [...GALI_DISAWAR_ALLOWED_GAME_LABELS],
        createdAt: g.created_at,
        updatedAt: g.updated_at,
        selectedDateResult: {
          date: targetDate,
          status: dateStatus,
          resultValue: dateStatus === 'PUBLISHED' ? dateRes!.jodi : null,
          updatedBy: dateRes?.updated_by || dateRes?.published_by || null,
          updatedAt: dateRes?.updated_at || null,
          publishedAt: dateRes?.published_at || null,
          hasRecord: Boolean(dateRes),
        },
        latestPublishedResult: latestPub
          ? {
              date: latestPub.result_date,
              resultValue: latestPub.jodi,
              updatedBy: latestPub.updated_by || latestPub.published_by || null,
              updatedAt: latestPub.updated_at,
              publishedAt: latestPub.published_at,
            }
          : null,
      };
    });

    const results = db
      .prepare(
        `SELECT r.id, r.market_id, m.name as market_name, r.result_date, r.jodi,
                r.open_digit, r.close_digit, r.status, r.updated_by, r.updated_at,
                r.published_by, r.published_at
         FROM market_results r
         JOIN markets m ON m.id = r.market_id
         WHERE COALESCE(m.is_gali_disawar, 0) = 1
         ORDER BY r.result_date DESC, r.updated_at DESC, r.id DESC
         LIMIT 100`
      )
      .all() as Array<{
      id: number;
      market_id: number;
      market_name: string;
      result_date: string;
      jodi: string | null;
      open_digit: string | null;
      close_digit: string | null;
      status: string;
      updated_by: string | null;
      updated_at: string;
      published_by: string | null;
      published_at: string | null;
    }>;

    const history = db
      .prepare(
        `SELECT id, market_id, market_name, result_date, action,
                previous_status, new_status, previous_result, new_result,
                note, admin_id, admin_name, admin_role, created_at
         FROM gali_result_history
         ORDER BY id DESC
         LIMIT 150`
      )
      .all();

    return res.json({
      serverDate,
      selectedDate: targetDate,
      games,
      results: results.map((r) => ({
        id: r.id,
        marketId: r.market_id,
        marketName: r.market_name,
        resultDate: r.result_date,
        status: r.status === 'PUBLISHED' && r.jodi && TWO_DIGIT_REGEX.test(r.jodi) ? 'PUBLISHED' : 'PENDING',
        resultValue: r.status === 'PUBLISHED' && r.jodi && TWO_DIGIT_REGEX.test(r.jodi) ? r.jodi : null,
        leftDigit: r.jodi && TWO_DIGIT_REGEX.test(r.jodi) ? r.jodi[0] : r.open_digit,
        rightDigit: r.jodi && TWO_DIGIT_REGEX.test(r.jodi) ? r.jodi[1] : r.close_digit,
        updatedBy: r.updated_by || r.published_by || 'Admin',
        updatedAt: r.updated_at,
        publishedAt: r.published_at,
      })),
      history,
    });
  });

  // 2. Add a new Gali Disawar (GL-DS) game
  router.post('/games', (req, res) => {
    const name = normalizeGameName(req.body?.name).toUpperCase();
    const nameHi = normalizeGameName(req.body?.nameHi || name);
    const openTime = String(req.body?.openTime ?? '').trim();
    const closeTime = String(req.body?.closeTime ?? '').trim();
    const resultTime = String(req.body?.resultTime ?? closeTime).trim();
    const manualStatus = String(req.body?.manualStatus || 'AUTO').toUpperCase();
    const isEnabled = req.body?.isEnabled === undefined ? true : Boolean(req.body.isEnabled);

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Game name must be between 2 and 60 characters.' });
    }
    if (openTime && !HHMM_REGEX.test(openTime)) {
      return res.status(400).json({ error: 'Open Time must be in valid HH:MM format.' });
    }
    if (closeTime && !HHMM_REGEX.test(closeTime)) {
      return res.status(400).json({ error: 'Close Time must be in valid HH:MM format.' });
    }
    if (resultTime && !HHMM_REGEX.test(resultTime)) {
      return res.status(400).json({ error: 'Enter a valid Result Time in HH:MM format.' });
    }
    if (!['AUTO', 'OPEN', 'CLOSED'].includes(manualStatus)) {
      return res.status(400).json({ error: 'Invalid game status mode.' });
    }

    const hasBothTimes = HHMM_REGEX.test(openTime) && HHMM_REGEX.test(closeTime);
    const timingSource = hasBothTimes ? 'ADMIN_GLDS' : null;

    const canon = canonicalGldsKey(name);
    if (!canon) {
      return res.status(400).json({ error: 'Enter a valid game name.' });
    }

    // Strict duplicate check among existing GL-DS games
    const existingGlds = db
      .prepare(`SELECT id, name FROM markets WHERE COALESCE(is_gali_disawar, 0) = 1`)
      .all() as Array<{ id: number; name: string }>;
    const duplicate = existingGlds.find((g) => canonicalGldsKey(g.name) === canon);
    if (duplicate) {
      return res.status(409).json({
        error: `A Gali Disawar game named "${duplicate.name}" already exists. Duplicate games are not allowed.`,
      });
    }

    // Generate unique slug prefixed with glds-
    const baseSlug = slugifyGldsName(name);
    const existingSlugs = new Set(
      (db.prepare(`SELECT slug FROM markets`).all() as Array<{ slug: string }>).map((r) =>
        r.slug.toLowerCase()
      )
    );
    let slug = baseSlug;
    let suffix = 2;
    while (existingSlugs.has(slug.toLowerCase())) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }

    const maxOrderRow = db
      .prepare(`SELECT COALESCE(MAX(display_order), 500) as m FROM markets WHERE COALESCE(is_gali_disawar, 0) = 1`)
      .get() as { m: number };
    const requestedOrder = Number(req.body?.displayOrder);
    const displayOrder =
      Number.isInteger(requestedOrder) && requestedOrder >= 1 && requestedOrder <= 9999
        ? requestedOrder
        : Math.max(501, Number(maxOrderRow.m) + 1);

    const defaultMaxBet = getAppSetting<number>('default_max_bet_points', 50000);

    const info = db
      .prepare(
        `INSERT INTO markets (
          slug, name, name_hi, is_starline, is_gali_disawar, open_time, close_time, result_time,
          timing_source, open_bid_enabled, close_bid_enabled, is_enabled, manual_status,
          min_bet_points, max_bet_points, display_order, allowed_games_json,
          creation_source, is_archived
        ) VALUES (?, ?, ?, 0, 1, ?, ?, ?, ?, 1, 1, ?, ?, 10, ?, ?, ?, 'ADMIN', 0)`
      )
      .run(
        slug,
        name,
        nameHi || name,
        openTime,
        closeTime,
        resultTime || closeTime || null,
        timingSource,
        isEnabled ? 1 : 0,
        manualStatus,
        defaultMaxBet,
        displayOrder,
        GLDS_ALLOWED_GAMES_JSON
      );

    const newId = Number(info.lastInsertRowid);

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'GLDS_CREATE_GAME',
      targetType: 'GLDS_GAME',
      targetId: newId,
      details: {
        name,
        openTime,
        closeTime,
        resultTime: resultTime || closeTime || null,
        hasTimingSet: hasBothTimes,
        isEnabled,
        manualStatus,
        creationSource: 'ADMIN',
      },
      ipAddress: req.ip,
    });

    void persistDomainsToPostgres(['markets', 'logs']);

    emitLiveResultUpdate({
      resultId: 0,
      marketId: newId,
      marketName: name,
      isStarline: false,
      resultDate: getActiveMarketCycleIST(getAppSetting<string>('auto_result_schedule_time', '01:00')).marketDate,
      openPana: null,
      closePana: null,
      resultDisplay: hasBothTimes ? 'Pending' : 'Timing not set',
      publishedAt: new Date().toISOString(),
    });

    return res.status(201).json({
      success: true,
      gameId: newId,
      hasTimingSet: hasBothTimes,
      message: hasBothTimes
        ? `${name} added to Gali Disawar (GL-DS).`
        : `${name} added. It will show "Timing not set" and stay inactive until both Open and Close times are saved.`,
    });
  });

  // 3. Edit or Enable/Disable an existing GL-DS game (strictly isolated from Main Markets & Starline)
  router.patch('/games/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid GL-DS game ID.' });
    }

    const existing = db
      .prepare(
        `SELECT id, name, name_hi, open_time, close_time, result_time, is_enabled, manual_status, display_order
         FROM markets
         WHERE id = ? AND COALESCE(is_gali_disawar, 0) = 1`
      )
      .get(id) as
      | {
          id: number;
          name: string;
          name_hi: string;
          open_time: string;
          close_time: string;
          result_time: string | null;
          is_enabled: number;
          manual_status: string;
          display_order: number;
        }
      | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'Gali Disawar game not found.' });
    }

    const nextName =
      req.body?.name !== undefined ? normalizeGameName(req.body.name).toUpperCase() : existing.name;
    const nextNameHi =
      req.body?.nameHi !== undefined ? normalizeGameName(req.body.nameHi) || nextName : existing.name_hi;
    const nextOpenTime =
      req.body?.openTime !== undefined ? String(req.body.openTime ?? '').trim() : existing.open_time || '';
    const nextCloseTime =
      req.body?.closeTime !== undefined ? String(req.body.closeTime ?? '').trim() : existing.close_time || '';
    const nextResultTime =
      req.body?.resultTime !== undefined
        ? String(req.body.resultTime ?? '').trim() || nextCloseTime
        : existing.result_time || nextCloseTime;
    const nextManualStatus =
      req.body?.manualStatus !== undefined
        ? String(req.body.manualStatus).toUpperCase()
        : existing.manual_status;
    const nextIsEnabled =
      req.body?.isEnabled !== undefined ? (req.body.isEnabled ? 1 : 0) : existing.is_enabled;
    const nextDisplayOrder =
      req.body?.displayOrder !== undefined &&
      Number.isInteger(Number(req.body.displayOrder)) &&
      Number(req.body.displayOrder) >= 1
        ? Number(req.body.displayOrder)
        : existing.display_order;

    if (nextName.length < 2 || nextName.length > 60) {
      return res.status(400).json({ error: 'Game name must be between 2 and 60 characters.' });
    }
    if (nextOpenTime && !HHMM_REGEX.test(nextOpenTime)) {
      return res.status(400).json({ error: 'Open time must be in valid HH:MM format.' });
    }
    if (nextCloseTime && !HHMM_REGEX.test(nextCloseTime)) {
      return res.status(400).json({ error: 'Close time must be in valid HH:MM format.' });
    }
    if (nextResultTime && !HHMM_REGEX.test(nextResultTime)) {
      return res.status(400).json({ error: 'Result time must be in valid HH:MM format.' });
    }
    if (!['AUTO', 'OPEN', 'CLOSED'].includes(nextManualStatus)) {
      return res.status(400).json({ error: 'Invalid status mode.' });
    }

    const hasBothTimes = HHMM_REGEX.test(nextOpenTime) && HHMM_REGEX.test(nextCloseTime);
    const nextTimingSource = hasBothTimes ? 'ADMIN_GLDS' : null;

    // Prevent renaming into an existing duplicate GL-DS game
    const canon = canonicalGldsKey(nextName);
    const otherGlds = db
      .prepare(`SELECT id, name FROM markets WHERE COALESCE(is_gali_disawar, 0) = 1 AND id != ?`)
      .all(id) as Array<{ id: number; name: string }>;
    const dup = otherGlds.find((g) => canonicalGldsKey(g.name) === canon);
    if (dup) {
      return res.status(409).json({
        error: `Another Gali Disawar game named "${dup.name}" already exists.`,
      });
    }

    db.prepare(
      `UPDATE markets
       SET name = ?, name_hi = ?, open_time = ?, close_time = ?, result_time = ?,
           timing_source = ?, is_enabled = ?, manual_status = ?, display_order = ?,
           allowed_games_json = ?, updated_at = datetime('now')
       WHERE id = ? AND COALESCE(is_gali_disawar, 0) = 1`
    ).run(
      nextName,
      nextNameHi,
      nextOpenTime,
      nextCloseTime,
      nextResultTime || null,
      nextTimingSource,
      nextIsEnabled,
      nextManualStatus,
      nextDisplayOrder,
      GLDS_ALLOWED_GAMES_JSON,
      id
    );

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: req.adminUser!.id,
      actorName: req.adminUser!.name,
      actorRole: req.adminUser!.role,
      action: 'GLDS_UPDATE_GAME',
      targetType: 'GLDS_GAME',
      targetId: id,
      details: {
        previous: {
          name: existing.name,
          openTime: existing.open_time,
          closeTime: existing.close_time,
          resultTime: existing.result_time,
          isEnabled: Boolean(existing.is_enabled),
          manualStatus: existing.manual_status,
        },
        next: {
          name: nextName,
          openTime: nextOpenTime,
          closeTime: nextCloseTime,
          resultTime: nextResultTime || null,
          hasTimingSet: hasBothTimes,
          isEnabled: Boolean(nextIsEnabled),
          manualStatus: nextManualStatus,
        },
      },
      ipAddress: req.ip,
    });

    emitLiveResultUpdate({
      resultId: 0,
      marketId: id,
      marketName: nextName,
      isStarline: false,
      resultDate: getISTNow().dateStr,
      openPana: null,
      closePana: null,
      resultDisplay: !hasBothTimes ? 'Timing not set' : nextIsEnabled ? 'Updated' : 'Disabled',
      publishedAt: new Date().toISOString(),
    });

    return res.json({ success: true, message: `${nextName} updated successfully.` });
  });

  // Helper to validate result payload for both preview and save
  function validateResultPayload(body: Record<string, unknown>) {
    const marketId = Number(body?.marketId);
    const resultDate = String(body?.resultDate || getISTNow().dateStr).trim();
    const status = String(body?.status || '').toUpperCase(); // PENDING | PUBLISHED
    const rawValue = String(body?.resultValue ?? '').trim();
    const note = String(body?.note || '').trim().slice(0, 240);

    if (!Number.isInteger(marketId) || marketId <= 0) {
      return { ok: false as const, error: 'Please select a valid Gali Disawar game.', statusCode: 400 as const };
    }
    if (!isValidCalendarDate(resultDate)) {
      return { ok: false as const, error: 'Please select a valid date (YYYY-MM-DD).', statusCode: 400 as const };
    }
    if (status !== 'PENDING' && status !== 'PUBLISHED') {
      return { ok: false as const, error: 'Result status must be Loading/Pending or Final Result.', statusCode: 400 as const };
    }

    const market = db
      .prepare(
        `SELECT id, name, is_enabled, COALESCE(is_gali_disawar, 0) as is_gali_disawar
         FROM markets
         WHERE id = ? AND COALESCE(is_gali_disawar, 0) = 1`
      )
      .get(marketId) as
      | { id: number; name: string; is_enabled: number; is_gali_disawar: number }
      | undefined;

    if (!market) {
      return { ok: false as const, error: 'Selected game is not a valid Gali Disawar (GL-DS) game.', statusCode: 404 as const };
    }

    let resultValue: string | null = null;
    if (status === 'PUBLISHED') {
      if (!TWO_DIGIT_REGEX.test(rawValue)) {
        return {
          ok: false as const,
          error: 'Final GL-DS result must be an exact 2-digit number between 00 and 99 (e.g., 41).',
          statusCode: 400 as const,
        };
      }
      resultValue = rawValue;
    }

    const existing = db
      .prepare(
        `SELECT id, jodi, status, updated_by, updated_at, published_at
         FROM market_results
         WHERE market_id = ? AND result_date = ?`
      )
      .get(market.id, resultDate) as
      | {
          id: number;
          jodi: string | null;
          status: string;
          updated_by: string | null;
          updated_at: string;
          published_at: string | null;
        }
      | undefined;

    const prevStatus: 'PENDING' | 'PUBLISHED' | null = !existing
      ? null
      : existing.status === 'PUBLISHED' && existing.jodi && TWO_DIGIT_REGEX.test(existing.jodi)
      ? 'PUBLISHED'
      : 'PENDING';
    const prevResult = prevStatus === 'PUBLISHED' ? existing!.jodi : null;

    // Prevent duplicate identical entry
    if (prevStatus === status && prevResult === resultValue) {
      return {
        ok: false as const,
        error:
          status === 'PUBLISHED'
            ? `Duplicate result: ${market.name} (${resultDate}) already has final result ${resultValue}.`
            : `Duplicate entry: ${market.name} (${resultDate}) is already marked as Loading / Pending.`,
        statusCode: 409 as const,
      };
    }

    const action: 'SET_PENDING' | 'PUBLISH' | 'CORRECTION' =
      prevStatus === 'PUBLISHED'
        ? 'CORRECTION'
        : status === 'PUBLISHED'
        ? 'PUBLISH'
        : 'SET_PENDING';

    return {
      ok: true as const,
      market,
      resultDate,
      status: status as 'PENDING' | 'PUBLISHED',
      resultValue,
      note,
      existing,
      prevStatus,
      prevResult,
      action,
    };
  }

  // 4. Preview result before confirmation modal
  router.post('/results/preview', (req, res) => {
    const check = validateResultPayload(req.body || {});
    if (!check.ok) {
      return res.status(check.statusCode).json({ error: check.error });
    }

    const settlementPreview =
      check.status === 'PUBLISHED' && check.resultValue
        ? previewSettlement({
            marketId: check.market.id,
            resultDate: check.resultDate,
            openPana: null,
            closePana: null,
            jodi: check.resultValue,
          })
        : null;

    return res.json({
      marketId: check.market.id,
      marketName: check.market.name,
      resultDate: check.resultDate,
      action: check.action,
      previousStatus: check.prevStatus,
      previousResult: check.prevResult,
      newStatus: check.status,
      newResult: check.resultValue,
      leftDigit: check.resultValue ? check.resultValue[0] : null,
      rightDigit: check.resultValue ? check.resultValue[1] : null,
      affectedBetCount: settlementPreview?.affectedBetCount ?? 0,
      winningBetCount: settlementPreview?.winningBetCount ?? 0,
      totalPayoutPoints: settlementPreview?.totalPayoutPoints ?? 0,
    });
  });

  // 5. Save / Publish / Update GL-DS result (preserves old audit records, never deletes history)
  router.post('/results', (req, res) => {
    if (req.body?.confirmed !== true) {
      return res.status(400).json({ error: 'Please confirm the result details before saving.' });
    }

    const check = validateResultPayload(req.body || {});
    if (!check.ok) {
      return res.status(check.statusCode).json({ error: check.error });
    }

    const admin = req.adminUser!;
    const leftDigit = check.resultValue ? check.resultValue[0] : null;
    const rightDigit = check.resultValue ? check.resultValue[1] : null;

    let resultRowId: number;
    let settledCount = 0;
    let totalPayoutPoints = 0;

    if (check.status === 'PENDING') {
      const tx = db.transaction(() => {
        if (check.existing) {
          db.prepare(
            `UPDATE market_results
             SET open_pana = NULL, open_digit = NULL, close_pana = NULL, close_digit = NULL, jodi = NULL,
                 status = 'DRAFT', updated_by = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(admin.name, check.existing.id);
          resultRowId = check.existing.id;
        } else {
          const info = db
            .prepare(
              `INSERT INTO market_results (
                market_id, result_date, open_pana, open_digit, close_pana, close_digit, jodi,
                status, created_by, updated_by
              ) VALUES (?, ?, NULL, NULL, NULL, NULL, NULL, 'DRAFT', ?, ?)`
            )
            .run(check.market.id, check.resultDate, admin.name, admin.name);
          resultRowId = Number(info.lastInsertRowid);
        }

        // Immutable audit record in gali_result_history (never deletes previous entries)
        db.prepare(
          `INSERT INTO gali_result_history (
            market_id, market_name, result_date, action,
            previous_status, new_status, previous_result, new_result,
            note, admin_id, admin_name, admin_role, ip_address
          ) VALUES (?, ?, ?, ?, ?, 'PENDING', ?, NULL, ?, ?, ?, ?, ?)`
        ).run(
          check.market.id,
          check.market.name,
          check.resultDate,
          check.action,
          check.prevStatus,
          check.prevResult,
          check.note || null,
          admin.id,
          admin.name,
          admin.role,
          req.ip || null
        );
      });
      tx.immediate();

      recordAuditLog({
        actorType: 'ADMIN',
        actorId: admin.id,
        actorName: admin.name,
        actorRole: admin.role,
        action: check.action === 'CORRECTION' ? 'GLDS_RESULT_CORRECTION' : 'GLDS_RESULT_SET_PENDING',
        targetType: 'GLDS_RESULT',
        targetId: resultRowId!,
        details: {
          marketId: check.market.id,
          marketName: check.market.name,
          resultDate: check.resultDate,
          previousResult: check.prevResult,
          newStatus: 'PENDING',
          note: check.note || null,
        },
        ipAddress: req.ip,
      });

      emitLiveResultUpdate({
        resultId: resultRowId!,
        marketId: check.market.id,
        marketName: check.market.name,
        isStarline: false,
        resultDate: check.resultDate,
        openPana: null,
        closePana: null,
        resultDisplay: 'Loading...',
        publishedAt: new Date().toISOString(),
      });
    } else {
      // Final 2-digit GL-DS result -> upsert market_results, settle pending bets, and write immutable history
      const upsertTx = db.transaction(() => {
        if (check.existing) {
          db.prepare(
            `UPDATE market_results
             SET open_pana = NULL, open_digit = ?, close_pana = NULL, close_digit = ?, jodi = ?,
                 updated_by = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(leftDigit, rightDigit, check.resultValue, admin.name, check.existing.id);
          resultRowId = check.existing.id;
        } else {
          const info = db
            .prepare(
              `INSERT INTO market_results (
                market_id, result_date, open_pana, open_digit, close_pana, close_digit, jodi,
                status, created_by, updated_by
              ) VALUES (?, ?, NULL, ?, NULL, ?, ?, 'DRAFT', ?, ?)`
            )
            .run(
              check.market.id,
              check.resultDate,
              leftDigit,
              rightDigit,
              check.resultValue,
              admin.name,
              admin.name
            );
          resultRowId = Number(info.lastInsertRowid);
        }
      });
      upsertTx.immediate();

      const settlement = publishAndSettleResult({
        resultId: resultRowId!,
        actorId: admin.id,
        actorName: admin.name,
        actorRole: admin.role,
        actorType: 'ADMIN',
        ipAddress: req.ip,
      });
      settledCount = settlement.affectedBetCount;
      totalPayoutPoints = settlement.totalPayoutPoints;

      // Record immutable history row (never deletes previous entries)
      db.prepare(
        `INSERT INTO gali_result_history (
          market_id, market_name, result_date, action,
          previous_status, new_status, previous_result, new_result,
          note, admin_id, admin_name, admin_role, ip_address
        ) VALUES (?, ?, ?, ?, ?, 'PUBLISHED', ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        check.market.id,
        check.market.name,
        check.resultDate,
        check.action,
        check.prevStatus,
        check.prevResult,
        check.resultValue,
        check.note || null,
        admin.id,
        admin.name,
        admin.role,
        req.ip || null
      );

      recordAuditLog({
        actorType: 'ADMIN',
        actorId: admin.id,
        actorName: admin.name,
        actorRole: admin.role,
        action: check.action === 'CORRECTION' ? 'GLDS_RESULT_CORRECTION' : 'GLDS_RESULT_PUBLISH',
        targetType: 'GLDS_RESULT',
        targetId: resultRowId!,
        details: {
          marketId: check.market.id,
          marketName: check.market.name,
          resultDate: check.resultDate,
          previousResult: check.prevResult,
          newResult: check.resultValue,
          leftDigit,
          rightDigit,
          settledBets: settledCount,
          totalPayoutPoints,
          note: check.note || null,
        },
        ipAddress: req.ip,
      });
    }

    return res.json({
      success: true,
      action: check.action,
      marketName: check.market.name,
      resultDate: check.resultDate,
      status: check.status,
      resultValue: check.resultValue,
      settledBets: settledCount,
      totalPayoutPoints,
      message:
        check.status === 'PUBLISHED'
          ? `${check.market.name} (${check.resultDate}) result ${check.resultValue} saved and published.`
          : `${check.market.name} (${check.resultDate}) set to Loading / Pending.`,
    });
  });

  return router;
}
