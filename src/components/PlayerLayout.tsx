import { useState, type ReactNode } from 'react';
import {
  X,
  Download,
  Shield,
  Home,
  User,
  Globe,
  Wallet,
  PlusCircle,
  ArrowUpRight,
  Star,
  Moon,
  Ticket,
  BookOpen,
  Trophy,
  Percent,
  MessageCircle,
  LogOut,
  Menu,
  Bell,
  BarChart3,
  type LucideIcon,
} from 'lucide-react';
import type { PlayerUser } from '../lib/api';
import { resolveBrandAssets } from '../lib/appearance';
import type { PublicAppearanceConfig } from '../shared/appearanceCatalog';
import { useTranslations } from '../i18n/translations';
import { usePWAInstall } from '../lib/usePWAInstall';
import { BrandImage } from './BrandImage';
import { CanvasBackdrop3D } from './CanvasBackdrop3D';
import { Medallion3D, MetallicButton3D } from './Primitives3D';

export type PlayerRoute =
  | 'HOME'
  | 'PROFILE'
  | 'LANGUAGE'
  | 'WALLET'
  | 'ADD_POINTS'
  | 'WITHDRAW'
  | 'STARLINE'
  | 'GALI_DESAWAR'
  | 'RESULT_HISTORY'
  | 'WINNING_HISTORY'
  | 'GAME_RATE'
  | 'MY_BIDS'
  | 'PASSBOOK'
  | 'SUPPORT'
  | 'GAME_PLAY';

interface PlayerLayoutProps {
  user: PlayerUser;
  lang: string;
  activeRoute: PlayerRoute;
  appearance?: PublicAppearanceConfig | null;
  unreadNotificationsCount: number;
  onOpenNotifications: () => void;
  onNavigate: (route: PlayerRoute) => void;
  onOpenVipDeposit?: () => void;
  onRequestInstall?: () => void;
  onLogout: () => void;
  onOpenAdmin?: () => void;
  children: ReactNode;
}

export function PlayerLayout({
  user,
  lang,
  activeRoute,
  appearance,
  unreadNotificationsCount,
  onOpenNotifications,
  onNavigate,
  onOpenVipDeposit,
  onRequestInstall,
  onLogout,
  onOpenAdmin,
  children,
}: PlayerLayoutProps) {
  const t = useTranslations(lang);
  const brand = resolveBrandAssets(appearance);
  const { isInstalled, isStandalone } = usePWAInstall();
  const showInstallOption = !isInstalled && !isStandalone && Boolean(onRequestInstall);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const sidebarItems: Array<{
    id: PlayerRoute;
    label: string;
    icon: LucideIcon;
  }> = [
    { id: 'HOME', label: t('home'), icon: Home },
    { id: 'PROFILE', label: t('myProfile'), icon: User },
    { id: 'LANGUAGE', label: t('language'), icon: Globe },
    { id: 'WALLET', label: t('wallet'), icon: Wallet },
    { id: 'ADD_POINTS', label: t('addPoints'), icon: PlusCircle },
    { id: 'WITHDRAW', label: t('withdraw'), icon: ArrowUpRight },
    { id: 'STARLINE', label: t('starline'), icon: Star },
    { id: 'GALI_DESAWAR', label: t('galiDesawar'), icon: Moon },
    { id: 'RESULT_HISTORY', label: lang === 'hi' ? 'रिज़ल्ट चार्ट' : 'Result History', icon: BarChart3 },
    { id: 'MY_BIDS', label: t('myBids'), icon: Ticket },
    { id: 'PASSBOOK', label: t('passbook'), icon: BookOpen },
    { id: 'WINNING_HISTORY', label: t('winningHistory'), icon: Trophy },
    { id: 'GAME_RATE', label: t('gameRate'), icon: Percent },
    { id: 'SUPPORT', label: t('support'), icon: MessageCircle },
  ];

  const handleSelectRoute = (route: PlayerRoute) => {
    onNavigate(route);
    setDrawerOpen(false);
  };

  const renderSidebarContent = (isDesktop = false) => (
    <div className="flex flex-col h-full bg-[var(--pm-sidebar)] border-r border-[var(--pm-border)]">
      {/* Brand & User Identity Header */}
      <div className="p-4 sm:p-5 border-b border-[var(--pm-border)]">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Medallion3D size="md">
              <BrandImage
                src={brand.inAppLogo}
                alt="PRO MATKA Emblem"
                className="w-full h-full object-cover"
                fallbackType="logo"
                isCustomUploaded={brand.isCustomInAppLogo}
              />
            </Medallion3D>
            <div className="min-w-0">
              <span className="font-display text-lg font-extrabold tracking-tight text-[var(--pm-brand-text)] block leading-normal truncate">
                PRO MATKA
              </span>
              <span className="text-xs font-medium text-[var(--pm-text-muted)] truncate block leading-normal">
                Official Number Gaming
              </span>
            </div>
          </div>
          {!isDesktop && (
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setDrawerOpen(false)}
              className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-bg-alt)]"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* User Name & User ID */}
        <button
          type="button"
          onClick={() => handleSelectRoute('PROFILE')}
          className="w-full min-h-[56px] text-left p-3 rounded-2xl bg-[var(--pm-surface-elevated)] border border-[var(--pm-border)] hover:border-[var(--pm-border-accent)] transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 pm-themed-btn gold-surface-btn flex items-center justify-center font-bold text-base shrink-0">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-[var(--pm-text)] truncate leading-normal">{user.name}</div>
              <div className="text-xs text-[var(--pm-text-muted)] font-mono-num tabular-nums leading-normal">
                {t('userId')}: {user.publicId}
              </div>
            </div>
          </div>
        </button>

        {onOpenAdmin && (user.role === 'admin' || user.role === 'superadmin') && (
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onOpenAdmin();
            }}
            className="mt-3 w-full min-h-[46px] px-3.5 rounded-xl flex items-center justify-between gap-2.5 text-sm font-bold text-[var(--pm-accent-bright)] bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] hover:brightness-105 transition-all"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Shield className="w-4 h-4 shrink-0" />
              <span className="truncate leading-normal">
                {user.role === 'superadmin' ? 'Super Admin Panel' : 'Admin Panel'}
              </span>
            </span>
          </button>
        )}
      </div>

      {/* Navigation Links with Consistent Lucide Vector Icons */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {sidebarItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeRoute === item.id ||
            (item.id === 'HOME' && activeRoute === 'GAME_PLAY');

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectRoute(item.id)}
              className={`w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap leading-normal ${
                isActive
                  ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)]'
                  : 'text-[var(--pm-text-secondary)] hover:bg-[var(--pm-bg-alt)] hover:text-[var(--pm-text)] border border-transparent'
              }`}
            >
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  isActive
                    ? 'bg-[var(--pm-accent)]/15 text-[var(--pm-accent-bright)]'
                    : 'bg-[var(--pm-bg-alt)] text-[var(--pm-text-muted)]'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={2} />
              </span>
              <span className="truncate leading-normal">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Actions: Install App (hidden in standalone mode), Logout */}
      <div className="p-3 border-t border-[var(--pm-border)] space-y-1.5">
        {showInstallOption && (
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              onRequestInstall?.();
            }}
            className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-left text-sm font-bold text-[var(--pm-accent-bright)] bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] hover:brightness-105 active:scale-[0.98] transition-all"
          >
            <span className="w-8 h-8 rounded-lg bg-[var(--pm-accent)]/20 flex items-center justify-center shrink-0">
              <Download className="w-4 h-4 shrink-0" strokeWidth={2.2} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block leading-tight truncate">Install App</span>
              <span className="block text-[11px] font-medium text-[var(--pm-text-secondary)] leading-tight truncate">
                Faster standalone access
              </span>
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            onLogout();
          }}
          className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm font-semibold text-[var(--pm-danger)] hover:bg-[var(--pm-danger-soft)] transition-colors"
        >
          <span className="w-8 h-8 rounded-lg bg-[var(--pm-danger-soft)] flex items-center justify-center shrink-0">
            <LogOut className="w-4 h-4" strokeWidth={2} />
          </span>
          <span className="leading-normal">{t('logout')}</span>
        </button>
      </div>
    </div>
  );

  // Sticky 5-tab mobile bottom bar with uniform Lucide icons & Hindi-safe line-height
  const bottomTabs: Array<{
    id: PlayerRoute;
    label: string;
    icon: LucideIcon;
    isCenter?: boolean;
  }> = [
    { id: 'MY_BIDS', label: lang === 'hi' ? 'मेरी बोली' : 'My Bids', icon: Ticket },
    { id: 'PASSBOOK', label: lang === 'hi' ? 'पासबुक' : 'Passbook', icon: BookOpen },
    { id: 'HOME', label: t('home'), icon: Home, isCenter: true },
    { id: 'WALLET', label: lang === 'hi' ? 'वॉलेट' : 'Funds', icon: Wallet },
    { id: 'SUPPORT', label: lang === 'hi' ? 'सहायता' : 'Support', icon: MessageCircle },
  ];

  return (
    <div className="relative min-h-screen pm-canvas-bg text-[var(--pm-text)] flex overflow-x-clip">
      <CanvasBackdrop3D intensity="app" />

      {/* Persistent Desktop Sidebar */}
      <aside className="relative z-20 hidden lg:block w-68 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent(true)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 w-[82vw] max-w-[310px] h-full shadow-2xl">
            {renderSidebarContent(false)}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Mobile-First Sticky Top App Bar (Frosted Glass) */}
        <header className="pm-glass-header sticky top-0 z-30 min-h-[60px] pt-safe px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden w-11 h-11 min-w-[44px] min-h-[44px] -ml-1 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-surface)] flex items-center justify-center text-[var(--pm-text)] hover:border-[var(--pm-border-accent)] active:scale-95 shrink-0 transition-all"
            >
              <Menu className="w-5 h-5" strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('HOME')}
              className="flex items-center gap-2.5 min-w-0 min-h-[44px] text-left"
            >
              {brand.isCustomInAppLogo ? (
                <Medallion3D size="sm">
                  <BrandImage
                    src={brand.inAppLogo}
                    alt="PRO MATKA"
                    className="w-full h-full object-contain p-0.5"
                    fallbackType="logo"
                    isCustomUploaded={brand.isCustomInAppLogo}
                  />
                </Medallion3D>
              ) : (
                <Medallion3D size="sm" className="lg:hidden">
                  <BrandImage
                    src={brand.inAppLogo}
                    alt="PRO MATKA"
                    className="w-full h-full object-cover"
                    fallbackType="logo"
                    isCustomUploaded={brand.isCustomInAppLogo}
                  />
                </Medallion3D>
              )}
              <div className="min-w-0">
                <div className="lg:hidden font-display text-[18px] font-extrabold tracking-tight text-[var(--pm-brand-text)] leading-normal truncate">
                  PRO MATKA
                </div>
                <div className="hidden lg:flex items-center gap-2 text-base font-bold text-[var(--pm-text)] truncate">
                  <span className="font-display text-[var(--pm-brand-text)] font-extrabold leading-normal">
                    PRO MATKA
                  </span>
                  <span className="text-[var(--pm-text-muted)] font-normal">·</span>
                  <span className="text-sm font-medium text-[var(--pm-text-secondary)] leading-normal">
                    {t('welcomePrefix')} {user.name}
                  </span>
                </div>
              </div>
            </button>
          </div>

          {/* Right Header Controls: Persistent Install App (uninstalled only) + Role-gated Admin + Bell + Balance CTA */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {showInstallOption && (
              <button
                type="button"
                onClick={() => onRequestInstall?.()}
                aria-label="Install PRO MATKA App"
                title="Install App"
                className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-105 active:scale-95 transition-all shrink-0"
              >
                <Download className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                <span className="hidden min-[430px]:inline sm:hidden whitespace-nowrap leading-normal">
                  Install
                </span>
                <span className="hidden sm:inline whitespace-nowrap leading-normal">
                  Install App
                </span>
              </button>
            )}

            {onOpenAdmin && (user.role === 'admin' || user.role === 'superadmin') && (
              <button
                type="button"
                onClick={onOpenAdmin}
                aria-label={user.role === 'superadmin' ? 'Open Super Admin Panel' : 'Open Admin Panel'}
                className="min-h-[44px] px-3 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-105 active:scale-95 transition-all shrink-0"
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap leading-normal">
                  {user.role === 'superadmin' ? 'Super Admin' : 'Admin'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={
                unreadNotificationsCount > 0
                  ? `Notifications (${unreadNotificationsCount} unread)`
                  : 'Notifications'
              }
              className="relative w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)] flex items-center justify-center text-[var(--pm-text-secondary)] hover:text-[var(--pm-accent-bright)] hover:border-[var(--pm-border-accent)] active:scale-95 transition-all shrink-0"
            >
              <Bell className="w-5 h-5" strokeWidth={2} />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--pm-danger)] text-white text-[10px] font-bold font-mono-num tabular-nums flex items-center justify-center shadow-sm">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            <MetallicButton3D
              type="button"
              onClick={() => (onOpenVipDeposit ? onOpenVipDeposit() : onNavigate('ADD_POINTS'))}
              aria-label={`Wallet balance ${user.balancePoints} points. Tap to open VIP Deposit.`}
              className="min-h-[44px] min-w-[92px] px-3 sm:px-3.5 shrink-0"
            >
              <Wallet className="w-4 h-4 shrink-0" strokeWidth={2.2} />
              <span className="font-mono-num tabular-nums text-sm font-extrabold tracking-tight whitespace-nowrap">
                ₹{user.balancePoints.toLocaleString('en-IN')}
              </span>
            </MetallicButton3D>
          </div>
        </header>

        {/* Scrollable Workspace (generous bottom clearance for mobile glass nav bar) */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 pt-3.5 sm:pt-4 pb-36 lg:pb-12">
          {children}
        </main>

        {/* Sticky 5-Tab Mobile Bottom Navigation Bar (Frosted Glass + Safe-Area Inset) */}
        <nav
          aria-label="Primary mobile navigation"
          className="pm-glass-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 z-30 pb-safe"
        >
          <div className="min-h-[68px] grid grid-cols-5 items-center px-1.5 pt-1">
            {bottomTabs.map((tab) => {
              const Icon = tab.icon;
              const active =
                activeRoute === tab.id ||
                (tab.id === 'WALLET' &&
                  (activeRoute === 'ADD_POINTS' || activeRoute === 'WITHDRAW')) ||
                (tab.id === 'HOME' && activeRoute === 'GAME_PLAY');

              if (tab.isCenter) {
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-label={tab.label}
                    onClick={() => onNavigate(tab.id)}
                    className="min-h-[52px] flex flex-col items-center justify-center gap-0.5"
                  >
                    <span
                      className={`w-12 h-11 pm-btn-3d pm-themed-btn flex items-center justify-center ${
                        active ? 'ring-2 ring-[var(--pm-accent-soft)]' : 'opacity-95'
                      }`}
                    >
                      <Icon className="w-5 h-5" strokeWidth={2.2} />
                    </span>
                  </button>
                );
              }

              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-label={tab.label}
                  onClick={() => onNavigate(tab.id)}
                  className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-all active:scale-95 ${
                    active ? 'text-[var(--pm-accent-bright)]' : 'text-[var(--pm-text-muted)]'
                  }`}
                >
                  <span
                    className={`w-9 h-7 rounded-lg flex items-center justify-center transition-colors ${
                      active ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]' : ''
                    }`}
                  >
                    <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.2 : 1.9} />
                  </span>
                  <span
                    className={`text-[11px] leading-normal truncate max-w-[68px] ${
                      active
                        ? 'font-bold text-[var(--pm-accent-bright)]'
                        : 'font-medium text-[var(--pm-text-secondary)]'
                    }`}
                  >
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
