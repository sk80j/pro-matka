import { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Receipt,
  X,
  Moon,
  Clock,
  Copy,
  Check,
  ChevronRight,
} from 'lucide-react';
import {
  ALL_DIGITS,
  ALL_JODIS,
  GALI_DISAWAR_ALLOWED_GAMES,
  GALI_DISAWAR_DIGIT_MIN_BET,
  GALI_DISAWAR_DIGIT_RATE,
  GALI_DISAWAR_GAME_TYPES,
  GALI_DISAWAR_JODI_MIN_BET,
  validateGaliDisawarSelection,
  formatHHMM12,
  type GaliDisawarGameType,
  type MarketBlockReason,
} from '../shared/matkaRules';
import {
  apiRequest,
  ApiError,
  type GameRateRow,
  type MarketItem,
  type PlayerUser,
} from '../lib/api';
import { getMarketStatusText } from '../lib/blockedFeedback';
import { useMarketCountdown } from '../lib/marketCountdown';
import { useTranslations } from '../i18n/translations';
import { MetallicButton3D, NumericTile3D } from './Primitives3D';

interface PendingGaliItem {
  uid: string;
  selection: string;
  stakePoints: number;
  potentialWin: number;
}

interface GaliDisawarPlayProps {
  market: MarketItem;
  user: PlayerUser;
  lang: string;
  rates: GameRateRow[];
  todayDate: string;
  onBack: () => void;
  onBalanceUpdated: (newBalance: number) => void;
  onGoToAddPoints: () => void;
  onGoToMyBids: () => void;
  onBlockedMarket?: (
    marketName: string,
    availability: MarketItem['availability'],
    overrideReason?: MarketBlockReason | null
  ) => void;
}

const JODI_DECADES = [
  { key: '0', label: '00–09' },
  { key: '1', label: '10–19' },
  { key: '2', label: '20–29' },
  { key: '3', label: '30–39' },
  { key: '4', label: '40–49' },
  { key: '5', label: '50–59' },
  { key: '6', label: '60–69' },
  { key: '7', label: '70–79' },
  { key: '8', label: '80–89' },
  { key: '9', label: '90–99' },
] as const;

function makeIdempotencyKey(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  return `gd-${rand}`;
}

export function GaliDisawarPlay({
  market,
  user,
  lang,
  rates,
  todayDate,
  onBack,
  onBalanceUpdated,
  onGoToAddPoints,
  onGoToMyBids,
  onBlockedMarket,
}: GaliDisawarPlayProps) {
  const t = useTranslations(lang);
  const allowedGldsGames = useMemo(
    () => GALI_DISAWAR_GAME_TYPES.filter((g) => GALI_DISAWAR_ALLOWED_GAMES.includes(g.id)),
    []
  );
  const [activeGame, setActiveGame] = useState<GaliDisawarGameType>('GALI_JODI');

  // Existing configured Jodi rate (NEVER assume a fallback if not configured)
  const configuredJodiRate = useMemo(() => {
    const row = rates.find((r) => r.rate_key === 'JODI_DIGIT');
    if (!row || !row.is_enabled || row.base_points <= 0 || row.payout_points <= 0) {
      return null;
    }
    return {
      basePoints: row.base_points,
      payoutPoints: row.payout_points,
    };
  }, [rates]);

  const activeMeta = useMemo(
    () => allowedGldsGames.find((g) => g.id === activeGame) || allowedGldsGames[0],
    [activeGame, allowedGldsGames]
  );

  const isDigitGame = activeGame === 'GALI_LEFT_DIGIT' || activeGame === 'GALI_RIGHT_DIGIT';
  const minBet = isDigitGame
    ? Math.max(GALI_DISAWAR_DIGIT_MIN_BET, market.minBetPoints)
    : Math.max(GALI_DISAWAR_JODI_MIN_BET, market.minBetPoints);

  const activeRate = isDigitGame
    ? {
        basePoints: GALI_DISAWAR_DIGIT_RATE.basePoints,
        payoutPoints: GALI_DISAWAR_DIGIT_RATE.payoutPoints,
      }
    : configuredJodiRate;

  const isOpenClosedForType =
    !market.isGaliDisawar &&
    (activeGame === 'GALI_LEFT_DIGIT' || activeGame === 'GALI_JODI') &&
    !market.availability.openSessionAvailable;

  const countdown = useMarketCountdown({
    openTime: market.openTime,
    closeTime: market.closeTime,
    activeSession: 'CLOSE',
    availability: market.availability,
    mode: 'GALI_DISAWAR',
  });

  const [selectedDigit, setSelectedDigit] = useState<string>('');
  const [jodiInput, setJodiInput] = useState<string>('');
  const [jodiDecade, setJodiDecade] = useState<string>('0');
  const [stakeInput, setStakeInput] = useState<string>(String(minBet));
  const [pending, setPending] = useState<PendingGaliItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [insufficientError, setInsufficientError] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [receipt, setReceipt] = useState<{
    referenceId: string;
    totalPoints: number;
    itemCount: number;
    newBalance: number;
    gameLabel: string;
  } | null>(null);

  const handleSwitchGame = (next: GaliDisawarGameType) => {
    setActiveGame(next);
    setSelectedDigit('');
    setJodiInput('');
    setJodiDecade('0');
    setPending([]);
    setFormError(null);
    setInsufficientError(false);
    const nextMin =
      next === 'GALI_JODI'
        ? Math.max(GALI_DISAWAR_JODI_MIN_BET, market.minBetPoints)
        : Math.max(GALI_DISAWAR_DIGIT_MIN_BET, market.minBetPoints);
    setStakeInput(String(nextMin));
  };

  const filteredJodis = useMemo(() => {
    const clean = jodiInput.replace(/\D/g, '');
    if (clean.length > 0) {
      return ALL_JODIS.filter((j) => j.startsWith(clean));
    }
    return ALL_JODIS.filter((j) => j.startsWith(jodiDecade));
  }, [jodiInput, jodiDecade]);

  const stakeNumber = Math.floor(Number(stakeInput) || 0);
  const previewPayout =
    activeRate && stakeNumber > 0
      ? Math.floor((stakeNumber / activeRate.basePoints) * activeRate.payoutPoints)
      : 0;

  const totalStake = useMemo(
    () => pending.reduce((sum, item) => sum + item.stakePoints, 0),
    [pending]
  );

  const totalPotentialWin = useMemo(
    () => pending.reduce((sum, item) => sum + item.potentialWin, 0),
    [pending]
  );

  const handleAddSelection = (explicitSelection?: string) => {
    setFormError(null);
    setInsufficientError(false);

    if (!market.availability.isOpenForBetting) {
      onBlockedMarket?.(market.name, market.availability);
      setFormError(`${market.name}: ${getMarketStatusText(market.availability, lang)}.`);
      return;
    }
    if (!activeRate) {
      setFormError('Jodi payout rate is not configured. Please contact admin.');
      return;
    }
    if (isOpenClosedForType) {
      onBlockedMarket?.(
        market.name,
        market.availability,
        market.availability.openBlockReason || 'OPEN_BETTING_CLOSED'
      );
      setFormError(`${activeMeta.label} betting is currently closed for ${market.name}.`);
      return;
    }

    const rawSel =
      explicitSelection !== undefined
        ? explicitSelection
        : isDigitGame
        ? selectedDigit
        : jodiInput;

    const check = validateGaliDisawarSelection(activeGame, rawSel);
    if (!check.valid) {
      setFormError(check.error || 'Please enter a valid number.');
      return;
    }

    const stake = Number(stakeInput);
    if (!Number.isInteger(stake) || stake < minBet) {
      setFormError(`Minimum bet for ${activeMeta.label} is ₹${minBet} (whole numbers only).`);
      return;
    }
    if (stake > market.maxBetPoints) {
      setFormError(`Maximum bet per selection is ₹${market.maxBetPoints.toLocaleString('en-IN')}.`);
      return;
    }

    const potWin = Math.floor((stake / activeRate.basePoints) * activeRate.payoutPoints);

    setPending((prev) => {
      const existingIdx = prev.findIndex((p) => p.selection === check.normalizedSelection);
      if (existingIdx >= 0) {
        const next = [...prev];
        const mergedStake = next[existingIdx].stakePoints + stake;
        if (mergedStake > market.maxBetPoints) {
          setFormError(`Combined stake on ${check.normalizedSelection} exceeds maximum limit.`);
          return prev;
        }
        next[existingIdx] = {
          ...next[existingIdx],
          stakePoints: mergedStake,
          potentialWin: Math.floor((mergedStake / activeRate.basePoints) * activeRate.payoutPoints),
        };
        return next;
      }
      if (prev.length >= 100) {
        setFormError('Maximum 100 selections allowed per bet slip.');
        return prev;
      }
      return [
        ...prev,
        {
          uid: `${check.normalizedSelection}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          selection: check.normalizedSelection,
          stakePoints: stake,
          potentialWin: potWin,
        },
      ];
    });

    if (isDigitGame) {
      setSelectedDigit('');
    } else {
      setJodiInput('');
    }
  };

  const handleOpenConfirm = () => {
    setFormError(null);
    setInsufficientError(false);

    if (!market.availability.isOpenForBetting) {
      onBlockedMarket?.(market.name, market.availability);
      setFormError(`${market.name}: ${getMarketStatusText(market.availability, lang)}.`);
      return;
    }
    if (!activeRate) {
      setFormError('Jodi payout rate is not configured. Please contact admin.');
      return;
    }
    if (pending.length === 0) {
      setFormError('Add at least one selection to your bet slip first.');
      return;
    }
    const availableBal = user.availableBalancePoints ?? user.balancePoints;
    if (totalStake > availableBal) {
      setInsufficientError(true);
      setFormError(
        `Insufficient wallet balance. Required ₹${totalStake.toLocaleString('en-IN')}, available ₹${availableBal.toLocaleString('en-IN')}.`
      );
      return;
    }
    setIdempotencyKey(makeIdempotencyKey());
    setConfirmOpen(true);
  };

  const handleSubmitBet = async () => {
    if (submitting || pending.length === 0) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await apiRequest<{
        referenceId: string;
        totalPoints: number;
        itemCount: number;
        newBalancePoints: number;
      }>('/api/gali-disawar/bets/place', {
        method: 'POST',
        auth: 'player',
        body: {
          marketId: market.id,
          gameType: activeGame,
          idempotencyKey,
          items: pending.map((p) => ({
            selection: p.selection,
            stakePoints: p.stakePoints,
          })),
        },
      });
      onBalanceUpdated(res.newBalancePoints);
      setConfirmOpen(false);
      setPending([]);
      setCopiedRef(false);
      setReceipt({
        referenceId: res.referenceId,
        totalPoints: res.totalPoints,
        itemCount: res.itemCount,
        newBalance: res.newBalancePoints,
        gameLabel: lang === 'hi' ? activeMeta.labelHi : activeMeta.label,
      });
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.code === 'INSUFFICIENT_BALANCE') {
          setInsufficientError(true);
        }
      } else {
        setFormError('Unable to place bet right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReferenceId = async (refId: string) => {
    try {
      await navigator.clipboard.writeText(refId);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  // Preserve GL-DS minimums strictly: ₹50 min for Left/Right Digit, ₹10 min for Jodi
  const quickStakes = isDigitGame ? [50, 100, 200, 500, 1000] : [10, 50, 100, 500, 1000];

  if (receipt) {
    return (
      <div className="max-w-lg mx-auto luxury-card rounded-2xl p-6 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--pm-success-soft)] border border-[var(--pm-success)]/40 text-[var(--pm-success)] flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold text-[var(--pm-text)] leading-normal">
            Gali Disawar Bet Placed
          </h2>
          <p className="text-xs text-[var(--pm-text-muted)] mt-1 leading-normal">
            {market.name} · {receipt.gameLabel} · {todayDate}
          </p>
        </div>

        {/* Highlighted Reference ID Box with Copy */}
        <div className="rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] px-4 py-3 flex items-center justify-between gap-2 text-left">
          <div className="min-w-0">
            <div className="text-[11px] text-[var(--pm-text-muted)]">Reference ID</div>
            <div className="font-mono-num tabular-nums text-sm font-bold text-[var(--pm-accent-bright)] truncate">
              {receipt.referenceId}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCopyReferenceId(receipt.referenceId)}
            className="min-h-[40px] px-3 rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border-accent)] text-xs font-semibold text-[var(--pm-accent-bright)] inline-flex items-center gap-1.5 shrink-0"
          >
            {copiedRef ? <Check className="w-3.5 h-3.5 text-[var(--pm-success)]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedRef ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div className="rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-4 text-left space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-[var(--pm-text-muted)]">Selections</span>
            <span className="font-mono-num tabular-nums font-bold text-[var(--pm-text)]">{receipt.itemCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--pm-text-muted)]">Total Bet</span>
            <span className="font-mono-num tabular-nums font-bold text-[var(--pm-accent-bright)]">
              ₹{receipt.totalPoints.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex justify-between pt-2 border-t border-[var(--pm-border)]">
            <span className="text-[var(--pm-text-muted)]">Updated Wallet</span>
            <span className="font-mono-num tabular-nums font-bold text-[var(--pm-success)]">
              ₹{receipt.newBalance.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setReceipt(null)}
            className="min-h-[48px] pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-bold text-[var(--pm-text)]"
          >
            Play More
          </button>
          <button
            type="button"
            onClick={onGoToMyBids}
            className="min-h-[48px] pm-themed-btn gold-surface-btn text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Receipt className="w-4 h-4" />
            <span>View My Bids</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-5 ${pending.length > 0 ? 'pb-24 lg:pb-6' : ''}`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('back')}
            className="w-11 h-11 pm-themed-btn bg-[var(--pm-surface)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text)] hover:border-[var(--pm-border-accent)] shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
              <Moon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--pm-text)] truncate leading-normal">
                {lang === 'hi' && market.nameHi ? market.nameHi : market.name}
              </h1>
              <div className="text-xs text-[var(--pm-text-muted)] flex flex-wrap items-center gap-2 leading-normal">
                <span className="font-mono-num tabular-nums">{todayDate}</span>
                <span aria-hidden="true">·</span>
                <span>Gali Disawar</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num tabular-nums">Closes {formatHHMM12(market.closeTime)}</span>
              </div>
            </div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[11px] text-[var(--pm-text-muted)]">Wallet</div>
          <div className="font-mono-num tabular-nums text-sm font-bold text-[var(--pm-accent-bright)]">
            ₹{(user.availableBalancePoints ?? user.balancePoints).toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Sticky Live Countdown Header */}
      <div className="sticky top-[62px] z-20 rounded-2xl bg-[var(--pm-surface)]/95 backdrop-blur-md border border-[var(--pm-border-accent)] px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Clock
            className={`w-4 h-4 shrink-0 ${
              countdown.isClosed
                ? 'text-[var(--pm-danger)]'
                : countdown.isUrgent
                ? 'text-[var(--pm-accent-bright)]'
                : 'text-[var(--pm-success)]'
            }`}
          />
          <span className="text-xs font-medium text-[var(--pm-text-secondary)] truncate leading-normal">
            {countdown.label}
          </span>
        </div>
        <span
          className={`font-mono-num tabular-nums text-sm sm:text-base font-bold px-2.5 py-0.5 rounded-lg border shrink-0 ${
            countdown.isClosed
              ? 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
              : countdown.isUrgent
              ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]'
              : 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
          }`}
        >
          {countdown.remaining}
        </span>
      </div>

      {/* ONLY 3 Gali Disawar Bet Types: Jodi, Left Digit, Right Digit */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        {allowedGldsGames.map((g) => {
          const selected = activeGame === g.id;
          const isDigit = g.id !== 'GALI_JODI';
          const rateLabel = isDigit
            ? '9x (₹100→₹900)'
            : configuredJodiRate
            ? `${Math.round((configuredJodiRate.payoutPoints / configuredJodiRate.basePoints) * 10) / 10}x (₹${configuredJodiRate.basePoints}→₹${configuredJodiRate.payoutPoints.toLocaleString('en-IN')})`
            : 'Rate not set';

          return (
            <button
              key={g.id}
              type="button"
              onClick={() => handleSwitchGame(g.id)}
              className={`min-h-[82px] rounded-2xl p-3 sm:p-4 text-left transition-all border ${
                selected
                  ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] ring-1 ring-[var(--pm-accent)]'
                  : 'bg-[var(--pm-surface)] border-[var(--pm-border)] hover:border-[var(--pm-border-accent)]'
              }`}
            >
              <div className="text-xs sm:text-sm font-bold text-[var(--pm-text)] leading-normal">
                {lang === 'hi' ? g.labelHi : g.label}
              </div>
              <div className="font-mono-num tabular-nums text-[11px] font-semibold text-[var(--pm-accent-bright)] mt-0.5">
                {rateLabel}
              </div>
              <div className="text-[10px] text-[var(--pm-text-muted)] mt-0.5 font-mono-num tabular-nums">
                Min ₹{Math.max(g.minBet, market.minBetPoints)}
              </div>
            </button>
          );
        })}
      </div>

      {/* Rule Banner */}
      <div className="luxury-card-subtle p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs leading-normal">
        <div className="text-[var(--pm-text-secondary)]">
          <span className="font-bold text-[var(--pm-text)]">
            {lang === 'hi' ? activeMeta.labelHi : activeMeta.label}:{' '}
          </span>
          {lang === 'hi' ? activeMeta.ruleSummaryHi : activeMeta.ruleSummary}
        </div>
        <div className="font-mono-num tabular-nums text-[11px] font-semibold text-[var(--pm-accent-bright)] shrink-0">
          Result 41 → Left: 4 · Right: 1 · Jodi: 41
        </div>
      </div>

      {!activeRate && (
        <div className="rounded-xl p-3.5 bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 text-xs text-[var(--pm-danger)] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="leading-normal">
            Jodi payout rate is not configured in Game Rates (`JODI_DIGIT`). Please ask the admin to configure the Jodi rate before placing Jodi bets.
          </div>
        </div>
      )}

      {/* Main Wagering Card */}
      <div className="luxury-card rounded-2xl p-4 sm:p-5 space-y-5">
        {/* Stake Input */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="gd-stake-input" className="font-semibold text-[var(--pm-text-secondary)]">
              Bet Amount (Min ₹{minBet})
            </label>
            {activeRate && stakeNumber >= minBet && (
              <span className="font-mono-num tabular-nums font-bold text-[var(--pm-success)]">
                Win Payout: ₹{previewPayout.toLocaleString('en-IN')}
              </span>
            )}
          </div>
          <input
            id="gd-stake-input"
            type="number"
            inputMode="numeric"
            min={minBet}
            max={market.maxBetPoints}
            step={1}
            value={stakeInput}
            onChange={(e) => setStakeInput(e.target.value)}
            className="w-full h-12 px-4 rounded-xl pm-input text-base font-mono-num tabular-nums font-semibold"
            placeholder={`Enter ₹${minBet} or more`}
          />
          <div className="grid grid-cols-5 gap-2">
            {quickStakes.map((amt) => {
              const effectiveAmt = Math.max(minBet, amt);
              const isSelected = Number(stakeInput) === effectiveAmt;
              return (
                <NumericTile3D
                  key={amt}
                  selected={isSelected}
                  onClick={() => setStakeInput(String(effectiveAmt))}
                  className="min-h-[44px] px-2 text-xs font-bold"
                >
                  ₹{effectiveAmt}
                </NumericTile3D>
              );
            })}
          </div>
        </div>

        {/* Number Selection */}
        {isDigitGame ? (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-[var(--pm-text-secondary)]">
              Select {activeGame === 'GALI_LEFT_DIGIT' ? 'Left Digit (0–9)' : 'Right Digit (0–9)'}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {ALL_DIGITS.map((digit) => {
                const isSelected = selectedDigit === digit;
                const existingInSlip = pending.find((p) => p.selection === digit);
                return (
                  <NumericTile3D
                    key={digit}
                    disabled={isOpenClosedForType}
                    selected={isSelected}
                    tone={existingInSlip ? 'success' : 'default'}
                    onClick={() => setSelectedDigit(digit)}
                    className="min-h-[52px] text-lg font-bold"
                  >
                    {digit}
                    {existingInSlip && (
                      <span className="absolute -top-1.5 -right-1 text-[9px] px-1.5 py-0.5 rounded-md bg-[var(--pm-success)] text-white font-bold">
                        ₹{existingInSlip.stakePoints}
                      </span>
                    )}
                  </NumericTile3D>
                );
              })}
            </div>
            <MetallicButton3D
              type="button"
              disabled={!selectedDigit || isOpenClosedForType}
              onClick={() => handleAddSelection()}
              className="w-full min-h-[48px] text-sm font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>
                Add {activeMeta.label} {selectedDigit ? `"${selectedDigit}"` : ''} to Slip
              </span>
            </MetallicButton3D>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Decade Filter Tabs 00-09 through 90-99 */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {JODI_DECADES.map((dec) => {
                const active = !jodiInput && jodiDecade === dec.key;
                return (
                  <button
                    key={dec.key}
                    type="button"
                    onClick={() => {
                      setJodiInput('');
                      setJodiDecade(dec.key);
                    }}
                    className={`min-h-[44px] px-3 rounded-xl font-mono-num tabular-nums text-xs font-semibold border shrink-0 transition-colors ${
                      active
                        ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                        : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
                    }`}
                  >
                    {dec.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={jodiInput}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 2);
                  setJodiInput(v);
                }}
                placeholder="Enter 2-digit Jodi (00–99), e.g. 00, 05, 41"
                className="flex-1 h-12 px-4 rounded-xl pm-input text-sm font-mono-num tabular-nums font-bold"
              />
              <button
                type="button"
                disabled={!activeRate || jodiInput.length !== 2 || isOpenClosedForType}
                onClick={() => handleAddSelection(jodiInput)}
                className="min-h-[48px] px-5 pm-themed-btn gold-surface-btn text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Plus className="w-4 h-4" />
                <span>Add Jodi</span>
              </button>
            </div>

            <div className="text-[11px] text-[var(--pm-text-muted)]">
              Or tap any 2-digit Jodi below to add ₹{stakeNumber >= minBet ? stakeNumber : minBet}:
            </div>
            <div className="grid grid-cols-5 gap-2">
              {filteredJodis.map((jodi) => {
                const existingInSlip = pending.find((p) => p.selection === jodi);
                return (
                  <NumericTile3D
                    key={jodi}
                    disabled={!activeRate || isOpenClosedForType}
                    tone={existingInSlip ? 'success' : 'default'}
                    onClick={() => handleAddSelection(jodi)}
                    className="min-h-[52px]"
                  >
                    <span className="text-sm font-bold">{jodi}</span>
                    {existingInSlip && <span className="text-[10px] font-semibold">₹{existingInSlip.stakePoints}</span>}
                  </NumericTile3D>
                );
              })}
            </div>
          </div>
        )}

        {formError && (
          <div className="rounded-xl p-3.5 bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 text-xs text-[var(--pm-danger)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-normal">{formError}</span>
            </div>
            {insufficientError && (
              <button
                type="button"
                onClick={onGoToAddPoints}
                className="min-h-[40px] px-3.5 pm-themed-btn gold-surface-btn font-bold shrink-0"
              >
                Add Money
              </button>
            )}
          </div>
        )}
      </div>

      {/* Pending Bet Slip */}
      {pending.length > 0 && (
        <div className="luxury-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--pm-text)]">
              <Receipt className="w-4 h-4 text-[var(--pm-accent)]" />
              <span>
                Bet Slip ({pending.length}) · {lang === 'hi' ? activeMeta.labelHi : activeMeta.label}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPending([])}
              className="min-h-[40px] px-2 text-xs font-semibold text-[var(--pm-danger)] hover:underline"
            >
              Clear All
            </button>
          </div>

          <div className="divide-y divide-[var(--pm-border)] rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-alt)] overflow-hidden">
            {pending.map((item) => (
              <div key={item.uid} className="px-3.5 py-2.5 flex items-center justify-between text-xs gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-9 rounded-lg bg-[var(--pm-surface)] border border-[var(--pm-border-accent)] flex items-center justify-center font-mono-num tabular-nums font-bold text-sm text-[var(--pm-accent-bright)]">
                    {item.selection}
                  </span>
                  <div>
                    <div className="font-mono-num tabular-nums font-bold text-[var(--pm-text)]">
                      Stake ₹{item.stakePoints.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-[var(--pm-success)] font-mono-num tabular-nums">
                      Win ₹{item.potentialWin.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${item.selection}`}
                  onClick={() => setPending((prev) => prev.filter((p) => p.uid !== item.uid))}
                  className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-danger)] hover:bg-[var(--pm-danger-soft)]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <div>
              <div className="text-[var(--pm-text-muted)]">Total Bet Amount</div>
              <div className="font-mono-num tabular-nums text-base font-bold text-[var(--pm-text)]">
                ₹{totalStake.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[var(--pm-text-muted)]">Max Potential Payout</div>
              <div className="font-mono-num tabular-nums text-base font-bold text-[var(--pm-success)]">
                ₹{totalPotentialWin.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <MetallicButton3D
            type="button"
            onClick={handleOpenConfirm}
            className="w-full min-h-[48px] text-sm font-bold"
          >
            Confirm &amp; Place Bet (₹{totalStake.toLocaleString('en-IN')})
          </MetallicButton3D>
        </div>
      )}

      {/* Sticky Bottom Bid Summary Bar */}
      {pending.length > 0 && !confirmOpen && (
        <div className="fixed inset-x-0 bottom-[74px] lg:bottom-4 z-30 px-3 sm:px-6 pointer-events-none">
          <div className="max-w-2xl mx-auto pointer-events-auto rounded-2xl bg-[var(--pm-surface-elevated)]/95 backdrop-blur-md border border-[var(--pm-border-accent)] px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[var(--pm-text-muted)]">
                {pending.length} {pending.length === 1 ? 'Selection' : 'Selections'} · {lang === 'hi' ? activeMeta.labelHi : activeMeta.label}
              </div>
              <div className="font-mono-num tabular-nums text-base sm:text-lg font-bold text-[var(--pm-accent-bright)]">
                ₹{totalStake.toLocaleString('en-IN')}
              </div>
            </div>
            <MetallicButton3D
              type="button"
              onClick={handleOpenConfirm}
              className="min-h-[44px] px-5 text-xs sm:text-sm font-bold shrink-0"
            >
              <span>Review &amp; Confirm</span>
              <ChevronRight className="w-4 h-4" />
            </MetallicButton3D>
          </div>
        </div>
      )}

      {/* Bottom Sheet Confirmation Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !submitting && setConfirmOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl luxury-card p-5 sm:p-6 pb-safe space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[var(--pm-border-strong)] mx-auto mb-1 sm:hidden" />

            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[var(--pm-accent-bright)] leading-normal">
                Confirm Gali Disawar Bet
              </h3>
              <button
                type="button"
                disabled={submitting}
                aria-label="Close"
                onClick={() => setConfirmOpen(false)}
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-3.5 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--pm-text-muted)]">Market</span>
                <span className="font-bold text-[var(--pm-text)]">{market.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--pm-text-muted)]">Bet Type</span>
                <span className="font-bold text-[var(--pm-accent-bright)]">
                  {lang === 'hi' ? activeMeta.labelHi : activeMeta.label}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[var(--pm-text-muted)] shrink-0">Selections</span>
                <span className="font-mono-num tabular-nums font-bold text-[var(--pm-text)] text-right break-all">
                  {pending.map((p) => p.selection).join(', ')}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[var(--pm-border)]">
                <span className="text-[var(--pm-text-muted)]">Total Debit</span>
                <span className="font-mono-num tabular-nums font-bold text-[var(--pm-text)]">
                  ₹{totalStake.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--pm-text-muted)]">Balance After Bet</span>
                <span className="font-mono-num tabular-nums font-semibold text-[var(--pm-accent-bright)]">
                  ₹{((user.availableBalancePoints ?? user.balancePoints) - totalStake).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="min-h-[48px] pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-bold text-[var(--pm-text-secondary)]"
              >
                Cancel
              </button>
              <MetallicButton3D
                type="button"
                disabled={submitting}
                onClick={handleSubmitBet}
                className="min-h-[48px] text-xs font-bold"
              >
                {submitting ? 'Placing...' : 'Place Bet'}
              </MetallicButton3D>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
