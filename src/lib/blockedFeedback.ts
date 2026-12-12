import type { MarketBlockReason, MarketStatusLabel } from '../shared/matkaRules';

export interface MarketAvailabilitySummary {
  isOpenForBetting: boolean;
  openSessionAvailable: boolean;
  closeSessionAvailable: boolean;
  statusLabel: MarketStatusLabel;
  blockReason?: MarketBlockReason | null;
  openBlockReason?: MarketBlockReason | null;
  closeBlockReason?: MarketBlockReason | null;
}

export interface BlockedMarketNotice {
  id: number;
  title: string;
  detail: string;
  reason: MarketBlockReason;
}

let lastVibrationAt = 0;

/**
 * Triggers a single light haptic pulse on supported mobile/touch devices.
 * No-ops silently on desktop or unsupported browsers and guards against double firing.
 */
export function triggerLightVibrationOnce(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;

  const isMobileOrTouch =
    (typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 0) ||
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

  if (!isMobileOrTouch) return;

  const now = Date.now();
  if (now - lastVibrationAt < 120) return;
  lastVibrationAt = now;

  try {
    navigator.vibrate(25);
  } catch {
    // Ignore restricted/unsupported vibration contexts
  }
}

export function getMarketStatusText(availability: MarketAvailabilitySummary, lang: string): string {
  const isHi = lang === 'hi';
  if (availability.statusLabel === 'TIMING_NOT_SET') {
    return isHi ? 'टाइमिंग सेट नहीं' : 'Timing Not Set';
  }
  if (availability.statusLabel === 'TIMING_UNAVAILABLE') {
    return isHi ? 'टाइमिंग उपलब्ध नहीं' : 'Timing Unavailable';
  }
  if (availability.statusLabel === 'OPEN') {
    return isHi ? 'मार्केट खुला है' : 'Market Open';
  }
  if (availability.statusLabel === 'CLOSE_ONLY') {
    return isHi ? 'केवल क्लोज़ बिड' : 'Close Bids Open';
  }
  if (
    availability.blockReason === 'RESULT_PUBLISHED' ||
    availability.blockReason === 'MARKET_LOCKED'
  ) {
    return isHi ? 'बेटिंग बंद है' : 'Betting Closed';
  }
  return isHi ? 'मार्केट बंद है' : 'Market Closed';
}

export function buildBlockedMarketFeedback(
  marketName: string,
  availability: MarketAvailabilitySummary,
  lang: string,
  overrideReason?: MarketBlockReason | null
): BlockedMarketNotice {
  const reason: MarketBlockReason =
    overrideReason ||
    availability.blockReason ||
    (availability.statusLabel === 'TIMING_NOT_SET'
      ? 'TIMING_NOT_SET'
      : availability.statusLabel === 'TIMING_UNAVAILABLE'
      ? 'TIMING_UNAVAILABLE'
      : 'MARKET_CLOSED');

  const isHi = lang === 'hi';

  switch (reason) {
    case 'TIMING_NOT_SET':
      return {
        id: Date.now(),
        reason,
        title: 'Timing Not Set',
        detail: isHi
          ? `${marketName} की टाइमिंग अभी एडमिन द्वारा सेट नहीं की गई है।`
          : `${marketName} opening and closing times have not been set yet.`,
      };
    case 'TIMING_UNAVAILABLE':
      return {
        id: Date.now(),
        reason,
        title: 'Timing Unavailable',
        detail: isHi
          ? `${marketName} की DPBOSS टाइमिंग अभी उपलब्ध नहीं है।`
          : `${marketName} timing from DPBOSS is currently unavailable.`,
      };
    case 'RESULT_PUBLISHED':
      return {
        id: Date.now(),
        reason,
        title: 'Betting Closed',
        detail: isHi
          ? `${marketName} का रिज़ल्ट जारी हो चुका है। अब बेटिंग बंद है।`
          : `Result already published for ${marketName}. Betting is closed.`,
      };
    case 'OPEN_RESULT_PUBLISHED':
      return {
        id: Date.now(),
        reason,
        title: 'Betting Closed',
        detail: isHi
          ? `${marketName} का ओपन रिज़ल्ट आ चुका है। ओपन सेशन बेटिंग बंद है।`
          : `Open result published for ${marketName}. Open session betting is closed.`,
      };
    case 'MARKET_LOCKED':
      return {
        id: Date.now(),
        reason,
        title: 'Betting Closed',
        detail: isHi
          ? `${marketName} अभी लॉक है। बेटिंग उपलब्ध नहीं है।`
          : `${marketName} is locked for betting right now.`,
      };
    case 'OPEN_BETTING_CLOSED':
      return {
        id: Date.now(),
        reason,
        title: 'Betting Closed',
        detail: isHi
          ? `${marketName} का ओपन सेशन बंद हो चुका है।`
          : `Open session betting is closed for ${marketName}.`,
      };
    case 'CLOSE_BETTING_CLOSED':
      return {
        id: Date.now(),
        reason,
        title: 'Betting Closed',
        detail: isHi
          ? `${marketName} का क्लोज़ सेशन बंद हो चुका है।`
          : `Close session betting is closed for ${marketName}.`,
      };
    case 'BETTING_CLOSED':
      return {
        id: Date.now(),
        reason,
        title: 'Betting Closed',
        detail: isHi
          ? `${marketName} में अभी बेटिंग बंद है।`
          : `Betting is currently closed for ${marketName}.`,
      };
    case 'MARKET_CLOSED':
    default:
      return {
        id: Date.now(),
        reason: 'MARKET_CLOSED',
        title: 'Market Closed',
        detail: isHi
          ? `${marketName} अभी बंद है।`
          : `${marketName} is currently closed for betting.`,
      };
  }
}
