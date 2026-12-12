import { useState, useEffect, useCallback, useRef } from 'react';
import { AlertCircle, X } from 'lucide-react';
import {
  apiRequest,
  setAdminToken,
  setPlayerToken,
  type AdminUser,
  type GameRateRow,
  type MarketItem,
  type PlayerNotificationItem,
  type PlayerNotificationPreferences,
  type PlayerUser,
  type PublicConfig,
} from './lib/api';
import {
  buildBlockedMarketFeedback,
  triggerLightVibrationOnce,
  type BlockedMarketNotice,
} from './lib/blockedFeedback';
import { isGaliDisawarMarketIdentity, type MarketBlockReason } from './shared/matkaRules';
import {
  applyAppearanceToDocument,
  getInitialBootAppearance,
  resolveBrandAssets,
} from './lib/appearance';
import {
  registerNotificationServiceWorker,
  syncPushSubscriptionIfGranted,
} from './lib/pushNotifications';
import { usePWAInstall } from './lib/usePWAInstall';
import { type PublicAppearanceConfig } from './shared/appearanceCatalog';
import { AuthScreen } from './components/AuthScreen';
import { BrandImage } from './components/BrandImage';
import { CanvasBackdrop3D } from './components/CanvasBackdrop3D';
import { Medallion3D } from './components/Primitives3D';
import { PlayerLayout, type PlayerRoute } from './components/PlayerLayout';
import { HomeView } from './components/HomeView';
import { GameHubAndPlay } from './components/GameHubAndPlay';
import { GaliDisawarPlay } from './components/GaliDisawarPlay';
import { ResultHistoryView } from './components/ResultHistoryView';
import { NotificationInboxDrawer } from './components/NotificationInboxDrawer';
import { VipDepositModal } from './components/VipDepositModal';
import {
  OfflineIndicator,
  PWAInstallModal,
  type PWAInstallModalMode,
} from './components/PWAInstallManager';
import {
  WalletView,
  MyBidsView,
  PassbookView,
  WinningHistoryView,
  GameRateView,
  StarlineView,
  GaliDesawarView,
  ProfileView,
  LanguageView,
  SupportView,
} from './components/PlayerPages';
import { AdminDashboard } from './components/AdminDashboard';

const DEFAULT_NOTIFICATION_PREFS: PlayerNotificationPreferences = {
  notificationsEnabled: true,
  marketOpenEnabled: true,
  marketCloseEnabled: true,
  resultPublishedEnabled: true,
  securityLoginEnabled: true,
  walletUpdatesEnabled: true,
  permissionState: 'default',
  promptDismissedAt: null,
};

interface DeepLinkIntent {
  notify: 'market' | 'market_close' | 'result' | 'wallet' | 'profile';
  marketId?: number;
  starline?: boolean;
  galiDisawar?: boolean;
  walletTab?: 'ADD' | 'WITHDRAW' | 'BANK' | 'HISTORY';
  title?: string;
  body?: string;
  resultDisplay?: string | null;
}

function parseDeepLinkFromUrl(urlStr: string): DeepLinkIntent | null {
  try {
    const u = new URL(urlStr, window.location.origin);
    const notify = u.searchParams.get('notify');
    const marketId = Number(u.searchParams.get('marketId') || 0);

    if (
      (notify === 'market' || notify === 'market_close' || notify === 'result') &&
      Number.isInteger(marketId) &&
      marketId > 0
    ) {
      return {
        notify,
        marketId,
        starline: u.searchParams.get('starline') === '1',
        galiDisawar: u.searchParams.get('galidisawar') === '1',
      };
    }

    if (notify === 'wallet' || u.pathname === '/wallet') {
      const rawTab = (u.searchParams.get('tab') || 'HISTORY').toUpperCase();
      const walletTab =
        rawTab === 'ADD' || rawTab === 'WITHDRAW' || rawTab === 'BANK' || rawTab === 'HISTORY'
          ? rawTab
          : 'HISTORY';
      return { notify: 'wallet', walletTab };
    }

    if (notify === 'profile' || u.pathname === '/profile') {
      return { notify: 'profile' };
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

export default function App() {
  const isAdminPath = () =>
    window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/superadmin');
  const [surface, setSurface] = useState<'PLAYER' | 'ADMIN'>('PLAYER');
  const [user, setUser] = useState<PlayerUser | null>(null);
  const [authedAdmin, setAuthedAdmin] = useState<AdminUser | null>(null);
  const [sessionChecking, setSessionChecking] = useState<boolean>(true);
  const [lang, setLang] = useState<string>('en');
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [bootAppearance] = useState<PublicAppearanceConfig>(() => getInitialBootAppearance());
  const [previewAppearance, setPreviewAppearance] = useState<PublicAppearanceConfig | null>(null);
  const [markets, setMarkets] = useState<MarketItem[]>([]);
  const [rates, setRates] = useState<GameRateRow[]>([]);
  const [loadingMarkets, setLoadingMarkets] = useState(false);

  const [route, setRoute] = useState<PlayerRoute>('HOME');
  const [activeMarket, setActiveMarket] = useState<MarketItem | null>(null);
  const [historyMarketId, setHistoryMarketId] = useState<number | null>(null);
  const [hasSeenSplash, setHasSeenSplash] = useState(false);
  const [vipDepositOpen, setVipDepositOpen] = useState(false);
  const [walletRefreshNonce, setWalletRefreshNonce] = useState(0);
  const [walletPreferredTab, setWalletPreferredTab] = useState<'ADD' | 'WITHDRAW' | 'BANK' | 'HISTORY'>('ADD');

  // Notifications & Deep-Link State
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<PlayerNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifPrefs, setNotifPrefs] = useState<PlayerNotificationPreferences>(DEFAULT_NOTIFICATION_PREFS);
  const [subscriptionCount, setSubscriptionCount] = useState(0);
  const [webPushEnabled, setWebPushEnabled] = useState(false);
  const [highlightedMarketId, setHighlightedMarketId] = useState<number | null>(null);
  const [highlightedNotice, setHighlightedNotice] = useState<{
    title: string;
    body: string;
    resultDisplay?: string | null;
  } | null>(null);
  const [blockedToast, setBlockedToast] = useState<BlockedMarketNotice | null>(null);
  const blockedToastTimerRef = useRef<number | null>(null);

  // Dual-Action PWA Install State (Strict standalone hiding + 3-second post-login trigger)
  const { isStandalone, isInstalled, promptInstall } = usePWAInstall();
  const [installModal, setInstallModal] = useState<{
    open: boolean;
    mode: PWAInstallModalMode;
  }>({ open: false, mode: 'POST_LOGIN' });
  const [postLoginInstallNonce, setPostLoginInstallNonce] = useState(0);

  const pendingDeepLinkRef = useRef<DeepLinkIntent | null>(
    typeof window !== 'undefined' ? parseDeepLinkFromUrl(window.location.href) : null
  );

  const baseAppearance: PublicAppearanceConfig = config?.appearance || bootAppearance;

  // Global theme is strictly controlled by Admin; live preview only applies inside Admin Studio
  const effectiveAppearance: PublicAppearanceConfig =
    surface === 'ADMIN' && previewAppearance ? previewAppearance : baseAppearance;

  useEffect(() => {
    applyAppearanceToDocument(effectiveAppearance);
  }, [effectiveAppearance]);

  const loadPublicData = useCallback(async () => {
    setLoadingMarkets(true);
    try {
      const [cfg, mkt, rt] = await Promise.all([
        apiRequest<PublicConfig>('/api/config/public'),
        apiRequest<{ markets: MarketItem[] }>('/api/markets?type=all'),
        apiRequest<{ rates: GameRateRow[] }>('/api/rates'),
      ]);
      setConfig(cfg);
      setMarkets(mkt.markets);
      setRates(rt.rates);
    } catch {
      // ignore transient network errors
    } finally {
      setLoadingMarkets(false);
    }
  }, []);

  const refreshPublicConfigSilently = useCallback(async () => {
    try {
      const cfg = await apiRequest<PublicConfig>('/api/config/public');
      setConfig(cfg);
    } catch {
      // ignore transient network errors
    }
  }, []);

  const refreshMarketsSilently = useCallback(async () => {
    try {
      const mkt = await apiRequest<{ markets: MarketItem[] }>('/api/markets?type=all');
      setMarkets(mkt.markets);
      setActiveMarket((prev) => {
        if (!prev) return null;
        return mkt.markets.find((item) => item.id === prev.id) || prev;
      });
    } catch {
      // ignore transient network errors
    }
  }, []);

  const refreshPlayerBalanceSilently = useCallback(async () => {
    try {
      const me = await apiRequest<{ user: PlayerUser }>('/api/auth/me', { auth: 'player' });
      if (me?.user) {
        setUser(me.user);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  const loadPlayerNotifications = useCallback(async () => {
    try {
      const data = await apiRequest<{
        notifications: PlayerNotificationItem[];
        unreadCount: number;
        preferences: PlayerNotificationPreferences;
        subscriptionCount: number;
        webPushEnabled?: boolean;
      }>('/api/notifications', { auth: 'player' });
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
      setNotifPrefs(data.preferences);
      setSubscriptionCount(data.subscriptionCount);
      setWebPushEnabled(Boolean(data.webPushEnabled));
    } catch {
      // ignore transient errors
    }
  }, []);

  const restoreSessions = useCallback(async () => {
    try {
      const [playerRes, adminRes] = await Promise.allSettled([
        apiRequest<{ user: PlayerUser }>('/api/auth/me', { auth: 'player' }),
        apiRequest<{ admin: AdminUser }>('/api/admin/me', { auth: 'admin' }),
      ]);

      let verifiedAdmin: AdminUser | null = null;
      if (adminRes.status === 'fulfilled' && adminRes.value?.admin) {
        verifiedAdmin = adminRes.value.admin;
        setAuthedAdmin(verifiedAdmin);
      } else {
        setAdminToken(null);
        setAuthedAdmin(null);
      }

      if (playerRes.status === 'fulfilled' && playerRes.value?.user) {
        setUser(playerRes.value.user);
        setLang(playerRes.value.user.preferredLanguage || 'en');
        setHasSeenSplash(true);
      } else {
        setPlayerToken(null);
        setUser(null);
      }

      if (isAdminPath()) {
        if (verifiedAdmin) {
          setHasSeenSplash(true);
          if (
            window.location.pathname.startsWith('/superadmin') &&
            !verifiedAdmin.isSuperAdmin &&
            window.history?.replaceState
          ) {
            window.history.replaceState(null, '', '/admin');
          }
          setSurface('ADMIN');
        } else {
          if (window.history?.replaceState) {
            window.history.replaceState(null, '', '/');
          }
          setSurface('PLAYER');
        }
      } else if (!playerRes || playerRes.status !== 'fulfilled') {
        if (verifiedAdmin) {
          // Pure admin-only session with no player account: keep in Admin Panel
          setHasSeenSplash(true);
          setSurface('ADMIN');
          if (window.history?.replaceState) {
            window.history.replaceState(null, '', '/admin');
          }
        }
      }
    } finally {
      setSessionChecking(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      await Promise.all([
        loadPublicData(),
        restoreSessions(),
      ]);
      if (!cancelled) {
        setSessionChecking(false);
      }
    };
    init();
    // Register notification service worker quietly so Web Push & PWA work seamlessly
    registerNotificationServiceWorker();
    return () => {
      cancelled = true;
    };
  }, [loadPublicData, restoreSessions]);

  // Guard browser history navigation (back/forward) against unauthorized /admin or /superadmin access
  useEffect(() => {
    const handlePopState = () => {
      if (isAdminPath()) {
        if (authedAdmin) {
          if (
            window.location.pathname.startsWith('/superadmin') &&
            !authedAdmin.isSuperAdmin &&
            window.history?.replaceState
          ) {
            window.history.replaceState(null, '', '/admin');
          }
          setSurface('ADMIN');
        } else {
          if (window.history?.replaceState) {
            window.history.replaceState(null, '', '/');
          }
          setSurface('PLAYER');
        }
      } else {
        setSurface('PLAYER');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [authedAdmin]);

  // Apply pending notification deep-link once player is authenticated
  const applyDeepLinkIntent = useCallback(
    (intent: DeepLinkIntent, marketList: MarketItem[]) => {
      const clearNotifyParams = () => {
        if (window.location.search.includes('notify=') && window.history?.replaceState) {
          window.history.replaceState(null, '', '/');
        }
      };

      if (intent.notify === 'wallet') {
        setActiveMarket(null);
        setWalletPreferredTab(intent.walletTab || 'HISTORY');
        setWalletRefreshNonce((n) => n + 1);
        setRoute('WALLET');
        void refreshPlayerBalanceSilently();
        clearNotifyParams();
        return true;
      }

      if (intent.notify === 'profile') {
        setActiveMarket(null);
        setRoute('PROFILE');
        clearNotifyParams();
        return true;
      }

      const found = marketList.find((m) => m.id === intent.marketId);
      if (!found) return false;

      if (intent.notify === 'market' && found.availability.isOpenForBetting) {
        setActiveMarket(found);
        setRoute('GAME_PLAY');
        setHighlightedMarketId(found.id);
        setHighlightedNotice(null);
      } else {
        setActiveMarket(null);
        const isGlDs = Boolean(intent.galiDisawar || isGaliDisawarMarketIdentity(found));
        setRoute(
          isGlDs
            ? 'GALI_DESAWAR'
            : found.isStarline || intent.starline
            ? 'STARLINE'
            : 'HOME'
        );
        setHighlightedMarketId(found.id);
        setHighlightedNotice({
          title:
            intent.title ||
            (intent.notify === 'result'
              ? `${found.name} Official Result`
              : intent.notify === 'market_close'
              ? `${found.name} Closed`
              : `${found.name} Market Update`),
          body:
            intent.body ||
            (intent.notify === 'result'
              ? `Official published result for ${found.name}.`
              : intent.notify === 'market_close'
              ? `Bidding for ${found.name} has closed.`
              : `${found.name} status updated.`),
          resultDisplay: intent.resultDisplay ?? found.latestResult.display,
        });
      }

      clearNotifyParams();
      return true;
    },
    [refreshPlayerBalanceSilently]
  );

  // Listen for Service Worker notification clicks while app is already open
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.type === 'PRO_MATKA_NOTIFICATION_NAVIGATE' && typeof data.url === 'string') {
        const parsed = parseDeepLinkFromUrl(data.url);
        if (parsed) {
          const intent: DeepLinkIntent = {
            ...parsed,
            title: typeof data.title === 'string' ? data.title : undefined,
            body: typeof data.body === 'string' ? data.body : undefined,
            resultDisplay: typeof data.resultDisplay === 'string' ? data.resultDisplay : undefined,
          };
          const readyForRoute =
            Boolean(user) &&
            (intent.notify === 'wallet' || intent.notify === 'profile' || markets.length > 0);
          if (readyForRoute) {
            applyDeepLinkIntent(intent, markets);
            loadPublicData();
            loadPlayerNotifications();
          } else {
            pendingDeepLinkRef.current = intent;
          }
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [user, markets, applyDeepLinkIntent, loadPublicData, loadPlayerNotifications]);

  // Execute queued deep-link when player logs in and markets arrive
  useEffect(() => {
    if (!user || !pendingDeepLinkRef.current) return;
    const intent = pendingDeepLinkRef.current;
    const needsMarkets =
      intent.notify === 'market' || intent.notify === 'market_close' || intent.notify === 'result';
    if (needsMarkets && markets.length === 0) return;
    if (applyDeepLinkIntent(intent, markets)) {
      pendingDeepLinkRef.current = null;
    }
  }, [user, markets, applyDeepLinkIntent]);

  // Opt-in by default sync: quietly ensure Web Push stays subscribed when permission is already granted and notifications are enabled
  useEffect(() => {
    if (
      !user ||
      surface !== 'PLAYER' ||
      !webPushEnabled ||
      !notifPrefs.notificationsEnabled ||
      subscriptionCount > 0
    ) {
      return;
    }
    void syncPushSubscriptionIfGranted().then((synced) => {
      if (synced) {
        void loadPlayerNotifications();
      }
    });
  }, [
    user,
    surface,
    webPushEnabled,
    notifPrefs.notificationsEnabled,
    subscriptionCount,
    loadPlayerNotifications,
  ]);

  // Poll player notifications gently while signed in
  useEffect(() => {
    if (!user || surface !== 'PLAYER') return;
    loadPlayerNotifications();
    const timer = window.setInterval(() => {
      loadPlayerNotifications();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [user, surface, loadPlayerNotifications]);

  // Live market result & app logo updates: instant SSE stream + visibility/pageshow refresh
  useEffect(() => {
    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        es = new EventSource('/api/results/stream');
        es.addEventListener('appearance_update', (evt) => {
          try {
            const updated = JSON.parse((evt as MessageEvent).data) as PublicAppearanceConfig;
            if (updated && typeof updated === 'object') {
              setConfig((prev) => (prev ? { ...prev, appearance: updated } : prev));
              applyAppearanceToDocument(updated);
            }
          } catch {
            void refreshPublicConfigSilently();
          }
        });
        es.addEventListener('result_update', () => {
          if (surface === 'PLAYER') {
            void refreshMarketsSilently();
            if (user) {
              void loadPlayerNotifications();
            }
          }
        });
      } catch {
        es = null;
      }
    }

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        if (surface === 'PLAYER') {
          void refreshMarketsSilently();
          if (user) {
            void refreshPlayerBalanceSilently();
          }
        }
        void refreshPublicConfigSilently();
      }
    }, 30_000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshPublicConfigSilently();
        if (surface === 'PLAYER') {
          void refreshMarketsSilently();
          if (user) {
            void refreshPlayerBalanceSilently();
          }
        }
      }
    };
    const handlePageShow = () => {
      void refreshPublicConfigSilently();
      if (surface === 'PLAYER') {
        void refreshMarketsSilently();
        if (user) {
          void refreshPlayerBalanceSilently();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      if (es) es.close();
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [surface, user, refreshMarketsSilently, refreshPublicConfigSilently, refreshPlayerBalanceSilently, loadPlayerNotifications]);

  const handleAuthenticated = (authedUser: PlayerUser, adminObj?: AdminUser | null) => {
    setUser(authedUser);
    setAuthedAdmin(adminObj || null);
    setLang(authedUser.preferredLanguage || 'en');
    setHasSeenSplash(true);
    setRoute('HOME');
    if (adminObj && (authedUser.role === 'superadmin' || authedUser.role === 'admin')) {
      setSurface('ADMIN');
      if (window.history && window.history.replaceState) {
        window.history.replaceState(
          null,
          '',
          authedUser.role === 'superadmin' || adminObj.isSuperAdmin ? '/superadmin' : '/admin'
        );
      }
    } else {
      setSurface('PLAYER');
      try {
        window.sessionStorage.removeItem('pm_pwa_popup_dismissed');
      } catch {
        // ignore storage errors
      }
      setPostLoginInstallNonce((n) => n + 1);
    }
    loadPublicData();
  };

  // Trigger post-login PWA installation popup exactly 3 seconds after login on uninstalled sessions
  useEffect(() => {
    if (!user || surface !== 'PLAYER' || isStandalone || isInstalled) {
      setInstallModal((prev) => (prev.open ? { ...prev, open: false } : prev));
      return;
    }

    let dismissed = false;
    try {
      dismissed = window.sessionStorage.getItem('pm_pwa_popup_dismissed') === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return;

    const timer = window.setTimeout(() => {
      setInstallModal((prev) => (prev.open ? prev : { open: true, mode: 'POST_LOGIN' }));
    }, 3000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [user, surface, isStandalone, isInstalled, postLoginInstallNonce]);

  const handleDismissPostLoginInstall = useCallback(() => {
    try {
      window.sessionStorage.setItem('pm_pwa_popup_dismissed', '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleRequestInstall = useCallback(async () => {
    if (isStandalone || isInstalled) return;
    const outcome = await promptInstall();
    if (outcome === 'unsupported') {
      setInstallModal({ open: true, mode: 'GUIDE' });
    }
  }, [isStandalone, isInstalled, promptInstall]);

  const handleAdminOnlyAuthenticated = (adminObj: AdminUser) => {
    setAuthedAdmin(adminObj);
    setUser(null);
    setHasSeenSplash(true);
    setSurface('ADMIN');
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', adminObj.isSuperAdmin ? '/superadmin' : '/admin');
    }
    loadPublicData();
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', auth: 'player' });
    } catch {
      // ignore
    }
    setPlayerToken(null);
    setAdminToken(null);
    setUser(null);
    setAuthedAdmin(null);
    setActiveMarket(null);
    setNotifications([]);
    setUnreadCount(0);
    setNotificationsOpen(false);
    setInstallModal({ open: false, mode: 'POST_LOGIN' });
    setHighlightedMarketId(null);
    setHighlightedNotice(null);
    setSurface('PLAYER');
    setRoute('HOME');
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '/');
    }
  };

  const handleAdminLoggedOut = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', auth: 'player' });
    } catch {
      // ignore
    }
    setPreviewAppearance(null);
    setAdminToken(null);
    setPlayerToken(null);
    setAuthedAdmin(null);
    setUser(null);
    setSurface('PLAYER');
    setRoute('HOME');
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  const handleSelectLanguage = async (code: string) => {
    setLang(code);
    if (user) {
      try {
        const res = await apiRequest<{ user: PlayerUser }>('/api/auth/profile', {
          method: 'PATCH',
          auth: 'player',
          body: { preferredLanguage: code },
        });
        setUser(res.user);
      } catch {
        // keep client state
      }
    }
  };

  useEffect(() => {
    return () => {
      if (blockedToastTimerRef.current !== null) {
        window.clearTimeout(blockedToastTimerRef.current);
      }
    };
  }, []);

  const notifyBlockedMarket = useCallback(
    (
      marketName: string,
      availability: MarketItem['availability'],
      overrideReason?: MarketBlockReason | null
    ) => {
      triggerLightVibrationOnce();
      const notice = buildBlockedMarketFeedback(marketName, availability, lang, overrideReason);
      setBlockedToast(notice);
      if (blockedToastTimerRef.current !== null) {
        window.clearTimeout(blockedToastTimerRef.current);
      }
      blockedToastTimerRef.current = window.setTimeout(() => {
        setBlockedToast(null);
        blockedToastTimerRef.current = null;
      }, 2800);
    },
    [lang]
  );

  const handleSelectMarket = (market: MarketItem) => {
    if (!market.availability.isOpenForBetting) {
      notifyBlockedMarket(market.name, market.availability);
      return;
    }
    setActiveMarket(market);
    setRoute('GAME_PLAY');
  };

  const handleUpdateNotificationPrefs = async (
    patch: Partial<{
      notificationsEnabled: boolean;
      marketOpenEnabled: boolean;
      marketCloseEnabled: boolean;
      resultPublishedEnabled: boolean;
      securityLoginEnabled: boolean;
      walletUpdatesEnabled: boolean;
      dismissPrompt: boolean;
    }>
  ) => {
    const res = await apiRequest<{ preferences: PlayerNotificationPreferences }>(
      '/api/notifications/preferences',
      {
        method: 'PUT',
        auth: 'player',
        body: patch,
      }
    );
    setNotifPrefs(res.preferences);
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/notifications/mark-read', {
        method: 'POST',
        auth: 'player',
        body: { markAll: true },
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleSelectNotificationItem = async (item: PlayerNotificationItem) => {
    setNotificationsOpen(false);
    if (item.is_read === 0) {
      apiRequest('/api/notifications/mark-read', {
        method: 'POST',
        auth: 'player',
        body: { id: item.id, notificationId: item.id },
      }).catch(() => {});
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: 1 } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }

    const displayTitle = lang === 'hi' ? item.title_hi || item.title : item.title;
    const displayBody = lang === 'hi' ? item.body_hi || item.body : item.body;
    const parsed = parseDeepLinkFromUrl(item.target_url);
    const intent: DeepLinkIntent = parsed
      ? {
          ...parsed,
          title: displayTitle,
          body: displayBody,
          resultDisplay: item.result_display,
        }
      : item.event_type === 'WALLET_UPDATE'
      ? { notify: 'wallet', walletTab: 'HISTORY', title: displayTitle, body: displayBody }
      : item.event_type === 'SECURITY_LOGIN'
      ? { notify: 'profile', title: displayTitle, body: displayBody }
      : {
          notify:
            item.event_type === 'RESULT_PUBLISHED'
              ? 'result'
              : item.event_type === 'MARKET_CLOSE'
              ? 'market_close'
              : 'market',
          marketId: item.market_id,
          starline: false,
          title: displayTitle,
          body: displayBody,
          resultDisplay: item.result_display,
        };

    if (intent.notify === 'wallet' || intent.notify === 'profile') {
      applyDeepLinkIntent(intent, markets);
      return;
    }

    await loadPublicData();
    applyDeepLinkIntent(intent, markets);
  };

  const canAccessAdminPanel =
    Boolean(authedAdmin) || user?.role === 'admin' || user?.role === 'superadmin';

  const openAdminSurface = () => {
    if (!canAccessAdminPanel) return;
    setHasSeenSplash(true);
    setSurface('ADMIN');
    if (window.history && window.history.replaceState) {
      const targetPath =
        user?.role === 'superadmin' || authedAdmin?.isSuperAdmin ? '/superadmin' : '/admin';
      window.history.replaceState(null, '', targetPath);
    }
  };

  const openPlayerSurface = useCallback(() => {
    setPreviewAppearance(null);
    setSurface('PLAYER');
    loadPublicData();
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '/');
    }
  }, [loadPublicData]);

  const handleSavedAppearance = useCallback((saved: PublicAppearanceConfig) => {
    setPreviewAppearance(null);
    setConfig((prev) => (prev ? { ...prev, appearance: saved } : prev));
  }, []);

  if (sessionChecking) {
    const bootBrand = resolveBrandAssets(effectiveAppearance);
    return (
      <div className="relative min-h-screen pm-canvas-bg text-[var(--pm-text)] flex flex-col items-center justify-center p-6 overflow-hidden">
        <CanvasBackdrop3D intensity="auth" />
        <div className="relative z-10 flex flex-col items-center gap-4">
          <Medallion3D size="lg" coinReveal>
            <BrandImage
              src={bootBrand.splashLogo}
              alt="PRO MATKA"
              className="w-full h-full object-cover"
              isCustomUploaded={bootBrand.isCustomSplashLogo}
            />
          </Medallion3D>
          <div className="font-display text-xl font-extrabold tracking-[0.16em] gold-shimmer-text">
            PRO MATKA
          </div>
          <div className="text-xs text-[var(--pm-text-muted)]">Restoring your session...</div>
        </div>
      </div>
    );
  }

  if (surface === 'ADMIN' && canAccessAdminPanel) {
    return (
      <AdminDashboard
        initialAdmin={authedAdmin}
        appearance={effectiveAppearance}
        onExitToPlayerApp={openPlayerSurface}
        onAdminLoggedOut={handleAdminLoggedOut}
        onLivePreviewChange={setPreviewAppearance}
        onSavedAppearance={handleSavedAppearance}
      />
    );
  }

  if (!user) {
    return (
      <AuthScreen
        lang={lang}
        languages={
          config?.languages || [
            { code: 'en', name: 'English', nativeName: 'English', enabled: true },
            { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', enabled: true },
          ]
        }
        telegramUrl={config?.telegramUrl || ''}
        whatsappUrl={config?.whatsappUrl || ''}
        termsContent={config?.termsContent || ''}
        privacyContent={config?.privacyContent || ''}
        appearance={effectiveAppearance}
        smsOtpEnabled={Boolean(config?.smsOtpEnabled)}
        onChangeLang={handleSelectLanguage}
        onAuthenticated={handleAuthenticated}
        onAdminOnlyAuthenticated={handleAdminOnlyAuthenticated}
        showSplashInitially={!hasSeenSplash}
      />
    );
  }

  return (
    <>
      <PlayerLayout
        user={user}
        lang={lang}
        activeRoute={route}
        appearance={effectiveAppearance}
        unreadNotificationsCount={unreadCount}
        onOpenNotifications={() => {
          setNotificationsOpen(true);
          loadPlayerNotifications();
        }}
        onNavigate={(next) => {
          if (next === 'ADD_POINTS') {
            setVipDepositOpen(true);
            return;
          }
          if (next === 'WITHDRAW') {
            setWalletPreferredTab('WITHDRAW');
          } else if (next === 'WALLET') {
            setWalletPreferredTab('ADD');
          }
          setRoute(next);
          if (next !== 'GAME_PLAY') setActiveMarket(null);
        }}
        onOpenVipDeposit={() => setVipDepositOpen(true)}
        onRequestInstall={handleRequestInstall}
        onLogout={handleLogout}
        onOpenAdmin={
          user.role === 'admin' || user.role === 'superadmin' ? openAdminSurface : undefined
        }
      >
        {route === 'HOME' && (
          <HomeView
            user={user}
            lang={lang}
            config={config}
            markets={markets}
            loadingMarkets={loadingMarkets}
            highlightedMarketId={highlightedMarketId}
            highlightedNotice={highlightedNotice}
            onDismissHighlight={() => {
              setHighlightedMarketId(null);
              setHighlightedNotice(null);
            }}
            notificationPreferences={notifPrefs}
            pushSubscriptionCount={subscriptionCount}
            webPushEnabled={webPushEnabled}
            onDismissPushPrompt={() => handleUpdateNotificationPrefs({ dismissPrompt: true })}
            onRefreshNotifications={loadPlayerNotifications}
            onRefresh={loadPublicData}
            onNavigate={(next) => {
              if (next === 'ADD_POINTS') {
                setVipDepositOpen(true);
                return;
              }
              if (next === 'WITHDRAW') {
                setWalletPreferredTab('WITHDRAW');
              }
              setRoute(next);
            }}
            onOpenVipDeposit={() => setVipDepositOpen(true)}
            onSelectMarket={handleSelectMarket}
            onOpenMarketHistory={(mId) => {
              setHistoryMarketId(mId);
              setRoute('RESULT_HISTORY');
            }}
          />
        )}

        {route === 'GAME_PLAY' && activeMarket && (
          isGaliDisawarMarketIdentity(activeMarket) ? (
            <GaliDisawarPlay
              market={activeMarket}
              user={user}
              lang={lang}
              rates={rates}
              todayDate={
                config?.serverTime.marketDate ||
                config?.serverTime.dateStr ||
                new Date().toISOString().slice(0, 10)
              }
              onBack={() => {
                setActiveMarket(null);
                setRoute('GALI_DESAWAR');
                loadPublicData();
              }}
              onBalanceUpdated={(newBal) =>
                setUser((prev) =>
                  prev
                    ? {
                        ...prev,
                        balancePoints: newBal,
                        availableBalancePoints: Math.max(0, newBal - (prev.heldPoints || 0)),
                      }
                    : prev
                )
              }
              onGoToAddPoints={() => {
                setVipDepositOpen(true);
              }}
              onGoToMyBids={() => {
                setActiveMarket(null);
                setRoute('MY_BIDS');
              }}
              onBlockedMarket={notifyBlockedMarket}
            />
          ) : (
            <GameHubAndPlay
              market={activeMarket}
              user={user}
              lang={lang}
              rates={rates}
              todayDate={
                config?.serverTime.marketDate ||
                config?.serverTime.dateStr ||
                new Date().toISOString().slice(0, 10)
              }
              onBack={() => {
                setActiveMarket(null);
                setRoute(activeMarket.isStarline ? 'STARLINE' : 'HOME');
                loadPublicData();
              }}
              onBalanceUpdated={(newBal) =>
                setUser((prev) =>
                  prev
                    ? {
                        ...prev,
                        balancePoints: newBal,
                        availableBalancePoints: Math.max(0, newBal - (prev.heldPoints || 0)),
                      }
                    : prev
                )
              }
              onGoToAddPoints={() => {
                setVipDepositOpen(true);
              }}
              onGoToMyBids={() => {
                setActiveMarket(null);
                setRoute('MY_BIDS');
              }}
              onBlockedMarket={notifyBlockedMarket}
            />
          )
        )}

        {(route === 'WALLET' || route === 'ADD_POINTS' || route === 'WITHDRAW') && (
          <WalletView
            user={user}
            config={config}
            lang={lang}
            initialTab={route === 'WITHDRAW' ? 'WITHDRAW' : walletPreferredTab}
            refreshNonce={walletRefreshNonce}
            onOpenVipDeposit={() => setVipDepositOpen(true)}
            onUserUpdated={setUser}
          />
        )}

        {route === 'RESULT_HISTORY' && (
          <ResultHistoryView
            lang={lang}
            initialMarketId={historyMarketId}
            onClearInitialMarket={() => setHistoryMarketId(null)}
          />
        )}
        {route === 'MY_BIDS' && <MyBidsView lang={lang} />}
        {route === 'PASSBOOK' && <PassbookView lang={lang} onUserUpdated={setUser} />}
        {route === 'WINNING_HISTORY' && <WinningHistoryView lang={lang} />}
        {route === 'GAME_RATE' && (
          <GameRateView rates={rates} lang={lang} gameRulesContent={config?.gameRulesContent} />
        )}
        {route === 'STARLINE' && (
          <StarlineView
            markets={markets}
            lang={lang}
            highlightedMarketId={highlightedMarketId}
            onSelectMarket={handleSelectMarket}
          />
        )}
        {route === 'GALI_DESAWAR' && (
          <GaliDesawarView
            markets={markets}
            user={user}
            rates={rates}
            todayDate={
              config?.serverTime?.marketDate ||
              config?.serverTime?.dateStr ||
              new Date().toISOString().slice(0, 10)
            }
            lang={lang}
            highlightedMarketId={highlightedMarketId}
            onBalanceUpdated={(newBal) =>
              setUser((prev) =>
                prev
                  ? {
                      ...prev,
                      balancePoints: newBal,
                      availableBalancePoints: Math.max(0, newBal - (prev.heldPoints || 0)),
                    }
                  : prev
              )
            }
            onGoToAddPoints={() => setVipDepositOpen(true)}
            onGoToMyBids={() => setRoute('MY_BIDS')}
            onBlockedMarket={notifyBlockedMarket}
          />
        )}
        {route === 'PROFILE' && (
          <ProfileView
            user={user}
            lang={lang}
            onUserUpdated={setUser}
            notificationPreferences={notifPrefs}
            pushSubscriptionCount={subscriptionCount}
            webPushEnabled={webPushEnabled}
            onUpdateNotificationPreferences={handleUpdateNotificationPrefs}
            onRefreshNotifications={loadPlayerNotifications}
          />
        )}
        {route === 'LANGUAGE' && <LanguageView lang={lang} config={config} onSelectLanguage={handleSelectLanguage} />}
        {route === 'SUPPORT' && <SupportView config={config} lang={lang} />}
      </PlayerLayout>

      {blockedToast && (
        <div
          key={blockedToast.id}
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm pointer-events-auto"
        >
          <div className="rounded-2xl bg-[var(--pm-surface)] border-2 border-[var(--pm-danger)] shadow-2xl px-4 py-3 flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-[var(--pm-danger-soft)] text-[var(--pm-danger)] flex items-center justify-center shrink-0 mt-0.5">
              <AlertCircle className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-sm font-extrabold text-[var(--pm-danger)] uppercase tracking-wide leading-tight">
                {blockedToast.title}
              </div>
              <div className="text-xs text-[var(--pm-text-secondary)] mt-0.5 leading-snug">
                {blockedToast.detail}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (blockedToastTimerRef.current !== null) {
                  window.clearTimeout(blockedToastTimerRef.current);
                  blockedToastTimerRef.current = null;
                }
                setBlockedToast(null);
              }}
              aria-label="Dismiss notice"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-bg-alt)] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <NotificationInboxDrawer
        open={notificationsOpen}
        lang={lang}
        onClose={() => setNotificationsOpen(false)}
        appearance={effectiveAppearance}
        notifications={notifications}
        unreadCount={unreadCount}
        preferences={notifPrefs}
        subscriptionCount={subscriptionCount}
        webPushEnabled={webPushEnabled}
        onSelectNotification={handleSelectNotificationItem}
        onMarkAllRead={handleMarkAllRead}
        onUpdatePreferences={handleUpdateNotificationPrefs}
        onRefreshNotifications={loadPlayerNotifications}
      />

      <VipDepositModal
        open={vipDepositOpen}
        onClose={() => setVipDepositOpen(false)}
        user={user}
        config={config}
        lang={lang}
        onDepositSubmitted={() => {
          setWalletRefreshNonce((n) => n + 1);
          void refreshPlayerBalanceSilently();
        }}
        onOpenWalletHistory={() => {
          setWalletPreferredTab('HISTORY');
          setActiveMarket(null);
          setRoute('WALLET');
        }}
      />

      <PWAInstallModal
        open={installModal.open}
        mode={installModal.mode}
        appearance={effectiveAppearance}
        onClose={() => setInstallModal((prev) => ({ ...prev, open: false }))}
        onDismissPostLogin={handleDismissPostLoginInstall}
      />

      <OfflineIndicator />
    </>
  );
}
