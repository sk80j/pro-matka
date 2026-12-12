export type GameType =
  | 'SINGLE_DIGIT'
  | 'SINGLE_DIGIT_BULK'
  | 'JODI_DIGIT'
  | 'JODI_DIGIT_BULK'
  | 'SINGLE_PANA'
  | 'DOUBLE_PANA'
  | 'TRIPLE_PANA'
  | 'HALF_SANGAM'
  | 'FULL_SANGAM';

export type GaliDisawarGameType =
  | 'GALI_LEFT_DIGIT'
  | 'GALI_RIGHT_DIGIT'
  | 'GALI_JODI';

export type AnyGameType = GameType | GaliDisawarGameType;

export type RateKey =
  | 'SINGLE_DIGIT'
  | 'JODI_DIGIT'
  | 'SINGLE_PANA'
  | 'DOUBLE_PANA'
  | 'TRIPLE_PANA'
  | 'HALF_SANGAM'
  | 'FULL_SANGAM';

export type BetSession = 'OPEN' | 'CLOSE' | 'FULL';

export const GALI_DISAWAR_DIGIT_MIN_BET = 50;
export const GALI_DISAWAR_JODI_MIN_BET = 10;
export const GALI_DISAWAR_DIGIT_RATE = {
  basePoints: 100,
  payoutPoints: 900, // 9x: ₹100 bet -> ₹900 payout (₹50 -> ₹450)
} as const;

export interface GaliDisawarGameMeta {
  id: GaliDisawarGameType;
  label: string;
  labelHi: string;
  minBet: number;
  ruleSummary: string;
  ruleSummaryHi: string;
}

export const GALI_DISAWAR_GAME_TYPES: GaliDisawarGameMeta[] = [
  {
    id: 'GALI_JODI',
    label: 'Jodi',
    labelHi: 'जोड़ी',
    minBet: GALI_DISAWAR_JODI_MIN_BET,
    ruleSummary: 'Choose a full 2-digit Jodi (00–99, preserving leading zeros like 00, 05) matching the complete 2-digit result. Min ₹10.',
    ruleSummaryHi: '00 से 99 तक पूरी 2-अंक की जोड़ी चुनें (जैसे 00, 05, 41) जो पूरे रिज़ल्ट से मेल खाए। न्यूनतम ₹10।',
  },
  {
    id: 'GALI_LEFT_DIGIT',
    label: 'Left Digit',
    labelHi: 'लेफ्ट डिजिट',
    minBet: GALI_DISAWAR_DIGIT_MIN_BET,
    ruleSummary: 'Choose 1 digit (0–9) matching the left (first) digit of the 2-digit result. Example: result 41 → Left Digit is 4. Rate 9x (₹100 → ₹900), Min ₹50.',
    ruleSummaryHi: '0 से 9 तक एक अंक चुनें जो 2-अंक के रिज़ल्ट का बायाँ (पहला) अंक हो। उदाहरण: रिज़ल्ट 41 → Left Digit 4 होगा। रेट 9x (₹100 → ₹900), न्यूनतम ₹50।',
  },
  {
    id: 'GALI_RIGHT_DIGIT',
    label: 'Right Digit',
    labelHi: 'राइट डिजिट',
    minBet: GALI_DISAWAR_DIGIT_MIN_BET,
    ruleSummary: 'Choose 1 digit (0–9) matching the right (second) digit of the 2-digit result. Example: result 41 → Right Digit is 1. Rate 9x (₹100 → ₹900), Min ₹50.',
    ruleSummaryHi: '0 से 9 तक एक अंक चुनें जो 2-अंक के रिज़ल्ट का दायाँ (दूसरा) अंक हो। उदाहरण: रिज़ल्ट 41 → Right Digit 1 होगा। रेट 9x (₹100 → ₹900), न्यूनतम ₹50।',
  },
];

export const GALI_DISAWAR_ALLOWED_GAMES: readonly GaliDisawarGameType[] = [
  'GALI_JODI',
  'GALI_LEFT_DIGIT',
  'GALI_RIGHT_DIGIT',
] as const;

export const GALI_DISAWAR_ALLOWED_GAME_LABELS = [
  'Jodi',
  'Left Digit',
  'Right Digit',
] as const;

export const GALI_DISAWAR_GAME_TYPE_SET = new Set<string>(GALI_DISAWAR_ALLOWED_GAMES);

export function isGaliDisawarGameType(value: string): value is GaliDisawarGameType {
  return GALI_DISAWAR_GAME_TYPE_SET.has(value);
}

/**
 * Normalizes a Gali Disawar game type from either canonical code (GALI_JODI, GALI_LEFT_DIGIT,
 * GALI_RIGHT_DIGIT) or human label (Jodi, Left Digit, Right Digit).
 * Strictly rejects all regular Matka game types (Single Digit, Single Digit Bulk, Jodi Digit Bulk,
 * Single Pana, Double Pana, Triple Pana, Half Sangam, Full Sangam, etc.).
 */
export function normalizeGaliDisawarGameType(value: unknown): GaliDisawarGameType | null {
  const normalized = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

  if (normalized === 'GALI_JODI' || normalized === 'JODI') return 'GALI_JODI';
  if (normalized === 'GALI_LEFT_DIGIT' || normalized === 'LEFT_DIGIT') return 'GALI_LEFT_DIGIT';
  if (normalized === 'GALI_RIGHT_DIGIT' || normalized === 'RIGHT_DIGIT') return 'GALI_RIGHT_DIGIT';
  return null;
}

const GALI_DISAWAR_MARKET_NAME_REGEX =
  /\b(?:gali|disawar|desawar|gl[-\s]?ds|glds|faridabad|ghaziabad|gaziyabad)\b/i;

/**
 * Identifies whether a market belongs to the Gali Disawar (GL / DS) category
 * without ever matching Kalyan, Milan Day, Rajdhani Night, Main Bazar, Time Bazar, or Starline.
 */
export function isGaliDisawarMarketIdentity(market: {
  is_gali_disawar?: number | boolean | null;
  isGaliDisawar?: boolean | null;
  is_starline?: number | boolean | null;
  isStarline?: boolean | null;
  name?: string | null;
  slug?: string | null;
}): boolean {
  if (Boolean(market.is_starline ?? market.isStarline)) {
    return false;
  }
  if (Boolean(market.is_gali_disawar ?? market.isGaliDisawar)) {
    return true;
  }
  const combined = `${market.name ?? ''} ${market.slug ?? ''}`;
  return GALI_DISAWAR_MARKET_NAME_REGEX.test(combined);
}

export interface GameTypeMeta {
  id: GameType;
  rateKey: RateKey;
  label: string;
  labelHi: string;
  requiresSession: boolean;
  starlineSupported: boolean;
  ruleSummary: string;
  ruleSummaryHi: string;
}

export const GAME_TYPES: GameTypeMeta[] = [
  {
    id: 'SINGLE_DIGIT',
    rateKey: 'SINGLE_DIGIT',
    label: 'Single Digit',
    labelHi: 'सिंगल डिजिट',
    requiresSession: true,
    starlineSupported: true,
    ruleSummary: 'Choose any single digit from 0 to 9 for Open or Close session. Matches the unit digit of the declared Pana sum.',
    ruleSummaryHi: 'ओपन या क्लोज सेशन के लिए 0 से 9 के बीच एक अंक चुनें। घोषित पाना के योग के अंतिम अंक से मिलान होने पर जीत होती है।',
  },
  {
    id: 'SINGLE_DIGIT_BULK',
    rateKey: 'SINGLE_DIGIT',
    label: 'Single Digit Bulk',
    labelHi: 'सिंगल डिजिट बल्क',
    requiresSession: true,
    starlineSupported: true,
    ruleSummary: 'Enter stake once and tap digits 0–9 repeatedly to accumulate points on multiple digits quickly.',
    ruleSummaryHi: 'एक बार पॉइंट दर्ज करें और 0–9 अंकों पर टैप करके कई अंकों पर तुरंत दांव जोड़ें।',
  },
  {
    id: 'JODI_DIGIT',
    rateKey: 'JODI_DIGIT',
    label: 'Jodi Digit',
    labelHi: 'जोड़ी डिजिट',
    requiresSession: false,
    starlineSupported: false,
    ruleSummary: 'Choose a valid two-digit pair (00–99) combining Open Digit and Close Digit. Available before Open closes.',
    ruleSummaryHi: 'ओपन और क्लोज अंक के संयोजन से 00 से 99 के बीच दो अंकों की जोड़ी चुनें। ओपन बंद होने से पहले उपलब्ध।',
  },
  {
    id: 'JODI_DIGIT_BULK',
    rateKey: 'JODI_DIGIT',
    label: 'Jodi Digit Bulk',
    labelHi: 'जोड़ी डिजिट बल्क',
    requiresSession: false,
    starlineSupported: false,
    ruleSummary: 'Enter stake and rapidly select multiple valid two-digit Jodis from filtered 00–99 suggestions.',
    ruleSummaryHi: 'पॉइंट दर्ज करें और 00–99 सुझावों में से एक साथ कई जोड़ियां चुनें।',
  },
  {
    id: 'SINGLE_PANA',
    rateKey: 'SINGLE_PANA',
    label: 'Single Pana',
    labelHi: 'सिंगल पाना',
    requiresSession: true,
    starlineSupported: true,
    ruleSummary: 'Choose a 3-digit Pana with three distinct digits in standard Matka order (120 valid combinations).',
    ruleSummaryHi: 'तीन अलग-अलग अंकों का मानक क्रम वाला 3-अंकीय पाना चुनें (120 मान्य संयोजन)।',
  },
  {
    id: 'DOUBLE_PANA',
    rateKey: 'DOUBLE_PANA',
    label: 'Double Pana',
    labelHi: 'डबल पाना',
    requiresSession: true,
    starlineSupported: true,
    ruleSummary: 'Choose a 3-digit Pana with exactly two identical digits in standard Matka order (90 valid combinations).',
    ruleSummaryHi: 'दो समान अंकों वाला मानक क्रम का 3-अंकीय पाना चुनें (90 मान्य संयोजन)।',
  },
  {
    id: 'TRIPLE_PANA',
    rateKey: 'TRIPLE_PANA',
    label: 'Triple Pana',
    labelHi: 'ट्रिपल पाना',
    requiresSession: true,
    starlineSupported: true,
    ruleSummary: 'Choose a 3-digit Pana where all three digits are identical (000 through 999, 10 valid combinations).',
    ruleSummaryHi: 'तीनों समान अंकों वाला 3-अंकीय पाना चुनें (000 से 999 तक 10 मान्य संयोजन)।',
  },
  {
    id: 'HALF_SANGAM',
    rateKey: 'HALF_SANGAM',
    label: 'Half Sangam',
    labelHi: 'हाफ संगम',
    requiresSession: true,
    starlineSupported: false,
    ruleSummary: 'Pair either Open Digit + Close Pana, or Close Digit + Open Pana. Available before Open session closes.',
    ruleSummaryHi: 'ओपन अंक + क्लोज पाना या क्लोज अंक + ओपन पाना का संयोजन चुनें। ओपन बंद होने से पहले उपलब्ध।',
  },
  {
    id: 'FULL_SANGAM',
    rateKey: 'FULL_SANGAM',
    label: 'Full Sangam',
    labelHi: 'फुल संगम',
    requiresSession: false,
    starlineSupported: false,
    ruleSummary: 'Select both a valid Open Pana and a valid Close Pana. Available before Open session closes.',
    ruleSummaryHi: 'एक मान्य ओपन पाना और एक मान्य क्लोज पाना दोनों चुनें। ओपन बंद होने से पहले उपलब्ध।',
  },
];

export const GAME_TYPE_MAP: Record<GameType, GameTypeMeta> = Object.fromEntries(
  GAME_TYPES.map((g) => [g.id, g])
) as Record<GameType, GameTypeMeta>;

// Matka digit sort order: 1 < 2 < 3 < 4 < 5 < 6 < 7 < 8 < 9 < 0
const MATKA_ORDER = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

function generatePanas() {
  const single: string[] = [];
  const doubleP: string[] = [];
  const triple: string[] = [];

  for (let i = 0; i < 10; i++) {
    for (let j = i; j < 10; j++) {
      for (let k = j; k < 10; k++) {
        const pana = `${MATKA_ORDER[i]}${MATKA_ORDER[j]}${MATKA_ORDER[k]}`;
        if (i === j && j === k) {
          triple.push(pana);
        } else if (i === j || j === k) {
          doubleP.push(pana);
        } else {
          single.push(pana);
        }
      }
    }
  }
  return {
    single: single.sort(),
    doubleP: doubleP.sort(),
    triple: triple.sort(),
    all: [...single, ...doubleP, ...triple].sort(),
  };
}

const PANA_SETS = generatePanas();
export const SINGLE_PANAS: string[] = PANA_SETS.single; // 120
export const DOUBLE_PANAS: string[] = PANA_SETS.doubleP; // 90
export const TRIPLE_PANAS: string[] = PANA_SETS.triple; // 10
export const ALL_VALID_PANAS: string[] = PANA_SETS.all; // 220

export const SINGLE_PANA_SET = new Set(SINGLE_PANAS);
export const DOUBLE_PANA_SET = new Set(DOUBLE_PANAS);
export const TRIPLE_PANA_SET = new Set(TRIPLE_PANAS);
export const ALL_PANA_SET = new Set(ALL_VALID_PANAS);

export const ALL_DIGITS: string[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
export const ALL_JODIS: string[] = Array.from({ length: 100 }, (_, i) => i.toString().padStart(2, '0'));
export const JODI_SET = new Set(ALL_JODIS);

export function getPanaDigit(pana: string): string {
  if (!/^\d{3}$/.test(pana)) return '';
  const sum = Number(pana[0]) + Number(pana[1]) + Number(pana[2]);
  return String(sum % 10);
}

export function formatResultDisplay(
  openPana?: string | null,
  closePana?: string | null,
  isStarline = false,
  jodiOverride?: string | null
): string {
  if (isStarline) {
    if (!openPana) return '***-*';
    return `${openPana}-${getPanaDigit(openPana)}`;
  }
  if (!openPana && !closePana) {
    if (jodiOverride && /^\d{2}$/.test(jodiOverride)) {
      return jodiOverride;
    }
    return '***-**-***';
  }
  const openDigit = openPana ? getPanaDigit(openPana) : '*';
  const closeDigit = closePana ? getPanaDigit(closePana) : '*';
  return `${openPana || '***'}-${openDigit}${closeDigit}-${closePana || '***'}`;
}

export function getRateKeyForGame(gameType: GameType): RateKey {
  return GAME_TYPE_MAP[gameType].rateKey;
}

export interface BetValidationResult {
  valid: boolean;
  normalizedSelection: string;
  normalizedSession: BetSession;
  error?: string;
}

export function validateSelection(
  gameType: GameType,
  rawSelection: string,
  rawSession?: string,
  isStarline = false
): BetValidationResult {
  const meta = GAME_TYPE_MAP[gameType];
  if (!meta) {
    return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: 'Invalid game type.' };
  }
  if (isStarline && !meta.starlineSupported) {
    return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: `${meta.label} is not available for Starline markets.` };
  }

  const sel = (rawSelection || '').trim();
  const sess = (rawSession || '').toUpperCase() as BetSession;

  if (gameType === 'SINGLE_DIGIT' || gameType === 'SINGLE_DIGIT_BULK') {
    if (!/^[0-9]$/.test(sel)) {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: 'Single Digit must be a single digit from 0 to 9.' };
    }
    const finalSess: BetSession = isStarline ? 'OPEN' : sess === 'OPEN' || sess === 'CLOSE' ? sess : 'OPEN';
    if (!isStarline && sess !== 'OPEN' && sess !== 'CLOSE') {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: 'Please select Open or Close session.' };
    }
    return { valid: true, normalizedSelection: sel, normalizedSession: finalSess };
  }

  if (gameType === 'JODI_DIGIT' || gameType === 'JODI_DIGIT_BULK') {
    if (!JODI_SET.has(sel)) {
      return { valid: false, normalizedSelection: '', normalizedSession: 'FULL', error: 'Jodi Digit must be a valid two-digit number from 00 to 99.' };
    }
    return { valid: true, normalizedSelection: sel, normalizedSession: 'FULL' };
  }

  if (gameType === 'SINGLE_PANA') {
    if (!SINGLE_PANA_SET.has(sel)) {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: `"${sel}" is not a valid Single Pana combination.` };
    }
    if (!isStarline && sess !== 'OPEN' && sess !== 'CLOSE') {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: 'Please select Open or Close session.' };
    }
    return { valid: true, normalizedSelection: sel, normalizedSession: isStarline ? 'OPEN' : sess };
  }

  if (gameType === 'DOUBLE_PANA') {
    if (!DOUBLE_PANA_SET.has(sel)) {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: `"${sel}" is not a valid Double Pana combination.` };
    }
    if (!isStarline && sess !== 'OPEN' && sess !== 'CLOSE') {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: 'Please select Open or Close session.' };
    }
    return { valid: true, normalizedSelection: sel, normalizedSession: isStarline ? 'OPEN' : sess };
  }

  if (gameType === 'TRIPLE_PANA') {
    if (!TRIPLE_PANA_SET.has(sel)) {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: `"${sel}" is not a valid Triple Pana (000–999).` };
    }
    if (!isStarline && sess !== 'OPEN' && sess !== 'CLOSE') {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: 'Please select Open or Close session.' };
    }
    return { valid: true, normalizedSelection: sel, normalizedSession: isStarline ? 'OPEN' : sess };
  }

  if (gameType === 'HALF_SANGAM') {
    // Format: "D-PPP" where D is single digit and PPP is valid 3-digit pana
    // Session OPEN means Open Digit + Close Pana; Session CLOSE means Close Digit + Open Pana
    if (sess !== 'OPEN' && sess !== 'CLOSE') {
      return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: 'Select Open Digit + Close Pana or Close Digit + Open Pana.' };
    }
    const parts = sel.split('-').map((p) => p.trim());
    if (parts.length !== 2 || !/^[0-9]$/.test(parts[0]) || !ALL_PANA_SET.has(parts[1])) {
      return { valid: false, normalizedSelection: '', normalizedSession: sess, error: 'Half Sangam requires a valid digit (0–9) paired with a valid 3-digit Pana.' };
    }
    return { valid: true, normalizedSelection: `${parts[0]}-${parts[1]}`, normalizedSession: sess };
  }

  if (gameType === 'FULL_SANGAM') {
    const parts = sel.split('-').map((p) => p.trim());
    if (parts.length !== 2 || !ALL_PANA_SET.has(parts[0]) || !ALL_PANA_SET.has(parts[1])) {
      return { valid: false, normalizedSelection: '', normalizedSession: 'FULL', error: 'Full Sangam requires both a valid Open Pana and a valid Close Pana.' };
    }
    return { valid: true, normalizedSelection: `${parts[0]}-${parts[1]}`, normalizedSession: 'FULL' };
  }

  return { valid: false, normalizedSelection: '', normalizedSession: 'OPEN', error: 'Unsupported game selection.' };
}

export function validateGaliDisawarSelection(
  rawGameType: string,
  rawSelection: string
): BetValidationResult {
  const gameType = normalizeGaliDisawarGameType(rawGameType);
  if (!gameType) {
    return {
      valid: false,
      normalizedSelection: '',
      normalizedSession: 'FULL',
      error: 'Invalid game type for Gali Disawar market. Only Jodi, Left Digit, and Right Digit are allowed.',
    };
  }

  const sel = String(rawSelection ?? '').trim();

  if (gameType === 'GALI_LEFT_DIGIT' || gameType === 'GALI_RIGHT_DIGIT') {
    if (!/^[0-9]$/.test(sel)) {
      return {
        valid: false,
        normalizedSelection: '',
        normalizedSession: 'FULL',
        error: `${gameType === 'GALI_LEFT_DIGIT' ? 'Left Digit' : 'Right Digit'} must be a single digit from 0 to 9.`,
      };
    }
    return { valid: true, normalizedSelection: sel, normalizedSession: 'FULL' };
  }

  // GALI_JODI: strictly 2 digits 00-99, preserving leading zeros (e.g., "00", "05")
  if (!/^\d{2}$/.test(sel) || !JODI_SET.has(sel)) {
    return {
      valid: false,
      normalizedSelection: '',
      normalizedSession: 'FULL',
      error: 'Jodi must be a valid 2-digit number from 00 to 99 (including leading zeros like 00 or 05).',
    };
  }
  return { valid: true, normalizedSelection: sel, normalizedSession: 'FULL' };
}

export interface SettlementEvaluation {
  canSettle: boolean;
  won: boolean;
  payoutPoints: number;
  formulaText: string;
}

export function evaluateBetAgainstResult(params: {
  gameType: AnyGameType;
  session: BetSession;
  selection: string;
  stakePoints: number;
  basePoints: number;
  payoutPerBase: number;
  openPana: string | null;
  closePana: string | null;
  jodi?: string | null;
  isStarline: boolean;
}): SettlementEvaluation {
  const { gameType, session, selection, stakePoints, basePoints, payoutPerBase, openPana, closePana, jodi: explicitJodi, isStarline } = params;
  const openDigit = openPana ? getPanaDigit(openPana) : null;
  const closeDigit = closePana ? getPanaDigit(closePana) : null;
  const jodi =
    openDigit !== null && closeDigit !== null
      ? `${openDigit}${closeDigit}`
      : explicitJodi && /^\d{2}$/.test(explicitJodi)
      ? explicitJodi
      : null;

  const expectedPayout = Math.floor((stakePoints / basePoints) * payoutPerBase);
  const formula = `${stakePoints} pts × (${payoutPerBase.toLocaleString('en-IN')} / ${basePoints}) = ${expectedPayout.toLocaleString('en-IN')} pts`;

  // Gali Disawar settlement (2-digit result, e.g., "41" -> Left Digit "4", Right Digit "1", Jodi "41")
  if (gameType === 'GALI_LEFT_DIGIT') {
    if (!jodi) return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
    const won = selection === jodi[0];
    return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
  }

  if (gameType === 'GALI_RIGHT_DIGIT') {
    if (!jodi) return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
    const won = selection === jodi[1];
    return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
  }

  if (gameType === 'GALI_JODI') {
    if (!jodi) return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
    const won = selection === jodi;
    return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
  }

  if (isStarline) {
    if (!openPana || !openDigit) {
      return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
    }
    if (gameType === 'SINGLE_DIGIT' || gameType === 'SINGLE_DIGIT_BULK') {
      const won = selection === openDigit;
      return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
    }
    if (gameType === 'SINGLE_PANA' || gameType === 'DOUBLE_PANA' || gameType === 'TRIPLE_PANA') {
      const won = selection === openPana;
      return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
    }
    return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
  }

  // Standard market settlement
  if (gameType === 'SINGLE_DIGIT' || gameType === 'SINGLE_DIGIT_BULK') {
    if (session === 'OPEN') {
      if (!openDigit) return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
      const won = selection === openDigit;
      return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
    }
    if (session === 'CLOSE') {
      if (!closeDigit) return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
      const won = selection === closeDigit;
      return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
    }
  }

  if (gameType === 'SINGLE_PANA' || gameType === 'DOUBLE_PANA' || gameType === 'TRIPLE_PANA') {
    if (session === 'OPEN') {
      if (!openPana) return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
      const won = selection === openPana;
      return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
    }
    if (session === 'CLOSE') {
      if (!closePana) return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
      const won = selection === closePana;
      return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
    }
  }

  if (gameType === 'JODI_DIGIT' || gameType === 'JODI_DIGIT_BULK') {
    if (!jodi) return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
    const won = selection === jodi;
    return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
  }

  if (gameType === 'HALF_SANGAM') {
    if (!openPana || !closePana || !openDigit || !closeDigit) {
      return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
    }
    const [digitPart, panaPart] = selection.split('-');
    const won =
      session === 'OPEN'
        ? digitPart === openDigit && panaPart === closePana
        : digitPart === closeDigit && panaPart === openPana;
    return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
  }

  if (gameType === 'FULL_SANGAM') {
    if (!openPana || !closePana) {
      return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
    }
    const [oPana, cPana] = selection.split('-');
    const won = oPana === openPana && cPana === closePana;
    return { canSettle: true, won, payoutPoints: won ? expectedPayout : 0, formulaText: won ? formula : 'No match' };
  }

  return { canSettle: false, won: false, payoutPoints: 0, formulaText: '' };
}

export function getISTNow(): { dateStr: string; minutesOfDay: number; timeLabel: string } {
  const now = new Date();
  const istFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(istFormatter.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  const minute = Number(parts.minute);
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    minutesOfDay: hour * 60 + minute,
    timeLabel: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} IST`,
  };
}

const STRICT_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidHHMM(hhmm: string | null | undefined): boolean {
  if (typeof hhmm !== 'string') return false;
  return STRICT_HHMM_REGEX.test(hhmm.trim());
}

export function parseHHMM(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
}

export function formatHHMM12(hhmm: string | null | undefined): string {
  if (!isValidHHMM(hhmm)) return '--:--';
  const [hStr, mStr] = hhmm!.trim().split(':');
  const h = Number(hStr);
  const m = Number(mStr || 0);
  if (isNaN(h)) return '--:--';
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

export interface ActiveMarketCycleIST {
  marketDate: string; // Active market_date respecting the daily 1:00 AM IST reset boundary
  calendarDate: string; // Raw IST calendar date
  minutesOfDay: number; // 0..1439 in IST
  cycleMinutesOfDay: number; // 0..1439 after reset; 1440..1499 during pre-reset window (00:00..00:59)
  isBeforeDailyReset: boolean;
  resetTimeHHMM: string;
  timeLabel: string;
}

/**
 * Computes the authoritative active market_date in Asia/Kolkata (IST) respecting
 * the daily reset boundary (default 01:00 AM IST, admin-configurable).
 * Before the reset time (e.g., 00:00–00:59 IST), markets stay on the previous day's
 * cycle so published markets do not prematurely reopen at midnight. At 01:00 AM IST,
 * marketDate rolls over cleanly to the new day.
 */
export function getActiveMarketCycleIST(
  resetTimeHHMM = '01:00',
  date = new Date()
): ActiveMarketCycleIST {
  const safeReset = isValidHHMM(resetTimeHHMM) ? resetTimeHHMM.trim() : '01:00';
  const resetMinutes = parseHHMM(safeReset);
  const istMs = date.getTime() + 330 * 60 * 1000;
  const ist = new Date(istMs);

  const calendarDate = `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(
    ist.getUTCDate()
  ).padStart(2, '0')}`;
  const minutesOfDay = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const isBeforeDailyReset = resetMinutes > 0 && minutesOfDay < resetMinutes;

  let marketDate = calendarDate;
  if (isBeforeDailyReset) {
    const prev = new Date(istMs - 24 * 60 * 60 * 1000);
    marketDate = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}-${String(
      prev.getUTCDate()
    ).padStart(2, '0')}`;
  }

  const hh12 = ist.getUTCHours() % 12 || 12;
  const ampm = ist.getUTCHours() >= 12 ? 'PM' : 'AM';
  const timeLabel = `${String(hh12).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')} ${ampm} IST`;

  return {
    marketDate,
    calendarDate,
    minutesOfDay,
    cycleMinutesOfDay: isBeforeDailyReset ? minutesOfDay + 1440 : minutesOfDay,
    isBeforeDailyReset,
    resetTimeHHMM: safeReset,
    timeLabel,
  };
}

export type MarketStatusLabel =
  | 'OPEN'
  | 'CLOSE_ONLY'
  | 'CLOSED'
  | 'TIMING_NOT_SET'
  | 'TIMING_UNAVAILABLE';

export type MarketBlockReason =
  | 'TIMING_NOT_SET'
  | 'TIMING_UNAVAILABLE'
  | 'RESULT_PUBLISHED'
  | 'OPEN_RESULT_PUBLISHED'
  | 'MARKET_LOCKED'
  | 'MARKET_CLOSED'
  | 'BETTING_CLOSED'
  | 'OPEN_BETTING_CLOSED'
  | 'CLOSE_BETTING_CLOSED';

export interface TodayMarketResultState {
  hasOpenResult?: boolean;
  hasCloseResult?: boolean;
  hasFinalResult?: boolean;
}

export interface MarketStatusComputed {
  isOpenForBetting: boolean;
  openSessionAvailable: boolean;
  closeSessionAvailable: boolean;
  statusLabel: MarketStatusLabel;
  blockReason?: MarketBlockReason | null;
  openBlockReason?: MarketBlockReason | null;
  closeBlockReason?: MarketBlockReason | null;
  lockMinutesBefore?: number;
}

export function computeMarketAvailability(
  market: {
    is_enabled: number;
    manual_status: string; // 'AUTO' | 'OPEN' | 'CLOSED'
    open_time: string | null | undefined;
    close_time: string | null | undefined;
    open_result_time?: string | null;
    result_time?: string | null;
    lock_minutes_before?: number | null;
    open_bid_enabled: number;
    close_bid_enabled: number;
    is_starline: number;
    is_gali_disawar?: number | boolean | null;
    timing_source?: string | null;
    timing_synced_at?: string | null;
    auto_sync_enabled?: number | boolean | null;
  },
  nowOrOptions?:
    | number
    | {
        nowMinutes?: number;
        cycleMinutesOfDay?: number;
        defaultLockMinutesBefore?: number;
        todayResult?: TodayMarketResultState | null;
        dpbossSyncHealthy?: boolean;
        maxTimingAgeHours?: number;
      }
): MarketStatusComputed {
  const nowMinutes = typeof nowOrOptions === 'number' ? nowOrOptions : nowOrOptions?.nowMinutes;
  const fallbackLock =
    typeof nowOrOptions === 'object' && nowOrOptions !== null
      ? Number(nowOrOptions.defaultLockMinutesBefore ?? 0)
      : 0;
  const todayResult =
    typeof nowOrOptions === 'object' && nowOrOptions !== null ? nowOrOptions.todayResult ?? null : null;
  const dpbossSyncHealthy =
    typeof nowOrOptions === 'object' && nowOrOptions !== null && nowOrOptions.dpbossSyncHealthy !== undefined
      ? Boolean(nowOrOptions.dpbossSyncHealthy)
      : true;
  const maxTimingAgeHours =
    typeof nowOrOptions === 'object' && nowOrOptions !== null && nowOrOptions.maxTimingAgeHours !== undefined
      ? Math.max(1, Number(nowOrOptions.maxTimingAgeHours))
      : 36;

  const isGaliDisawar = Boolean(market.is_gali_disawar);
  const current = nowMinutes ?? getISTNow().minutesOfDay;
  const cycleCurrent =
    typeof nowOrOptions === 'object' && nowOrOptions !== null && nowOrOptions.cycleMinutesOfDay !== undefined
      ? nowOrOptions.cycleMinutesOfDay
      : current;

  // ---------------------------------------------------------------------------
  // 1. GALI DISAWAR (GL-DS): Strictly Admin-controlled opening & closing times
  // ---------------------------------------------------------------------------
  if (isGaliDisawar) {
    const gldsLockRaw =
      market.lock_minutes_before !== undefined && market.lock_minutes_before !== null
        ? Number(market.lock_minutes_before)
        : 0;
    const gldsLockMins = Number.isFinite(gldsLockRaw)
      ? Math.max(0, Math.min(180, Math.floor(gldsLockRaw)))
      : 0;

    // Until Admin sets and saves BOTH opening and closing times, GL-DS must NOT start.
    const hasBothTimes = isValidHHMM(market.open_time) && isValidHHMM(market.close_time);
    if (!hasBothTimes) {
      return {
        isOpenForBetting: false,
        openSessionAvailable: false,
        closeSessionAvailable: false,
        statusLabel: 'TIMING_NOT_SET',
        blockReason: 'TIMING_NOT_SET',
        openBlockReason: 'TIMING_NOT_SET',
        closeBlockReason: 'TIMING_NOT_SET',
        lockMinutesBefore: gldsLockMins,
      };
    }

    if (!market.is_enabled || market.manual_status === 'CLOSED') {
      return {
        isOpenForBetting: false,
        openSessionAvailable: false,
        closeSessionAvailable: false,
        statusLabel: 'CLOSED',
        blockReason: 'MARKET_LOCKED',
        openBlockReason: 'MARKET_LOCKED',
        closeBlockReason: 'MARKET_LOCKED',
        lockMinutesBefore: gldsLockMins,
      };
    }

    // Stop accepting GL-DS bets as soon as today's final 2-digit result is published
    if (todayResult?.hasFinalResult || todayResult?.hasCloseResult) {
      return {
        isOpenForBetting: false,
        openSessionAvailable: false,
        closeSessionAvailable: false,
        statusLabel: 'CLOSED',
        blockReason: 'RESULT_PUBLISHED',
        openBlockReason: 'RESULT_PUBLISHED',
        closeBlockReason: 'RESULT_PUBLISHED',
        lockMinutesBefore: gldsLockMins,
      };
    }

    if (market.manual_status === 'OPEN') {
      return {
        isOpenForBetting: true,
        openSessionAvailable: true,
        closeSessionAvailable: true,
        statusLabel: 'OPEN',
        blockReason: null,
        openBlockReason: null,
        closeBlockReason: null,
        lockMinutesBefore: gldsLockMins,
      };
    }

    // Follow Admin-saved open -> close betting window (supports same-day and overnight windows)
    const openMin = parseHHMM(market.open_time!.trim());
    const rawCloseMin = parseHHMM(market.close_time!.trim());
    const closeMin = (rawCloseMin - gldsLockMins + 1440) % 1440;

    let inWindow = false;
    if (openMin < closeMin) {
      inWindow = current >= openMin && current < closeMin;
    } else if (closeMin < openMin) {
      // Overnight schedule (e.g. 22:00 -> 04:30)
      inWindow = current >= openMin || current < closeMin;
    }

    if (!inWindow) {
      return {
        isOpenForBetting: false,
        openSessionAvailable: false,
        closeSessionAvailable: false,
        statusLabel: 'CLOSED',
        blockReason: 'MARKET_CLOSED',
        openBlockReason: 'MARKET_CLOSED',
        closeBlockReason: 'MARKET_CLOSED',
        lockMinutesBefore: gldsLockMins,
      };
    }

    return {
      isOpenForBetting: true,
      openSessionAvailable: true,
      closeSessionAvailable: true,
      statusLabel: 'OPEN',
      blockReason: null,
      openBlockReason: null,
      closeBlockReason: null,
      lockMinutesBefore: gldsLockMins,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. STARLINE MARKETS: Strictly Admin-managed (excluded from external sync)
  // ---------------------------------------------------------------------------
  const rawLock =
    market.lock_minutes_before !== undefined && market.lock_minutes_before !== null
      ? Number(market.lock_minutes_before)
      : fallbackLock;
  const lockMins = Number.isFinite(rawLock) ? Math.max(0, Math.min(180, Math.floor(rawLock))) : 0;

  if (!market.is_enabled || market.manual_status === 'CLOSED') {
    return {
      isOpenForBetting: false,
      openSessionAvailable: false,
      closeSessionAvailable: false,
      statusLabel: 'CLOSED',
      blockReason: 'MARKET_LOCKED',
      openBlockReason: 'MARKET_LOCKED',
      closeBlockReason: 'MARKET_LOCKED',
      lockMinutesBefore: lockMins,
    };
  }

  const openResultArrived = Boolean(todayResult?.hasOpenResult || todayResult?.hasFinalResult);
  const closeResultArrived = Boolean(
    todayResult?.hasCloseResult || todayResult?.hasFinalResult || (market.is_starline && openResultArrived)
  );

  // Close/final result stops all sessions immediately
  if (closeResultArrived) {
    return {
      isOpenForBetting: false,
      openSessionAvailable: false,
      closeSessionAvailable: false,
      statusLabel: 'CLOSED',
      blockReason: 'RESULT_PUBLISHED',
      openBlockReason: 'RESULT_PUBLISHED',
      closeBlockReason: 'RESULT_PUBLISHED',
      lockMinutesBefore: lockMins,
    };
  }

  if (market.is_starline) {
    if (!isValidHHMM(market.open_time)) {
      return {
        isOpenForBetting: false,
        openSessionAvailable: false,
        closeSessionAvailable: false,
        statusLabel: 'TIMING_UNAVAILABLE',
        blockReason: 'TIMING_UNAVAILABLE',
        openBlockReason: 'TIMING_UNAVAILABLE',
        closeBlockReason: 'TIMING_UNAVAILABLE',
        lockMinutesBefore: lockMins,
      };
    }

    const rawOpenMin = parseHHMM(market.open_time!.trim());
    const openMin = (rawOpenMin - lockMins + 1440) % 1440;
    const openAvail =
      Boolean(market.open_bid_enabled) &&
      (market.manual_status === 'OPEN' || current < openMin);

    if (!openAvail) {
      return {
        isOpenForBetting: false,
        openSessionAvailable: false,
        closeSessionAvailable: false,
        statusLabel: 'CLOSED',
        blockReason: !market.open_bid_enabled ? 'MARKET_LOCKED' : 'BETTING_CLOSED',
        openBlockReason: !market.open_bid_enabled ? 'MARKET_LOCKED' : 'OPEN_BETTING_CLOSED',
        closeBlockReason: 'BETTING_CLOSED',
        lockMinutesBefore: lockMins,
      };
    }

    return {
      isOpenForBetting: true,
      openSessionAvailable: true,
      closeSessionAvailable: false,
      statusLabel: 'OPEN',
      blockReason: null,
      openBlockReason: null,
      closeBlockReason: 'BETTING_CLOSED',
      lockMinutesBefore: lockMins,
    };
  }

  // ---------------------------------------------------------------------------
  // 3. MAIN MATKA MARKETS (Auto-synced OR Admin-managed)
  // ---------------------------------------------------------------------------
  const hasValidMainTimes = isValidHHMM(market.open_time) && isValidHHMM(market.close_time);
  const rawOpenMin = hasValidMainTimes ? parseHHMM(market.open_time!.trim()) : -1;
  const rawCloseMin = hasValidMainTimes ? parseHHMM(market.close_time!.trim()) : -1;
  const hasStrictOrder = hasValidMainTimes && rawOpenMin < rawCloseMin;

  const isAutoSyncedMain = Boolean(market.auto_sync_enabled);

  // Check staleness of synced timing for auto-synced Main Markets
  let timingIsFresh = true;
  if (isAutoSyncedMain) {
    if (!market.timing_synced_at) {
      timingIsFresh = false;
    } else {
      const normalizedIso = market.timing_synced_at.includes('T')
        ? market.timing_synced_at
        : `${market.timing_synced_at.replace(' ', 'T')}Z`;
      const syncedMs = Date.parse(normalizedIso);
      if (!Number.isFinite(syncedMs)) {
        timingIsFresh = false;
      } else {
        const ageHours = (Date.now() - syncedMs) / (1000 * 60 * 60);
        timingIsFresh = ageHours <= maxTimingAgeHours;
      }
    }
  }

  const autoSyncValid =
    !isAutoSyncedMain ||
    (dpbossSyncHealthy && market.timing_source === 'DPBOSS' && timingIsFresh);

  // Block betting and show "Timing unavailable" if timing is missing, inverted (open >= close), stale, or sync is unavailable
  if (!hasStrictOrder || !autoSyncValid) {
    return {
      isOpenForBetting: false,
      openSessionAvailable: false,
      closeSessionAvailable: false,
      statusLabel: 'TIMING_UNAVAILABLE',
      blockReason: 'TIMING_UNAVAILABLE',
      openBlockReason: 'TIMING_UNAVAILABLE',
      closeBlockReason: 'TIMING_UNAVAILABLE',
      lockMinutesBefore: lockMins,
    };
  }

  const openMin = (rawOpenMin - lockMins + 1440) % 1440;
  const closeMin = (rawCloseMin - lockMins + 1440) % 1440;

  let openAvail =
    Boolean(market.open_bid_enabled) &&
    ((!isAutoSyncedMain && market.manual_status === 'OPEN') || cycleCurrent < openMin);
  let closeAvail =
    Boolean(market.close_bid_enabled) &&
    ((!isAutoSyncedMain && market.manual_status === 'OPEN') || cycleCurrent < closeMin);

  // Open result stops open session bets immediately
  if (openResultArrived) {
    openAvail = false;
  }

  const openBlockReason: MarketBlockReason | null = openAvail
    ? null
    : openResultArrived
    ? 'OPEN_RESULT_PUBLISHED'
    : !market.open_bid_enabled
    ? 'MARKET_LOCKED'
    : 'OPEN_BETTING_CLOSED';

  const closeBlockReason: MarketBlockReason | null = closeAvail
    ? null
    : market.is_starline
    ? openResultArrived
      ? 'RESULT_PUBLISHED'
      : 'BETTING_CLOSED'
    : !market.close_bid_enabled
    ? 'MARKET_LOCKED'
    : 'CLOSE_BETTING_CLOSED';

  if (!openAvail && !closeAvail) {
    return {
      isOpenForBetting: false,
      openSessionAvailable: false,
      closeSessionAvailable: false,
      statusLabel: 'CLOSED',
      blockReason: 'BETTING_CLOSED',
      openBlockReason,
      closeBlockReason,
      lockMinutesBefore: lockMins,
    };
  }

  return {
    isOpenForBetting: true,
    openSessionAvailable: openAvail,
    closeSessionAvailable: closeAvail,
    statusLabel: openAvail ? 'OPEN' : 'CLOSE_ONLY',
    blockReason: null,
    openBlockReason,
    closeBlockReason,
    lockMinutesBefore: lockMins,
  };
}
