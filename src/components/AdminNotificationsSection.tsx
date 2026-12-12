import { useCallback, useEffect, useState } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Users,
  Smartphone,
  Send,
  Clock,
  ShieldCheck,
  Languages,
  Fingerprint,
} from 'lucide-react';
import {
  apiRequest,
  type AdminNotificationLog,
  type AdminNotificationSettings,
  type LifecycleNotificationEventType,
} from '../lib/api';
import { resolveBrandAssets } from '../lib/appearance';
import type { PublicAppearanceConfig } from '../shared/appearanceCatalog';
import { BrandImage } from './BrandImage';
import { Icon3D } from './Icons3D';
import { AdminButton3D, AdminGlassCard, useAdminFeedback } from './AdminPrimitives';

interface AdminNotificationsSectionProps {
  appearance?: PublicAppearanceConfig | null;
}

const AUDIENCE_OPTIONS: Array<{
  id: AdminNotificationSettings['audienceGroup'];
  label: string;
  description: string;
}> = [
  {
    id: 'ALL_ACTIVE',
    label: 'All Active Players',
    description: 'Every active user who has not disabled notifications or this event category.',
  },
  {
    id: 'VERIFIED_OR_DEPOSITED',
    label: 'Funded & Verified Players',
    description: 'Active users with positive balance or at least one completed deposit.',
  },
  {
    id: 'ACTIVE_PLAYERS_30D',
    label: 'Active Bidders (Last 30 Days)',
    description: 'Players who placed at least one verified bid in the past 30 days.',
  },
];

function getEventTypeBadge(eventType: LifecycleNotificationEventType): {
  label: string;
  colorClass: string;
} {
  switch (eventType) {
    case 'RESULT_PUBLISHED':
      return { label: 'Result Published', colorClass: 'text-[var(--pm-accent-bright)]' };
    case 'MARKET_OPEN':
      return { label: 'Market Open', colorClass: 'text-[var(--pm-success)]' };
    case 'MARKET_CLOSE':
      return { label: 'Market Closed', colorClass: 'text-[var(--pm-text-secondary)]' };
    case 'SECURITY_LOGIN':
      return { label: 'Security Sign-In', colorClass: 'text-[var(--pm-accent)]' };
    case 'WALLET_UPDATE':
      return { label: 'Wallet Update', colorClass: 'text-[var(--pm-success)]' };
  }
}

export function AdminNotificationsSection({ appearance }: AdminNotificationsSectionProps) {
  const brand = resolveBrandAssets(appearance);
  const { pushToast } = useAdminFeedback();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewLang, setPreviewLang] = useState<'en' | 'hi'>('en');

  const [settings, setSettings] = useState<AdminNotificationSettings>({
    marketOpenEnabled: true,
    marketCloseEnabled: true,
    resultPublishedEnabled: true,
    securityLoginEnabled: true,
    walletUpdatesEnabled: true,
    audienceGroup: 'ALL_ACTIVE',
  });
  const [logs, setLogs] = useState<AdminNotificationLog[]>([]);
  const [summary, setSummary] = useState({
    activePushSubscribers: 0,
    totalEventsLogged: 0,
    totalPushSent: 0,
    totalPushFailed: 0,
    vapidReady: false,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        settings: AdminNotificationSettings;
        stats?: {
          activePushSubscriptions: number;
          totalEvents: number;
          totalPushSent: number;
          totalPushFailed: number;
          totalInAppTargeted: number;
          vapidReady?: boolean;
        };
        logs: AdminNotificationLog[];
      }>('/api/admin/notifications', { auth: 'admin' });
      setSettings(res.settings);
      setSummary({
        activePushSubscribers: res.stats?.activePushSubscriptions ?? 0,
        totalEventsLogged: res.stats?.totalEvents ?? 0,
        totalPushSent: res.stats?.totalPushSent ?? 0,
        totalPushFailed: res.stats?.totalPushFailed ?? 0,
        vapidReady: Boolean(res.stats?.vapidReady),
      });
      setLogs(res.logs || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not load notification settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiRequest<{ settings: AdminNotificationSettings }>(
        '/api/admin/notifications/settings',
        {
          method: 'PUT',
          auth: 'admin',
          body: {
            marketOpenEnabled: settings.marketOpenEnabled,
            marketCloseEnabled: settings.marketCloseEnabled,
            resultPublishedEnabled: settings.resultPublishedEnabled,
            securityLoginEnabled: settings.securityLoginEnabled,
            walletUpdatesEnabled: settings.walletUpdatesEnabled,
            audienceGroup: settings.audienceGroup,
          },
        }
      );
      setSettings(res.settings);
      pushToast('Event-driven notification rules saved and applied immediately.', 'success');
      loadData();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save notification settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const lifecycleTriggers: Array<{
    key: keyof Pick<
      AdminNotificationSettings,
      | 'marketOpenEnabled'
      | 'marketCloseEnabled'
      | 'resultPublishedEnabled'
      | 'securityLoginEnabled'
      | 'walletUpdatesEnabled'
    >;
    title: string;
    desc: string;
    dedupePattern: string;
  }> = [
    {
      key: 'marketOpenEnabled',
      title: 'Market Open Alerts',
      desc: 'Dispatched strictly once per IST day when a market transitions from Closed to Open.',
      dedupePattern: 'MARKET_OPEN:{marketId}:{istDate}',
    },
    {
      key: 'marketCloseEnabled',
      title: 'Market Close Alerts',
      desc: 'Dispatched strictly once per IST day when a market bidding window closes.',
      dedupePattern: 'MARKET_CLOSE:{marketId}:{istDate}',
    },
    {
      key: 'resultPublishedEnabled',
      title: 'Live Result Publication',
      desc: 'Dispatched strictly after authorized result declaration and settlement commits.',
      dedupePattern: 'RESULT_PUBLISHED:{marketId}:{date}:{open}:{close}:{jodi}',
    },
    {
      key: 'securityLoginEnabled',
      title: 'Security & Sign-In Confirmations',
      desc: 'Private per-user confirmation dispatched upon verified account sign-in with deep link to Profile.',
      dedupePattern: 'SECURITY_LOGIN:{userId}:{sessionId}',
    },
    {
      key: 'walletUpdatesEnabled',
      title: 'Wallet & Payout Verification',
      desc: 'Private per-user confirmation when a deposit or withdrawal is finalized, deep-linking to Wallet History.',
      dedupePattern: 'WALLET_UPDATE:{kind}:{recordId}:{decision}',
    },
  ];

  const previewItems =
    previewLang === 'hi'
      ? [
          {
            badge: 'परिणाम प्रकाशित',
            title: 'PRO MATKA · KALYAN ROYAL परिणाम प्रकाशित',
            body: 'KALYAN ROYAL (2026-12-12) का आधिकारिक परिणाम प्रकाशित हो गया है: 248-49-180।',
            route: '/?notify=result&marketId=1',
          },
          {
            badge: 'वॉलेट अपडेट',
            title: 'PRO MATKA · वॉलेट जमा राशि क्रेडिट',
            body: 'आपकी ₹2,000 की जमा राशि (संदर्भ: DEP-8492) सत्यापित कर आपके वॉलेट में क्रेडिट कर दी गई है।',
            route: '/?notify=wallet&tab=HISTORY',
          },
          {
            badge: 'अकाउंट सुरक्षा',
            title: 'PRO MATKA · अकाउंट साइन-इन की पुष्टि',
            body: 'आपके अकाउंट में 2026-12-12 को 10:15 AM IST पर सत्यापित साइन-इन दर्ज किया गया है (Android डिवाइस)।',
            route: '/?notify=profile&section=security',
          },
        ]
      : [
          {
            badge: 'Result Published',
            title: 'PRO MATKA · KALYAN ROYAL Result Published',
            body: 'The official result for KALYAN ROYAL (2026-12-12) has been published: 248-49-180.',
            route: '/?notify=result&marketId=1',
          },
          {
            badge: 'Wallet Update',
            title: 'PRO MATKA · Wallet Deposit Credited',
            body: 'Your deposit of ₹2,000 (Ref: DEP-8492) has been verified and credited to your wallet.',
            route: '/?notify=wallet&tab=HISTORY',
          },
          {
            badge: 'Account Security',
            title: 'PRO MATKA · Account Sign-In Confirmed',
            body: 'A verified sign-in to your account was recorded on 2026-12-12 at 10:15 AM IST (Android Device).',
            route: '/?notify=profile&section=security',
          },
        ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Icon3D name="notifications" size={36} />
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)]">
              Event-Driven Push Notification Center
            </h1>
            <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
              Strictly lifecycle-triggered alerts in polite English &amp; Hindi — zero marketing broadcasts or repetitive reminders
            </p>
          </div>
        </div>

        <AdminButton3D variant="glass" size="md" onClick={loadData} loading={loading}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Audit Log</span>
        </AdminButton3D>
      </div>

      {/* Policy Compliance Banner */}
      <AdminGlassCard className="p-4 flex flex-wrap items-center justify-between gap-3 border-[var(--pm-border-accent)]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--pm-success-soft)] border border-[var(--pm-success)]/30 text-[var(--pm-success)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-[var(--pm-text)]">
              Zero-Spam Policy Enforced at Server Level
            </div>
            <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
              Promotional broadcasts are permanently disabled. Every alert requires a verified system event and a unique atomic deduplication key.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--pm-accent-bright)] shrink-0">
          <Fingerprint className="w-4 h-4" />
          <span>Atomic SQLite Deduplication Active</span>
        </div>
      </AdminGlassCard>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AdminGlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span>Active Push Devices</span>
            <Smartphone className="w-4 h-4 text-[var(--pm-accent)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--pm-text)]">
            {summary.activePushSubscribers.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-[var(--pm-success)]">
            {summary.vapidReady ? 'Web Push Ready' : 'In-App Feed Active'}
          </div>
        </AdminGlassCard>

        <AdminGlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span>Verified Events Logged</span>
            <Send className="w-4 h-4 text-[var(--pm-accent)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--pm-text)]">
            {summary.totalEventsLogged.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-[var(--pm-text-muted)]">
            Strictly deduplicated
          </div>
        </AdminGlassCard>

        <AdminGlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span>Push Delivered</span>
            <CheckCircle2 className="w-4 h-4 text-[var(--pm-success)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--pm-success)]">
            {summary.totalPushSent.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-[var(--pm-text-muted)]">
            Localized EN / HI payloads
          </div>
        </AdminGlassCard>

        <AdminGlassCard className="p-4">
          <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
            <span>Expired / Failed</span>
            <AlertCircle className="w-4 h-4 text-[var(--pm-danger)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--pm-text)]">
            {summary.totalPushFailed.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-[11px] text-[var(--pm-text-muted)]">
            Auto-cleaned on 404/410
          </div>
        </AdminGlassCard>
      </div>

      {/* Verified Lifecycle Triggers + Bilingual Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <AdminGlassCard className="lg:col-span-7 p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
              Verified Lifecycle Event Triggers
            </h2>
            <p className="text-xs text-[var(--pm-text-muted)] mt-1">
              Each event dispatches automatically in the recipient&apos;s preferred language (English or Hindi) and honors individual user opt-out preferences.
            </p>
          </div>

          <div className="space-y-3">
            {lifecycleTriggers.map((trigger) => {
              const enabled = settings[trigger.key];
              return (
                <div
                  key={trigger.key}
                  className="p-4 rounded-xl bg-[var(--pm-input)]/75 border border-[var(--pm-border)] flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--pm-text)]">{trigger.title}</div>
                    <div className="text-xs text-[var(--pm-text-muted)] mt-0.5">{trigger.desc}</div>
                    <div className="mt-1.5 font-mono-num text-[10px] text-[var(--pm-text-secondary)]">
                      Dedupe Key: {trigger.dedupePattern}
                    </div>
                  </div>
                  <AdminButton3D
                    variant={enabled ? 'emerald' : 'glass'}
                    size="sm"
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, [trigger.key]: !prev[trigger.key] }))
                    }
                  >
                    {enabled ? 'Enabled' : 'Disabled'}
                  </AdminButton3D>
                </div>
              );
            })}
          </div>

          <div className="space-y-2.5">
            <label className="text-xs font-semibold text-[var(--pm-text-secondary)] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[var(--pm-accent)]" />
              <span>Eligible Audience for Market &amp; Result Events</span>
            </label>
            <div className="grid grid-cols-1 gap-2">
              {AUDIENCE_OPTIONS.map((opt) => {
                const selected = settings.audienceGroup === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSettings((prev) => ({ ...prev, audienceGroup: opt.id }))}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      selected
                        ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)]'
                        : 'bg-[var(--pm-input)]/70 border-[var(--pm-border)] hover:border-[var(--pm-border-accent)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--pm-text)]">{opt.label}</span>
                      {selected && (
                        <span className="text-[11px] font-semibold text-[var(--pm-accent-bright)]">
                          Selected
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">{opt.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11px] text-[var(--pm-text-muted)] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--pm-success)]" />
              <span>Honors every player&apos;s master &amp; category opt-out switches</span>
            </div>
            <AdminButton3D variant="gold" size="md" loading={saving} onClick={handleSave}>
              <span>Save Lifecycle Rules</span>
            </AdminButton3D>
          </div>
        </AdminGlassCard>

        {/* Bilingual Polite Tone Preview */}
        <AdminGlassCard className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
                Bilingual Notification Preview
              </h2>
              <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
                Clear, polite phrasing with direct deep-link routing
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-[var(--pm-border)] bg-[var(--pm-input)] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewLang('en')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  previewLang === 'en'
                    ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]'
                    : 'text-[var(--pm-text-muted)]'
                }`}
              >
                <Languages className="w-3 h-3" />
                <span>EN</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewLang('hi')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  previewLang === 'hi'
                    ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]'
                    : 'text-[var(--pm-text-muted)]'
                }`}
              >
                हिन्दी
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {previewItems.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl bg-[var(--pm-input)] border border-[var(--pm-border)] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between text-[10px] text-[var(--pm-text-muted)]">
                  <span className="font-semibold uppercase tracking-wider text-[var(--pm-accent-bright)]">
                    {item.badge}
                  </span>
                  <span className="font-mono-num">{item.route}</span>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl overflow-hidden border border-[var(--pm-border-accent)] shrink-0 bg-[var(--pm-bg)]">
                    <BrandImage
                      src={brand.externalAppIcon || brand.inAppLogo}
                      alt="PRO MATKA Icon"
                      className="w-full h-full object-cover"
                      isCustomUploaded={brand.isCustomExternalIcon || brand.isCustomInAppLogo}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--pm-text)] leading-snug">
                      {item.title}
                    </div>
                    <p className="text-[11px] text-[var(--pm-text-secondary)] mt-0.5 leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </AdminGlassCard>
      </div>

      {/* Immutable Deduplicated Event Audit Log Table */}
      <AdminGlassCard className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--pm-border)] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--pm-text)]">
              Lifecycle Event &amp; Deduplication Audit Log
            </h2>
            <p className="text-xs text-[var(--pm-text-muted)] mt-0.5">
              Immutable server log showing each unique lifecycle event key, deep link, and delivery count
            </p>
          </div>
          <span className="text-xs font-mono-num text-[var(--pm-text-muted)]">
            Last {logs.length} events
          </span>
        </div>

        {loading && logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--pm-text-muted)]">
            Loading event audit log...
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-xs text-[var(--pm-text-muted)]">
            No lifecycle notification events logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--pm-bg-alt)]/80 text-[var(--pm-text-muted)] border-b border-[var(--pm-border)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Event &amp; Subject</th>
                  <th className="px-4 py-3 font-semibold">Dedupe Key &amp; Deep Link</th>
                  <th className="px-4 py-3 font-semibold">Scope</th>
                  <th className="px-4 py-3 font-semibold text-right">Users / Push</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pm-border)]">
                {logs.map((log) => {
                  const badge = getEventTypeBadge(log.event_type);
                  return (
                    <tr key={log.id} className="hover:bg-[var(--pm-accent-soft)]/25">
                      <td className="px-4 py-3">
                        <div className={`text-[10px] font-semibold uppercase tracking-wider ${badge.colorClass}`}>
                          {badge.label}
                        </div>
                        <div className="font-semibold text-[var(--pm-text)] mt-0.5">
                          {log.title}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[11px] text-[var(--pm-text-secondary)]">
                        <div className="truncate max-w-[240px]" title={log.dedupe_key}>
                          {log.dedupe_key}
                        </div>
                        <div className="text-[10px] text-[var(--pm-text-muted)] truncate max-w-[240px]">
                          {log.target_url}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[var(--pm-text-muted)]">{log.audience_group}</td>
                      <td className="px-4 py-3 text-right font-mono-num">
                        <div className="text-[var(--pm-text)]">{log.targeted_users_count} in-app</div>
                        <div className="text-[11px] text-[var(--pm-text-muted)]">
                          {log.push_sent_count} sent · {log.push_failed_count} failed
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            log.delivery_status === 'DELIVERED' || log.delivery_status === 'IN_APP_ONLY'
                              ? 'text-[var(--pm-success)]'
                              : log.delivery_status === 'SKIPPED_DISABLED'
                              ? 'text-[var(--pm-text-muted)]'
                              : 'text-[var(--pm-accent-bright)]'
                          }`}
                        >
                          {log.delivery_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[var(--pm-text-muted)] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {log.created_at}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminGlassCard>
    </div>
  );
}
