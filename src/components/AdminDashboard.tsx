import { useState, useEffect, useCallback, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Users,
  Store,
  Percent,
  ClipboardList,
  Award,
  Wallet,
  Settings,
  Shield,
  FileText,
  LogOut,
  ArrowLeft,
  Menu,
  X,
  Image as ImageIcon,
  Palette,
  Bell,
  Compass,
  Sliders,
  UserCog,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  Languages,
  Crown,
} from 'lucide-react';
import { apiRequest, setAdminToken, type AdminUser } from '../lib/api';
import { resolveBrandAssets } from '../lib/appearance';
import type { PublicAppearanceConfig } from '../shared/appearanceCatalog';
import { BrandImage } from './BrandImage';
import { CanvasBackdrop3D } from './CanvasBackdrop3D';
import { Medallion3D } from './Primitives3D';
import { AdminBrandingSection } from './AdminBrandingSection';
import { AdminLogoSection } from './AdminLogoSection';
import { AdminNotificationsSection } from './AdminNotificationsSection';
import {
  SuperAdminOverviewPanel,
  SuperAdminAdminsPanel,
  SuperAdminPlatformConfigPanel,
  AdminWorkspaceSettingsPanel,
} from './SuperAdminSection';
import { AdminGaliDisawarSection } from './AdminGaliDisawarSection';
import { AdminAddPointsSection } from './AdminAddPointsSection';
import {
  AdminButton3D,
  AdminGlassCard,
  AdminFeedbackProvider,
  useAdminFeedback,
  useAdminCopy,
} from './AdminPrimitives';
import {
  AdminOverviewSection,
  AdminMarketsSection,
  AdminRatesSection,
  AdminBetsSection,
  AdminResultsSection,
} from './AdminOperationsModules';
import {
  AdminUsersSection,
  AdminPaymentsSection,
  AdminSettingsSection,
  AdminStaffSection,
  AdminAuditSection,
} from './AdminFinanceAndCmsModules';

type AdminTab =
  | 'SUPER_OVERVIEW'
  | 'SUPER_ADMINS'
  | 'SUPER_CONFIG'
  | 'ADMIN_WORKSPACE'
  | 'DASHBOARD'
  | 'USERS'
  | 'ADD_POINTS'
  | 'MARKETS'
  | 'GALI_DISAWAR'
  | 'RATES'
  | 'BETS'
  | 'RESULTS'
  | 'PAYMENTS'
  | 'APP_LOGO'
  | 'BRANDING'
  | 'NOTIFICATIONS'
  | 'SETTINGS'
  | 'STAFF'
  | 'AUDIT';

interface AdminDashboardProps {
  initialAdmin?: AdminUser | null;
  appearance?: PublicAppearanceConfig | null;
  onExitToPlayerApp: () => void;
  onAdminLoggedOut?: () => void;
  onLivePreviewChange: (preview: PublicAppearanceConfig | null) => void;
  onSavedAppearance: (saved: PublicAppearanceConfig) => void;
}

const getDefaultTabForAdmin = (a: AdminUser): AdminTab => {
  if (a.isSuperAdmin || a.role === 'OWNER' || a.role === 'SUPERADMIN') {
    return 'DASHBOARD';
  }
  if (a.role === 'ADMIN') {
    return 'ADMIN_WORKSPACE';
  }
  return 'DASHBOARD';
};

export function AdminDashboard(props: AdminDashboardProps) {
  return (
    <AdminFeedbackProvider>
      <AdminDashboardInner {...props} />
    </AdminFeedbackProvider>
  );
}

function AdminDashboardInner({
  initialAdmin = null,
  appearance,
  onExitToPlayerApp,
  onAdminLoggedOut,
  onLivePreviewChange,
  onSavedAppearance,
}: AdminDashboardProps) {
  const brand = resolveBrandAssets(appearance);
  const { adminLang, setAdminLang, pushToast } = useAdminFeedback();
  const t = useAdminCopy();

  const [admin, setAdmin] = useState<AdminUser | null>(initialAdmin);
  const [statusLoading, setStatusLoading] = useState(!initialAdmin);
  const [requiresBootstrap, setRequiresBootstrap] = useState(false);

  // Auth form fields
  const [name, setName] = useState('Platform Owner');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>(() =>
    initialAdmin ? getDefaultTabForAdmin(initialAdmin) : 'DASHBOARD'
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Live pending queue badge counts
  const [pendingCounts, setPendingCounts] = useState({ deposits: 0, withdrawals: 0 });

  useEffect(() => {
    let cancelled = false;
    const checkStatus = async () => {
      try {
        const me = await apiRequest<{ admin: AdminUser }>('/api/admin/me', { auth: 'admin' });
        if (cancelled) return;
        setAdmin(me.admin);
        setActiveTab((prev) =>
          initialAdmin && prev ? prev : getDefaultTabForAdmin(me.admin)
        );
      } catch {
        if (cancelled) return;
        setAdmin(null);
        setAdminToken(null);
        try {
          const st = await apiRequest<{ requiresBootstrap: boolean }>('/api/admin/status');
          if (!cancelled) {
            setRequiresBootstrap(Boolean(st.requiresBootstrap));
          }
        } catch {
          // ignore
        }
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    };
    checkStatus();
    return () => {
      cancelled = true;
    };
  }, [initialAdmin]);

  const refreshPendingBadges = useCallback(async () => {
    if (!admin) return;
    try {
      const res = await apiRequest<{
        todayStats?: { pendingDepositsCount?: number };
        depositStats?: { pendingCount?: number };
        withdrawalStats?: { pendingCount?: number };
      }>('/api/admin/dashboard', { auth: 'admin' });
      setPendingCounts({
        deposits: Number(res.todayStats?.pendingDepositsCount ?? res.depositStats?.pendingCount ?? 0),
        withdrawals: Number(res.withdrawalStats?.pendingCount ?? 0),
      });
    } catch {
      // non-fatal
    }
  }, [admin]);

  useEffect(() => {
    if (!admin) return;
    refreshPendingBadges();
    const timer = window.setInterval(refreshPendingBadges, 45000);
    return () => window.clearInterval(timer);
  }, [admin, refreshPendingBadges]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      if (requiresBootstrap) {
        const res = await apiRequest<{ token: string; admin: AdminUser }>('/api/admin/bootstrap', {
          method: 'POST',
          body: { name, mobile, password },
        });
        setAdminToken(res.token);
        setAdmin(res.admin);
        setActiveTab(getDefaultTabForAdmin(res.admin));
        pushToast('Super Admin account claimed and signed in.', 'success');
      } else {
        const res = await apiRequest<{ token: string; admin: AdminUser }>('/api/admin/login', {
          method: 'POST',
          body: { mobile, password },
        });
        setAdminToken(res.token);
        setAdmin(res.admin);
        setActiveTab(getDefaultTabForAdmin(res.admin));
        pushToast(`Welcome back, ${res.admin.name}.`, 'success');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/admin/logout', { method: 'POST', auth: 'admin' });
    } catch {
      // ignore
    }
    setAdminToken(null);
    setAdmin(null);
    onLivePreviewChange(null);
    onAdminLoggedOut?.();
  };

  if (statusLoading) {
    return (
      <div className="pm-admin-shell min-h-screen flex items-center justify-center p-6 relative overflow-hidden">
        <CanvasBackdrop3D intensity="app" />
        <AdminGlassCard className="px-8 py-7 flex flex-col items-center gap-4 relative z-10">
          <div className="w-10 h-10 rounded-full border-2 border-[var(--pm-accent)] border-t-transparent animate-spin" />
          <div className="text-xs font-semibold uppercase tracking-widest text-[var(--pm-accent-bright)]">
            Verifying Super Admin Session...
          </div>
        </AdminGlassCard>
      </div>
    );
  }

  // Luxury Frosted-Glass Admin Auth / Bootstrap Screen
  if (!admin) {
    return (
      <div className="pm-admin-shell min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
        <CanvasBackdrop3D intensity="auth" />
        <div className="w-full max-w-md relative z-10 space-y-4">
          <AdminButton3D variant="glass" size="sm" onClick={onExitToPlayerApp}>
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Player App</span>
          </AdminButton3D>

          <AdminGlassCard className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              <Medallion3D size="lg">
                <BrandImage
                  src={brand.inAppLogo}
                  alt="PRO MATKA"
                  className="w-full h-full object-cover rounded-full"
                  isCustomUploaded={brand.isCustomInAppLogo}
                />
              </Medallion3D>
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[10px] font-bold uppercase tracking-widest text-[var(--pm-accent-bright)] mb-2">
                  <Crown className="w-3 h-3" />
                  <span>PRO MATKA · Super Admin</span>
                </div>
                <h1 className="font-display text-2xl font-bold text-[var(--pm-text)]">
                  {requiresBootstrap ? 'Claim Platform Owner Account' : 'Admin Command Center'}
                </h1>
                <p className="text-xs text-[var(--pm-text-muted)] mt-1">
                  {requiresBootstrap
                    ? 'One-time setup to initialize the primary SuperAdmin credentials.'
                    : 'Sign in with your authorized Admin, Finance, or SuperAdmin mobile number.'}
                </p>
              </div>
            </div>

            {authError && (
              <div className="rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/40 px-4 py-3 text-xs text-[var(--pm-danger)]">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {requiresBootstrap && (
                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                    Owner Display Name
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-12 px-3.5 rounded-xl pm-admin-input text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Admin Mobile Number
                </label>
                <input
                  required
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit registered mobile"
                  className="w-full h-12 px-3.5 rounded-xl pm-admin-input text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1">
                  Password
                </label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full h-12 px-3.5 rounded-xl pm-admin-input text-sm"
                />
              </div>

              <AdminButton3D
                type="submit"
                variant="gold"
                size="lg"
                loading={authSubmitting}
                className="w-full"
              >
                <span>{requiresBootstrap ? 'Initialize SuperAdmin & Sign In' : 'Sign In to Command Center'}</span>
              </AdminButton3D>
            </form>
          </AdminGlassCard>
        </div>
      </div>
    );
  }

  const isSuper = Boolean(admin.isSuperAdmin || admin.role === 'OWNER' || admin.role === 'SUPERADMIN');
  const isTenantAdmin = admin.role === 'ADMIN';
  const hasPerm = (p: string) => isSuper || admin.permissions.includes(p);
  const totalPendingPayments = pendingCounts.deposits + pendingCounts.withdrawals;

  interface NavItem {
    id: AdminTab;
    label: string;
    icon: ReactNode;
    group: string;
    badge?: number;
  }

  const navItems: NavItem[] = [
    {
      id: 'DASHBOARD',
      label: t('overview'),
      icon: <LayoutDashboard className="w-4 h-4" />,
      group: 'Command',
    },
    ...(isSuper
      ? [
          {
            id: 'SUPER_OVERVIEW' as AdminTab,
            label: t('superOverview'),
            icon: <Crown className="w-4 h-4" />,
            group: 'Command',
          },
          {
            id: 'SUPER_ADMINS' as AdminTab,
            label: t('adminsAlloc'),
            icon: <UserCog className="w-4 h-4" />,
            group: 'Command',
          },
          {
            id: 'SUPER_CONFIG' as AdminTab,
            label: t('platformConfig'),
            icon: <Sliders className="w-4 h-4" />,
            group: 'Command',
          },
        ]
      : []),
    ...(isTenantAdmin
      ? [
          {
            id: 'ADMIN_WORKSPACE' as AdminTab,
            label: t('myWorkspace'),
            icon: <Sliders className="w-4 h-4" />,
            group: 'Command',
          },
        ]
      : []),
    ...(hasPerm('manage_markets') || isSuper
      ? [
          {
            id: 'MARKETS' as AdminTab,
            label: t('marketsControl'),
            icon: <Store className="w-4 h-4" />,
            group: 'Operations',
          },
          {
            id: 'GALI_DISAWAR' as AdminTab,
            label: t('galiDisawar'),
            icon: <Compass className="w-4 h-4" />,
            group: 'Operations',
          },
        ]
      : []),
    ...(hasPerm('manage_rates') || isSuper
      ? [
          {
            id: 'RATES' as AdminTab,
            label: t('gameRates'),
            icon: <Percent className="w-4 h-4" />,
            group: 'Operations',
          },
        ]
      : []),
    ...(hasPerm('view_users')
      ? [
          {
            id: 'BETS' as AdminTab,
            label: t('bidsExposure'),
            icon: <ClipboardList className="w-4 h-4" />,
            group: 'Operations',
          },
        ]
      : []),
    ...(hasPerm('manage_results') || isSuper
      ? [
          {
            id: 'RESULTS' as AdminTab,
            label: t('resultsSettle'),
            icon: <Award className="w-4 h-4" />,
            group: 'Operations',
          },
        ]
      : []),
    ...(hasPerm('manage_payments')
      ? [
          {
            id: 'PAYMENTS' as AdminTab,
            label: t('upiPayments'),
            icon: <Wallet className="w-4 h-4" />,
            group: 'Finance',
            badge: totalPendingPayments > 0 ? totalPendingPayments : undefined,
          },
        ]
      : []),
    ...(hasPerm('view_users')
      ? [
          {
            id: 'USERS' as AdminTab,
            label: t('usersWallet'),
            icon: <Users className="w-4 h-4" />,
            group: 'Finance',
          },
        ]
      : []),
    ...(hasPerm('adjust_balances')
      ? [
          {
            id: 'ADD_POINTS' as AdminTab,
            label: t('addPoints'),
            icon: <Plus className="w-4 h-4" />,
            group: 'Finance',
          },
        ]
      : []),
    ...(hasPerm('manage_settings')
      ? [
          {
            id: 'SETTINGS' as AdminTab,
            label: t('cmsSettings'),
            icon: <Settings className="w-4 h-4" />,
            group: 'Experience & CMS',
          },
          {
            id: 'NOTIFICATIONS' as AdminTab,
            label: t('broadcasts'),
            icon: <Bell className="w-4 h-4" />,
            group: 'Experience & CMS',
          },
          {
            id: 'BRANDING' as AdminTab,
            label: t('appearance'),
            icon: <Palette className="w-4 h-4" />,
            group: 'Experience & CMS',
          },
        ]
      : []),
    ...(isSuper || isTenantAdmin || hasPerm('manage_settings')
      ? [
          {
            id: 'APP_LOGO' as AdminTab,
            label: t('appLogo'),
            icon: <ImageIcon className="w-4 h-4" />,
            group: 'Experience & CMS',
          },
        ]
      : []),
    ...(isSuper
      ? [
          {
            id: 'STAFF' as AdminTab,
            label: t('staffRbac'),
            icon: <Shield className="w-4 h-4" />,
            group: 'Governance',
          },
        ]
      : []),
    ...(hasPerm('view_audit_logs')
      ? [
          {
            id: 'AUDIT' as AdminTab,
            label: t('auditLogs'),
            icon: <FileText className="w-4 h-4" />,
            group: 'Governance',
          },
        ]
      : []),
  ];

  const navGroups = ['Command', 'Operations', 'Finance', 'Experience & CMS', 'Governance'].filter((g) =>
    navItems.some((item) => item.group === g)
  );

  const activeNavObj = navItems.find((i) => i.id === activeTab);

  const selectTab = (id: AdminTab) => {
    setActiveTab(id);
    setMobileNavOpen(false);
    if (id !== 'BRANDING') {
      onLivePreviewChange(null);
    }
  };

  return (
    <div className="pm-admin-shell min-h-screen flex relative overflow-x-clip">
      <CanvasBackdrop3D intensity="app" />

      {/* Desktop Collapsible Frosted-Glass Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen z-30 pm-admin-glass-sidebar transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-72'
        }`}
      >
        <div className="p-4 border-b border-[var(--pm-border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl overflow-hidden border border-[var(--pm-border-accent)] shrink-0 bg-[var(--pm-bg)]">
              <BrandImage
                src={brand.inAppLogo}
                alt="PRO MATKA"
                className="w-full h-full object-cover"
                isCustomUploaded={brand.isCustomInAppLogo}
              />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-[var(--pm-text)] truncate">PRO MATKA</div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pm-accent-bright)] truncate">
                  {isSuper ? 'Super Admin' : admin.role}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
            title={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-accent-soft)] shrink-0"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-4">
          {navGroups.map((group) => (
            <div key={group} className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-[var(--pm-text-muted)]">
                  {group}
                </div>
              )}
              {navItems
                .filter((i) => i.group === group)
                .map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2.5 text-xs font-semibold transition-all ${
                        active
                          ? 'bg-gradient-to-r from-[var(--pm-cta-from)] to-[var(--pm-cta-to)] text-[var(--pm-cta-text)] shadow-lg'
                          : 'text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-accent-soft)]'
                      } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0">{item.icon}</span>
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && item.badge !== undefined && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono-num font-bold ${
                            active
                              ? 'bg-black/25 text-[var(--pm-cta-text)]'
                              : 'bg-[var(--pm-danger)] text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[var(--pm-border)] space-y-2">
          {!sidebarCollapsed && (
            <div className="px-3 py-2 rounded-xl bg-[var(--pm-input)]/80 border border-[var(--pm-border)]">
              <div className="text-xs font-semibold text-[var(--pm-text)] truncate">{admin.name}</div>
              <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                {admin.publicId} · {admin.role}
              </div>
            </div>
          )}
          <AdminButton3D
            variant="crimson"
            size="sm"
            onClick={handleLogout}
            className="w-full"
            title={t('signOut')}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>{t('signOut')}</span>}
          </AdminButton3D>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/70 backdrop-blur-sm flex"
          onClick={() => setMobileNavOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full pm-admin-glass-sidebar flex flex-col p-4 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--pm-border)]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl overflow-hidden border border-[var(--pm-border-accent)]">
                  <BrandImage
                    src={brand.inAppLogo}
                    alt="PRO MATKA"
                    className="w-full h-full object-cover"
                    isCustomUploaded={brand.isCustomInAppLogo}
                  />
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-[var(--pm-text)]">PRO MATKA</div>
                  <div className="text-[10px] font-semibold uppercase text-[var(--pm-accent-bright)]">
                    {admin.role}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4">
              {navGroups.map((group) => (
                <div key={group} className="space-y-1">
                  <div className="px-2 text-[10px] font-bold uppercase tracking-widest text-[var(--pm-text-muted)]">
                    {group}
                  </div>
                  {navItems
                    .filter((i) => i.group === group)
                    .map((item) => {
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => selectTab(item.id)}
                          className={`w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold ${
                            active
                              ? 'bg-gradient-to-r from-[var(--pm-cta-from)] to-[var(--pm-cta-to)] text-[var(--pm-cta-text)]'
                              : 'text-[var(--pm-text-secondary)] hover:bg-[var(--pm-accent-soft)]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            {item.icon}
                            <span>{item.label}</span>
                          </span>
                          {item.badge !== undefined && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-num font-bold bg-[var(--pm-danger)] text-white">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>

            <div className="pt-4 mt-4 border-t border-[var(--pm-border)]">
              <AdminButton3D variant="crimson" size="md" onClick={handleLogout} className="w-full">
                <LogOut className="w-4 h-4" />
                <span>{t('signOut')}</span>
              </AdminButton3D>
            </div>
          </div>
        </div>
      )}

      {/* Main Command Center Column */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        {/* Sticky Frosted-Glass Top Bar */}
        <header className="sticky top-0 z-20 pm-admin-glass-header px-4 sm:px-6 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open admin menu"
                className="lg:hidden w-11 h-11 rounded-xl pm-admin-btn-glass flex items-center justify-center shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--pm-accent-bright)]">
                  {activeNavObj?.group || 'Command'} · {isSuper ? t('commandCenter') : t('adminConsole')}
                </div>
                <div className="font-display text-base sm:text-lg font-semibold text-[var(--pm-text)] truncate">
                  {activeNavObj?.label || t('overview')}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {totalPendingPayments > 0 && hasPerm('manage_payments') && (
                <AdminButton3D
                  variant="emerald"
                  size="sm"
                  onClick={() => selectTab('PAYMENTS')}
                  className="hidden sm:inline-flex"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{totalPendingPayments} Pending Queue</span>
                </AdminButton3D>
              )}

              <AdminButton3D
                variant="glass"
                size="sm"
                onClick={() => setAdminLang(adminLang === 'en' ? 'hi' : 'en')}
                aria-label="Toggle Hindi or English"
              >
                <Languages className="w-3.5 h-3.5" />
                <span>{adminLang === 'en' ? 'हिन्दी' : 'EN'}</span>
              </AdminButton3D>

              <AdminButton3D variant="glass" size="sm" onClick={onExitToPlayerApp}>
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('playerApp')}</span>
              </AdminButton3D>
            </div>
          </div>

          {/* Mobile Quick Horizontal Tab Strip */}
          <div className="lg:hidden mt-3 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {navItems.slice(0, 10).map((item) => {
              const active = activeTab === item.id;
              return (
                <AdminButton3D
                  key={item.id}
                  variant={active ? 'gold' : 'glass'}
                  size="sm"
                  onClick={() => selectTab(item.id)}
                  className="shrink-0 whitespace-nowrap"
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono-num bg-[var(--pm-danger)] text-white">
                      {item.badge}
                    </span>
                  )}
                </AdminButton3D>
              );
            })}
          </div>
        </header>

        {/* Active Module Content Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'DASHBOARD' && (
            <AdminOverviewSection admin={admin} onNavigateTab={(tab) => selectTab(tab as AdminTab)} />
          )}
          {activeTab === 'SUPER_OVERVIEW' && isSuper && (
            <SuperAdminOverviewPanel
              onJumpToAdmins={() => selectTab('SUPER_ADMINS')}
              onJumpToConfig={() => selectTab('SUPER_CONFIG')}
            />
          )}
          {activeTab === 'SUPER_ADMINS' && isSuper && <SuperAdminAdminsPanel />}
          {activeTab === 'SUPER_CONFIG' && isSuper && <SuperAdminPlatformConfigPanel />}
          {activeTab === 'ADMIN_WORKSPACE' && isTenantAdmin && <AdminWorkspaceSettingsPanel />}
          {activeTab === 'MARKETS' && <AdminMarketsSection admin={admin} />}
          {activeTab === 'GALI_DISAWAR' && <AdminGaliDisawarSection />}
          {activeTab === 'RATES' && <AdminRatesSection admin={admin} />}
          {activeTab === 'BETS' && <AdminBetsSection admin={admin} />}
          {activeTab === 'RESULTS' && <AdminResultsSection admin={admin} />}
          {activeTab === 'PAYMENTS' && <AdminPaymentsSection admin={admin} />}
          {activeTab === 'USERS' && <AdminUsersSection admin={admin} />}
          {activeTab === 'ADD_POINTS' && <AdminAddPointsSection admin={admin} />}
          {activeTab === 'APP_LOGO' && (
            <AdminLogoSection
              onSavedAppearance={(saved) => {
                onSavedAppearance(saved);
              }}
            />
          )}
          {activeTab === 'BRANDING' && (
            <AdminBrandingSection
              onLivePreviewChange={onLivePreviewChange}
              onSavedAppearance={onSavedAppearance}
            />
          )}
          {activeTab === 'NOTIFICATIONS' && <AdminNotificationsSection appearance={appearance} />}
          {activeTab === 'SETTINGS' && <AdminSettingsSection admin={admin} />}
          {activeTab === 'STAFF' && isSuper && <AdminStaffSection />}
          {activeTab === 'AUDIT' && <AdminAuditSection admin={admin} />}
        </main>
      </div>
    </div>
  );
}
