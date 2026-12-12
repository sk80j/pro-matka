import { db, getAppSetting, setAppSetting, recordAuditLog } from './db.ts';
import { isSafeResultApiUrl } from './security.ts';
import { publishAndSettleResult } from './settlement.ts';
import { emitLiveResultUpdate } from './liveResultEvents.ts';
import { persistDomainsToPostgres } from '../src/db/pgPersistence.ts';
import {
  canonicalMarketKey,
  isValidOpenBeforeClose,
  syncDpbossTimingsFromHtml,
} from './dpbossMarketImporter.ts';
import { ALL_PANA_SET, getActiveMarketCycleIST, getISTNow, getPanaDigit } from '../src/shared/matkaRules.ts';

function getCurrentCycleDateIST(): string {
  const resetTime = getAppSetting<string>('auto_result_schedule_time', '01:00');
  return getActiveMarketCycleIST(resetTime).marketDate;
}

export const DEFAULT_RESULT_SYNC_URL = 'https://dpbosswow.life/';
export const DEFAULT_RESULT_SYNC_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_RESULT_SYNC_INTERVAL_SEC = 60;
export const MIN_POLL_INTERVAL_SEC = 30;
export const MAX_POLL_INTERVAL_SEC = 86400;
export const MANUAL_SYNC_COOLDOWN_MS = 10_000;

export const ALLOWED_SYNC_TIMEZONES = ['Asia/Kolkata'] as const;

export type ExternalSettlementMode = 'DRAFT' | 'AUTO_PUBLISH';
export type ExternalSyncStatus = 'IDLE' | 'OK' | 'UNAVAILABLE' | 'ERROR';

export interface ResultApiConfig {
  enabled: boolean;
  endpointUrl: string;
  pollIntervalSec: number;
  timezone: string;
  settlementMode: ExternalSettlementMode;
  lastPolledAt: string | null;
  lastSuccessAt: string | null;
  lastHttpStatus: number | null;
  lastStatus: ExternalSyncStatus;
  manualRequired: boolean;
  lastMessage: string | null;
}

export interface ExternalSyncLogRow {
  id: number;
  source_url: string;
  triggered_by: string;
  http_status: number | null;
  status: string;
  settlement_mode: string;
  fetched_count: number;
  matched_markets_count: number;
  updated_timings_count: number;
  drafted_results_count: number;
  published_results_count: number;
  settled_bets_count: number;
  error_message: string | null;
  details_json: string | null;
  created_at: string;
}

function parseEnvBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const normalized = raw.trim().toLowerCase();
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  return fallback;
}

function parseEnvIntervalSec(): number | null {
  const raw = (process.env.RESULT_SYNC_INTERVAL_SEC || process.env.RESULT_POLL_INTERVAL_SEC || '').trim();
  if (!raw) return null;
  const parsed = Math.floor(Number(raw));
  if (!Number.isFinite(parsed) || parsed < MIN_POLL_INTERVAL_SEC) return null;
  return Math.min(MAX_POLL_INTERVAL_SEC, parsed);
}

function getEnvEndpointUrl(): string {
  return (process.env.RESULT_SYNC_URL || process.env.RESULT_API_ENDPOINT || '').trim();
}

export function isValidSyncTimezone(tz: string | null | undefined): boolean {
  const clean = String(tz || '').trim();
  return (ALLOWED_SYNC_TIMEZONES as readonly string[]).includes(clean);
}

export const DEFAULT_RESULT_API_CONFIG: ResultApiConfig = {
  enabled: parseEnvBoolean(process.env.RESULT_SYNC_ENABLED, true),
  endpointUrl: getEnvEndpointUrl() || DEFAULT_RESULT_SYNC_URL,
  pollIntervalSec: parseEnvIntervalSec() ?? DEFAULT_RESULT_SYNC_INTERVAL_SEC,
  timezone: DEFAULT_RESULT_SYNC_TIMEZONE,
  settlementMode: 'DRAFT',
  lastPolledAt: null,
  lastSuccessAt: null,
  lastHttpStatus: null,
  lastStatus: 'IDLE',
  manualRequired: false,
  lastMessage: null,
};

export function getResultApiConfig(): ResultApiConfig {
  const stored = getAppSetting<Partial<ResultApiConfig>>('result_api_config', DEFAULT_RESULT_API_CONFIG);
  const envUrl = getEnvEndpointUrl();
  const envInterval = parseEnvIntervalSec();
  const envEnabledRaw = process.env.RESULT_SYNC_ENABLED;

  const storedUrl = String(stored.endpointUrl || '').trim();
  const isLegacyUnconfigured = !storedUrl;

  const endpointUrl = isLegacyUnconfigured
    ? envUrl || DEFAULT_RESULT_SYNC_URL
    : envUrl && storedUrl === DEFAULT_RESULT_SYNC_URL
    ? envUrl
    : storedUrl;

  const enabled =
    envEnabledRaw !== undefined && envEnabledRaw.trim() !== ''
      ? parseEnvBoolean(envEnabledRaw, true)
      : isLegacyUnconfigured
      ? true
      : Boolean(stored.enabled);

  const storedInterval = Math.floor(Number(stored.pollIntervalSec) || 0);
  const pollIntervalSec = isLegacyUnconfigured
    ? envInterval ?? DEFAULT_RESULT_SYNC_INTERVAL_SEC
    : Math.max(
        MIN_POLL_INTERVAL_SEC,
        Math.min(MAX_POLL_INTERVAL_SEC, storedInterval || DEFAULT_RESULT_SYNC_INTERVAL_SEC)
      );

  const timezone = isValidSyncTimezone(stored.timezone) ? String(stored.timezone).trim() : DEFAULT_RESULT_SYNC_TIMEZONE;
  const settlementMode: ExternalSettlementMode =
    stored.settlementMode === 'AUTO_PUBLISH' ? 'AUTO_PUBLISH' : 'DRAFT';

  const lastStatus: ExternalSyncStatus =
    stored.lastStatus === 'OK' ||
    stored.lastStatus === 'UNAVAILABLE' ||
    stored.lastStatus === 'ERROR'
      ? stored.lastStatus
      : 'IDLE';

  const manualRequired =
    typeof stored.manualRequired === 'boolean'
      ? stored.manualRequired
      : lastStatus === 'UNAVAILABLE';

  return {
    enabled,
    endpointUrl,
    pollIntervalSec,
    timezone,
    settlementMode,
    lastPolledAt: stored.lastPolledAt || null,
    lastSuccessAt: stored.lastSuccessAt || null,
    lastHttpStatus: typeof stored.lastHttpStatus === 'number' ? stored.lastHttpStatus : null,
    lastStatus,
    manualRequired,
    lastMessage: stored.lastMessage || null,
  };
}

/**
 * Returns true ONLY when external sync is enabled, configured, and not in ERROR/UNAVAILABLE state.
 * Used strictly for auto_sync_enabled Main Markets (Starline & Gali Disawar are always admin-managed).
 */
export function isDpbossSyncHealthy(cfg?: ResultApiConfig): boolean {
  const c = cfg || getResultApiConfig();
  return Boolean(
    c.enabled &&
      c.endpointUrl &&
      !c.manualRequired &&
      c.lastStatus !== 'ERROR' &&
      c.lastStatus !== 'UNAVAILABLE'
  );
}

export function isResultApiKeyConfigured(): boolean {
  return Boolean((process.env.RESULT_API_KEY || '').trim());
}

export function recordExternalSyncLog(entry: {
  sourceUrl: string;
  triggeredBy: string;
  httpStatus: number | null;
  status: 'OK' | 'UNAVAILABLE' | 'ERROR';
  settlementMode: ExternalSettlementMode;
  fetchedCount?: number;
  matchedMarketsCount?: number;
  updatedTimingsCount?: number;
  draftedResultsCount?: number;
  publishedResultsCount?: number;
  settledBetsCount?: number;
  errorMessage?: string | null;
  details?: Record<string, unknown>;
}): number {
  try {
    const info = db
      .prepare(
        `INSERT INTO external_sync_logs (
          source_url, triggered_by, http_status, status, settlement_mode,
          fetched_count, matched_markets_count, updated_timings_count,
          drafted_results_count, published_results_count, settled_bets_count,
          error_message, details_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.sourceUrl || '',
        entry.triggeredBy || 'SCHEDULER',
        entry.httpStatus,
        entry.status,
        entry.settlementMode,
        entry.fetchedCount ?? 0,
        entry.matchedMarketsCount ?? 0,
        entry.updatedTimingsCount ?? 0,
        entry.draftedResultsCount ?? 0,
        entry.publishedResultsCount ?? 0,
        entry.settledBetsCount ?? 0,
        entry.errorMessage ?? null,
        entry.details ? JSON.stringify(entry.details) : null
      );
    void persistDomainsToPostgres(['config', 'markets', 'results', 'logs']);
    return Number(info.lastInsertRowid);
  } catch (err) {
    console.error('[PRO MATKA] Failed to record external_sync_logs entry:', err);
    return 0;
  }
}

export function getRecentExternalSyncLogs(limit = 50): ExternalSyncLogRow[] {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit) || 50));
  return db
    .prepare(
      `SELECT id, source_url, triggered_by, http_status, status, settlement_mode,
              fetched_count, matched_markets_count, updated_timings_count,
              drafted_results_count, published_results_count, settled_bets_count,
              error_message, details_json, created_at
       FROM external_sync_logs
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(safeLimit) as ExternalSyncLogRow[];
}

export interface ParsedExternalResult {
  marketKey: string;
  resultDate: string;
  openPana: string | null;
  closePana: string | null;
  sourceKind: 'html' | 'json';
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : '';
    });
}

export function normalizeMarketName(raw: string): string {
  return decodeHtmlEntities(String(raw ?? ''))
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function normalizePana(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s || s === '***' || s === '-' || s.toLowerCase() === 'null') return null;
  if (ALL_PANA_SET.has(s)) return s;
  return null;
}

/**
 * Detects anti-bot, CAPTCHA, Cloudflare/WAF challenges, or rate-limit blocks.
 * Never attempts to bypass protections — flags sync as "Unavailable / Manual Required".
 */
export function detectBlockedOrAntiBotResponse(
  httpStatus: number,
  headers: Headers,
  body: string
): { blocked: boolean; reason: string | null } {
  const cfMitigated = (headers.get('cf-mitigated') || '').toLowerCase();
  if (cfMitigated.includes('challenge')) {
    return { blocked: true, reason: `Source presented a Cloudflare challenge (HTTP ${httpStatus}).` };
  }

  if (httpStatus === 403 || httpStatus === 429 || httpStatus === 503) {
    const label =
      httpStatus === 429
        ? 'rate limited automated requests (HTTP 429)'
        : httpStatus === 403
        ? 'blocked automated access (HTTP 403)'
        : 'temporarily unavailable / protected (HTTP 503)';
    return { blocked: true, reason: `Source ${label}.` };
  }

  const sample = body.slice(0, 16_000).toLowerCase();
  const antiBotPatterns: Array<[RegExp, string]> = [
    [/cf-browser-verification|cf-challenge|challenge-platform|__cf_chl_/, 'Cloudflare anti-bot challenge detected'],
    [/just a moment\.\.\.|attention required!\s*\|\s*cloudflare|checking your browser/, 'Browser verification challenge detected'],
    [/g-recaptcha|h-captcha|cf-turnstile|verify you are human|are you a robot|captcha/, 'CAPTCHA verification detected'],
    [/ddos-guard|access denied.*security|enable javascript and cookies to continue/, 'WAF / anti-bot protection detected'],
  ];

  for (const [pattern, label] of antiBotPatterns) {
    if (pattern.test(sample)) {
      return { blocked: true, reason: `${label}.` };
    }
  }

  return { blocked: false, reason: null };
}

/**
 * Strictly parses a Matka result string:
 * - Full result: "123-60-460" (validates both Panas in ALL_PANA_SET and digit checksums)
 * - Partial open result: "123-6", "123-6*", "123-6*-***", "123-6-***" (validates open Pana & digit checksum)
 * - Ignores "Loading...", "***-**-***", empty, or malformed values.
 */
export function parseResultString(raw: string): { openPana: string; closePana: string | null } | null {
  const cleaned = decodeHtmlEntities(String(raw ?? ''))
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (
    lower.includes('loading') ||
    lower.includes('wait') ||
    lower.includes('off') ||
    lower.includes('holiday') ||
    lower.includes('xx') ||
    cleaned === '***-**-***' ||
    cleaned === '***-**'
  ) {
    return null;
  }

  // Full result: 123-60-460
  const fullMatch = cleaned.match(/^(\d{3})\s*-\s*(\d{2})\s*-\s*(\d{3})$/);
  if (fullMatch) {
    const openPana = normalizePana(fullMatch[1]);
    const jodi = fullMatch[2];
    const closePana = normalizePana(fullMatch[3]);
    if (!openPana || !closePana) return null;
    if (getPanaDigit(openPana) !== jodi[0]) return null;
    if (getPanaDigit(closePana) !== jodi[1]) return null;
    return { openPana, closePana };
  }

  // Partial open result: 123-6, 123-6*, 123-6*-***, 123-6-***
  const partialMatch = cleaned.match(/^(\d{3})\s*-\s*(\d)(?:\*{1,2})?(?:\s*-\s*\*{1,3})?$/);
  if (partialMatch) {
    const openPana = normalizePana(partialMatch[1]);
    const openDigit = partialMatch[2];
    if (!openPana) return null;
    if (getPanaDigit(openPana) !== openDigit) return null;
    return { openPana, closePana: null };
  }

  return null;
}

export interface HtmlParseReport {
  records: ParsedExternalResult[];
  rawBlockCount: number;
  ignoredCount: number;
}

// Explicitly exclude Gali Disawar & Starline names from HTML result extraction
const EXCLUDED_EXTERNAL_MARKET_REGEX =
  /\b(?:gali|disawar|desawar|gl[-\s]?ds|glds|faridabad|ghaziabad|gaziyabad|delhi\s*bazar|shri\s*ganesh|starline|star\s*line|jackpot)\b/i;

/**
 * Dedicated adapter for https://dpbosswow.life/ (and compatible DPBOSS-family HTML pages).
 * Supports:
 * 1) Live result strip: <span class="h8">MARKET</span><span class="h9">RESULT</span>
 * 2) Main market board cards: <div><h4>MARKET</h4><span>RESULT</span>...</div> (also <h3>/<h5>)
 * Strictly skips Starline, Gali Disawar, and promo blocks.
 */
export function parseDpbossHtmlResults(html: string, resultDate = getISTNow().dateStr): HtmlParseReport {
  // Strip script/style/noscript tags so FAQ JSON-LD or CSS never pollute extraction
  const sanitized = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ');

  const byMarket = new Map<string, ParsedExternalResult & { priority: number }>();
  let rawBlockCount = 0;
  let ignoredCount = 0;

  const upsertCandidate = (rawName: string, rawResult: string, priority: number) => {
    const marketName = normalizeMarketName(rawName);
    if (!marketName || marketName.length > 80) return;
    if (/add\s+your(?:s)?\s+game|email\s+us|support@dpboss/i.test(`${marketName} ${rawResult}`)) {
      return;
    }
    if (EXCLUDED_EXTERNAL_MARKET_REGEX.test(marketName)) {
      return;
    }
    rawBlockCount += 1;

    const parsed = parseResultString(rawResult);
    if (!parsed) {
      ignoredCount += 1;
      return;
    }

    const existing = byMarket.get(marketName);
    if (!existing) {
      byMarket.set(marketName, {
        marketKey: marketName,
        resultDate,
        openPana: parsed.openPana,
        closePana: parsed.closePana,
        sourceKind: 'html',
        priority,
      });
      return;
    }

    // Prefer full result over partial; if equal completeness, prefer higher priority (live section)
    const existingIsFull = Boolean(existing.openPana && existing.closePana);
    const incomingIsFull = Boolean(parsed.openPana && parsed.closePana);
    if ((incomingIsFull && !existingIsFull) || (incomingIsFull === existingIsFull && priority > existing.priority)) {
      byMarket.set(marketName, {
        marketKey: marketName,
        resultDate,
        openPana: parsed.openPana,
        closePana: parsed.closePana,
        sourceKind: 'html',
        priority,
      });
    }
  };

  // 1. Live result strip (<span class="h8">NAME</span><span class="h9">RESULT</span>) — highest priority (2)
  const liveRegex =
    /<span[^>]*class=["'][^"']*\bh8\b[^"']*["'][^>]*>([\s\S]*?)<\/span>\s*<span[^>]*class=["'][^"']*\bh9\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi;
  for (const match of sanitized.matchAll(liveRegex)) {
    upsertCandidate(match[1], match[2], 2);
  }

  // 2. Main market board cards (<div><h4>NAME</h4><span>RESULT</span>...) — priority (1)
  const boardRegex = /<div\b[^>]*>\s*<h[345]\b[^>]*>([\s\S]*?)<\/h[345]>\s*(?:<[^>]+>\s*)*<span\b[^>]*>([\s\S]*?)<\/span>/gi;
  for (const match of sanitized.matchAll(boardRegex)) {
    upsertCandidate(match[1], match[2], 1);
  }

  const records: ParsedExternalResult[] = Array.from(byMarket.values()).map(
    ({ marketKey, resultDate: rd, openPana, closePana, sourceKind }) => ({
      marketKey,
      resultDate: rd,
      openPana,
      closePana,
      sourceKind,
    })
  );

  return { records, rawBlockCount, ignoredCount };
}

export function extractJsonResultRecords(payload: unknown): ParsedExternalResult[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
    ? Array.isArray((payload as Record<string, unknown>).results)
      ? ((payload as Record<string, unknown>).results as unknown[])
      : Array.isArray((payload as Record<string, unknown>).data)
      ? ((payload as Record<string, unknown>).data as unknown[])
      : Array.isArray((payload as Record<string, unknown>).markets)
      ? ((payload as Record<string, unknown>).markets as unknown[])
      : []
    : [];

  const today = getCurrentCycleDateIST();
  const parsed: ParsedExternalResult[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const marketKey = String(
      rec.externalSourceKey ||
        rec.external_source_key ||
        rec.marketSlug ||
        rec.market_slug ||
        rec.slug ||
        rec.marketName ||
        rec.market_name ||
        rec.market ||
        rec.name ||
        ''
    ).trim();
    if (!marketKey || EXCLUDED_EXTERNAL_MARKET_REGEX.test(marketKey)) continue;

    const rawDate = String(rec.resultDate || rec.result_date || rec.date || today).trim();
    const resultDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;

    let openPana = normalizePana(rec.openPana ?? rec.open_pana ?? rec.openPanna ?? rec.open_panna ?? rec.open);
    let closePana = normalizePana(rec.closePana ?? rec.close_pana ?? rec.closePanna ?? rec.close_panna ?? rec.close);

    if (!openPana && !closePana && typeof rec.result === 'string') {
      const fromStr = parseResultString(rec.result);
      if (fromStr) {
        openPana = fromStr.openPana;
        closePana = fromStr.closePana;
      }
    }

    if (!openPana && !closePana) continue;
    parsed.push({ marketKey, resultDate, openPana, closePana, sourceKind: 'json' });
  }

  return parsed;
}

function hhmmToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export interface SyncRecordsSummary {
  fetchedCount: number;
  matchedCount: number;
  skippedUnmatchedCount: number;
  skippedUnmatchedNames: string[];
  skippedInvalidTimingMarkets: string[];
  draftedCount: number;
  publishedCount: number;
  updatedMarkets: number;
  settledBets: number;
  settlementMode: ExternalSettlementMode;
}

let lastLoggedUnmatchedSignature = '';

/**
 * Applies parsed external results strictly to existing enabled Main Markets where:
 *   - is_starline = 0
 *   - COALESCE(is_gali_disawar, 0) = 0
 *   - COALESCE(auto_sync_enabled, 0) = 1
 *   - external_source_key matches
 *
 * Enforces:
 *   - Never auto-creates markets.
 *   - Never touches Starline or Gali Disawar markets.
 *   - Validates open < close timing and exact Matka Pana/digit format before writing.
 *   - Supports DRAFT mode (recommended default — saves DRAFT without settling or notifying players)
 *     and AUTO_PUBLISH mode (publishes & settles idempotently only if all checks pass).
 *   - Strictly idempotent: repeated polls never overwrite verified published results, never emit
 *     duplicate drafts, duplicate notifications, or duplicate payouts.
 */
export function applyExternalResultRecords(
  records: ParsedExternalResult[],
  actor?: {
    actorId: string | number;
    actorName: string;
    actorRole: string;
    actorType: 'ADMIN' | 'SYSTEM';
    ipAddress?: string;
  },
  options?: {
    forceLogUnmatched?: boolean;
    settlementMode?: ExternalSettlementMode;
    timezone?: string;
  }
): SyncRecordsSummary {
  const cfg = getResultApiConfig();
  const settlementMode: ExternalSettlementMode = options?.settlementMode ?? cfg.settlementMode ?? 'DRAFT';
  const timezone = options?.timezone ?? cfg.timezone ?? DEFAULT_RESULT_SYNC_TIMEZONE;

  if (!isValidSyncTimezone(timezone)) {
    throw new Error(`Invalid sync timezone "${timezone}". Only Asia/Kolkata (IST) is supported.`);
  }

  // Strictly ONLY existing enabled non-archived Main Markets explicitly opted in with auto_sync_enabled = 1 and external_source_key
  const markets = db
    .prepare(
      `SELECT id, slug, name, external_source_key, open_time, close_time, open_result_time
       FROM markets
       WHERE is_enabled = 1
         AND is_starline = 0
         AND COALESCE(is_gali_disawar, 0) = 0
         AND COALESCE(is_archived, 0) = 0
         AND COALESCE(auto_sync_enabled, 0) = 1
         AND external_source_key IS NOT NULL
         AND TRIM(external_source_key) != ''`
    )
    .all() as Array<{
    id: number;
    slug: string;
    name: string;
    external_source_key: string;
    open_time: string;
    close_time: string;
    open_result_time: string | null;
  }>;

  const byExactSourceKey = new Map<string, (typeof markets)[number]>();
  const byCanonSourceKey = new Map<string, (typeof markets)[number]>();

  for (const m of markets) {
    const exact = normalizeMarketName(m.external_source_key);
    if (exact && !byExactSourceKey.has(exact)) {
      byExactSourceKey.set(exact, m);
    }
    const canon = canonicalMarketKey(m.external_source_key);
    if (canon && !byCanonSourceKey.has(canon)) {
      byCanonSourceKey.set(canon, m);
    }
  }

  const nowInfo = getISTNow();

  let matchedCount = 0;
  let draftedCount = 0;
  let publishedCount = 0;
  let settledBets = 0;
  const skippedUnmatchedNames: string[] = [];
  const skippedInvalidTimingMarkets: string[] = [];

  for (const rec of records) {
    const normalizedKey = normalizeMarketName(rec.marketKey);
    const market =
      byExactSourceKey.get(normalizedKey) ||
      byCanonSourceKey.get(canonicalMarketKey(normalizedKey));

    if (!market) {
      skippedUnmatchedNames.push(normalizedKey || rec.marketKey);
      continue;
    }

    matchedCount += 1;

    // Validate open < close timing before applying any result update
    if (!isValidOpenBeforeClose(market.open_time, market.close_time)) {
      skippedInvalidTimingMarkets.push(market.name);
      continue;
    }

    // Validate result date format (YYYY-MM-DD) & market-day boundary
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rec.resultDate)) {
      continue;
    }

    const incomingOpen = rec.openPana;
    const incomingClose = rec.closePana;

    // Strict Matka format validation (both panas in ALL_PANA_SET if present)
    if (incomingOpen && !ALL_PANA_SET.has(incomingOpen)) continue;
    if (incomingClose && !ALL_PANA_SET.has(incomingClose)) continue;

    const existing = db
      .prepare(`SELECT id, open_pana, close_pana, status FROM market_results WHERE market_id = ? AND result_date = ?`)
      .get(market.id, rec.resultDate) as
      | { id: number; open_pana: string | null; close_pana: string | null; status: string }
      | undefined;

    // For HTML scrapes without per-card dates, guard against copying yesterday's full result
    // onto today's cycle before today's market open time.
    if (!existing && rec.sourceKind === 'html') {
      const prevPublished = db
        .prepare(
          `SELECT result_date, open_pana, close_pana
           FROM market_results
           WHERE market_id = ? AND result_date < ? AND status = 'PUBLISHED'
           ORDER BY result_date DESC, id DESC LIMIT 1`
        )
        .get(market.id, rec.resultDate) as
        | { result_date: string; open_pana: string | null; close_pana: string | null }
        | undefined;

      if (
        prevPublished &&
        prevPublished.open_pana === incomingOpen &&
        prevPublished.close_pana === incomingClose
      ) {
        const openCutoffMin = hhmmToMinutes(market.open_result_time || market.open_time);
        if (openCutoffMin !== null && nowInfo.minutesOfDay < openCutoffMin) {
          continue;
        }
      }
    }

    // Protect already-PUBLISHED results:
    // - Never overwrite a PUBLISHED full result (both open & close already declared).
    // - Only allow clean progression from partial PUBLISHED (open only) -> full (open + close with same open_pana).
    if (existing && existing.status === 'PUBLISHED') {
      const existingIsFull = Boolean(existing.open_pana && existing.close_pana);
      if (existingIsFull) {
        continue;
      }
      if (existing.open_pana && incomingOpen && incomingOpen !== existing.open_pana) {
        // Do not overwrite an already-published open result automatically; Admin must use manual correction
        continue;
      }
    }

    // Safely merge partial open -> full close within today's cycle.
    let mergedOpen: string | null;
    let mergedClose: string | null;

    if (existing && incomingOpen && existing.open_pana && incomingOpen !== existing.open_pana) {
      mergedOpen = incomingOpen;
      mergedClose = incomingClose;
    } else {
      mergedOpen = incomingOpen || existing?.open_pana || null;
      mergedClose = incomingClose || existing?.close_pana || null;
    }

    if (!mergedOpen && !mergedClose) continue;

    // Strict idempotency checks:
    // 1. If exact result is already PUBLISHED, skip completely.
    if (
      existing &&
      existing.status === 'PUBLISHED' &&
      existing.open_pana === mergedOpen &&
      existing.close_pana === mergedClose
    ) {
      continue;
    }

    // 2. In DRAFT mode, if exact result is already saved as DRAFT, skip completely.
    if (
      settlementMode === 'DRAFT' &&
      existing &&
      existing.status === 'DRAFT' &&
      existing.open_pana === mergedOpen &&
      existing.close_pana === mergedClose
    ) {
      continue;
    }

    const openDigit = mergedOpen ? getPanaDigit(mergedOpen) : null;
    const closeDigit = mergedClose ? getPanaDigit(mergedClose) : null;
    const jodi = openDigit !== null && closeDigit !== null ? `${openDigit}${closeDigit}` : null;

    try {
      const marketStillExists = db
        .prepare(
          `SELECT id FROM markets WHERE id = ? AND is_starline = 0 AND COALESCE(is_gali_disawar, 0) = 0 AND COALESCE(is_archived, 0) = 0 AND COALESCE(auto_sync_enabled, 0) = 1`
        )
        .get(market.id) as { id: number } | undefined;
      if (!marketStillExists) {
        continue;
      }

      if (settlementMode === 'DRAFT') {
        // Save as DRAFT for Admin one-click verification & publish (no wallet settlement, no player push alerts)
        let draftId: number;
        if (existing) {
          // If open was already PUBLISHED and close just arrived, mark status DRAFT only if existing was DRAFT;
          // if existing was PUBLISHED (partial open), update close_pana in DRAFT pending close verification?
          // Keep existing status safe: if existing.status === 'PUBLISHED' (partial open), only update when Admin approves or AUTO_PUBLISH.
          // To let Admin verify the newly arrived close pana cleanly, store updated values with status = 'DRAFT' so it surfaces in the Verify & Publish queue
          // while preserving existing published_at audit history.
          db.prepare(
            `UPDATE market_results
             SET open_pana = ?, open_digit = ?, close_pana = ?, close_digit = ?, jodi = ?,
                 status = 'DRAFT',
                 updated_by = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(
            mergedOpen,
            openDigit,
            mergedClose,
            closeDigit,
            jodi,
            actor?.actorName || 'External Sync (Draft)',
            existing.id
          );
          draftId = existing.id;
        } else {
          const info = db
            .prepare(
              `INSERT INTO market_results (
                market_id, result_date, open_pana, open_digit, close_pana, close_digit, jodi,
                status, created_by, updated_by
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`
            )
            .run(
              market.id,
              rec.resultDate,
              mergedOpen,
              openDigit,
              mergedClose,
              closeDigit,
              jodi,
              actor?.actorName || 'External Sync (Draft)',
              actor?.actorName || 'External Sync (Draft)'
            );
          draftId = Number(info.lastInsertRowid);
        }

        draftedCount += 1;
        recordAuditLog({
          actorType: actor?.actorType || 'SYSTEM',
          actorId: actor?.actorId || 'RESULT_SYNC',
          actorName: actor?.actorName || 'External Result Sync',
          actorRole: actor?.actorRole || 'SYSTEM',
          action: 'EXTERNAL_SYNC_RESULT_DRAFTED',
          targetType: 'MARKET_RESULT',
          targetId: String(draftId),
          details: {
            marketId: market.id,
            marketName: market.name,
            resultDate: rec.resultDate,
            openPana: mergedOpen,
            closePana: mergedClose,
            jodi,
          },
          ipAddress: actor?.ipAddress,
        });
        continue;
      }

      // AUTO_PUBLISH mode: all format, open < close, and market-day checks have passed
      let resultId: number;
      if (existing) {
        db.prepare(
          `UPDATE market_results
           SET open_pana = ?, open_digit = ?, close_pana = ?, close_digit = ?, jodi = ?,
               updated_by = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          mergedOpen,
          openDigit,
          mergedClose,
          closeDigit,
          jodi,
          actor?.actorName || 'Auto Result Sync',
          existing.id
        );
        resultId = existing.id;
      } else {
        const info = db
          .prepare(
            `INSERT INTO market_results (
              market_id, result_date, open_pana, open_digit, close_pana, close_digit, jodi,
              status, created_by, updated_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`
          )
          .run(
            market.id,
            rec.resultDate,
            mergedOpen,
            openDigit,
            mergedClose,
            closeDigit,
            jodi,
            actor?.actorName || 'Auto Result Sync',
            actor?.actorName || 'Auto Result Sync'
          );
        resultId = Number(info.lastInsertRowid);
      }

      const settlement = publishAndSettleResult({
        resultId,
        actorId: actor?.actorId || 'RESULT_SYNC',
        actorName: actor?.actorName || 'Auto Result Sync',
        actorRole: actor?.actorRole || 'SYSTEM',
        actorType: actor?.actorType || 'SYSTEM',
        ipAddress: actor?.ipAddress,
      });

      publishedCount += 1;
      settledBets += settlement.affectedBetCount;
      console.info(
        `[PRO MATKA] ResultSync (AUTO_PUBLISH): published ${market.name} (${rec.resultDate}) -> ${settlement.resultDisplay} (settled ${settlement.affectedBetCount} bet(s))`
      );
    } catch (marketErr) {
      console.error(
        `[PRO MATKA] ResultSync: failed updating market "${market.name}" (id=${market.id}):`,
        marketErr instanceof Error ? marketErr.message : marketErr
      );
    }
  }

  if (skippedUnmatchedNames.length > 0) {
    const uniqueSkipped = Array.from(new Set(skippedUnmatchedNames)).sort();
    const sig = uniqueSkipped.join('|');
    if (options?.forceLogUnmatched || sig !== lastLoggedUnmatchedSignature) {
      lastLoggedUnmatchedSignature = sig;
      const preview = uniqueSkipped.slice(0, 12).join(', ');
      const suffix = uniqueSkipped.length > 12 ? ` ... (+${uniqueSkipped.length - 12} more)` : '';
      console.info(
        `[PRO MATKA] ResultSync: ignored ${uniqueSkipped.length} unmapped/non-opted-in external market(s): ${preview}${suffix}`
      );
    }
  }

  return {
    fetchedCount: records.length,
    matchedCount,
    skippedUnmatchedCount: skippedUnmatchedNames.length,
    skippedUnmatchedNames,
    skippedInvalidTimingMarkets,
    draftedCount,
    publishedCount,
    updatedMarkets: draftedCount + publishedCount,
    settledBets,
    settlementMode,
  };
}

export interface ResultApiPollOutcome {
  ok: boolean;
  status: ExternalSyncStatus;
  manualRequired: boolean;
  httpStatus: number | null;
  fetchedCount: number;
  matchedCount: number;
  skippedUnmatchedCount?: number;
  updatedTimingsCount: number;
  draftedCount: number;
  publishedCount: number;
  settledMarkets: number;
  settledBets: number;
  settlementMode: ExternalSettlementMode;
  message: string;
  rateLimited?: boolean;
}

let isPolling = false;
let lastManualSyncAtMs = 0;

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

/**
 * Fetches an external result/timing source while safely following up to `maxRedirects` HTTP redirects.
 * - Re-validates EVERY redirect hop with `isSafeResultApiUrl` to preserve strict SSRF protection.
 * - Strips sensitive auth headers if a redirect crosses origins.
 * - Retries once after a short backoff on transient network/socket blips.
 */
export async function fetchSafeResultSource(
  initialUrl: string,
  options: {
    headers: Record<string, string>;
    signal: AbortSignal;
    maxRedirects?: number;
  }
): Promise<globalThis.Response> {
  const maxRedirects = options.maxRedirects ?? 5;

  const attemptOnce = async (): Promise<globalThis.Response> => {
    let currentUrl = initialUrl;
    const initialOrigin = new URL(initialUrl).origin;

    for (let hop = 0; hop <= maxRedirects; hop++) {
      if (!isSafeResultApiUrl(currentUrl)) {
        throw new Error(
          'Result sync URL blocked by SSRF security policy (private/local addresses are not permitted).'
        );
      }

      const currentOrigin = new URL(currentUrl).origin;
      const reqHeaders: Record<string, string> = { ...options.headers };
      if (currentOrigin !== initialOrigin) {
        delete reqHeaders['Authorization'];
        delete reqHeaders['X-API-Key'];
      }

      const resp = await fetch(currentUrl, {
        method: 'GET',
        headers: reqHeaders,
        redirect: 'manual',
        signal: options.signal,
      });

      if (REDIRECT_STATUS_CODES.has(resp.status)) {
        const location = resp.headers.get('location');
        if (!location) {
          return resp;
        }
        if (hop === maxRedirects) {
          throw new Error(`Too many redirects (>${maxRedirects}) while fetching result source.`);
        }
        try {
          await resp.body?.cancel();
        } catch {
          // ignore body cancel error
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      return resp;
    }

    throw new Error('Exceeded maximum redirect hops while fetching result source.');
  };

  try {
    return await attemptOnce();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (
      options.signal.aborted ||
      msg.includes('SSRF') ||
      msg.includes('Too many redirects') ||
      msg.includes('abort')
    ) {
      throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    if (options.signal.aborted) throw err;
    return await attemptOnce();
  }
}

export async function pollResultApiOnce(actor?: {
  actorId: string | number;
  actorName: string;
  actorRole: string;
  actorType: 'ADMIN' | 'SYSTEM';
  ipAddress?: string;
}): Promise<ResultApiPollOutcome> {
  const cfg = getResultApiConfig();
  const triggeredBy = actor ? `${actor.actorRole}:${actor.actorName}` : 'SCHEDULER';

  if (actor && Date.now() - lastManualSyncAtMs < MANUAL_SYNC_COOLDOWN_MS) {
    const waitSec = Math.ceil((MANUAL_SYNC_COOLDOWN_MS - (Date.now() - lastManualSyncAtMs)) / 1000);
    return {
      ok: false,
      status: cfg.lastStatus,
      manualRequired: cfg.manualRequired,
      httpStatus: cfg.lastHttpStatus,
      fetchedCount: 0,
      matchedCount: 0,
      updatedTimingsCount: 0,
      draftedCount: 0,
      publishedCount: 0,
      settledMarkets: 0,
      settledBets: 0,
      settlementMode: cfg.settlementMode,
      message: `Please wait ${waitSec}s before triggering another manual sync.`,
      rateLimited: true,
    };
  }

  if (isPolling) {
    return {
      ok: false,
      status: cfg.lastStatus,
      manualRequired: cfg.manualRequired,
      httpStatus: cfg.lastHttpStatus,
      fetchedCount: 0,
      matchedCount: 0,
      updatedTimingsCount: 0,
      draftedCount: 0,
      publishedCount: 0,
      settledMarkets: 0,
      settledBets: 0,
      settlementMode: cfg.settlementMode,
      message: 'An external sync job is already in progress.',
    };
  }

  if (actor) {
    lastManualSyncAtMs = Date.now();
  }

  const wasHealthy = isDpbossSyncHealthy(cfg);
  const wasUnavailable = cfg.lastStatus === 'UNAVAILABLE' || cfg.manualRequired;
  const nowIso = new Date().toISOString();

  const emitTimingSyncNotice = (resultDisplay: string) => {
    emitLiveResultUpdate({
      resultId: 0,
      marketId: 0,
      marketName: 'External Market Sync',
      isStarline: false,
      resultDate: getCurrentCycleDateIST(),
      openPana: null,
      closePana: null,
      resultDisplay,
      publishedAt: nowIso,
    });
  };

  const markUnavailableAndAlert = (reason: string, httpStatus: number | null): ResultApiPollOutcome => {
    const msg = `Unavailable / Manual Required: ${reason} Existing valid timings and results have been preserved.`;
    console.warn(`[PRO MATKA] ResultSync UNAVAILABLE: ${msg}`);

    setAppSetting(
      'result_api_config',
      {
        ...cfg,
        lastPolledAt: nowIso,
        lastHttpStatus: httpStatus,
        lastStatus: 'UNAVAILABLE',
        manualRequired: true,
        lastMessage: msg,
      },
      actor?.actorName || 'SYSTEM'
    );

    recordExternalSyncLog({
      sourceUrl: cfg.endpointUrl,
      triggeredBy,
      httpStatus,
      status: 'UNAVAILABLE',
      settlementMode: cfg.settlementMode,
      errorMessage: msg,
      details: { reason, preservedExistingRecords: true },
    });

    // Alert Admin in immutable audit log on transition into UNAVAILABLE (or on explicit manual check)
    if (!wasUnavailable || actor) {
      recordAuditLog({
        actorType: actor?.actorType || 'SYSTEM',
        actorId: actor?.actorId || 'RESULT_SYNC',
        actorName: actor?.actorName || 'External Result Sync',
        actorRole: actor?.actorRole || 'SYSTEM',
        action: 'EXTERNAL_SYNC_UNAVAILABLE_ALERT',
        targetType: 'RESULT_API',
        targetId: cfg.endpointUrl,
        details: { httpStatus, reason, manualRequired: true },
        ipAddress: actor?.ipAddress,
      });
    }

    if (wasHealthy) emitTimingSyncNotice('Timing Unavailable');

    return {
      ok: false,
      status: 'UNAVAILABLE',
      manualRequired: true,
      httpStatus,
      fetchedCount: 0,
      matchedCount: 0,
      updatedTimingsCount: 0,
      draftedCount: 0,
      publishedCount: 0,
      settledMarkets: 0,
      settledBets: 0,
      settlementMode: cfg.settlementMode,
      message: msg,
    };
  };

  if (!cfg.endpointUrl) {
    return markUnavailableAndAlert('External sync source URL is not configured.', null);
  }

  if (!isValidSyncTimezone(cfg.timezone)) {
    return markUnavailableAndAlert(`Unsupported timezone "${cfg.timezone}" (expected Asia/Kolkata).`, null);
  }

  if (!isSafeResultApiUrl(cfg.endpointUrl)) {
    const msg = 'Result sync URL blocked by SSRF security policy (private/local addresses are not permitted).';
    console.error(`[PRO MATKA] ResultSync error: ${msg}`);
    setAppSetting(
      'result_api_config',
      {
        ...cfg,
        lastPolledAt: nowIso,
        lastHttpStatus: null,
        lastStatus: 'ERROR',
        manualRequired: true,
        lastMessage: msg,
      },
      actor?.actorName || 'SYSTEM'
    );
    recordExternalSyncLog({
      sourceUrl: cfg.endpointUrl,
      triggeredBy,
      httpStatus: null,
      status: 'ERROR',
      settlementMode: cfg.settlementMode,
      errorMessage: msg,
    });
    if (wasHealthy) emitTimingSyncNotice('Timing Unavailable');
    return {
      ok: false,
      status: 'ERROR',
      manualRequired: true,
      httpStatus: null,
      fetchedCount: 0,
      matchedCount: 0,
      updatedTimingsCount: 0,
      draftedCount: 0,
      publishedCount: 0,
      settledMarkets: 0,
      settledBets: 0,
      settlementMode: cfg.settlementMode,
      message: msg,
    };
  }

  isPolling = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const apiKey = (process.env.RESULT_API_KEY || '').trim();
    const headers: Record<string, string> = {
      Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      'User-Agent': 'PRO-MATKA-ResultSync/2.0',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
      headers['X-API-Key'] = apiKey;
    }

    const resp = await fetchSafeResultSource(cfg.endpointUrl, {
      headers,
      signal: controller.signal,
    });

    const httpStatus = resp.status;
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const rawBody = await resp.text();

    // Check anti-bot / CAPTCHA / WAF protection first — NEVER bypass!
    const blockCheck = detectBlockedOrAntiBotResponse(httpStatus, resp.headers, rawBody);
    if (blockCheck.blocked) {
      return markUnavailableAndAlert(blockCheck.reason || `Blocked by source protection (HTTP ${httpStatus}).`, httpStatus);
    }

    if (!resp.ok) {
      return markUnavailableAndAlert(`Source responded with HTTP ${httpStatus}.`, httpStatus);
    }

    const trimmedBody = rawBody.trim();
    let records: ParsedExternalResult[] = [];
    let updatedTimingsCount = 0;
    let timingChangedCount = 0;
    let skippedInvalidTimingFromHtml = 0;

    const looksLikeJson =
      contentType.includes('application/json') ||
      trimmedBody.startsWith('{') ||
      trimmedBody.startsWith('[');

    if (looksLikeJson) {
      const payload = JSON.parse(trimmedBody);
      records = extractJsonResultRecords(payload);
    } else {
      const htmlReport = parseDpbossHtmlResults(rawBody, getCurrentCycleDateIST());
      const timingSync = syncDpbossTimingsFromHtml(rawBody);
      updatedTimingsCount = timingSync.syncedCount;
      timingChangedCount = timingSync.changedCount;
      skippedInvalidTimingFromHtml = timingSync.skippedInvalidTimingCount;

      if (htmlReport.rawBlockCount === 0 && timingSync.parsedMainCount === 0) {
        return markUnavailableAndAlert(
          'Source HTML returned 0 recognizable Main Market blocks (page markup may have changed or access may be restricted).',
          httpStatus
        );
      }

      records = htmlReport.records;
    }

    const summary = applyExternalResultRecords(records, actor, {
      forceLogUnmatched: Boolean(actor),
      settlementMode: cfg.settlementMode,
      timezone: cfg.timezone,
    });

    const modeSummary =
      cfg.settlementMode === 'DRAFT'
        ? `saved ${summary.draftedCount} draft(s) for Admin verification`
        : `published ${summary.publishedCount} result(s), settled ${summary.settledBets} bet(s)`;

    const message = `Synced ${summary.fetchedCount} valid result(s), matched ${summary.matchedCount} opted-in main market(s), updated ${updatedTimingsCount} timing(s), ${modeSummary}.`;

    setAppSetting(
      'result_api_config',
      {
        ...cfg,
        lastPolledAt: nowIso,
        lastSuccessAt: nowIso,
        lastHttpStatus: httpStatus,
        lastStatus: 'OK',
        manualRequired: false,
        lastMessage: message,
      },
      actor?.actorName || 'SYSTEM'
    );

    recordExternalSyncLog({
      sourceUrl: cfg.endpointUrl,
      triggeredBy,
      httpStatus,
      status: 'OK',
      settlementMode: cfg.settlementMode,
      fetchedCount: summary.fetchedCount,
      matchedMarketsCount: summary.matchedCount,
      updatedTimingsCount,
      draftedResultsCount: summary.draftedCount,
      publishedResultsCount: summary.publishedCount,
      settledBetsCount: summary.settledBets,
      details: {
        timingChangedCount,
        skippedUnmatchedCount: summary.skippedUnmatchedCount,
        skippedInvalidTimingFromHtml,
        skippedInvalidTimingMarkets: summary.skippedInvalidTimingMarkets,
      },
    });

    if (timingChangedCount > 0 || !wasHealthy) {
      emitTimingSyncNotice('Timing Synced');
    }

    if (actor) {
      recordAuditLog({
        actorType: actor.actorType,
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorRole: actor.actorRole,
        action: 'RESULT_API_SYNC',
        targetType: 'RESULT_API',
        targetId: 'POLL',
        details: {
          sourceUrl: cfg.endpointUrl,
          httpStatus,
          settlementMode: cfg.settlementMode,
          fetchedCount: summary.fetchedCount,
          matchedCount: summary.matchedCount,
          updatedTimingsCount,
          draftedCount: summary.draftedCount,
          publishedCount: summary.publishedCount,
          settledBets: summary.settledBets,
        },
        ipAddress: actor.ipAddress,
      });
    }

    return {
      ok: true,
      status: 'OK',
      manualRequired: false,
      httpStatus,
      fetchedCount: summary.fetchedCount,
      matchedCount: summary.matchedCount,
      skippedUnmatchedCount: summary.skippedUnmatchedCount,
      updatedTimingsCount,
      draftedCount: summary.draftedCount,
      publishedCount: summary.publishedCount,
      settledMarkets: summary.updatedMarkets,
      settledBets: summary.settledBets,
      settlementMode: cfg.settlementMode,
      message,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Network error';
    const reason = rawMsg.includes('abort')
      ? 'Source request timed out after 15s.'
      : `Source unreachable (${rawMsg}).`;
    return markUnavailableAndAlert(reason, null);
  } finally {
    clearTimeout(timeout);
    isPolling = false;
  }
}

export function startResultApiPoller() {
  const tick = () => {
    try {
      const cfg = getResultApiConfig();
      if (!cfg.enabled || !cfg.endpointUrl) return;
      const lastTs = cfg.lastPolledAt ? Date.parse(cfg.lastPolledAt) : 0;
      const elapsedSec = Number.isFinite(lastTs) ? (Date.now() - lastTs) / 1000 : Infinity;
      if (elapsedSec >= cfg.pollIntervalSec) {
        void pollResultApiOnce();
      }
    } catch (err) {
      console.error('[PRO MATKA] Result sync poller tick error:', err);
    }
  };

  setTimeout(tick, 3_000).unref();
  setInterval(tick, 5_000).unref();
}
