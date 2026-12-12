import { db } from './db.ts';
import {
  decodeHtmlEntities,
  normalizeMarketName,
} from './resultApiPoller.ts';

// Explicitly exclude Gali Disawar / GL-DS, Starline, Jackpot, and DPBOSS ad/promo cards
const EXCLUDED_GLDS_OR_STARLINE_REGEX =
  /\b(?:gali|disawar|desawar|gl[-\s]?ds|glds|faridabad|ghaziabad|gaziyabad|delhi\s*bazar|shri\s*ganesh|starline|star\s*line|jackpot)\b/i;

const PROMO_PLACEHOLDER_REGEX = /add\s+your(?:s)?\s+game|email\s+us|support@dpboss|whatsapp|telegram/i;

export interface ParsedDpbossMainMarket {
  sourceName: string;
  displayName: string;
  openTime24: string | null;
  closeTime24: string | null;
  rawTimingText: string;
  invalidTimingReason?: string | null;
}

export interface TimingSyncReport {
  parsedMainCount: number;
  matchedCount: number;
  syncedCount: number;
  changedCount: number;
  skippedInvalidTimingCount: number;
  unmatchedConfiguredCount: number;
  excludedGldsOrStarlineCount: number;
}

/**
 * Parses a 24-hour "HH:MM" string into minutes of day (0..1439).
 */
export function parse24HourToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const m = String(hhmm).trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Strict timing validation: both open and close must be valid 24-hour HH:MM
 * and open time MUST be strictly earlier than close time (open < close).
 */
export function isValidOpenBeforeClose(
  openHHMM: string | null | undefined,
  closeHHMM: string | null | undefined
): boolean {
  const openMin = parse24HourToMinutes(openHHMM);
  const closeMin = parse24HourToMinutes(closeHHMM);
  if (openMin === null || closeMin === null) return false;
  return openMin < closeMin;
}

/**
 * Converts 12-hour time like "03:45 PM" or "12:02 AM" into 24-hour "HH:MM" (IST).
 * Returns null if the format is invalid; never fabricates a time.
 */
export function parse12HourTo24Hour(raw: string): string | null {
  const m = String(raw || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})\s*([AP]M)$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  const period = m[3].toUpperCase();
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;

  if (period === 'AM') {
    if (hour === 12) hour = 0;
  } else {
    if (hour !== 12) hour += 12;
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Canonical key for safe comparison of market names (spacing, punctuation,
 * BAZAAR vs BAZAR, SHREE/SRI vs SHRI) without merging genuinely distinct markets.
 */
export function canonicalMarketKey(raw: string): string {
  return normalizeMarketName(raw)
    .replace(/\[.*?\]/g, ' ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\bBAZAAR\b/g, 'BAZAR')
    .replace(/\bSHREE\b/g, 'SHRI')
    .replace(/\bSRI\b/g, 'SHRI')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Dedicated adapter for https://dpbosswow.life/ (and compatible DPBOSS-family HTML pages).
 * - Parses ONLY Main Matka market cards (stops before Starline/chart tables).
 * - Strictly excludes Gali Disawar, Starline, Jackpot, and promotional cards.
 * - Validates open < close for every extracted timing pair; never fabricates timings.
 */
export function parseDpbossMainMarketsHtml(html: string): {
  markets: ParsedDpbossMainMarket[];
  excludedGldsOrStarlineCount: number;
} {
  const body = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ');

  // Primary DPBOSS / dpbosswow.life main market container (<div class="tkt-val">)
  // Fallback: scan up to Starline/table sections if class name varies slightly on dpbosswow.life
  const sectionMatch = body.match(
    /<div[^>]*class=["'][^"']*\btkt-val\b[^"']*["'][^>]*>([\s\S]*?)(?=<div[^>]*class=["'][^"']*\b(?:my-table|wheel-section|mr-sl|starline)\b|$)/i
  );

  const scanHtml = sectionMatch
    ? sectionMatch[1]
    : body.split(/<div[^>]*class=["'][^"']*\b(?:my-table|wheel-section|mr-sl|starline)\b/i)[0] || body;

  const cardBlocks = [...scanHtml.matchAll(/<div\b[^>]*>([\s\S]*?)<\/div>/gi)];

  const seenCanonical = new Set<string>();
  const markets: ParsedDpbossMainMarket[] = [];
  let excludedGldsOrStarlineCount = 0;

  for (const match of cardBlocks) {
    const inner = match[1];
    // Support <h4> (classic DPBOSS) and <h3>/<h5> (dpbosswow.life variants)
    const heading = inner.match(/<h[345]\b[^>]*>([\s\S]*?)<\/h[345]>/i);
    if (!heading) continue;

    const rawName = decodeHtmlEntities(heading[1].replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
    const span = inner.match(/<span\b[^>]*>([\s\S]*?)<\/span>/i);
    const rawResult = span
      ? decodeHtmlEntities(span[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
      : '';

    if (!rawName || rawName.length > 80 || PROMO_PLACEHOLDER_REGEX.test(`${rawName} ${rawResult}`)) {
      continue;
    }

    if (EXCLUDED_GLDS_OR_STARLINE_REGEX.test(rawName)) {
      excludedGldsOrStarlineCount += 1;
      continue;
    }

    const sourceName = normalizeMarketName(rawName);
    const canonKey = canonicalMarketKey(sourceName);
    if (!canonKey || seenCanonical.has(canonKey)) {
      continue;
    }
    seenCanonical.add(canonKey);

    const pMatches = [...inner.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((pm) =>
      decodeHtmlEntities(pm[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
    );
    const rawTimingText = pMatches.join(' ') || decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

    const timeMatches = [...rawTimingText.matchAll(/(\d{1,2}:\d{2}\s*[AP]M)/gi)].map((t) =>
      parse12HourTo24Hour(t[1])
    );

    const rawOpen = timeMatches[0] || null;
    const rawClose = timeMatches[1] || null;

    let openTime24: string | null = null;
    let closeTime24: string | null = null;
    let invalidTimingReason: string | null = null;

    if (rawOpen && rawClose) {
      if (isValidOpenBeforeClose(rawOpen, rawClose)) {
        openTime24 = rawOpen;
        closeTime24 = rawClose;
      } else {
        invalidTimingReason = `Invalid timing order (open ${rawOpen} is not earlier than close ${rawClose})`;
      }
    } else {
      invalidTimingReason = 'Missing open or close timing';
    }

    markets.push({
      sourceName,
      displayName: sourceName,
      openTime24,
      closeTime24,
      rawTimingText: pMatches[0] || '',
      invalidTimingReason,
    });
  }

  return { markets, excludedGldsOrStarlineCount };
}

/**
 * Synchronizes open/close timings ONLY for existing configured Main Markets where:
 *   - is_starline = 0
 *   - COALESCE(is_gali_disawar, 0) = 0
 *   - COALESCE(auto_sync_enabled, 0) = 1
 *   - external_source_key is non-empty and matches the external source.
 *
 * Strictly enforces:
 *   - NEVER auto-creates new markets.
 *   - NEVER touches Starline or Gali Disawar markets (strictly admin-managed).
 *   - NEVER touches Main Markets with auto_sync_enabled = 0.
 *   - Validates open < close before updating; preserves existing valid records on missing/invalid source data.
 */
export function syncDpbossTimingsFromHtml(html: string): TimingSyncReport {
  const { markets: parsedMain, excludedGldsOrStarlineCount } = parseDpbossMainMarketsHtml(html);

  if (parsedMain.length === 0) {
    return {
      parsedMainCount: 0,
      matchedCount: 0,
      syncedCount: 0,
      changedCount: 0,
      skippedInvalidTimingCount: 0,
      unmatchedConfiguredCount: 0,
      excludedGldsOrStarlineCount,
    };
  }

  const byExact = new Map<string, ParsedDpbossMainMarket>();
  const byCanon = new Map<string, ParsedDpbossMainMarket>();
  for (const pm of parsedMain) {
    byExact.set(normalizeMarketName(pm.sourceName), pm);
    const ck = canonicalMarketKey(pm.sourceName);
    if (ck && !byCanon.has(ck)) byCanon.set(ck, pm);
  }

  // Strictly ONLY existing non-archived Main Markets explicitly opted in to external sync with a mapped external_source_key
  const dbMarkets = db
    .prepare(
      `SELECT id, name, external_source_key, open_time, close_time, timing_source
       FROM markets
       WHERE is_starline = 0
         AND COALESCE(is_gali_disawar, 0) = 0
         AND COALESCE(is_archived, 0) = 0
         AND COALESCE(auto_sync_enabled, 0) = 1
         AND external_source_key IS NOT NULL
         AND TRIM(external_source_key) != ''`
    )
    .all() as Array<{
    id: number;
    name: string;
    external_source_key: string;
    open_time: string;
    close_time: string;
    timing_source: string | null;
  }>;

  const markSyncedStmt = db.prepare(
    `UPDATE markets
     SET open_time = ?,
         close_time = ?,
         timing_source = 'DPBOSS',
         timing_synced_at = datetime('now'),
         updated_at = datetime('now')
     WHERE id = ?
       AND is_starline = 0
       AND COALESCE(is_gali_disawar, 0) = 0
       AND COALESCE(is_archived, 0) = 0
       AND COALESCE(auto_sync_enabled, 0) = 1`
  );

  let matchedCount = 0;
  let syncedCount = 0;
  let changedCount = 0;
  let skippedInvalidTimingCount = 0;
  let unmatchedConfiguredCount = 0;

  const tx = db.transaction(() => {
    for (const m of dbMarkets) {
      const configuredKey = normalizeMarketName(m.external_source_key);
      const matched = byExact.get(configuredKey) || byCanon.get(canonicalMarketKey(configuredKey));

      if (!matched) {
        unmatchedConfiguredCount += 1;
        // Preserve existing valid database records rather than overwriting or fabricating timings
        continue;
      }

      matchedCount += 1;

      if (
        matched.openTime24 &&
        matched.closeTime24 &&
        isValidOpenBeforeClose(matched.openTime24, matched.closeTime24)
      ) {
        syncedCount += 1;
        if (
          m.open_time !== matched.openTime24 ||
          m.close_time !== matched.closeTime24 ||
          m.timing_source !== 'DPBOSS'
        ) {
          changedCount += 1;
        }
        markSyncedStmt.run(matched.openTime24, matched.closeTime24, m.id);
      } else {
        skippedInvalidTimingCount += 1;
        // Preserve existing valid timing; do not overwrite with malformed/inverted values
      }
    }
  });

  tx.immediate();

  return {
    parsedMainCount: parsedMain.length,
    matchedCount,
    syncedCount,
    changedCount,
    skippedInvalidTimingCount,
    unmatchedConfiguredCount,
    excludedGldsOrStarlineCount,
  };
}
