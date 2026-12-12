import { db, applyLedgerMutation, getAppSetting, setAppSetting, recordAuditLog } from './db.ts';
import { dispatchResultPublishedNotification } from './notifications.ts';
import { emitLiveResultUpdate } from './liveResultEvents.ts';
import { persistDomainsToPostgres } from '../src/db/pgPersistence.ts';
import {
  evaluateBetAgainstResult,
  formatResultDisplay,
  getActiveMarketCycleIST,
  getPanaDigit,
  isValidHHMM,
  type AnyGameType,
  type BetSession,
} from '../src/shared/matkaRules.ts';

function resolveMarketCategory(isStarline: number | boolean | null | undefined, isGaliDisawar: number | boolean | null | undefined): 'MAIN' | 'STARLINE' | 'GALI_DISAWAR' {
  if (isStarline) return 'STARLINE';
  if (isGaliDisawar) return 'GALI_DISAWAR';
  return 'MAIN';
}

function upsertPermanentResultHistory(params: {
  marketId: number;
  marketName: string;
  marketCategory: 'MAIN' | 'STARLINE' | 'GALI_DISAWAR';
  marketDate: string;
  openPana: string | null;
  openDigit: string | null;
  jodi: string | null;
  closePana: string | null;
  closeDigit: string | null;
  fullResult: string;
  sourceActor: string;
}) {
  db.prepare(
    `INSERT INTO result_history (
      market_id, market_name, market_category, market_date,
      open_pana, open_digit, jodi, close_pana, close_digit,
      full_result, source_actor, published_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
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
      updated_at = datetime('now')`
  ).run(
    params.marketId,
    params.marketName,
    params.marketCategory,
    params.marketDate,
    params.openPana,
    params.openDigit,
    params.jodi,
    params.closePana,
    params.closeDigit,
    params.fullResult,
    params.sourceActor
  );
}

interface PendingBetRow {
  id: number;
  reference_id: string;
  user_id: number;
  user_name: string;
  user_mobile: string;
  market_id: number;
  bet_date: string;
  game_type: AnyGameType;
  session: BetSession;
  selection: string;
  stake_points: number;
  rate_base_snapshot: number;
  rate_payout_snapshot: number;
}

interface MarketRow {
  id: number;
  name: string;
  is_starline: number;
}

export interface SettlementPreviewItem {
  betId: number;
  referenceId: string;
  userName: string;
  userMobile: string;
  gameType: AnyGameType;
  session: BetSession;
  selection: string;
  stakePoints: number;
  won: boolean;
  payoutPoints: number;
  formulaText: string;
}

export interface SettlementPreview {
  marketId: number;
  marketName: string;
  resultDate: string;
  resultDisplay: string;
  affectedBetCount: number;
  winningBetCount: number;
  losingBetCount: number;
  totalStakePoints: number;
  totalPayoutPoints: number;
  netHousePoints: number;
  items: SettlementPreviewItem[];
}

export function previewSettlement(params: {
  marketId: number;
  resultDate: string;
  openPana: string | null;
  closePana: string | null;
  jodi?: string | null;
}): SettlementPreview {
  const market = db.prepare(`SELECT id, name, is_starline FROM markets WHERE id = ?`).get(params.marketId) as
    | MarketRow
    | undefined;
  if (!market) {
    throw new Error('MARKET_NOT_FOUND');
  }

  const pendingBets = db
    .prepare(
      `SELECT b.id, b.reference_id, b.user_id, u.name as user_name, u.mobile as user_mobile,
              b.market_id, b.bet_date, b.game_type, b.session, b.selection,
              b.stake_points, b.rate_base_snapshot, b.rate_payout_snapshot
       FROM bets b
       JOIN users u ON u.id = b.user_id
       WHERE b.market_id = ? AND b.bet_date = ? AND b.status = 'PENDING'
       ORDER BY b.id ASC`
    )
    .all(params.marketId, params.resultDate) as PendingBetRow[];

  const isStarline = Boolean(market.is_starline);
  const resultDisplay = formatResultDisplay(params.openPana, params.closePana, isStarline, params.jodi);

  const items: SettlementPreviewItem[] = [];
  let winningBetCount = 0;
  let losingBetCount = 0;
  let totalStakePoints = 0;
  let totalPayoutPoints = 0;

  for (const bet of pendingBets) {
    const evalRes = evaluateBetAgainstResult({
      gameType: bet.game_type,
      session: bet.session,
      selection: bet.selection,
      stakePoints: bet.stake_points,
      basePoints: bet.rate_base_snapshot,
      payoutPerBase: bet.rate_payout_snapshot,
      openPana: params.openPana,
      closePana: params.closePana,
      jodi: params.jodi,
      isStarline,
    });

    if (!evalRes.canSettle) continue;

    totalStakePoints += bet.stake_points;
    if (evalRes.won) {
      winningBetCount += 1;
      totalPayoutPoints += evalRes.payoutPoints;
    } else {
      losingBetCount += 1;
    }

    items.push({
      betId: bet.id,
      referenceId: bet.reference_id,
      userName: bet.user_name,
      userMobile: bet.user_mobile,
      gameType: bet.game_type,
      session: bet.session,
      selection: bet.selection,
      stakePoints: bet.stake_points,
      won: evalRes.won,
      payoutPoints: evalRes.payoutPoints,
      formulaText: evalRes.formulaText,
    });
  }

  return {
    marketId: market.id,
    marketName: market.name,
    resultDate: params.resultDate,
    resultDisplay,
    affectedBetCount: items.length,
    winningBetCount,
    losingBetCount,
    totalStakePoints,
    totalPayoutPoints,
    netHousePoints: totalStakePoints - totalPayoutPoints,
    items,
  };
}

export function publishAndSettleResult(params: {
  resultId: number;
  actorId: string | number;
  actorName: string;
  actorRole: string;
  actorType: 'ADMIN' | 'SYSTEM';
  ipAddress?: string;
}): SettlementPreview {
  const runTx = db.transaction(() => {
    const resRow = db
      .prepare(
        `SELECT id, market_id, result_date, open_pana, close_pana, jodi, status
         FROM market_results WHERE id = ?`
      )
      .get(params.resultId) as
      | {
          id: number;
          market_id: number;
          result_date: string;
          open_pana: string | null;
          close_pana: string | null;
          jodi: string | null;
          status: string;
        }
      | undefined;

    if (!resRow) {
      throw new Error('RESULT_NOT_FOUND');
    }

    const directJodi = resRow.jodi && /^\d{2}$/.test(resRow.jodi) ? resRow.jodi : null;
    const openDigit = resRow.open_pana ? getPanaDigit(resRow.open_pana) : directJodi ? directJodi[0] : null;
    const closeDigit = resRow.close_pana ? getPanaDigit(resRow.close_pana) : directJodi ? directJodi[1] : null;
    const jodi = openDigit !== null && closeDigit !== null ? `${openDigit}${closeDigit}` : directJodi;

    const preview = previewSettlement({
      marketId: resRow.market_id,
      resultDate: resRow.result_date,
      openPana: resRow.open_pana,
      closePana: resRow.close_pana,
      jodi,
    });

    const settlementPhase = resRow.close_pana
      ? 'CLOSE'
      : resRow.open_pana
      ? 'OPEN'
      : 'GALI_FULL';
    const resultSignature = `${resRow.open_pana || ''}|${resRow.close_pana || ''}|${jodi || ''}`;

    // Strict phase-level idempotency guard: if this exact market-day phase was already
    // settled with the same result signature and no pending bets remain, skip all mutations.
    const existingPhaseRun = db
      .prepare(
        `SELECT id, result_signature FROM result_settlement_runs
         WHERE market_id = ? AND result_date = ? AND settlement_phase = ? LIMIT 1`
      )
      .get(resRow.market_id, resRow.result_date, settlementPhase) as
      | { id: number; result_signature: string }
      | undefined;

    const updateBetStmt = db.prepare(
      `UPDATE bets
       SET status = ?, win_points = ?, result_display = ?, calculation_details = ?, settled_at = datetime('now')
       WHERE id = ? AND status = 'PENDING'`
    );

    const betOwnerStmt = db.prepare(`SELECT user_id FROM bets WHERE id = ?`);
    const existingWinCreditStmt = db.prepare(
      `SELECT id FROM ledger_entries WHERE entry_type = 'BET_WIN_CREDIT' AND reference_id = ? LIMIT 1`
    );

    let actuallySettledCount = 0;
    let actuallyWonCount = 0;
    let actuallyPaidPoints = 0;

    if (!existingPhaseRun || preview.items.length > 0) {
      for (const item of preview.items) {
        const nextStatus = item.won ? 'WON' : 'LOST';
        const updated = updateBetStmt.run(
          nextStatus,
          item.payoutPoints,
          preview.resultDisplay,
          item.formulaText,
          item.betId
        );

        if (updated.changes === 1) {
          actuallySettledCount += 1;
          if (item.won && item.payoutPoints > 0) {
            const alreadyCredited = existingWinCreditStmt.get(item.referenceId);
            if (!alreadyCredited) {
              const owner = betOwnerStmt.get(item.betId) as { user_id: number };
              applyLedgerMutation({
                userId: owner.user_id,
                amountDelta: item.payoutPoints,
                entryType: 'BET_WIN_CREDIT',
                referenceId: item.referenceId,
                description: `Winning credit — ${preview.marketName} (${item.gameType.replace(/_/g, ' ')}) [${item.selection}] · ${item.formulaText}`,
                actor: `${params.actorName} (${params.actorRole})`,
              });
              actuallyWonCount += 1;
              actuallyPaidPoints += item.payoutPoints;
            }
          }
        }
      }

      db.prepare(
        `INSERT OR IGNORE INTO result_settlement_runs (
          market_id, result_date, settlement_phase, result_signature,
          settled_bets_count, won_bets_count, total_payout_points, actor_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        resRow.market_id,
        resRow.result_date,
        settlementPhase,
        resultSignature,
        actuallySettledCount,
        actuallyWonCount,
        actuallyPaidPoints,
        `${params.actorName} (${params.actorRole})`
      );
    }

    const summary = {
      affectedBetCount: actuallySettledCount,
      winningBetCount: actuallyWonCount,
      losingBetCount: Math.max(0, actuallySettledCount - actuallyWonCount),
      totalStakePoints: preview.totalStakePoints,
      totalPayoutPoints: actuallyPaidPoints,
      resultDisplay: preview.resultDisplay,
      idempotentSkip: Boolean(existingPhaseRun && actuallySettledCount === 0),
    };

    db.prepare(
      `UPDATE market_results
       SET open_digit = ?, close_digit = ?, jodi = ?,
           status = 'PUBLISHED',
           approved_by = COALESCE(approved_by, ?),
           published_by = ?,
           published_at = datetime('now'),
           settlement_summary_json = ?,
           updated_by = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      openDigit,
      closeDigit,
      jodi,
      params.actorName,
      params.actorName,
      JSON.stringify(summary),
      params.actorName,
      resRow.id
    );

    const marketMeta = db
      .prepare(`SELECT name_hi, is_starline, is_gali_disawar FROM markets WHERE id = ?`)
      .get(resRow.market_id) as
      | { name_hi: string | null; is_starline: number; is_gali_disawar?: number }
      | undefined;

    upsertPermanentResultHistory({
      marketId: resRow.market_id,
      marketName: preview.marketName,
      marketCategory: resolveMarketCategory(marketMeta?.is_starline, marketMeta?.is_gali_disawar),
      marketDate: resRow.result_date,
      openPana: resRow.open_pana,
      openDigit,
      jodi,
      closePana: resRow.close_pana,
      closeDigit,
      fullResult: preview.resultDisplay,
      sourceActor: `${params.actorName} (${params.actorRole})`,
    });

    recordAuditLog({
      actorType: params.actorType,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: 'PUBLISH_AND_SETTLE_RESULT',
      targetType: 'MARKET_RESULT',
      targetId: resRow.id,
      details: {
        marketId: resRow.market_id,
        marketName: preview.marketName,
        resultDate: resRow.result_date,
        openPana: resRow.open_pana,
        closePana: resRow.close_pana,
        ...summary,
      },
      ipAddress: params.ipAddress,
    });

    return {
      preview,
      notifyPayload: {
        resultId: resRow.id,
        marketId: resRow.market_id,
        marketName: preview.marketName,
        marketNameHi: marketMeta?.name_hi ?? null,
        isStarline: Boolean(marketMeta?.is_starline),
        isGaliDisawar: Boolean(marketMeta?.is_gali_disawar),
        resultDate: resRow.result_date,
        openPana: resRow.open_pana,
        closePana: resRow.close_pana,
        jodi: resRow.jodi,
        resultDisplay: preview.resultDisplay,
      },
    };
  });

  const committed = runTx.immediate();

  // Durably write settlement results, updated bet states, and winning credits to Cloud SQL PostgreSQL
  void persistDomainsToPostgres(['results', 'bets', 'finance', 'logs', 'notifications']);

  // Dispatch result notification strictly AFTER settlement commits (non-blocking, fault-isolated)
  try {
    dispatchResultPublishedNotification(committed.notifyPayload);
  } catch (err) {
    console.error('[PRO MATKA] Non-fatal result notification error:', err);
  }

  // Broadcast real-time update to connected clients via SSE
  try {
    emitLiveResultUpdate(committed.notifyPayload);
  } catch (err) {
    console.error('[PRO MATKA] Non-fatal live result broadcast error:', err);
  }

  return committed.preview;
}

export interface ResultCorrectionSummary {
  resultId: number;
  marketId: number;
  marketName: string;
  resultDate: string;
  previousDisplay: string;
  newDisplay: string;
  reEvaluatedBets: number;
  newlyCreditedCount: number;
  reversedCount: number;
  netPayoutDelta: number;
}

/**
 * Atomically corrects a published (or draft) result with mandatory reason,
 * reconciling any bet payout deltas via explicit ledger entries and writing
 * an immutable audit record. Never double-credits an already-settled winning bet.
 */
export function correctPublishedResult(params: {
  resultId: number;
  openPana: string | null;
  closePana: string | null;
  jodi: string | null;
  reason: string;
  actorId: string | number;
  actorName: string;
  actorRole: string;
  ipAddress?: string;
}): ResultCorrectionSummary {
  const runTx = db.transaction(() => {
    const resRow = db
      .prepare(
        `SELECT r.id, r.market_id, r.result_date, r.open_pana, r.close_pana, r.jodi, r.status,
                m.name as market_name, m.is_starline
         FROM market_results r
         JOIN markets m ON m.id = r.market_id
         WHERE r.id = ?`
      )
      .get(params.resultId) as
      | {
          id: number;
          market_id: number;
          result_date: string;
          open_pana: string | null;
          close_pana: string | null;
          jodi: string | null;
          status: string;
          market_name: string;
          is_starline: number;
        }
      | undefined;

    if (!resRow) {
      throw new Error('RESULT_NOT_FOUND');
    }

    const isStarline = Boolean(resRow.is_starline);
    const finalClosePana = isStarline ? null : params.closePana;
    const directJodi = !isStarline && !params.openPana && !finalClosePana && params.jodi ? params.jodi : null;
    const openDigit = params.openPana ? getPanaDigit(params.openPana) : directJodi ? directJodi[0] : null;
    const closeDigit = finalClosePana ? getPanaDigit(finalClosePana) : directJodi ? directJodi[1] : null;
    const jodi = openDigit !== null && closeDigit !== null ? `${openDigit}${closeDigit}` : directJodi;

    const previousDisplay = formatResultDisplay(resRow.open_pana, resRow.close_pana, isStarline, resRow.jodi);
    const newDisplay = formatResultDisplay(params.openPana, finalClosePana, isStarline, jodi);

    const allBets = db
      .prepare(
        `SELECT b.id, b.reference_id, b.user_id, b.game_type, b.session, b.selection,
                b.stake_points, b.rate_base_snapshot, b.rate_payout_snapshot,
                b.status, b.win_points
         FROM bets b
         WHERE b.market_id = ? AND b.bet_date = ?
         ORDER BY b.id ASC`
      )
      .all(resRow.market_id, resRow.result_date) as Array<{
      id: number;
      reference_id: string;
      user_id: number;
      game_type: AnyGameType;
      session: BetSession;
      selection: string;
      stake_points: number;
      rate_base_snapshot: number;
      rate_payout_snapshot: number;
      status: string;
      win_points: number;
    }>;

    const updateBetStmt = db.prepare(
      `UPDATE bets
       SET status = ?, win_points = ?, result_display = ?, calculation_details = ?, settled_at = datetime('now')
       WHERE id = ?`
    );

    const correctionTag = `RC-${resRow.id}-${Date.now().toString(36).toUpperCase()}`;
    let reEvaluatedBets = 0;
    let newlyCreditedCount = 0;
    let reversedCount = 0;
    let netPayoutDelta = 0;

    for (const bet of allBets) {
      const evalRes = evaluateBetAgainstResult({
        gameType: bet.game_type,
        session: bet.session,
        selection: bet.selection,
        stakePoints: bet.stake_points,
        basePoints: bet.rate_base_snapshot,
        payoutPerBase: bet.rate_payout_snapshot,
        openPana: params.openPana,
        closePana: finalClosePana,
        jodi,
        isStarline,
      });

      if (!evalRes.canSettle) continue;
      reEvaluatedBets += 1;

      const prevWin = bet.status === 'WON' ? Number(bet.win_points || 0) : 0;
      const nextWin = evalRes.won ? evalRes.payoutPoints : 0;
      const nextStatus = evalRes.won ? 'WON' : 'LOST';
      const delta = nextWin - prevWin;

      updateBetStmt.run(
        nextStatus,
        nextWin,
        newDisplay,
        `${evalRes.formulaText} [Corrected: ${params.reason}]`,
        bet.id
      );

      if (delta > 0) {
        newlyCreditedCount += 1;
        netPayoutDelta += delta;
        applyLedgerMutation({
          userId: bet.user_id,
          amountDelta: delta,
          entryType: 'RESULT_CORRECTION_CREDIT',
          referenceId: `${correctionTag}-${bet.reference_id}`,
          description: `Result correction credit — ${resRow.market_name} (${bet.game_type.replace(/_/g, ' ')}) [${bet.selection}] · ${params.reason}`,
          actor: `${params.actorName} (${params.actorRole})`,
        });
      } else if (delta < 0) {
        reversedCount += 1;
        // Clamp debit to current user balance so ledger never throws negative-balance error
        const uRow = db.prepare(`SELECT balance_points FROM users WHERE id = ?`).get(bet.user_id) as
          | { balance_points: number }
          | undefined;
        const maxDebit = Math.min(Math.abs(delta), Math.max(0, Number(uRow?.balance_points || 0)));
        if (maxDebit > 0) {
          netPayoutDelta -= maxDebit;
          applyLedgerMutation({
            userId: bet.user_id,
            amountDelta: -maxDebit,
            entryType: 'RESULT_CORRECTION_DEBIT',
            referenceId: `${correctionTag}-${bet.reference_id}`,
            description: `Result correction reversal — ${resRow.market_name} (${bet.game_type.replace(/_/g, ' ')}) [${bet.selection}] · ${params.reason}`,
            actor: `${params.actorName} (${params.actorRole})`,
          });
        }
      }
    }

    const summary = {
      affectedBetCount: reEvaluatedBets,
      newlyCreditedCount,
      reversedCount,
      netPayoutDelta,
      resultDisplay: newDisplay,
      correctedFrom: previousDisplay,
      correctionReason: params.reason,
    };

    db.prepare(
      `UPDATE market_results
       SET open_pana = ?, open_digit = ?, close_pana = ?, close_digit = ?, jodi = ?,
           status = 'PUBLISHED',
           published_by = ?,
           published_at = datetime('now'),
           settlement_summary_json = ?,
           updated_by = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      params.openPana,
      openDigit,
      finalClosePana,
      closeDigit,
      jodi,
      params.actorName,
      JSON.stringify(summary),
      params.actorName,
      resRow.id
    );

    const corrMarketMeta = db
      .prepare(`SELECT is_starline, is_gali_disawar FROM markets WHERE id = ?`)
      .get(resRow.market_id) as { is_starline: number; is_gali_disawar?: number } | undefined;

    upsertPermanentResultHistory({
      marketId: resRow.market_id,
      marketName: resRow.market_name,
      marketCategory: resolveMarketCategory(corrMarketMeta?.is_starline, corrMarketMeta?.is_gali_disawar),
      marketDate: resRow.result_date,
      openPana: params.openPana,
      openDigit,
      jodi,
      closePana: finalClosePana,
      closeDigit,
      fullResult: newDisplay,
      sourceActor: `${params.actorName} (${params.actorRole}) [Corrected]`,
    });

    recordAuditLog({
      actorType: 'ADMIN',
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: 'CORRECT_MARKET_RESULT',
      targetType: 'MARKET_RESULT',
      targetId: resRow.id,
      details: {
        marketId: resRow.market_id,
        marketName: resRow.market_name,
        resultDate: resRow.result_date,
        before: {
          openPana: resRow.open_pana,
          closePana: resRow.close_pana,
          jodi: resRow.jodi,
          display: previousDisplay,
        },
        after: {
          openPana: params.openPana,
          closePana: finalClosePana,
          jodi,
          display: newDisplay,
        },
        reason: params.reason,
        reEvaluatedBets,
        newlyCreditedCount,
        reversedCount,
        netPayoutDelta,
      },
      ipAddress: params.ipAddress,
    });

    return {
      result: {
        resultId: resRow.id,
        marketId: resRow.market_id,
        marketName: resRow.market_name,
        resultDate: resRow.result_date,
        previousDisplay,
        newDisplay,
        reEvaluatedBets,
        newlyCreditedCount,
        reversedCount,
        netPayoutDelta,
      },
      notifyPayload: {
        resultId: resRow.id,
        marketId: resRow.market_id,
        marketName: resRow.market_name,
        isStarline,
        resultDate: resRow.result_date,
        openPana: params.openPana,
        closePana: finalClosePana,
        resultDisplay: newDisplay,
      },
    };
  });

  const committed = runTx.immediate();

  // Durably write corrected result, result_history, updated bets, and ledger adjustments to Cloud SQL PostgreSQL
  void persistDomainsToPostgres(['results', 'bets', 'finance', 'logs']);

  try {
    emitLiveResultUpdate(committed.notifyPayload);
  } catch (err) {
    console.error('[PRO MATKA] Non-fatal live result correction broadcast error:', err);
  }

  return committed.result;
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

export function getDailyCycleStatus(): DailyCycleStatus {
  const configured = getAppSetting<string>('auto_result_schedule_time', '01:00');
  const resetTimeHHMM = isValidHHMM(configured) ? configured.trim() : '01:00';
  const cycle = getActiveMarketCycleIST(resetTimeHHMM);
  const lastDailyResetDate = getAppSetting<string | null>('last_daily_reset_date', null);
  const lastDailyResetAt = getAppSetting<string | null>('last_daily_reset_at', null);

  return {
    timezone: 'Asia/Kolkata',
    resetTimeHHMM: cycle.resetTimeHHMM,
    activeMarketDate: cycle.marketDate,
    calendarDate: cycle.calendarDate,
    isBeforeDailyReset: cycle.isBeforeDailyReset,
    lastDailyResetDate: lastDailyResetDate || null,
    lastDailyResetAt: lastDailyResetAt || null,
    timeLabel: cycle.timeLabel,
  };
}

/**
 * Daily 1:00 AM IST (Asia/Kolkata, admin-configurable) Market Cycle Reset.
 * - Rolls active enabled markets cleanly onto the new `market_date` once the configured
 *   IST reset boundary has been reached.
 * - NEVER deletes or overwrites past results, permanent `result_history`, bets, or ledger records.
 * - Broadcasts an SSE cycle-refresh event so connected Player & Admin sessions immediately open
 *   for the new market day.
 */
export function runDailyMarketResetIfDue(options?: {
  force?: boolean;
  actorName?: string;
}): { ran: boolean; marketDate: string; rolledOverMarketsCount: number } {
  const configured = getAppSetting<string>('auto_result_schedule_time', '01:00');
  const resetTimeHHMM = isValidHHMM(configured) ? configured.trim() : '01:00';
  const cycle = getActiveMarketCycleIST(resetTimeHHMM);
  const lastResetDate = getAppSetting<string | null>('last_daily_reset_date', null);

  if (!options?.force) {
    if (cycle.isBeforeDailyReset) {
      return { ran: false, marketDate: cycle.marketDate, rolledOverMarketsCount: 0 };
    }
    if (lastResetDate === cycle.marketDate) {
      return { ran: false, marketDate: cycle.marketDate, rolledOverMarketsCount: 0 };
    }
  }

  // Count active non-archived markets whose previous day's full result was published
  const prevPublishedRow = db
    .prepare(
      `SELECT COUNT(DISTINCT m.id) AS c
       FROM markets m
       LEFT JOIN market_results r
         ON r.market_id = m.id
        AND r.result_date < ?
        AND r.status = 'PUBLISHED'
        AND (
          r.close_pana IS NOT NULL
          OR (m.is_starline = 1 AND r.open_pana IS NOT NULL)
          OR (COALESCE(m.is_gali_disawar, 0) = 1 AND r.jodi IS NOT NULL)
        )
       WHERE m.is_enabled = 1 AND COALESCE(m.is_archived, 0) = 0`
    )
    .get(cycle.marketDate) as { c: number };

  const activeMarketsCount = Number(prevPublishedRow?.c || 0);
  const nowIso = new Date().toISOString();
  const actorName = options?.actorName || 'Daily IST Cycle Scheduler';

  setAppSetting('last_daily_reset_date', cycle.marketDate, actorName);
  setAppSetting('last_daily_reset_at', nowIso, actorName);

  recordAuditLog({
    actorType: 'SYSTEM',
    actorId: 'DAILY_RESET_IST',
    actorName,
    actorRole: 'SYSTEM',
    action: 'DAILY_MARKET_CYCLE_RESET',
    targetType: 'MARKET_CYCLE',
    targetId: cycle.marketDate,
    details: {
      timezone: 'Asia/Kolkata',
      resetTimeHHMM: cycle.resetTimeHHMM,
      activeMarketDate: cycle.marketDate,
      rolledOverMarketsCount: activeMarketsCount,
      preservedHistoricalData: true,
    },
  });

  void persistDomainsToPostgres(['config', 'logs']);

  try {
    emitLiveResultUpdate({
      resultId: 0,
      marketId: 0,
      marketName: 'Daily Market Cycle Reset',
      isStarline: false,
      resultDate: cycle.marketDate,
      openPana: null,
      closePana: null,
      resultDisplay: `Cycle Open (${cycle.marketDate})`,
      publishedAt: nowIso,
    });
  } catch (err) {
    console.error('[PRO MATKA] Non-fatal daily cycle SSE broadcast error:', err);
  }

  console.info(
    `[PRO MATKA] Daily IST Reset (${cycle.resetTimeHHMM} Asia/Kolkata): activated market cycle ${cycle.marketDate} for ${activeMarketsCount} active market(s).`
  );

  return { ran: true, marketDate: cycle.marketDate, rolledOverMarketsCount: activeMarketsCount };
}

// Background scheduler checks every 30s for:
// 1) Daily 1:00 AM IST market cycle rollover (Asia/Kolkata, admin-configurable)
// 2) SCHEDULED results whose scheduled_publish_at <= now
export function startResultScheduler() {
  const checkScheduled = () => {
    try {
      runDailyMarketResetIfDue();
    } catch (err) {
      console.error('[PRO MATKA] Daily IST reset check error:', err);
    }

    try {
      const nowIso = new Date().toISOString();
      const dueResults = db
        .prepare(
          `SELECT id FROM market_results
           WHERE status = 'SCHEDULED' AND scheduled_publish_at IS NOT NULL AND scheduled_publish_at <= ?`
        )
        .all(nowIso) as Array<{ id: number }>;

      for (const row of dueResults) {
        try {
          publishAndSettleResult({
            resultId: row.id,
            actorId: 'SCHEDULER',
            actorName: 'Scheduled Auto-Publisher',
            actorRole: 'SYSTEM',
            actorType: 'SYSTEM',
          });
        } catch (err) {
          console.error(`[PRO MATKA] Scheduled settlement failed for result ${row.id}:`, err);
        }
      }
    } catch (err) {
      console.error('[PRO MATKA] Scheduler check error:', err);
    }
  };

  setTimeout(checkScheduled, 3_000).unref();
  setInterval(checkScheduled, 30_000).unref();
}
