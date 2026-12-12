import { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Info,
  X,
  Receipt,
  Clock,
  Copy,
  Check,
  Hash,
  Grid3x3,
  Layers,
  Sparkles,
  Dices,
  Crown,
  Flame,
  Compass,
  Award,
  ChevronRight,
} from 'lucide-react';
import {
  GAME_TYPES,
  GAME_TYPE_MAP,
  ALL_DIGITS,
  ALL_JODIS,
  SINGLE_PANAS,
  DOUBLE_PANAS,
  TRIPLE_PANAS,
  ALL_VALID_PANAS,
  validateSelection,
  getRateKeyForGame,
  formatHHMM12,
  isGaliDisawarMarketIdentity,
  type GameType,
  type BetSession,
  type MarketBlockReason,
} from '../shared/matkaRules';
import { apiRequest, ApiError, type GameRateRow, type MarketItem, type PlayerUser } from '../lib/api';
import { getMarketStatusText } from '../lib/blockedFeedback';
import { useMarketCountdown } from '../lib/marketCountdown';
import { useTranslations } from '../i18n/translations';
import { MetallicButton3D, NumericTile3D } from './Primitives3D';

interface PendingItem {
  uid: string;
  selection: string;
  session: BetSession;
  stakePoints: number;
}

interface GameHubAndPlayProps {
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

const QUICK_STAKE_CHIPS = [10, 50, 100, 500, 1000] as const;

function GameVectorIcon({ gameType, className = 'w-5 h-5' }: { gameType: GameType; className?: string }) {
  switch (gameType) {
    case 'SINGLE_DIGIT':
      return <Hash className={className} />;
    case 'SINGLE_DIGIT_BULK':
      return <Grid3x3 className={className} />;
    case 'JODI_DIGIT':
      return <Dices className={className} />;
    case 'JODI_DIGIT_BULK':
      return <Layers className={className} />;
    case 'SINGLE_PANA':
      return <Sparkles className={className} />;
    case 'DOUBLE_PANA':
      return <Flame className={className} />;
    case 'TRIPLE_PANA':
      return <Crown className={className} />;
    case 'HALF_SANGAM':
      return <Compass className={className} />;
    case 'FULL_SANGAM':
      return <Award className={className} />;
    default:
      return <Hash className={className} />;
  }
}

export function GameHubAndPlay({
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
}: GameHubAndPlayProps) {
  const t = useTranslations(lang);
  const [selectedGame, setSelectedGame] = useState<GameType | null>(null);

  const availableGames = useMemo(() => {
    if (isGaliDisawarMarketIdentity(market)) {
      return [];
    }
    return GAME_TYPES.filter((g) => {
      if (market.isStarline && !g.starlineSupported) return false;
      if (market.allowedGames.length > 0 && !market.allowedGames.includes(g.id)) return false;
      return true;
    });
  }, [market]);

  if (!selectedGame) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="w-11 h-11 pm-themed-btn bg-[var(--pm-surface)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text)] hover:border-[var(--pm-border-accent)] shrink-0"
              aria-label={t('back')}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-2xl font-semibold text-[var(--pm-text)] truncate leading-normal">
                {lang === 'hi' && market.nameHi ? market.nameHi : market.name}
              </h1>
              <div className="text-xs text-[var(--pm-text-muted)] flex flex-wrap items-center gap-2 mt-0.5 leading-normal">
                <span className="font-mono-num tabular-nums">{todayDate}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num tabular-nums">
                  {t('openBid')} {formatHHMM12(market.openTime)}
                </span>
                {!market.isStarline && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num tabular-nums">
                      {t('closeBid')} {formatHHMM12(market.closeTime)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[11px] text-[var(--pm-text-muted)]">Status</div>
            <div
              className={`text-xs font-semibold ${
                market.availability.isOpenForBetting ? 'text-[var(--pm-success)]' : 'text-[var(--pm-danger)]'
              }`}
            >
              {getMarketStatusText(market.availability, lang)}
            </div>
          </div>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-[var(--pm-text-secondary)] mb-3 leading-normal">
            {t('selectGame')}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            {availableGames.map((g) => {
              const rateRow = rates.find((r) => r.rate_key === g.rateKey);
              const isFullOnlyClosed =
                !market.isStarline &&
                !market.availability.openSessionAvailable &&
                ['JODI_DIGIT', 'JODI_DIGIT_BULK', 'HALF_SANGAM', 'FULL_SANGAM'].includes(g.id);
              const isCardBlocked = !market.availability.isOpenForBetting || isFullOnlyClosed;

              return (
                <button
                  key={g.id}
                  type="button"
                  aria-disabled={isCardBlocked}
                  onClick={() => {
                    if (!market.availability.isOpenForBetting) {
                      onBlockedMarket?.(market.name, market.availability);
                      return;
                    }
                    if (isFullOnlyClosed) {
                      onBlockedMarket?.(
                        market.name,
                        market.availability,
                        market.availability.openBlockReason || 'OPEN_BETTING_CLOSED'
                      );
                      return;
                    }
                    setSelectedGame(g.id);
                  }}
                  className={`rounded-2xl p-4 sm:p-5 text-left transition-all flex flex-col justify-between min-h-[132px] ${
                    isCardBlocked
                      ? 'bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] opacity-55 cursor-not-allowed'
                      : 'luxury-card hover:border-[var(--pm-accent)] active:scale-[0.98]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)]">
                      <GameVectorIcon gameType={g.id} className="w-5 h-5" />
                    </div>
                    {rateRow && (
                      <span className="font-mono-num tabular-nums text-[11px] font-semibold text-[var(--pm-accent)]">
                        {rateRow.base_points}:{rateRow.payout_points.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                  <div className="mt-3.5">
                    <div className="text-sm sm:text-base font-semibold text-[var(--pm-text)] leading-normal">
                      {lang === 'hi' ? g.labelHi : g.label}
                    </div>
                    <div className="text-[11px] text-[var(--pm-text-muted)] mt-1 leading-normal">
                      {!market.availability.isOpenForBetting
                        ? getMarketStatusText(market.availability, lang)
                        : isFullOnlyClosed
                        ? market.availability.openBlockReason === 'OPEN_RESULT_PUBLISHED'
                          ? 'Open result declared'
                          : 'Open session closed'
                        : `Min ₹${market.minBetPoints}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <SingleGamePlayScreen
      market={market}
      gameType={selectedGame}
      user={user}
      lang={lang}
      rates={rates}
      todayDate={todayDate}
      onBack={() => setSelectedGame(null)}
      onBalanceUpdated={onBalanceUpdated}
      onGoToAddPoints={onGoToAddPoints}
      onGoToMyBids={onGoToMyBids}
      onBlockedMarket={onBlockedMarket}
    />
  );
}

function SingleGamePlayScreen({
  market,
  gameType,
  user,
  lang,
  rates,
  todayDate,
  onBack,
  onBalanceUpdated,
  onGoToAddPoints,
  onGoToMyBids,
  onBlockedMarket,
}: {
  market: MarketItem;
  gameType: GameType;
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
}) {
  const t = useTranslations(lang);
  const meta = GAME_TYPE_MAP[gameType];
  const rateKey = getRateKeyForGame(gameType);
  const rateRow = rates.find((r) => r.rate_key === rateKey) || {
    base_points: 10,
    payout_points: 100,
    label: meta.label,
    label_hi: meta.labelHi,
  };

  const defaultSession: BetSession = market.isStarline
    ? 'OPEN'
    : !meta.requiresSession
    ? 'FULL'
    : market.availability.openSessionAvailable
    ? 'OPEN'
    : 'CLOSE';

  const [session, setSession] = useState<BetSession>(defaultSession);
  const [stakeInput, setStakeInput] = useState<string>(String(market.minBetPoints));

  // If Open result arrives live (via SSE) while the player is on the screen, lock Open immediately
  // and switch cleanly to Close session if Close is still open.
  useEffect(() => {
    if (
      meta.requiresSession &&
      !market.isStarline &&
      gameType !== 'HALF_SANGAM' &&
      session === 'OPEN' &&
      !market.availability.openSessionAvailable &&
      market.availability.closeSessionAvailable
    ) {
      setSession('CLOSE');
    }
  }, [
    meta.requiresSession,
    market.isStarline,
    gameType,
    session,
    market.availability.openSessionAvailable,
    market.availability.closeSessionAvailable,
  ]);

  // Inputs tailored to each of the 9 games
  const [singleDigitInput, setSingleDigitInput] = useState('');
  const [jodiInput, setJodiInput] = useState('');
  const [jodiDecade, setJodiDecade] = useState<string>('0');
  const [panaInput, setPanaInput] = useState('');
  const [halfDigitInput, setHalfDigitInput] = useState('');
  const [halfPanaInput, setHalfPanaInput] = useState('');
  const [fullOpenPana, setFullOpenPana] = useState('');
  const [fullClosePana, setFullClosePana] = useState('');

  // Shared Pending Selection List (Add does NOT place the bet yet!)
  const [pending, setPending] = useState<PendingItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [insufficientError, setInsufficientError] = useState(false);

  // Confirmation & Receipt state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [receipt, setReceipt] = useState<{
    referenceId: string;
    totalPoints: number;
    itemCount: number;
    newBalancePoints: number;
  } | null>(null);

  const countdown = useMarketCountdown({
    openTime: market.openTime,
    closeTime: market.closeTime,
    activeSession: session,
    availability: market.availability,
    mode: 'MAIN',
  });

  const totalPendingPoints = pending.reduce((acc, item) => acc + item.stakePoints, 0);

  const validPanaListForGame = useMemo(() => {
    if (gameType === 'SINGLE_PANA') return SINGLE_PANAS;
    if (gameType === 'DOUBLE_PANA') return DOUBLE_PANAS;
    if (gameType === 'TRIPLE_PANA') return TRIPLE_PANAS;
    return ALL_VALID_PANAS;
  }, [gameType]);

  // Decade-filtered Jodis (00-09 .. 90-99) with optional typed filter override
  const jodiDisplayGrid = useMemo(() => {
    const clean = jodiInput.replace(/\D/g, '');
    if (clean.length > 0) {
      return ALL_JODIS.filter((j) => j.startsWith(clean));
    }
    return ALL_JODIS.filter((j) => j.startsWith(jodiDecade));
  }, [jodiInput, jodiDecade]);

  // Suggestions for Single / Double / Triple Pana
  const panaSuggestions = useMemo(() => {
    const clean = panaInput.replace(/\D/g, '');
    if (!clean) return validPanaListForGame.slice(0, 24);
    return validPanaListForGame.filter((p) => p.startsWith(clean)).slice(0, 30);
  }, [panaInput, validPanaListForGame]);

  const halfPanaSuggestions = useMemo(() => {
    const clean = halfPanaInput.replace(/\D/g, '');
    if (!clean) return ALL_VALID_PANAS.slice(0, 18);
    return ALL_VALID_PANAS.filter((p) => p.startsWith(clean)).slice(0, 24);
  }, [halfPanaInput]);

  const fullOpenSuggestions = useMemo(() => {
    const clean = fullOpenPana.replace(/\D/g, '');
    if (!clean) return ALL_VALID_PANAS.slice(0, 15);
    return ALL_VALID_PANAS.filter((p) => p.startsWith(clean)).slice(0, 20);
  }, [fullOpenPana]);

  const fullCloseSuggestions = useMemo(() => {
    const clean = fullClosePana.replace(/\D/g, '');
    if (!clean) return ALL_VALID_PANAS.slice(0, 15);
    return ALL_VALID_PANAS.filter((p) => p.startsWith(clean)).slice(0, 20);
  }, [fullClosePana]);

  const parseStake = (): number | null => {
    const num = Number(stakeInput);
    if (!Number.isInteger(num) || num < market.minBetPoints) {
      setFormError(`Minimum stake is ${market.minBetPoints} points per selection (whole numbers only).`);
      return null;
    }
    if (num > market.maxBetPoints) {
      setFormError(`Maximum stake per selection is ${market.maxBetPoints.toLocaleString('en-IN')} points.`);
      return null;
    }
    return num;
  };

  const appendOrMergeSelection = (selectionRaw: string, targetSession: BetSession, accumulateIfExists = false) => {
    setFormError(null);
    setInsufficientError(false);

    if (!market.availability.isOpenForBetting) {
      onBlockedMarket?.(market.name, market.availability);
      setFormError(`${market.name}: ${getMarketStatusText(market.availability, lang)}.`);
      return;
    }

    const stake = parseStake();
    if (stake === null) return;

    const check = validateSelection(gameType, selectionRaw, targetSession, market.isStarline);
    if (!check.valid) {
      setFormError(check.error || 'Invalid selection.');
      return;
    }

    if (
      (check.normalizedSession === 'OPEN' || check.normalizedSession === 'FULL' || gameType === 'HALF_SANGAM') &&
      !market.availability.openSessionAvailable
    ) {
      const reason = market.availability.openBlockReason || 'OPEN_BETTING_CLOSED';
      onBlockedMarket?.(market.name, market.availability, reason);
      setFormError(`Open session betting is closed for ${market.name}.`);
      return;
    }
    if (check.normalizedSession === 'CLOSE' && !market.availability.closeSessionAvailable) {
      const reason = market.availability.closeBlockReason || 'CLOSE_BETTING_CLOSED';
      onBlockedMarket?.(market.name, market.availability, reason);
      setFormError(`Close session betting is closed for ${market.name}.`);
      return;
    }

    setPending((prev) => {
      if (accumulateIfExists) {
        const idx = prev.findIndex(
          (item) => item.selection === check.normalizedSelection && item.session === check.normalizedSession
        );
        if (idx >= 0) {
          const updated = [...prev];
          const nextStake = updated[idx].stakePoints + stake;
          if (nextStake > market.maxBetPoints) {
            setFormError(`Maximum stake per selection is ${market.maxBetPoints.toLocaleString('en-IN')} points.`);
            return prev;
          }
          updated[idx] = { ...updated[idx], stakePoints: nextStake };
          return updated;
        }
      }
      return [
        ...prev,
        {
          uid: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          selection: check.normalizedSelection,
          session: check.normalizedSession,
          stakePoints: stake,
        },
      ];
    });
  };

  const handleAddSingleForm = () => {
    if (gameType === 'SINGLE_DIGIT') {
      appendOrMergeSelection(singleDigitInput, session, true);
      setSingleDigitInput('');
    } else if (gameType === 'JODI_DIGIT') {
      appendOrMergeSelection(jodiInput, 'FULL', true);
      setJodiInput('');
    } else if (gameType === 'SINGLE_PANA' || gameType === 'DOUBLE_PANA' || gameType === 'TRIPLE_PANA') {
      appendOrMergeSelection(panaInput, session, true);
      setPanaInput('');
    } else if (gameType === 'HALF_SANGAM') {
      appendOrMergeSelection(`${halfDigitInput}-${halfPanaInput}`, session, true);
      setHalfDigitInput('');
      setHalfPanaInput('');
    } else if (gameType === 'FULL_SANGAM') {
      appendOrMergeSelection(`${fullOpenPana}-${fullClosePana}`, 'FULL', true);
      setFullOpenPana('');
      setFullClosePana('');
    }
  };

  const handleEditPendingStake = (uid: string, nextVal: string) => {
    const num = Number(nextVal);
    setPending((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, stakePoints: isNaN(num) ? 0 : Math.max(0, Math.floor(num)) } : item))
    );
  };

  const handleRemovePending = (uid: string) => {
    setPending((prev) => prev.filter((item) => item.uid !== uid));
  };

  const openConfirmationModal = () => {
    setFormError(null);
    setInsufficientError(false);
    if (!market.availability.isOpenForBetting) {
      onBlockedMarket?.(market.name, market.availability);
      setFormError(`${market.name}: ${getMarketStatusText(market.availability, lang)}.`);
      return;
    }
    if (pending.length === 0) {
      setFormError('Add at least one selection to your pending list before submitting.');
      return;
    }
    const invalidStake = pending.find((p) => p.stakePoints < market.minBetPoints || p.stakePoints > market.maxBetPoints);
    if (invalidStake) {
      setFormError(
        `Selection ${invalidStake.selection} must be between ${market.minBetPoints} and ${market.maxBetPoints.toLocaleString('en-IN')} points.`
      );
      return;
    }
    if (totalPendingPoints > user.balancePoints) {
      setInsufficientError(true);
      setFormError(t('insufficientBalance'));
      return;
    }

    setIdempotencyKey(`pm-${user.id}-${market.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await apiRequest<{
        referenceId: string;
        totalPoints: number;
        itemCount: number;
        newBalancePoints: number;
      }>('/api/bets/place', {
        method: 'POST',
        auth: 'player',
        body: {
          marketId: market.id,
          gameType,
          idempotencyKey,
          items: pending.map((p) => ({
            selection: p.selection,
            session: p.session,
            stakePoints: p.stakePoints,
          })),
        },
      });
      onBalanceUpdated(res.newBalancePoints);
      setPending([]);
      setConfirmOpen(false);
      setCopiedRef(false);
      setReceipt(res);
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_BALANCE') {
        setInsufficientError(true);
      }
      setFormError(err instanceof Error ? err.message : 'Bet submission failed.');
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

  const getDigitPendingTotal = (digit: string) =>
    pending
      .filter((p) => p.selection === digit && p.session === session)
      .reduce((sum, p) => sum + p.stakePoints, 0);

  const getJodiPendingTotal = (jodi: string) =>
    pending.filter((p) => p.selection === jodi).reduce((sum, p) => sum + p.stakePoints, 0);

  return (
    <div className={`space-y-5 ${pending.length > 0 ? 'pb-24 lg:pb-6' : ''}`}>
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-11 h-11 pm-themed-btn bg-[var(--pm-surface)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text)] hover:border-[var(--pm-border-accent)] shrink-0"
            aria-label={t('back')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
              <GameVectorIcon gameType={gameType} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-semibold text-[var(--pm-accent-bright)] truncate leading-normal">
                {lang === 'hi' ? meta.labelHi : meta.label}
              </h1>
              <div className="text-xs text-[var(--pm-text-muted)] flex flex-wrap items-center gap-2 leading-normal">
                <span className="font-semibold text-[var(--pm-text)]">{market.name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num tabular-nums">{todayDate}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Open/Close Toggle + Live Countdown Header */}
      <div className="sticky top-[62px] z-20 rounded-2xl bg-[var(--pm-surface)]/95 backdrop-blur-md border border-[var(--pm-border-accent)] p-3 shadow-lg space-y-2.5">
        <div className="flex items-center justify-between gap-3">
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

        {meta.requiresSession && !market.isStarline ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-disabled={!market.availability.openSessionAvailable}
              onClick={() => {
                if (!market.availability.openSessionAvailable) {
                  onBlockedMarket?.(
                    market.name,
                    market.availability,
                    market.availability.openBlockReason || 'OPEN_BETTING_CLOSED'
                  );
                  return;
                }
                setSession('OPEN');
              }}
              className={`min-h-[44px] px-3 pm-themed-btn text-xs sm:text-sm font-semibold border transition-colors leading-normal ${
                !market.availability.openSessionAvailable
                  ? 'bg-[var(--pm-input)] border-[var(--pm-border)] text-[var(--pm-text-muted)] opacity-45 cursor-not-allowed'
                  : session === 'OPEN'
                  ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                  : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)]'
              }`}
            >
              {gameType === 'HALF_SANGAM'
                ? 'Open Digit + Close Pana'
                : !market.availability.openSessionAvailable
                ? market.availability.openBlockReason === 'OPEN_RESULT_PUBLISHED'
                  ? `${t('openSession')} · ${lang === 'hi' ? 'रिज़ल्ट घोषित' : 'Result Declared'}`
                  : `${t('openSession')} · ${lang === 'hi' ? 'बंद' : 'Closed'}`
                : `${t('openSession')} · ${formatHHMM12(market.openTime)}`}
            </button>
            <button
              type="button"
              aria-disabled={
                gameType === 'HALF_SANGAM'
                  ? !market.availability.openSessionAvailable
                  : !market.availability.closeSessionAvailable
              }
              onClick={() => {
                const closeBlocked =
                  gameType === 'HALF_SANGAM'
                    ? !market.availability.openSessionAvailable
                    : !market.availability.closeSessionAvailable;
                if (closeBlocked) {
                  onBlockedMarket?.(
                    market.name,
                    market.availability,
                    gameType === 'HALF_SANGAM'
                      ? market.availability.openBlockReason || 'OPEN_BETTING_CLOSED'
                      : market.availability.closeBlockReason || 'CLOSE_BETTING_CLOSED'
                  );
                  return;
                }
                setSession('CLOSE');
              }}
              className={`min-h-[44px] px-3 pm-themed-btn text-xs sm:text-sm font-semibold border transition-colors leading-normal ${
                (gameType === 'HALF_SANGAM'
                  ? !market.availability.openSessionAvailable
                  : !market.availability.closeSessionAvailable)
                  ? 'bg-[var(--pm-input)] border-[var(--pm-border)] text-[var(--pm-text-muted)] opacity-45 cursor-not-allowed'
                  : session === 'CLOSE'
                  ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                  : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)]'
              }`}
            >
              {gameType === 'HALF_SANGAM' ? 'Close Digit + Open Pana' : `${t('closeSession')} · ${formatHHMM12(market.closeTime)}`}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)] pt-1 border-t border-[var(--pm-border)]">
            <span>
              Session: <strong className="text-[var(--pm-accent-bright)]">{session}</strong>
            </span>
            <span className="font-mono-num tabular-nums">
              Rate {rateRow.base_points}:{rateRow.payout_points.toLocaleString('en-IN')}
            </span>
          </div>
        )}
      </div>

      {/* Rules & Rate Calculation Banner */}
      <div className="luxury-card-subtle p-4 space-y-1.5">
        <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--pm-text-secondary)] leading-normal">
          <Info className="w-4 h-4 text-[var(--pm-accent)] shrink-0 mt-1" />
          <div>
            <p>{lang === 'hi' ? meta.ruleSummaryHi : meta.ruleSummary}</p>
            <p className="mt-1 font-mono-num tabular-nums text-xs font-semibold text-[var(--pm-accent-bright)]">
              Rate: {rateRow.base_points} pts → {rateRow.payout_points.toLocaleString('en-IN')} pts (
              {(rateRow.payout_points / rateRow.base_points).toFixed(0)}× stake on win)
            </p>
            <p className="mt-1 text-[11px] text-[var(--pm-text-muted)]">{t('rateDisclaimer')}</p>
          </div>
        </div>
      </div>

      {/* Main Two-Column Desktop / Stacked Mobile Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Game-Specific Input Surface */}
        <div className="lg:col-span-7 luxury-card rounded-2xl p-4 sm:p-5 space-y-5">
          {/* Stake Points Entry + Quick Stake Chips (10/50/100/500/1000) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[var(--pm-text-secondary)] leading-normal">
                Stake Points (Min ₹{market.minBetPoints})
              </label>
              <span className="text-xs font-mono-num tabular-nums text-[var(--pm-text-muted)]">
                Wallet: ₹{user.balancePoints.toLocaleString('en-IN')}
              </span>
            </div>
            <input
              type="number"
              inputMode="numeric"
              min={market.minBetPoints}
              max={market.maxBetPoints}
              step={1}
              value={stakeInput}
              onChange={(e) => setStakeInput(e.target.value)}
              className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-base font-semibold"
            />
            <div className="grid grid-cols-5 gap-2">
              {QUICK_STAKE_CHIPS.map((amt) => {
                const effectiveAmt = Math.max(market.minBetPoints, amt);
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

          {/* 1. SINGLE DIGIT */}
          {gameType === 'SINGLE_DIGIT' && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)]">
                Choose Single Digit (0–9)
              </label>
              <div className="grid grid-cols-5 gap-2">
                {ALL_DIGITS.map((d) => (
                  <NumericTile3D
                    key={d}
                    selected={singleDigitInput === d}
                    onClick={() => setSingleDigitInput(d)}
                    className="min-h-[48px] text-lg font-semibold"
                  >
                    {d}
                  </NumericTile3D>
                ))}
              </div>
              <button
                type="button"
                onClick={handleAddSingleForm}
                className="w-full min-h-[48px] pm-themed-btn bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-105"
              >
                <Plus className="w-4 h-4" />
                <span>{t('addSelection')}</span>
              </button>
            </div>
          )}

          {/* 2. SINGLE DIGIT BULK */}
          {gameType === 'SINGLE_DIGIT_BULK' && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)]">
                Tap any digit repeatedly to add ₹{stakeInput || market.minBetPoints} each tap
              </label>
              <div className="grid grid-cols-5 gap-2.5">
                {ALL_DIGITS.map((d) => {
                  const currentTotal = getDigitPendingTotal(d);
                  return (
                    <NumericTile3D
                      key={d}
                      selected={currentTotal > 0}
                      onClick={() => appendOrMergeSelection(d, session, true)}
                      className="min-h-[68px]"
                    >
                      <span className="text-xl font-bold">{d}</span>
                      <span className="text-[11px] mt-0.5 text-[var(--pm-text-muted)]">
                        {currentTotal > 0 ? `₹${currentTotal}` : 'Tap +'}
                      </span>
                    </NumericTile3D>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. JODI DIGIT (with Decade Filter Tabs 00-09 .. 90-99) */}
          {gameType === 'JODI_DIGIT' && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)]">
                Pick a Decade (00–99) or Type 2-Digit Jodi
              </label>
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
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={jodiInput}
                onChange={(e) => setJodiInput(e.target.value.replace(/\D/g, '').slice(0, 2))}
                placeholder="Type 2-digit Jodi (e.g. 42)"
                className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-lg tracking-widest"
              />
              <div className="grid grid-cols-5 gap-2">
                {jodiDisplayGrid.map((j) => (
                  <NumericTile3D
                    key={j}
                    selected={jodiInput === j}
                    onClick={() => setJodiInput(j)}
                    className="min-h-[44px] text-sm font-semibold"
                  >
                    {j}
                  </NumericTile3D>
                ))}
              </div>
              <button
                type="button"
                onClick={handleAddSingleForm}
                className="w-full min-h-[48px] pm-themed-btn bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-105"
              >
                <Plus className="w-4 h-4" />
                <span>{t('addSelection')}</span>
              </button>
            </div>
          )}

          {/* 4. JODI DIGIT BULK (with Decade Filter Tabs 00-09 .. 90-99) */}
          {gameType === 'JODI_DIGIT_BULK' && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)]">
                Switch Decade (00–99) &amp; Tap Jodis to Add ₹{stakeInput || market.minBetPoints} Each
              </label>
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
              <input
                type="text"
                inputMode="numeric"
                maxLength={2}
                value={jodiInput}
                onChange={(e) => setJodiInput(e.target.value.replace(/\D/g, '').slice(0, 2))}
                placeholder="Or type digit to search 00–99"
                className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-sm"
              />
              <div className="grid grid-cols-5 gap-2">
                {jodiDisplayGrid.map((j) => {
                  const jodiStake = getJodiPendingTotal(j);
                  return (
                    <NumericTile3D
                      key={j}
                      tone={jodiStake > 0 ? 'success' : 'default'}
                      onClick={() => appendOrMergeSelection(j, 'FULL', true)}
                      className="min-h-[54px]"
                    >
                      <span className="text-sm font-bold">{j}</span>
                      {jodiStake > 0 && <span className="text-[10px] font-semibold">₹{jodiStake}</span>}
                    </NumericTile3D>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5, 6, 7. SINGLE / DOUBLE / TRIPLE PANA */}
          {(gameType === 'SINGLE_PANA' || gameType === 'DOUBLE_PANA' || gameType === 'TRIPLE_PANA') && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-[var(--pm-text-secondary)]">
                Enter or pick valid {meta.label} ({validPanaListForGame.length} valid combinations)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={3}
                value={panaInput}
                onChange={(e) => setPanaInput(e.target.value.replace(/\D/g, '').slice(0, 3))}
                placeholder="Type 1–3 digits to filter valid Panas"
                className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-lg tracking-widest"
              />
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-56 overflow-y-auto pr-1">
                {panaSuggestions.map((p) => (
                  <NumericTile3D
                    key={p}
                    selected={panaInput === p}
                    onClick={() => setPanaInput(p)}
                    className="min-h-[44px] text-sm font-semibold"
                  >
                    {p}
                  </NumericTile3D>
                ))}
              </div>
              <button
                type="button"
                onClick={handleAddSingleForm}
                className="w-full min-h-[48px] pm-themed-btn bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-105"
              >
                <Plus className="w-4 h-4" />
                <span>{t('addSelection')}</span>
              </button>
            </div>
          )}

          {/* 8. HALF SANGAM */}
          {gameType === 'HALF_SANGAM' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                  {session === 'OPEN' ? 'Open Digit (0–9)' : 'Close Digit (0–9)'}
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {ALL_DIGITS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setHalfDigitInput(d)}
                      className={`min-h-[44px] pm-themed-btn font-mono-num tabular-nums text-base font-semibold border ${
                        halfDigitInput === d
                          ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                          : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text)]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                  {session === 'OPEN' ? 'Close Pana (3-digit valid Pana)' : 'Open Pana (3-digit valid Pana)'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={halfPanaInput}
                  onChange={(e) => setHalfPanaInput(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="Type digits to search valid Panas (e.g. 128)"
                  className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-base"
                />
                <div className="mt-2 grid grid-cols-4 sm:grid-cols-6 gap-1.5 max-h-40 overflow-y-auto">
                  {halfPanaSuggestions.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setHalfPanaInput(p)}
                      className={`min-h-[44px] pm-themed-btn font-mono-num tabular-nums text-xs font-semibold border ${
                        halfPanaInput === p
                          ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                          : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text)]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddSingleForm}
                className="w-full min-h-[48px] pm-themed-btn bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-105"
              >
                <Plus className="w-4 h-4" />
                <span>{t('addSelection')}</span>
              </button>
            </div>
          )}

          {/* 9. FULL SANGAM */}
          {gameType === 'FULL_SANGAM' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                  Open Pana (Valid 3-digit Pana)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={fullOpenPana}
                  onChange={(e) => setFullOpenPana(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="e.g. 128"
                  className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-base"
                />
                <div className="mt-2 grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-36 overflow-y-auto">
                  {fullOpenSuggestions.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setFullOpenPana(p)}
                      className={`min-h-[44px] pm-themed-btn font-mono-num tabular-nums text-xs font-semibold border ${
                        fullOpenPana === p
                          ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                          : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text)]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
                  Close Pana (Valid 3-digit Pana)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={fullClosePana}
                  onChange={(e) => setFullClosePana(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="e.g. 356"
                  className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-base"
                />
                <div className="mt-2 grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-36 overflow-y-auto">
                  {fullCloseSuggestions.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setFullClosePana(p)}
                      className={`min-h-[44px] pm-themed-btn font-mono-num tabular-nums text-xs font-semibold border ${
                        fullClosePana === p
                          ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                          : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text)]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddSingleForm}
                className="w-full min-h-[48px] pm-themed-btn bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-105"
              >
                <Plus className="w-4 h-4" />
                <span>{t('addSelection')}</span>
              </button>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/40 px-4 py-3 text-xs text-[var(--pm-danger)] flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[var(--pm-danger)] shrink-0 mt-0.5" />
                <span className="leading-normal">{formError}</span>
              </div>
              {insufficientError && (
                <button
                  type="button"
                  onClick={onGoToAddPoints}
                  className="min-h-[40px] px-3 pm-themed-btn gold-surface-btn text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  {t('addPoints')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Pending Selections Review List */}
        <div className="lg:col-span-5 luxury-card rounded-2xl p-4 sm:p-5 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--pm-border)]">
            <div>
              <h2 className="text-sm font-semibold text-[var(--pm-text)] leading-normal">{t('pendingSelections')}</h2>
              <p className="text-[11px] text-[var(--pm-text-muted)]">
                Not submitted yet · Edit stakes or remove items freely
              </p>
            </div>
            <span className="font-mono-num tabular-nums text-xs font-semibold text-[var(--pm-accent)]">
              {pending.length} items
            </span>
          </div>

          {pending.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--pm-text-muted)] leading-normal">
              Select numbers and tap{' '}
              <span className="text-[var(--pm-text)] font-semibold">{t('addSelection')}</span> to build your bid slip.
            </div>
          ) : (
            <div className="divide-y divide-[var(--pm-border)] max-h-72 overflow-y-auto my-2">
              {pending.map((item) => (
                <div key={item.uid} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono-num tabular-nums text-base font-bold text-[var(--pm-accent-bright)]">
                      {item.selection}
                    </div>
                    <div className="text-[11px] text-[var(--pm-text-muted)]">{item.session}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={market.minBetPoints}
                      max={market.maxBetPoints}
                      aria-label={`Stake for ${item.selection}`}
                      value={item.stakePoints}
                      onChange={(e) => handleEditPendingStake(item.uid, e.target.value)}
                      className="w-24 h-11 px-2.5 rounded-xl pm-input font-mono-num tabular-nums text-sm text-right"
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${item.selection}`}
                      onClick={() => handleRemovePending(item.uid)}
                      className="w-11 h-11 rounded-xl text-[var(--pm-text-muted)] hover:text-[var(--pm-danger)] hover:bg-[var(--pm-danger-soft)] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-4 mt-auto border-t border-[var(--pm-border)] space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--pm-text-muted)]">{t('totalStake')}</span>
              <span className="font-mono-num tabular-nums text-lg font-bold text-[var(--pm-text)]">
                ₹{totalPendingPoints.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
              <span>Available Balance</span>
              <span className="font-mono-num tabular-nums font-semibold text-[var(--pm-text-secondary)]">
                ₹{user.balancePoints.toLocaleString('en-IN')}
              </span>
            </div>

            <MetallicButton3D
              type="button"
              disabled={pending.length === 0 || !market.availability.isOpenForBetting}
              onClick={openConfirmationModal}
              className="w-full min-h-[48px] text-sm"
            >
              {t('reviewAndConfirm')}
            </MetallicButton3D>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Bid Summary Bar (Mobile & Tablet Quick Checkout) */}
      {pending.length > 0 && !confirmOpen && !receipt && (
        <div className="fixed inset-x-0 bottom-[74px] lg:bottom-4 z-30 px-3 sm:px-6 pointer-events-none">
          <div className="max-w-2xl mx-auto pointer-events-auto rounded-2xl bg-[var(--pm-surface-elevated)]/95 backdrop-blur-md border border-[var(--pm-border-accent)] px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[var(--pm-text-muted)]">
                {pending.length} {pending.length === 1 ? 'Selection' : 'Selections'} · {session}
              </div>
              <div className="font-mono-num tabular-nums text-base sm:text-lg font-bold text-[var(--pm-accent-bright)]">
                ₹{totalPendingPoints.toLocaleString('en-IN')}
              </div>
            </div>
            <MetallicButton3D
              type="button"
              disabled={!market.availability.isOpenForBetting}
              onClick={openConfirmationModal}
              className="min-h-[44px] px-5 text-xs sm:text-sm font-bold shrink-0"
            >
              <span>{t('reviewAndConfirm')}</span>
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
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl luxury-card p-5 sm:p-6 pb-safe max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Bottom Sheet Handle */}
            <div className="w-10 h-1 rounded-full bg-[var(--pm-border-strong)] mx-auto mb-3 sm:hidden" />

            <div className="flex items-center justify-between pb-3.5 border-b border-[var(--pm-border)]">
              <h3 className="font-display text-lg font-semibold text-[var(--pm-accent-bright)] leading-normal">
                Confirm Bid Slip
              </h3>
              <button
                type="button"
                aria-label="Close"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 overflow-y-auto space-y-4">
              <div className="text-xs text-[var(--pm-text-muted)] flex flex-wrap gap-2">
                <span className="text-[var(--pm-text)] font-semibold">{market.name}</span>
                <span>·</span>
                <span>{lang === 'hi' ? meta.labelHi : meta.label}</span>
                <span>·</span>
                <span className="font-mono-num tabular-nums">{todayDate}</span>
              </div>

              <div className="rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] divide-y divide-[var(--pm-border)]">
                {pending.map((item) => {
                  const potential = Math.floor((item.stakePoints / rateRow.base_points) * rateRow.payout_points);
                  return (
                    <div key={item.uid} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono-num tabular-nums text-sm font-bold text-[var(--pm-accent-bright)]">
                          {item.selection}
                        </span>
                        <span className="ml-2 text-[var(--pm-text-muted)]">{item.session}</span>
                      </div>
                      <div className="text-right font-mono-num tabular-nums">
                        <div className="text-[var(--pm-text)] font-semibold">
                          ₹{item.stakePoints.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[11px] text-[var(--pm-success)]">
                          Win: ₹{potential.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[var(--pm-text-secondary)]">Total Deduction</span>
                  <span className="font-mono-num tabular-nums font-bold text-[var(--pm-text)]">
                    ₹{totalPendingPoints.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--pm-text-secondary)]">Balance After Bet</span>
                  <span className="font-mono-num tabular-nums font-semibold text-[var(--pm-accent-bright)]">
                    ₹{(user.balancePoints - totalPendingPoints).toLocaleString('en-IN')}
                  </span>
                </div>
                <p className="pt-1.5 text-[11px] text-[var(--pm-text-muted)] leading-normal">{t('rateDisclaimer')}</p>
              </div>
            </div>

            <div className="pt-4 border-t border-[var(--pm-border)] grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="min-h-[48px] pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] hover:brightness-95 text-sm font-medium text-[var(--pm-text-secondary)]"
              >
                {t('cancel')}
              </button>
              <MetallicButton3D
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="min-h-[48px] text-sm"
              >
                {submitting ? 'Placing Bid...' : t('confirmSubmit')}
              </MetallicButton3D>
            </div>
          </div>
        </div>
      )}

      {/* Reference ID Receipt Card Modal */}
      {receipt && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl luxury-card p-6 pb-safe text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--pm-success-soft)] border border-[var(--pm-success)]/40 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7 text-[var(--pm-success)]" />
            </div>
            <div>
              <h3 className="font-display text-xl font-semibold text-[var(--pm-text)] leading-normal">
                {t('betSuccessTitle')}
              </h3>
              <p className="text-xs text-[var(--pm-text-muted)] mt-1 leading-normal">
                {market.name} · {lang === 'hi' ? meta.labelHi : meta.label} · {todayDate}
              </p>
            </div>

            {/* Highlighted Reference ID Box with Copy */}
            <div className="rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] px-4 py-3 flex items-center justify-between gap-2 text-left">
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--pm-text-muted)]">{t('referenceId')}</div>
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
                <span className="font-mono-num tabular-nums font-semibold text-[var(--pm-text)]">
                  {receipt.itemCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--pm-text-muted)]">Total Deducted</span>
                <span className="font-mono-num tabular-nums font-semibold text-[var(--pm-text)]">
                  ₹{receipt.totalPoints.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[var(--pm-border)]">
                <span className="text-[var(--pm-text-muted)]">Updated Balance</span>
                <span className="font-mono-num tabular-nums font-bold text-[var(--pm-success)]">
                  ₹{receipt.newBalancePoints.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="min-h-[48px] pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-sm font-semibold text-[var(--pm-text-secondary)]"
              >
                Play More
              </button>
              <MetallicButton3D
                type="button"
                onClick={() => {
                  setReceipt(null);
                  onGoToMyBids();
                }}
                className="min-h-[48px] text-sm"
              >
                <Receipt className="w-4 h-4" />
                <span>{t('myBids')}</span>
              </MetallicButton3D>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
