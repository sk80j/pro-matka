import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { PublicAppearanceConfig } from '../shared/appearanceCatalog';
import { resolveBrandAssets } from '../lib/appearance';
import { usePWAInstall } from '../lib/usePWAInstall';
import { BrandImage } from './BrandImage';
import { Medallion3D, MetallicButton3D } from './Primitives3D';

export type PWAInstallModalMode = 'POST_LOGIN' | 'GUIDE';

interface PWAInstallModalProps {
  open: boolean;
  mode: PWAInstallModalMode;
  appearance?: PublicAppearanceConfig | null;
  onClose: () => void;
  onDismissPostLogin?: () => void;
}

export function PWAInstallModal({
  open,
  mode,
  appearance,
  onClose,
  onDismissPostLogin,
}: PWAInstallModalProps) {
  const { isStandalone, isInstalled, isIOS, isInstallable, promptInstall } = usePWAInstall();
  const [view, setView] = useState<PWAInstallModalMode>(mode);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (open) {
      setView(mode);
      setInstalling(false);
    }
  }, [open, mode]);

  // Strict standalone hiding: never render install modal if already installed or running standalone
  if (isStandalone || isInstalled) {
    return null;
  }

  const brand = resolveBrandAssets(appearance);

  const handleInstallNow = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        onClose();
        return;
      }
      if (outcome === 'dismissed') {
        onDismissPostLogin?.();
        onClose();
        return;
      }
      // beforeinstallprompt unsupported (e.g., iOS Safari or browser without native prompt)
      // Gracefully transition into clear manual "Add to Home Screen" instructions
      setView('GUIDE');
    } finally {
      setInstalling(false);
    }
  };

  const handleNotNow = () => {
    onDismissPostLogin?.();
    onClose();
  };

  const iosSteps = [
    {
      step: '1',
      icon: Share,
      title: 'Open Safari Share Menu',
      desc: 'Tap the Share icon at the bottom bar (iPhone) or top toolbar (iPad) of Safari.',
    },
    {
      step: '2',
      icon: PlusSquare,
      title: 'Select "Add to Home Screen"',
      desc: 'Scroll down the menu options and tap Add to Home Screen.',
    },
    {
      step: '3',
      icon: Smartphone,
      title: 'Confirm & Launch Standalone',
      desc: 'Tap Add in the top-right corner to install PRO MATKA directly on your home screen.',
    },
  ];

  const genericSteps = [
    {
      step: '1',
      icon: MoreVertical,
      title: 'Open Browser Menu',
      desc: 'Tap the three-dot browser menu or look for the Install icon in the address bar.',
    },
    {
      step: '2',
      icon: Download,
      title: 'Choose "Install App" or "Add to Home Screen"',
      desc: 'Select the install option from your browser menu to create the PRO MATKA app shortcut.',
    },
    {
      step: '3',
      icon: Smartphone,
      title: 'Confirm Installation',
      desc: 'Tap Install to open PRO MATKA in full-screen standalone mode with instant access.',
    },
  ];

  const steps = isIOS ? iosSteps : genericSteps;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="pwa-install-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pm-pwa-install-title"
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={handleNotNow}
        >
          <motion.div
            key="pwa-install-sheet"
            initial={{ opacity: 0, y: 36, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full sm:max-w-[420px] rounded-t-3xl sm:rounded-3xl overflow-hidden border border-[var(--pm-border-accent)] bg-[var(--pm-surface)]/95 backdrop-blur-2xl shadow-[0_24px_70px_-14px_rgba(0,0,0,0.75)] pb-safe"
          >
            {/* Top specular luxury gold highlight edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--pm-accent-bright)] to-transparent opacity-80"
            />
            {/* Ambient subtle corner glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-16 w-48 h-48 rounded-full bg-[var(--pm-accent)]/15 blur-3xl"
            />

            {/* Mobile sheet handle */}
            <div className="pt-3 pb-1 flex justify-center sm:hidden">
              <div className="w-11 h-1 rounded-full bg-[var(--pm-border-accent)]/70" />
            </div>

            <div className="relative p-5 sm:p-6">
              {/* Top close button */}
              <button
                type="button"
                aria-label="Close install dialog"
                onClick={handleNotNow}
                className="absolute top-3 right-3 sm:top-4 sm:right-4 w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl border border-[var(--pm-border)] bg-[var(--pm-surface-elevated)]/80 flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:border-[var(--pm-border-accent)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              {view === 'POST_LOGIN' ? (
                <div className="space-y-5">
                  {/* Emblem + Headline */}
                  <div className="flex items-start gap-3.5 pr-10">
                    <Medallion3D size="md" className="shrink-0">
                      <BrandImage
                        src={brand.inAppLogo}
                        alt="PRO MATKA Emblem"
                        className="w-full h-full object-cover"
                        fallbackType="logo"
                        isCustomUploaded={brand.isCustomInAppLogo}
                      />
                    </Medallion3D>
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--pm-accent-bright)]">
                        <Download className="w-3.5 h-3.5" />
                        Official Standalone App
                      </span>
                      <h2
                        id="pm-pwa-install-title"
                        className="mt-1 font-display text-lg sm:text-xl font-extrabold text-[var(--pm-text)] leading-snug"
                      >
                        Install PRO MATKA App for faster, uninterrupted access
                      </h2>
                    </div>
                  </div>

                  {/* Key Benefits Strip */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { icon: Zap, label: 'Instant Load' },
                      { icon: Smartphone, label: 'Full Screen' },
                      { icon: ShieldCheck, label: 'Direct Access' },
                    ].map((benefit) => {
                      const Icon = benefit.icon;
                      return (
                        <div
                          key={benefit.label}
                          className="rounded-2xl border border-[var(--pm-border)] bg-[var(--pm-surface-elevated)]/75 px-2.5 py-2.5 flex flex-col items-center justify-center text-center gap-1.5"
                        >
                          <span className="w-7 h-7 rounded-lg bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] flex items-center justify-center">
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <span className="text-[11px] font-semibold text-[var(--pm-text-secondary)] leading-tight">
                            {benefit.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-xs sm:text-sm text-[var(--pm-text-secondary)] leading-relaxed">
                    {isInstallable
                      ? 'Launch live markets, instant results, and your VIP wallet straight from your home screen with zero browser clutter.'
                      : 'Add PRO MATKA to your home screen for one-tap standalone access to live markets, results, and instant wallet actions.'}
                  </p>

                  {/* Primary & Secondary Actions */}
                  <div className="flex flex-col gap-2.5 pt-1">
                    <MetallicButton3D
                      type="button"
                      onClick={handleInstallNow}
                      disabled={installing}
                      className="w-full min-h-[48px] text-sm font-extrabold tracking-wide"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>{installing ? 'Opening Installer...' : 'Install Now'}</span>
                    </MetallicButton3D>

                    <button
                      type="button"
                      onClick={handleNotNow}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--pm-border)] bg-[var(--pm-surface-elevated)]/70 hover:bg-[var(--pm-bg-alt)] text-sm font-semibold text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)] transition-colors"
                    >
                      Not Now
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Manual Add to Home Screen Guide Header */}
                  <div className="flex items-center gap-3 pr-10">
                    <Medallion3D size="sm" className="shrink-0">
                      <BrandImage
                        src={brand.inAppLogo}
                        alt="PRO MATKA Emblem"
                        className="w-full h-full object-cover"
                        fallbackType="logo"
                        isCustomUploaded={brand.isCustomInAppLogo}
                      />
                    </Medallion3D>
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--pm-accent-bright)] block">
                        {isIOS ? 'iOS Safari Guide' : 'Add to Home Screen'}
                      </span>
                      <h2
                        id="pm-pwa-install-title"
                        className="font-display text-base sm:text-lg font-extrabold text-[var(--pm-text)] leading-snug"
                      >
                        Install PRO MATKA Manually
                      </h2>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--pm-text-secondary)] leading-relaxed">
                    {isIOS
                      ? 'Safari installs web apps directly through the Share menu. Follow these quick steps to add PRO MATKA to your home screen:'
                      : 'Your browser did not open the automatic install prompt. Follow these quick steps to add PRO MATKA to your home screen:'}
                  </p>

                  {/* Numbered Step Cards */}
                  <ol className="space-y-2.5">
                    {steps.map((item) => {
                      const StepIcon = item.icon;
                      return (
                        <li
                          key={item.step}
                          className="rounded-2xl border border-[var(--pm-border)] bg-[var(--pm-surface-elevated)]/80 p-3 flex items-start gap-3"
                        >
                          <div className="w-8 h-8 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] flex items-center justify-center shrink-0 mt-0.5">
                            <StepIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-sm font-bold text-[var(--pm-text)] leading-snug">
                              <span className="font-mono-num text-[var(--pm-accent-bright)] mr-1.5">
                                {item.step}.
                              </span>
                              {item.title}
                            </div>
                            <p className="text-xs text-[var(--pm-text-secondary)] mt-0.5 leading-relaxed">
                              {item.desc}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>

                  <div className="pt-1">
                    <MetallicButton3D
                      type="button"
                      onClick={onClose}
                      className="w-full min-h-[46px] text-sm font-extrabold"
                    >
                      <span>Got It</span>
                    </MetallicButton3D>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function OfflineIndicator() {
  const { isOnline } = usePWAInstall();

  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          key="pm-offline-banner"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.2 }}
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[80] max-w-[calc(100vw-2rem)]"
        >
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-full border border-[var(--pm-danger)]/50 bg-[var(--pm-surface)]/95 backdrop-blur-xl shadow-xl text-xs font-semibold text-[var(--pm-danger)]">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Offline Mode — Reconnecting to live markets</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
