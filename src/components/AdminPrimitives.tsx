import { createContext, useContext, useState, useCallback, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, ShieldAlert, Loader2 } from 'lucide-react';

export type AdminLang = 'en' | 'hi';

export type AdminButtonVariant = 'gold' | 'emerald' | 'crimson' | 'glass';
export type AdminButtonSize = 'sm' | 'md' | 'lg';

interface AdminButton3DProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AdminButtonVariant;
  size?: AdminButtonSize;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASS: Record<AdminButtonVariant, string> = {
  gold: 'pm-admin-btn-gold',
  emerald: 'pm-admin-btn-emerald',
  crimson: 'pm-admin-btn-crimson',
  glass: 'pm-admin-btn-glass',
};

const SIZE_CLASS: Record<AdminButtonSize, string> = {
  sm: 'min-h-[40px] px-3.5 text-xs',
  md: 'min-h-[44px] px-4 text-xs sm:text-sm',
  lg: 'min-h-[48px] px-5 text-sm',
};

/**
 * 3D Beveled Tactile Admin Button
 * - gold: Primary / Save / Publish
 * - emerald: Approve / Credit / Enable
 * - crimson: Reject / Block / Delete
 * - glass: Secondary / Filter / Preview (min 44px touch target)
 */
export function AdminButton3D({
  variant = 'gold',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...rest
}: AdminButton3DProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`${VARIANT_CLASS[variant]} ${SIZE_CLASS[size]} ${className}`.trim()}
      {...rest}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

export function AdminGlassCard({
  children,
  className = '',
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div
      className={`pm-admin-glass-card ${interactive ? 'pm-admin-glass-card-interactive' : ''} ${className}`.trim()}
    >
      {children}
    </div>
  );
}

export function AdminSectionSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading admin data">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="pm-admin-glass-card p-4 h-24">
            <div className="h-3 w-20 rounded bg-[var(--pm-border)]/70 mb-3" />
            <div className="h-6 w-28 rounded bg-[var(--pm-border-accent)]/60" />
          </div>
        ))}
      </div>
      <div className="pm-admin-glass-card p-5 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="h-11 rounded-xl bg-[var(--pm-border)]/50" />
        ))}
      </div>
    </div>
  );
}

export function AdminEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="pm-admin-glass-card px-6 py-10 flex flex-col items-center justify-center text-center">
      <div className="w-12 h-12 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] flex items-center justify-center mb-3.5">
        {icon}
      </div>
      <div className="font-display text-base font-semibold text-[var(--pm-text)]">{title}</div>
      <p className="mt-1.5 text-xs text-[var(--pm-text-muted)] max-w-md leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export interface AdminConfirmConfig {
  title: string;
  description: string;
  confirmLabel: string;
  variant?: 'gold' | 'emerald' | 'crimson';
  requireReason?: boolean;
  reasonPlaceholder?: string;
  minReasonLength?: number;
  summary?: ReactNode;
  onConfirm: (reason: string) => Promise<void> | void;
}

export function AdminConfirmModal({
  config,
  onClose,
}: {
  config: AdminConfirmConfig | null;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!config) return null;
  const minLen = config.minReasonLength ?? 4;

  const handleConfirm = async () => {
    const trimmed = reason.trim();
    if (config.requireReason && trimmed.length < minLen) {
      setError(`Please enter a clear reason (at least ${minLen} characters).`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await config.onConfirm(trimmed);
      setReason('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pm-admin-confirm-title"
    >
      <div className="pm-admin-glass-card w-full max-w-md p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                config.variant === 'crimson'
                  ? 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
                  : config.variant === 'emerald'
                  ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                  : 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]'
              }`}
            >
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h3 id="pm-admin-confirm-title" className="font-display text-lg font-semibold text-[var(--pm-text)]">
              {config.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close confirmation dialog"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-accent-soft)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[var(--pm-text-secondary)] leading-relaxed">{config.description}</p>

        {config.summary && (
          <div className="rounded-xl bg-[var(--pm-input)]/80 border border-[var(--pm-border)] p-3.5 text-xs">
            {config.summary}
          </div>
        )}

        {config.requireReason && (
          <div>
            <label className="block text-xs font-semibold text-[var(--pm-text-secondary)] mb-1.5">
              Mandatory Audit Reason
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={config.reasonPlaceholder || 'Explain why this action is being performed...'}
              className="w-full p-3 rounded-xl pm-admin-input text-xs sm:text-sm"
            />
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 px-3.5 py-2.5 text-xs text-[var(--pm-danger)]">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <AdminButton3D variant="glass" size="md" onClick={onClose} disabled={submitting}>
            Cancel
          </AdminButton3D>
          <AdminButton3D
            variant={config.variant || 'gold'}
            size="md"
            loading={submitting}
            onClick={handleConfirm}
          >
            {config.confirmLabel}
          </AdminButton3D>
        </div>
      </div>
    </div>
  );
}

export interface AdminToastItem {
  id: number;
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface AdminToastContextValue {
  pushToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  adminLang: AdminLang;
  setAdminLang: (lang: AdminLang) => void;
}

const AdminToastContext = createContext<AdminToastContextValue>({
  pushToast: () => {},
  adminLang: 'en',
  setAdminLang: () => {},
});

export function AdminFeedbackProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [toasts, setToasts] = useState<AdminToastItem[]>([]);
  const [adminLang, setAdminLang] = useState<AdminLang>('en');

  const pushToast = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismiss = (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id));

  return (
    <AdminToastContext.Provider value={{ pushToast, adminLang, setAdminLang }}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto pm-admin-glass-card px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm shadow-2xl border ${
              t.tone === 'success'
                ? 'border-[var(--pm-success)]/50 text-[var(--pm-text)]'
                : t.tone === 'error'
                ? 'border-[var(--pm-danger)]/55 text-[var(--pm-text)]'
                : 'border-[var(--pm-border-accent)] text-[var(--pm-text)]'
            }`}
          >
            {t.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--pm-success)] shrink-0 mt-0.5" />
            ) : t.tone === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-[var(--pm-danger)] shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-[var(--pm-accent-bright)] shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss toast"
              className="text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </AdminToastContext.Provider>
  );
}

export function useAdminFeedback() {
  return useContext(AdminToastContext);
}

const ADMIN_COPY: Record<AdminLang, Record<string, string>> = {
  en: {
    commandCenter: 'Super Admin Command Center',
    adminConsole: 'Admin Command Center',
    playerApp: 'Player App',
    signOut: 'Sign Out',
    collapseSidebar: 'Collapse sidebar',
    expandSidebar: 'Expand sidebar',
    overview: 'Overview & Analytics',
    superOverview: 'Executive Overview',
    adminsAlloc: 'Admins & Allocations',
    platformConfig: 'Platform & API Sync',
    myWorkspace: 'Referral & Limits',
    usersWallet: 'Users & Wallets',
    addPoints: 'Quick Credit Points',
    marketsControl: 'Markets & Starline',
    galiDisawar: 'Gali Disawar (GL-DS)',
    gameRates: 'Game Rates',
    bidsExposure: 'Bids & Exposure',
    resultsSettle: 'Results & Settlement',
    upiPayments: 'UPI, Deposits & Payouts',
    appLogo: 'App Logo',
    appearance: '10-Theme Studio',
    broadcasts: 'Notifications & Broadcasts',
    cmsSettings: 'Content & Support CMS',
    staffRbac: 'Staff & RBAC',
    auditLogs: 'Immutable Audit Logs',
  },
  hi: {
    commandCenter: 'सुपर एडमिन कमांड सेंटर',
    adminConsole: 'एडमिन कमांड सेंटर',
    playerApp: 'प्लेयर ऐप',
    signOut: 'लॉग आउट',
    collapseSidebar: 'साइडबार छोटा करें',
    expandSidebar: 'साइडबार बड़ा करें',
    overview: 'ओवरव्यू और एनालिटिक्स',
    superOverview: 'सुपर एडमिन ओवरव्यू',
    adminsAlloc: 'एडमिन और पॉइंट आवंटन',
    platformConfig: 'प्लेटफ़ॉर्म व रिजल्ट API',
    myWorkspace: 'रेफरल और लिमिट्स',
    usersWallet: 'यूज़र और वॉलेट',
    addPoints: 'क्विक पॉइंट क्रेडिट',
    marketsControl: 'मार्केट और स्टारलाइन',
    galiDisawar: 'गली दिसावर (GL-DS)',
    gameRates: 'गेम रेट्स',
    bidsExposure: 'बिड्स और नंबर लोड',
    resultsSettle: 'रिजल्ट व सेटलमेंट',
    upiPayments: 'UPI, डिपॉज़िट व विड्रॉल',
    appLogo: 'ऐप लोगो',
    appearance: '10-थीम स्टूडियो',
    broadcasts: 'नोटिफिकेशन व ब्रॉडकास्ट',
    cmsSettings: 'वेबसाइट कंटेंट व सपोर्ट CMS',
    staffRbac: 'स्टाफ और परमिशन (RBAC)',
    auditLogs: 'ऑडिट लॉग्स व एक्सपोर्ट',
  },
};

export function useAdminCopy() {
  const { adminLang } = useAdminFeedback();
  return (key: string) => ADMIN_COPY[adminLang]?.[key] || ADMIN_COPY.en[key] || key;
}
