import { useState, useMemo, useEffect } from 'react';
import {
  X,
  Clock,
  ChevronRight,
  Search,
  PlusCircle,
  ArrowUpRight,
  Star,
  Moon,
  MessageCircle,
  Send,
  Bell,
  RefreshCw,
  BarChart3,
  Play,
  Lock,
  LayoutGrid,
} from 'lucide-react';
import {
  apiRequest,
  type MarketItem,
  type PlayerNotificationPreferences,
  type PlayerUser,
  type PublicConfig,
  type ResultHistoryRecord,
} from '../lib/api';
import type { PlayerRoute } from './PlayerLayout';
import { formatHHMM12 } from '../shared/matkaRules';
import { useTranslations } from '../i18n/translations';
import {
  enableBrowserPushNotifications,
  getBrowserNotificationPermission,
  isWebPushSupported,
} from '../lib/pushNotifications';
import { getMarketStatusText } from '../lib/blockedFeedback';
import { MarketCardSkeleton } from './Skeletons';
import { Card3D, MetallicButton3D } from './Primitives3D';

interface HomeViewProps {
  user: PlayerUser;
  lang: string;
  config: PublicConfig | null;
  markets: MarketItem[];
  loadingMarkets: boolean;
  highlightedMarketId?: number | null;
  highlightedNotice?: { title: string; body: string; resultDisplay?: string | null } | null;
  onDismissHighlight?: () => void;
  notificationPreferences?: PlayerNotificationPreferences;
  pushSubscriptionCount?: number;
  webPushEnabled?: boolean;
  onDismissPushPrompt?: () => void;
  onRefreshNotifications?: () => void;
  onRefresh: () => void;
  onNavigate: (route: PlayerRoute) => void;
  onOpenVipDeposit?: () => void;
  onSelectMarket: (market: MarketItem) => void;
  onOpenMarketHistory?: (marketId: number) => void;
}

function formatSpacedResult(display: string): string {
  if (!display) return '*** - ** - ***';
  return display.replace(/\s*-\s*/g, ' - ');
}

function parseResultSegments(display: string): {
  openPana: string;
  jodi: string;
  closePana: string;
} {
  const parts = (display || '')
    .split('-')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return {
    openPana: parts[0] || '***',
    jodi: parts[1] || '**',
    closePana: parts[2] || '***',
  };
}

function hasDeclaredDigit(segment: string): boolean {
  return /\d/.test(segment);
}

function formatCleanTime(hhmm: string): string {
  return formatHHMM12(hhmm);
}

function normalizeSearchQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedMarketName(text: string, normalizedQuery: string) {
  if (!normalizedQuery) return text;
  const pattern = normalizedQuery
    .split(' ')
    .map(escapeRegExp)
    .join('\\s+');
  const regex = new RegExp(`(${pattern})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] rounded px-0.5 ring-1 ring-[var(--pm-border-accent)]"
      >
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function HomeView({
  lang,
  config,
  markets,
  loadingMarkets,
  highlightedMarketId,
  highlightedNotice,
  onDismissHighlight,
  notificationPreferences,
  pushSubscriptionCount = 0,
  webPushEnabled = false,
  onDismissPushPrompt,
  onRefreshNotifications,
  onRefresh,
  onNavigate,
  onOpenVipDeposit,
  onSelectMarket,
  onOpenMarketHistory,
}: HomeViewProps) {
  const t = useTranslations(lang);
  const [enablingPush, setEnablingPush] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [chartMarket, setChartMarket] = useState<MarketItem | null>(null);
  const [chartHistory, setChartHistory] = useState<ResultHistoryRecord[]>([]);
  const [chartHistoryLoading, setChartHistoryLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!chartMarket) {
      setChartHistory([]);
      return;
    }
    let cancelled = false;
    setChartHistoryLoading(true);
    apiRequest<{ history: ResultHistoryRecord[] }>(
      `/api/results/history?marketId=${chartMarket.id}&limit=7`
    )
      .then((res) => {
        if (!cancelled) setChartHistory(res.history || []);
      })
      .catch(() => {
        if (!cancelled) setChartHistory([]);
      })
      .finally(() => {
        if (!cancelled) setChartHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chartMarket]);

  const mainMarkets = useMemo(
    () => markets.filter((m) => !m.isStarline && !m.isGaliDisawar),
    [markets]
  );
  const normalizedQuery = useMemo(() => normalizeSearchQuery(searchQuery), [searchQuery]);

  const filteredMarkets = useMemo(() => {
    if (!normalizedQuery) return mainMarkets;
    const qLower = normalizedQuery.toLowerCase();
    return mainMarkets.filter((m) => {
      const enName = normalizeSearchQuery(m.name || '').toLowerCase();
      const hiName = normalizeSearchQuery(m.nameHi || '').toLowerCase();
      return enName.includes(qLower) || hiName.includes(qLower);
    });
  }, [mainMarkets, normalizedQuery]);

  const visible = config?.visibleSections ?? {
    quick_actions: true,
    notice_banner: true,
    starline_banner: true,
    main_markets: true,
  };

  const noticeText =
    lang === 'hi' && config?.homeNoticeHi ? config.homeNoticeHi : config?.homeNotice;
  const tickerText = (
    lang === 'hi' && config?.announcementTickerHi
      ? config.announcementTickerHi
      : config?.announcementTicker || ''
  ).trim();
  const safeWhatsapp =
    config?.whatsappUrl && /^https?:\/\//i.test(config.whatsappUrl) ? config.whatsappUrl : null;
  const safeTelegram =
    config?.telegramUrl && /^https?:\/\//i.test(config.telegramUrl) ? config.telegramUrl : null;

  const browserPerm = getBrowserNotificationPermission();
  const shouldShowPushPrompt =
    webPushEnabled &&
    isWebPushSupported() &&
    browserPerm === 'default' &&
    pushSubscriptionCount === 0 &&
    notificationPreferences?.notificationsEnabled !== false &&
    !notificationPreferences?.promptDismissedAt &&
    !pushFeedback;

  const handleEnablePush = async () => {
    setEnablingPush(true);
    try {
      const res = await enableBrowserPushNotifications(lang);
      setPushFeedback(res.message);
      onRefreshNotifications?.();
    } finally {
      setEnablingPush(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Deep-Link Result / Market Notification Banner */}
      {highlightedNotice && (
        <section className="pm-quick-card px-4 py-3.5 flex items-start justify-between gap-3 border-[var(--pm-border-accent)]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[var(--pm-accent-bright)] leading-normal">
                {highlightedNotice.title}
              </div>
              <p className="text-xs text-[var(--pm-text-secondary)] mt-0.5 leading-relaxed">
                {highlightedNotice.body}
              </p>
              {highlightedNotice.resultDisplay && (
                <div className="mt-1.5 font-mono-num tabular-nums text-base font-extrabold tracking-wider text-[var(--pm-text)]">
                  {formatSpacedResult(highlightedNotice.resultDisplay)}
                </div>
              )}
            </div>
          </div>
          {onDismissHighlight && (
            <button
              type="button"
              onClick={onDismissHighlight}
              aria-label="Dismiss notification banner"
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </section>
      )}

      {/* Dynamic Admin CMS Announcement Ticker */}
      {tickerText && (
        <section
          aria-label="Live announcement"
          className="pm-quick-card px-4 py-2.5 flex items-center gap-3 border-[var(--pm-border-accent)]"
        >
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[10px] font-bold uppercase tracking-wider text-[var(--pm-accent-bright)] shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--pm-success)] animate-pulse" />
            <span>Live</span>
          </span>
          <p className="text-xs sm:text-sm font-medium text-[var(--pm-text)] leading-snug">
            {tickerText}
          </p>
        </section>
      )}

      {/* Quick Actions Card with Uniform Lucide Icons & 44px+ Touch Targets */}
      {visible.quick_actions && (
        <section aria-label="Quick actions" className="pm-quick-card p-3.5 sm:p-5">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {/* Row 1: Add Money & Withdraw */}
            <MetallicButton3D
              type="button"
              onClick={() => (onOpenVipDeposit ? onOpenVipDeposit() : onNavigate('ADD_POINTS'))}
              className="min-h-[48px] px-3.5 text-[13.5px] sm:text-sm font-bold tracking-tight whitespace-nowrap leading-normal"
            >
              <PlusCircle className="w-4 h-4 shrink-0" strokeWidth={2.2} />
              <span>{t('addMoney')}</span>
            </MetallicButton3D>

            <MetallicButton3D
              type="button"
              onClick={() => onNavigate('WITHDRAW')}
              className="min-h-[48px] px-3.5 text-[13.5px] sm:text-sm font-bold tracking-tight whitespace-nowrap leading-normal"
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" strokeWidth={2.2} />
              <span>{t('withdraw')}</span>
            </MetallicButton3D>

            {/* Row 2: Starline & Gali Desawar */}
            <button
              type="button"
              onClick={() => onNavigate('STARLINE')}
              className="pm-social-pill min-h-[48px] px-3.5 text-[13.5px] sm:text-sm font-bold text-[var(--pm-text)] hover:border-[var(--pm-border-accent)] flex items-center justify-center gap-2 whitespace-nowrap leading-normal"
            >
              <Star className="w-4 h-4 text-[var(--pm-accent)] shrink-0" strokeWidth={2} />
              <span>{t('starline')}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('GALI_DESAWAR')}
              className="pm-social-pill min-h-[48px] px-3.5 text-[13.5px] sm:text-sm font-bold text-[var(--pm-text)] hover:border-[var(--pm-border-accent)] flex items-center justify-center gap-2 whitespace-nowrap leading-normal"
            >
              <Moon className="w-4 h-4 text-[var(--pm-accent)] shrink-0" strokeWidth={2} />
              <span>{t('galiDesawar')}</span>
            </button>

            {/* Row 3: WhatsApp & Telegram */}
            {safeWhatsapp ? (
              <a
                href={safeWhatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="pm-social-pill min-h-[48px] px-3.5 text-[13.5px] sm:text-sm font-bold text-[var(--pm-success)] flex items-center justify-center gap-2 whitespace-nowrap leading-normal"
              >
                <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>WhatsApp</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('SUPPORT')}
                className="pm-social-pill min-h-[48px] px-3.5 text-[13.5px] sm:text-sm font-bold text-[var(--pm-success)] flex items-center justify-center gap-2 whitespace-nowrap leading-normal"
              >
                <MessageCircle className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>WhatsApp</span>
              </button>
            )}

            {safeTelegram ? (
              <a
                href={safeTelegram}
                target="_blank"
                rel="noopener noreferrer"
                className="pm-social-pill min-h-[48px] px-3.5 text-[13.5px] sm:text-sm font-bold text-[var(--pm-accent-bright)] flex items-center justify-center gap-2 whitespace-nowrap leading-normal"
              >
                <Send className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Telegram</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('SUPPORT')}
                className="pm-social-pill min-h-[48px] px-3.5 text-[13.5px] sm:text-sm font-bold text-[var(--pm-accent-bright)] flex items-center justify-center gap-2 whitespace-nowrap leading-normal"
              >
                <Send className="w-4 h-4 shrink-0" strokeWidth={2} />
                <span>Telegram</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Subtle One-Time Push Opt-In Strip */}
      {shouldShowPushPrompt && (
        <section className="pm-quick-card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[var(--pm-text)] leading-normal">
                {lang === 'hi' ? 'सत्यापित बाज़ार व परिणाम सूचनाएं' : 'Verified Market & Result Notifications'}
              </div>
              <p className="text-xs text-[var(--pm-text-muted)] mt-0.5 leading-relaxed">
                {lang === 'hi'
                  ? 'बाज़ार खुलने/बंद होने, आधिकारिक परिणाम, सुरक्षा व वॉलेट अपडेट की सटीक सूचनाएं प्राप्त करें। कोई प्रचार संदेश नहीं।'
                  : 'Receive precise alerts for market open/close times, official results, security sign-ins, and wallet updates. Zero promotional messages.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={enablingPush}
              onClick={handleEnablePush}
              className="min-h-[44px] px-4 pm-themed-btn gold-surface-btn text-xs font-bold whitespace-nowrap"
            >
              {enablingPush
                ? lang === 'hi'
                  ? 'सक्रिय हो रहा है...'
                  : 'Enabling...'
                : lang === 'hi'
                ? 'सूचनाएं चालू करें'
                : 'Enable Alerts'}
            </button>
            <button
              type="button"
              onClick={() => onDismissPushPrompt?.()}
              className="min-h-[44px] px-3.5 pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)] whitespace-nowrap"
            >
              Later
            </button>
          </div>
        </section>
      )}

      {pushFeedback && (
        <div className="pm-quick-card bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] px-4 py-2.5 text-xs font-medium text-[var(--pm-text)] flex items-center justify-between gap-2">
          <span className="leading-relaxed">{pushFeedback}</span>
          <button
            type="button"
            onClick={() => setPushFeedback(null)}
            className="w-11 h-11 min-w-[44px] min-h-[44px] -mr-2 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]"
            aria-label="Close message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Notice Banner when enabled */}
      {visible.notice_banner && noticeText && (
        <section className="pm-quick-card px-4 py-2.5 text-xs text-[var(--pm-text-secondary)] leading-relaxed flex items-center justify-between gap-3">
          <span className="line-clamp-2 sm:line-clamp-none">{noticeText}</span>
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh markets"
            className="shrink-0 w-11 h-11 min-w-[44px] min-h-[44px] pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text-secondary)] hover:text-[var(--pm-accent-bright)] transition-all"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* Theme-Adaptive Luxury Glassmorphism Markets Sheet */}
      {visible.main_markets && (
        <section
          aria-label={t('liveMarkets')}
          className="pm-markets-sheet -mx-3.5 sm:-mx-6 lg:mx-0 px-3.5 sm:px-6 pt-5 pb-7 space-y-4 lg:rounded-3xl"
        >
          {/* Sheet header bar */}
          <div className="flex items-center justify-between gap-3 px-0.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0 shadow-xs">
                <LayoutGrid className="w-4 h-4" />
              </div>
              <h2 className="font-display text-sm sm:text-base font-bold text-[var(--pm-text)] leading-normal">
                {t('liveMarkets')}
              </h2>
              <span className="font-mono-num tabular-nums text-xs font-semibold text-[var(--pm-text-muted)]">
                ({normalizedQuery ? `${filteredMarkets.length} / ${mainMarkets.length}` : mainMarkets.length})
              </span>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh live markets"
              className="pm-glass-icon-btn min-h-[44px] px-3.5 text-xs font-semibold text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)] flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingMarkets ? 'animate-spin' : ''}`} />
              <span className="leading-normal">{loadingMarkets ? 'Syncing' : 'Refresh'}</span>
            </button>
          </div>

          {/* Frosted Glass Live Market Search Bar — cleanly spaced below header */}
          <div className="relative mt-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none w-4 h-4 text-[var(--pm-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 z-10"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'मार्केट खोजें (जैसे Kalyan, Milan, Sridevi)...'
                  : 'Search market (e.g. Kalyan, Milan, Sridevi)...'
              }
              aria-label="Search markets"
              className="w-full min-h-[46px] pl-10 pr-12 rounded-xl pm-glass-search text-sm font-medium placeholder:text-[var(--pm-text-muted)] leading-normal"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear market search"
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-bg-alt)]/60 absolute right-0.5 top-1/2 -translate-y-1/2 transition-colors z-10"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {loadingMarkets && mainMarkets.length === 0 ? (
            <MarketCardSkeleton count={4} />
          ) : filteredMarkets.length === 0 ? (
            <div className="pm-market-card pm-glass-market-card py-8 px-5 text-center flex flex-col items-center justify-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)]">
                <Search className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="font-display text-base font-bold text-[var(--pm-text)]">
                  No markets found
                </div>
                <p className="text-xs text-[var(--pm-text-muted)] leading-relaxed">
                  {lang === 'hi'
                    ? `"${normalizedQuery}" से मिलता कोई मार्केट नहीं मिला।`
                    : `No market matched "${normalizedQuery}".`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="min-h-[44px] px-4 pm-themed-btn gold-surface-btn text-xs font-bold inline-flex items-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'सर्च साफ़ करें' : 'Clear Search'}</span>
              </button>
            </div>
          ) : (
            <div className="pm-market-grid">
              {filteredMarkets.map((market) => {
                const isOpen = market.availability.isOpenForBetting;
                const isHighlighted = highlightedMarketId === market.id;
                const displayName = lang === 'hi' && market.nameHi ? market.nameHi : market.name;
                const statusLabel = getMarketStatusText(market.availability, lang);
                const timingMissing =
                  market.availability.statusLabel === 'TIMING_UNAVAILABLE' ||
                  market.availability.statusLabel === 'TIMING_NOT_SET';
                const statusTone: 'live' | 'timing' | 'closed' = isOpen
                  ? 'live'
                  : timingMissing
                  ? 'timing'
                  : 'closed';
                const { openPana, jodi, closePana } = parseResultSegments(
                  market.latestResult.display
                );
                const openDeclared = hasDeclaredDigit(openPana);
                const jodiDeclared = hasDeclaredDigit(jodi);
                const closeDeclared = hasDeclaredDigit(closePana);

                return (
                  <Card3D
                    key={market.id}
                    id={`market-card-${market.id}`}
                    maxTilt={3.2}
                    data-live={isOpen ? 'true' : 'false'}
                    onClick={() => onSelectMarket(market)}
                    className={`pm-market-card pm-glass-market-card flex flex-col justify-between cursor-pointer ${
                      isHighlighted ? 'ring-2 ring-[var(--pm-accent)] border-[var(--pm-accent)]' : ''
                    }`}
                  >
                    {/* Upper row: Name, 3D Numeric Result Tiles, Frosted Status Pill on left; Chart + Play/Lock on right */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-2">
                        <h3 className="font-display text-[16px] sm:text-[17px] font-extrabold text-[var(--pm-accent-bright)] uppercase tracking-wide truncate leading-normal">
                          {renderHighlightedMarketName(displayName, normalizedQuery)}
                        </h3>

                        {/* 3D Recessed Glass-Beveled Numeric Result Tiles */}
                        <div
                          className="pm-result-strip"
                          aria-label={`Latest result ${openPana} - ${jodi} - ${closePana}`}
                        >
                          <span
                            className="pm-result-tile"
                            data-state={openDeclared ? (isOpen ? 'live' : 'declared') : 'pending'}
                          >
                            {openPana}
                          </span>
                          <span className="pm-result-sep" aria-hidden="true">
                            –
                          </span>
                          <span
                            className="pm-result-tile"
                            data-slot="jodi"
                            data-state={jodiDeclared ? 'declared' : 'pending'}
                          >
                            {jodi}
                          </span>
                          <span className="pm-result-sep" aria-hidden="true">
                            –
                          </span>
                          <span
                            className="pm-result-tile"
                            data-state={closeDeclared ? (isOpen ? 'live' : 'declared') : 'pending'}
                          >
                            {closePana}
                          </span>
                        </div>

                        {/* Single Frosted Glass Status Pill */}
                        <div className="pt-0.5">
                          <span className="pm-status-pill" data-tone={statusTone}>
                            {statusTone === 'live' && (
                              <span className="pm-live-dot" aria-hidden="true" />
                            )}
                            {statusTone === 'timing' && (
                              <Clock className="w-3 h-3 shrink-0 opacity-85" strokeWidth={2.2} />
                            )}
                            <span className="truncate">{statusLabel}</span>
                          </span>
                        </div>
                      </div>

                      {/* Right Action Controls (Frosted Chart + 3D Play / Muted Frosted Lock) */}
                      <div className="flex items-center gap-2 shrink-0 pt-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setChartMarket(market);
                          }}
                          aria-label={`View ${market.name} details and rates`}
                          className="pm-glass-icon-btn w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                        >
                          <BarChart3 className="w-[18px] h-[18px]" strokeWidth={2.1} />
                        </button>

                        <button
                          type="button"
                          aria-disabled={!isOpen}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectMarket(market);
                          }}
                          aria-label={isOpen ? `Play ${market.name}` : `${market.name} — ${statusLabel}`}
                          className={
                            isOpen
                              ? 'pm-play-3d-btn w-12 h-12 min-w-[48px] min-h-[48px] flex items-center justify-center cursor-pointer'
                              : 'pm-glass-lock-btn w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer'
                          }
                        >
                          {isOpen ? (
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          ) : (
                            <Lock className="w-4 h-4" strokeWidth={2.1} />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Glass Timing Footer Divider with Clock Icons (Zero Duplicate Timing Text) */}
                    <div className="pm-card-glass-footer flex items-center justify-between gap-2 text-xs font-semibold text-[var(--pm-text-secondary)] leading-normal">
                      {timingMissing ? (
                        <span className="inline-flex items-center gap-1.5 text-[var(--pm-text-muted)] font-medium truncate">
                          <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={2} />
                          <span className="truncate">
                            {lang === 'hi'
                              ? 'एडमिन शेड्यूल की प्रतीक्षा है'
                              : 'Awaiting admin schedule'}
                          </span>
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                            <Clock
                              className="w-3.5 h-3.5 text-[var(--pm-accent)] shrink-0"
                              strokeWidth={2}
                            />
                            <span className="text-[var(--pm-text-muted)] truncate">
                              {lang === 'hi' ? 'ओपन:' : 'Open Bids:'}
                            </span>
                            <span className="font-mono-num tabular-nums text-[var(--pm-text)] font-bold shrink-0">
                              {formatCleanTime(market.openTime)}
                            </span>
                          </span>
                          <span className="inline-flex items-center justify-end gap-1.5 min-w-0 truncate text-right">
                            <Clock
                              className="w-3.5 h-3.5 text-[var(--pm-accent)] shrink-0"
                              strokeWidth={2}
                            />
                            <span className="text-[var(--pm-text-muted)] truncate">
                              {lang === 'hi' ? 'क्लोज़:' : 'Close Bids:'}
                            </span>
                            <span className="font-mono-num tabular-nums text-[var(--pm-text)] font-bold shrink-0">
                              {formatCleanTime(market.closeTime)}
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                  </Card3D>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Market Chart / Info Bottom Sheet */}
      {chartMarket && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setChartMarket(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--pm-surface)] border border-[var(--pm-border-accent)] p-5 space-y-4 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[var(--pm-border-accent)] mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--pm-text-muted)] uppercase tracking-wider">
                    Market Chart &amp; Info
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-[var(--pm-accent)] mt-0.5 truncate">
                    {lang === 'hi' && chartMarket.nameHi ? chartMarket.nameHi : chartMarket.name}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close market details"
                onClick={() => setChartMarket(null)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-[var(--pm-bg-alt)] flex items-center justify-center text-[var(--pm-text-secondary)] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const segs = parseResultSegments(chartMarket.latestResult.display);
              const chartTimingMissing =
                chartMarket.availability.statusLabel === 'TIMING_UNAVAILABLE' ||
                chartMarket.availability.statusLabel === 'TIMING_NOT_SET';
              const chartTone: 'live' | 'timing' | 'closed' = chartMarket.availability
                .isOpenForBetting
                ? 'live'
                : chartTimingMissing
                ? 'timing'
                : 'closed';
              return (
                <div className="rounded-2xl bg-[var(--pm-surface-elevated)] border border-[var(--pm-border)] p-4 text-center space-y-2.5">
                  <div className="text-xs font-semibold text-[var(--pm-text-muted)] uppercase tracking-wider">
                    Latest Declared Result ({chartMarket.latestResult.date})
                  </div>
                  <div className="pm-result-strip justify-center">
                    <span
                      className="pm-result-tile !text-lg !min-h-[38px] !px-3"
                      data-state={hasDeclaredDigit(segs.openPana) ? 'declared' : 'pending'}
                    >
                      {segs.openPana}
                    </span>
                    <span className="pm-result-sep" aria-hidden="true">
                      –
                    </span>
                    <span
                      className="pm-result-tile !text-lg !min-h-[38px] !px-3.5"
                      data-slot="jodi"
                      data-state={hasDeclaredDigit(segs.jodi) ? 'declared' : 'pending'}
                    >
                      {segs.jodi}
                    </span>
                    <span className="pm-result-sep" aria-hidden="true">
                      –
                    </span>
                    <span
                      className="pm-result-tile !text-lg !min-h-[38px] !px-3"
                      data-state={hasDeclaredDigit(segs.closePana) ? 'declared' : 'pending'}
                    >
                      {segs.closePana}
                    </span>
                  </div>
                  <div>
                    <span className="pm-status-pill" data-tone={chartTone}>
                      {chartTone === 'live' && (
                        <span className="pm-live-dot" aria-hidden="true" />
                      )}
                      {chartTone === 'timing' && (
                        <Clock className="w-3 h-3 shrink-0 opacity-85" strokeWidth={2.2} />
                      )}
                      <span>{getMarketStatusText(chartMarket.availability, lang)}</span>
                    </span>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-[var(--pm-bg-alt)] p-3 border border-[var(--pm-border)]">
                <div className="text-[var(--pm-text-muted)] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[var(--pm-accent)]" /> Open Bids
                </div>
                <div className="font-mono-num tabular-nums font-bold text-sm text-[var(--pm-text)] mt-1">
                  {chartMarket.availability.statusLabel === 'TIMING_UNAVAILABLE' ||
                  chartMarket.availability.statusLabel === 'TIMING_NOT_SET'
                    ? lang === 'hi'
                      ? 'प्रतीक्षारत'
                      : 'Awaiting schedule'
                    : formatCleanTime(chartMarket.openTime)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--pm-bg-alt)] p-3 border border-[var(--pm-border)]">
                <div className="text-[var(--pm-text-muted)] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[var(--pm-accent)]" /> Close Bids
                </div>
                <div className="font-mono-num tabular-nums font-bold text-sm text-[var(--pm-text)] mt-1">
                  {chartMarket.availability.statusLabel === 'TIMING_UNAVAILABLE' ||
                  chartMarket.availability.statusLabel === 'TIMING_NOT_SET'
                    ? lang === 'hi'
                      ? 'प्रतीक्षारत'
                      : 'Awaiting schedule'
                    : formatCleanTime(chartMarket.closeTime)}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--pm-bg-alt)] p-3 border border-[var(--pm-border)]">
                <div className="text-[var(--pm-text-muted)]">Minimum Bid</div>
                <div className="font-mono-num tabular-nums font-bold text-sm text-[var(--pm-text)] mt-1">
                  {chartMarket.minBetPoints} pts
                </div>
              </div>
              <div className="rounded-xl bg-[var(--pm-bg-alt)] p-3 border border-[var(--pm-border)]">
                <div className="text-[var(--pm-text-muted)]">Maximum Bid</div>
                <div className="font-mono-num tabular-nums font-bold text-sm text-[var(--pm-text)] mt-1">
                  {chartMarket.maxBetPoints.toLocaleString('en-IN')} pts
                </div>
              </div>
            </div>

            {/* Recent Permanent Date-Wise Result History */}
            <div className="rounded-2xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--pm-text-muted)]">
                  {lang === 'hi' ? 'हाल के घोषित परिणाम' : 'Recent Result History'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const id = chartMarket.id;
                    setChartMarket(null);
                    if (onOpenMarketHistory) {
                      onOpenMarketHistory(id);
                    } else {
                      onNavigate('RESULT_HISTORY');
                    }
                  }}
                  className="text-[11px] font-bold text-[var(--pm-accent-bright)] hover:underline inline-flex items-center gap-0.5"
                >
                  <span>{lang === 'hi' ? 'पूरा चार्ट देखें' : 'Full Chart'}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {chartHistoryLoading ? (
                <div className="py-3 text-center text-xs text-[var(--pm-text-muted)]">
                  {lang === 'hi' ? 'इतिहास लोड हो रहा है...' : 'Loading history...'}
                </div>
              ) : chartHistory.length === 0 ? (
                <div className="py-2 text-center text-xs text-[var(--pm-text-muted)]">
                  {lang === 'hi' ? 'अभी कोई पिछला रिकॉर्ड नहीं।' : 'No archived dates yet.'}
                </div>
              ) : (
                <div className="max-h-36 overflow-y-auto divide-y divide-[var(--pm-border)]">
                  {chartHistory.map((h) => (
                    <div
                      key={`${h.market_date}-${h.id}`}
                      className="py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-mono-num tabular-nums text-[var(--pm-text-secondary)]">
                        {h.market_date}
                      </span>
                      <span className="font-mono-num tabular-nums font-bold text-[var(--pm-accent-bright)]">
                        {h.full_result}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const id = chartMarket.id;
                  setChartMarket(null);
                  if (onOpenMarketHistory) {
                    onOpenMarketHistory(id);
                  } else {
                    onNavigate('RESULT_HISTORY');
                  }
                }}
                className="flex-1 min-h-[46px] pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-bold text-[var(--pm-text)] inline-flex items-center justify-center gap-1"
              >
                <span>{lang === 'hi' ? 'रिज़ल्ट चार्ट' : 'Result History'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
              {chartMarket.availability.isOpenForBetting && (
                <MetallicButton3D
                  type="button"
                  onClick={() => {
                    const m = chartMarket;
                    setChartMarket(null);
                    onSelectMarket(m);
                  }}
                  className="flex-1 min-h-[46px] text-xs font-bold"
                >
                  Play Now
                </MetallicButton3D>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
