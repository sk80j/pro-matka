import { useState } from 'react';
import {
  X,
  CheckCheck,
  BellOff,
  ChevronRight,
  Smartphone,
  ShieldCheck,
  Wallet,
  Clock,
  Trophy,
} from 'lucide-react';
import type {
  LifecycleNotificationEventType,
  PlayerNotificationItem,
  PlayerNotificationPreferences,
} from '../lib/api';
import type { PublicAppearanceConfig } from '../shared/appearanceCatalog';
import { resolveBrandAssets } from '../lib/appearance';
import {
  enableBrowserPushNotifications,
  disableBrowserPushNotifications,
  getBrowserNotificationPermission,
  isWebPushSupported,
} from '../lib/pushNotifications';
import { Icon3D } from './Icons3D';
import { BrandImage } from './BrandImage';

export type NotificationPreferencePatch = Partial<{
  notificationsEnabled: boolean;
  marketOpenEnabled: boolean;
  marketCloseEnabled: boolean;
  resultPublishedEnabled: boolean;
  securityLoginEnabled: boolean;
  walletUpdatesEnabled: boolean;
  dismissPrompt: boolean;
}>;

interface NotificationInboxDrawerProps {
  open: boolean;
  lang: string;
  onClose: () => void;
  appearance?: PublicAppearanceConfig | null;
  notifications: PlayerNotificationItem[];
  unreadCount: number;
  preferences: PlayerNotificationPreferences;
  subscriptionCount: number;
  webPushEnabled?: boolean;
  onSelectNotification: (item: PlayerNotificationItem) => void;
  onMarkAllRead: () => void;
  onUpdatePreferences: (patch: NotificationPreferencePatch) => Promise<void>;
  onRefreshNotifications: () => void;
}

function formatNotifTime(iso: string, lang: string): string {
  if (!iso) return '';
  const cleaned = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const d = new Date(cleaned);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getEventBadgeMeta(
  eventType: LifecycleNotificationEventType,
  isHi: boolean
): { label: string; colorClass: string; icon: typeof Clock } {
  switch (eventType) {
    case 'RESULT_PUBLISHED':
      return {
        label: isHi ? 'आधिकारिक परिणाम' : 'Official Result',
        colorClass: 'text-[var(--pm-accent-bright)]',
        icon: Trophy,
      };
    case 'MARKET_OPEN':
      return {
        label: isHi ? 'बाज़ार खुला' : 'Market Open',
        colorClass: 'text-[var(--pm-success)]',
        icon: Clock,
      };
    case 'MARKET_CLOSE':
      return {
        label: isHi ? 'बाज़ार बंद' : 'Market Closed',
        colorClass: 'text-[var(--pm-text-secondary)]',
        icon: Clock,
      };
    case 'SECURITY_LOGIN':
      return {
        label: isHi ? 'अकाउंट सुरक्षा' : 'Account Security',
        colorClass: 'text-[var(--pm-accent-bright)]',
        icon: ShieldCheck,
      };
    case 'WALLET_UPDATE':
      return {
        label: isHi ? 'वॉलेट अपडेट' : 'Wallet Update',
        colorClass: 'text-[var(--pm-success)]',
        icon: Wallet,
      };
  }
}

export function NotificationInboxDrawer({
  open,
  lang,
  onClose,
  appearance,
  notifications,
  unreadCount,
  preferences,
  subscriptionCount,
  webPushEnabled = false,
  onSelectNotification,
  onMarkAllRead,
  onUpdatePreferences,
  onRefreshNotifications,
}: NotificationInboxDrawerProps) {
  const brand = resolveBrandAssets(appearance);
  const isHi = lang === 'hi';
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [savingPref, setSavingPref] = useState<string | null>(null);

  if (!open) return null;

  const browserPermission = getBrowserNotificationPermission();
  const pushSupported = isWebPushSupported();
  const pushActive = browserPermission === 'granted' && subscriptionCount > 0;
  const masterEnabled = preferences.notificationsEnabled !== false;

  const handleToggleMaster = async () => {
    const nextVal = !masterEnabled;
    setSavingPref('notificationsEnabled');
    setPushStatusMsg(null);
    try {
      await onUpdatePreferences({ notificationsEnabled: nextVal });
      if (!nextVal) {
        await disableBrowserPushNotifications();
        setPushStatusMsg(
          isHi
            ? 'सभी नोटिफिकेशन अस्थायी रूप से बंद कर दिए गए हैं। आप इन्हें कभी भी पुनः चालू कर सकते हैं।'
            : 'All notifications have been paused. You may re-enable them at any time.'
        );
      } else if (webPushEnabled && pushSupported && browserPermission !== 'denied') {
        const res = await enableBrowserPushNotifications(lang);
        setPushStatusMsg(res.message);
      }
      onRefreshNotifications();
    } finally {
      setSavingPref(null);
    }
  };

  const handleTogglePush = async () => {
    setPushBusy(true);
    setPushStatusMsg(null);
    try {
      if (pushActive) {
        await disableBrowserPushNotifications();
        setPushStatusMsg(
          isHi
            ? 'इस डिवाइस पर पुश नोटिफिकेशन बंद कर दिए गए हैं। इन-ऐप सूचनाएं सक्रिय रहेंगी।'
            : 'Device push notifications have been paused. Verified in-app notifications remain active.'
        );
      } else {
        if (!masterEnabled) {
          await onUpdatePreferences({ notificationsEnabled: true });
        }
        const res = await enableBrowserPushNotifications(lang);
        setPushStatusMsg(res.message);
      }
      onRefreshNotifications();
    } finally {
      setPushBusy(false);
    }
  };

  const handleTogglePref = async (
    key:
      | 'marketOpenEnabled'
      | 'marketCloseEnabled'
      | 'resultPublishedEnabled'
      | 'securityLoginEnabled'
      | 'walletUpdatesEnabled',
    nextVal: boolean
  ) => {
    setSavingPref(key);
    try {
      await onUpdatePreferences({ [key]: nextVal });
    } finally {
      setSavingPref(null);
    }
  };

  const categoryToggles: Array<{
    key:
      | 'marketOpenEnabled'
      | 'marketCloseEnabled'
      | 'resultPublishedEnabled'
      | 'securityLoginEnabled'
      | 'walletUpdatesEnabled';
    label: string;
    enabled: boolean;
  }> = [
    {
      key: 'marketOpenEnabled',
      label: isHi ? 'बाज़ार प्रारंभ' : 'Market Open',
      enabled: preferences.marketOpenEnabled,
    },
    {
      key: 'marketCloseEnabled',
      label: isHi ? 'बाज़ार समाप्ति' : 'Market Close',
      enabled: preferences.marketCloseEnabled,
    },
    {
      key: 'resultPublishedEnabled',
      label: isHi ? 'लाइव परिणाम' : 'Live Results',
      enabled: preferences.resultPublishedEnabled,
    },
    {
      key: 'securityLoginEnabled',
      label: isHi ? 'सुरक्षा व लॉगिन' : 'Security & Login',
      enabled: preferences.securityLoginEnabled,
    },
    {
      key: 'walletUpdatesEnabled',
      label: isHi ? 'वॉलेट अपडेट' : 'Wallet Updates',
      enabled: preferences.walletUpdatesEnabled,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label={isHi ? 'PRO MATKA सूचनाएं' : 'PRO MATKA Notifications'}
        className="relative z-10 w-full max-w-md h-full bg-[var(--pm-sidebar)] border-l border-[var(--pm-border-accent)] flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--pm-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Icon3D name="notifications" size={32} />
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-[var(--pm-text)] tracking-wide truncate">
                {isHi ? 'PRO MATKA सूचना केंद्र' : 'PRO MATKA Notifications'}
              </h2>
              <p className="text-[11px] text-[var(--pm-text-muted)]">
                {isHi
                  ? 'केवल सत्यापित बाज़ार, परिणाम, सुरक्षा व वॉलेट सूचनाएं'
                  : 'Verified market, result, security & wallet notifications only'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                title={isHi ? 'सभी पढ़ा हुआ चिह्नित करें' : 'Mark all as read'}
                className="h-9 px-2.5 rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)] text-xs font-medium text-[var(--pm-accent-bright)] hover:border-[var(--pm-border-accent)] inline-flex items-center gap-1.5"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{isHi ? 'सभी पढ़ें' : 'Read all'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isHi ? 'सूचना पैनल बंद करें' : 'Close notifications'}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-surface)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Master Control + Device Push + Granular Preferences */}
        <div className="px-5 py-4 border-b border-[var(--pm-border)] bg-[var(--pm-bg-alt)] space-y-3">
          {/* Master Enable / Disable Notifications Toggle */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)]">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--pm-text)]">
                {isHi ? 'नोटिफिकेशन सेवा' : 'Notifications'}
              </div>
              <div className="text-[11px] text-[var(--pm-text-muted)] mt-0.5 leading-snug">
                {masterEnabled
                  ? isHi
                    ? 'सक्रिय — कोई प्रचार संदेश नहीं'
                    : 'Active — strictly event-driven, zero promotions'
                  : isHi
                  ? 'बंद — सभी सूचनाएं अस्थायी रूप से रोकी गई हैं'
                  : 'Paused — all notifications are currently disabled'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={masterEnabled}
              disabled={savingPref === 'notificationsEnabled'}
              onClick={handleToggleMaster}
              className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold border transition-colors shrink-0 ${
                masterEnabled
                  ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                  : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text-muted)]'
              }`}
            >
              {savingPref === 'notificationsEnabled'
                ? '...'
                : masterEnabled
                ? isHi
                  ? 'चालू'
                  : 'Enabled'
                : isHi
                ? 'बंद'
                : 'Disabled'}
            </button>
          </div>

          {/* Device Web Push Status */}
          {masterEnabled && (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--pm-text)] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[var(--pm-accent)]" />
                  <span>{isHi ? 'डिवाइस पुश अलर्ट' : 'Device Push Delivery'}</span>
                </div>
                <div className="text-[11px] text-[var(--pm-text-muted)] mt-0.5">
                  {!webPushEnabled
                    ? isHi
                      ? 'इन-ऐप लाइव सूचनाएं सक्रिय हैं'
                      : 'Verified in-app notifications are active'
                    : !pushSupported
                    ? isHi
                      ? 'इस ब्राउज़र पर इन-ऐप सूचनाएं सक्रिय हैं'
                      : 'In-app notifications are active on this browser'
                    : browserPermission === 'denied'
                    ? isHi
                      ? 'ब्राउज़र सेटिंग्स में अवरुद्ध — इन-ऐप सूचनाएं सक्रिय रहेंगी'
                      : 'Blocked in browser settings — in-app notifications remain active'
                    : pushActive
                    ? isHi
                      ? 'इस डिवाइस पर सक्रिय'
                      : 'Active on this device'
                    : isHi
                    ? 'बैकग्राउंड अपडेट के लिए डिवाइस पुश सक्षम करें'
                    : 'Enable device push for background event alerts'}
                </div>
              </div>

              {webPushEnabled && pushSupported && browserPermission !== 'denied' && (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={handleTogglePush}
                  className={`h-9 px-3.5 pm-themed-btn text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    pushActive
                      ? 'bg-[var(--pm-surface)] border border-[var(--pm-border-accent)] text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)]'
                      : 'gold-surface-btn'
                  }`}
                >
                  {pushBusy
                    ? isHi
                      ? 'अपडेट...'
                      : 'Updating...'
                    : pushActive
                    ? isHi
                      ? 'बंद करें'
                      : 'Turn Off'
                    : isHi
                    ? 'चालू करें'
                    : 'Enable Push'}
                </button>
              )}
            </div>
          )}

          {pushStatusMsg && (
            <div className="text-[11px] text-[var(--pm-accent-bright)] bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] rounded-xl px-3 py-2 leading-relaxed">
              {pushStatusMsg}
            </div>
          )}

          {/* Individual Lifecycle Category Toggles */}
          {masterEnabled && (
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              {categoryToggles.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  role="switch"
                  aria-checked={cat.enabled}
                  disabled={savingPref === cat.key}
                  onClick={() => handleTogglePref(cat.key, !cat.enabled)}
                  className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                    cat.enabled
                      ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-text)]'
                      : 'bg-[var(--pm-surface)] border-[var(--pm-border)] text-[var(--pm-text-muted)]'
                  }`}
                >
                  <span className="text-[11px] font-medium leading-tight truncate">{cat.label}</span>
                  <span
                    className={`text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                      cat.enabled ? 'text-[var(--pm-success)]' : 'text-[var(--pm-text-muted)]'
                    }`}
                  >
                    {cat.enabled ? (isHi ? 'चालू' : 'ON') : isHi ? 'बंद' : 'OFF'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="py-16 text-center space-y-3 px-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--pm-surface)] border border-[var(--pm-border)] flex items-center justify-center">
                <BellOff className="w-6 h-6 text-[var(--pm-text-muted)]" />
              </div>
              <div className="text-sm font-semibold text-[var(--pm-text)]">
                {isHi ? 'अभी कोई सूचना नहीं है' : 'No notifications yet'}
              </div>
              <p className="text-xs text-[var(--pm-text-muted)] max-w-xs mx-auto leading-relaxed">
                {isHi
                  ? 'बाज़ार खुलने या बंद होने, आधिकारिक परिणाम प्रकाशित होने, लॉगिन पुष्टि और वॉलेट अपडेट पर सत्यापित सूचनाएं यहां दिखाई देंगी।'
                  : 'Verified notifications for market open/close transitions, published results, account sign-ins, and wallet updates will appear here.'}
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const isUnread = item.is_read === 0;
              const badge = getEventBadgeMeta(item.event_type, isHi);
              const BadgeIcon = badge.icon;
              const displayTitle = isHi ? item.title_hi || item.title : item.title;
              const displayBody = isHi ? item.body_hi || item.body : item.body;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectNotification(item)}
                  className={`w-full text-left rounded-2xl p-3.5 border transition-all flex items-start gap-3 ${
                    isUnread
                      ? 'bg-[var(--pm-surface-elevated)] border-[var(--pm-border-accent)]'
                      : 'bg-[var(--pm-surface)] border-[var(--pm-border)] hover:border-[var(--pm-border-accent)]'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl overflow-hidden border border-[var(--pm-border-accent)] shrink-0 bg-[var(--pm-bg)] flex items-center justify-center">
                    <BrandImage
                      src={brand.externalAppIcon || brand.inAppLogo}
                      alt="PRO MATKA"
                      className="w-full h-full object-cover"
                      fallbackType="logo"
                      isCustomUploaded={brand.isCustomExternalIcon || brand.isCustomInAppLogo}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider ${badge.colorClass}`}
                      >
                        <BadgeIcon className="w-3 h-3 shrink-0" />
                        <span>{badge.label}</span>
                      </span>
                      <span className="text-[10px] font-mono-num text-[var(--pm-text-muted)] shrink-0">
                        {formatNotifTime(item.created_at, lang)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[var(--pm-text)] leading-snug">
                      {displayTitle}
                    </div>
                    <p className="mt-1 text-xs text-[var(--pm-text-secondary)] leading-relaxed">
                      {displayBody}
                    </p>
                    {item.result_display && (
                      <div className="mt-2 inline-flex items-center gap-2 font-mono-num text-sm font-bold tracking-[0.14em] text-[var(--pm-accent-bright)]">
                        <span>{item.result_display}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col items-end justify-between self-stretch shrink-0">
                    {isUnread ? (
                      <span className="w-2 h-2 rounded-full bg-[var(--pm-accent)] mt-1" aria-label="Unread" />
                    ) : (
                      <span className="w-2 h-2" />
                    )}
                    <ChevronRight className="w-4 h-4 text-[var(--pm-text-muted)]" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
