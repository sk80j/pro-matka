import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Clock,
  ExternalLink,
  Check,
  ShieldCheck,
  RefreshCw,
  Copy,
  Upload,
  Image as ImageIcon,
  X,
  QrCode,
  Wallet,
  PlusCircle,
  ArrowDownToLine,
  Landmark,
  History,
  Receipt,
  BookOpen,
  Trophy,
  Percent,
  Sparkles,
  Moon,
  User,
  Bell,
  Globe,
  Headphones,
  MessageCircle,
  Send,
  Play,
  Lock,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
} from 'lucide-react';
import {
  apiRequest,
  fetchAuthenticatedImageUrl,
  type BetRecord,
  type DepositRecord,
  type GameRateRow,
  type LedgerEntry,
  type MarketItem,
  type PlayerNotificationPreferences,
  type PlayerUser,
  type PublicConfig,
  type WithdrawalRecord,
} from '../lib/api';
import { formatHHMM12, isGaliDisawarMarketIdentity, type MarketBlockReason } from '../shared/matkaRules';
import { getMarketStatusText } from '../lib/blockedFeedback';
import { useTranslations } from '../i18n/translations';
import {
  enableBrowserPushNotifications,
  disableBrowserPushNotifications,
  getBrowserNotificationPermission,
  isWebPushSupported,
} from '../lib/pushNotifications';
import { GaliDisawarPlay } from './GaliDisawarPlay';
import { BidsSkeleton, PassbookSkeleton } from './Skeletons';
import { Card3D, MetallicButton3D, NumericTile3D } from './Primitives3D';

// 1. WALLET VIEW (Add Funds, Withdraw, Bank Details, History)
export function WalletView({
  user,
  config,
  lang,
  initialTab = 'ADD',
  refreshNonce = 0,
  onOpenVipDeposit,
  onUserUpdated,
}: {
  user: PlayerUser;
  config: PublicConfig | null;
  lang: string;
  initialTab?: 'ADD' | 'WITHDRAW' | 'BANK' | 'HISTORY';
  refreshNonce?: number;
  onOpenVipDeposit?: () => void;
  onUserUpdated: (user: PlayerUser) => void;
}) {
  const t = useTranslations(lang);
  const [tab, setTab] = useState<'ADD' | 'WITHDRAW' | 'BANK' | 'HISTORY'>(initialTab);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [adminCredits, setAdminCredits] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Add Funds form (3-Step Manual UPI / QR)
  const minDeposit = config?.minDepositPoints ?? 200;
  const suggested = config?.suggestedDeposits ?? [200, 500, 1000, 2000];
  const [depositStep, setDepositStep] = useState<1 | 2 | 3>(1);
  const [depositAmt, setDepositAmt] = useState<string>(String(suggested[0] || minDeposit));
  const [utrNumber, setUtrNumber] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [screenshotName, setScreenshotName] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [depLoading, setDepLoading] = useState(false);
  const [depFeedback, setDepFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Screenshot lightbox preview for player deposit history
  const [previewReceipt, setPreviewReceipt] = useState<{ title: string; url: string } | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Withdraw form
  const minWithdraw = config?.minWithdrawalPoints ?? 500;
  const [withdrawAmt, setWithdrawAmt] = useState<string>(String(minWithdraw));
  const [wdrLoading, setWdrLoading] = useState(false);
  const [wdrFeedback, setWdrFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Bank Details form
  const [holderName, setHolderName] = useState(user.bankDetails.holderName || user.name);
  const [bankName, setBankName] = useState(user.bankDetails.bankName || '');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState(user.bankDetails.ifsc || '');
  const [upiId, setUpiId] = useState(user.bankDetails.upiId || '');
  const [bankLoading, setBankLoading] = useState(false);
  const [bankFeedback, setBankFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadWallet = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{
        user: PlayerUser;
        deposits: DepositRecord[];
        withdrawals: WithdrawalRecord[];
        ledger?: LedgerEntry[];
      }>('/api/wallet/summary', { auth: 'player' });
      onUserUpdated(data.user);
      setDeposits(data.deposits);
      setWithdrawals(data.withdrawals);
      setAdminCredits((data.ledger || []).filter((entry) => entry.entry_type === 'ADMIN_CREDIT'));
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }, [onUserUpdated]);

  useEffect(() => {
    loadWallet();
  }, [loadWallet, refreshNonce]);

  useEffect(() => {
    return () => {
      if (previewReceipt?.url) {
        URL.revokeObjectURL(previewReceipt.url);
      }
    };
  }, [previewReceipt]);

  const handleCopyUpi = async () => {
    const id = config?.manualUpi?.upiId;
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const handleScreenshotSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDepFeedback(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setDepFeedback({ type: 'err', text: 'Only PNG, JPEG, or WebP payment screenshots are allowed.' });
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setDepFeedback({ type: 'err', text: 'Screenshot file is too large (maximum 5 MB).' });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotDataUrl(reader.result);
        setScreenshotName(file.name);
      }
    };
    reader.onerror = () => {
      setDepFeedback({ type: 'err', text: 'Could not read the selected image file.' });
    };
    reader.readAsDataURL(file);
  };

  const handleClearScreenshot = () => {
    setScreenshotDataUrl(null);
    setScreenshotName('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleOpenReceiptPreview = async (deposit: DepositRecord) => {
    setPreviewError(null);
    setPreviewLoadingId(deposit.id);
    try {
      const objectUrl = await fetchAuthenticatedImageUrl(
        `/api/wallet/deposits/${deposit.id}/screenshot`,
        'player'
      );
      if (previewReceipt?.url) {
        URL.revokeObjectURL(previewReceipt.url);
      }
      setPreviewReceipt({
        title: `${deposit.reference_id} · UTR ${deposit.utr_number || deposit.utr_or_note || 'N/A'}`,
        url: objectUrl,
      });
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Unable to load payment screenshot.');
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleCloseReceiptPreview = () => {
    if (previewReceipt?.url) {
      URL.revokeObjectURL(previewReceipt.url);
    }
    setPreviewReceipt(null);
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepFeedback(null);

    const cleanedUtr = utrNumber.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,32}$/.test(cleanedUtr)) {
      setDepFeedback({
        type: 'err',
        text: 'Enter a valid UTR / Transaction ID (6 to 32 letters or numbers, no spaces).',
      });
      return;
    }

    setDepLoading(true);
    try {
      const res = await apiRequest<{
        referenceId: string;
        provider: string;
        status: string;
        utrNumber: string;
        message: string;
      }>('/api/wallet/deposit/initiate', {
        method: 'POST',
        auth: 'player',
        body: {
          amountPoints: Number(depositAmt),
          utrNumber: cleanedUtr,
          paymentChannel: 'MANUAL_UPI',
          screenshotDataUrl: screenshotDataUrl || undefined,
        },
      });

      setDepFeedback({
        type: 'ok',
        text: `${res.message} Reference ID: ${res.referenceId} · UTR: ${res.utrNumber}`,
      });
      setUtrNumber('');
      handleClearScreenshot();
      setDepositStep(1);
      await loadWallet();
    } catch (err) {
      setDepFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Deposit submission failed.' });
    } finally {
      setDepLoading(false);
    }
  };

  const handleDepositNextFromStep2 = () => {
    setDepFeedback(null);
    const amtNum = Number(depositAmt);
    if (!Number.isFinite(amtNum) || amtNum < minDeposit) {
      setDepFeedback({
        type: 'err',
        text: `Minimum deposit amount is ₹${minDeposit.toLocaleString('en-IN')}.`,
      });
      return;
    }
    const cleanedUtr = utrNumber.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,32}$/.test(cleanedUtr)) {
      setDepFeedback({
        type: 'err',
        text: 'Enter a valid UTR / Transaction ID (6 to 32 letters or numbers, no spaces).',
      });
      return;
    }
    setDepositStep(3);
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdrFeedback(null);
    setWdrLoading(true);
    try {
      const res = await apiRequest<{ referenceId: string; message: string }>('/api/wallet/withdraw', {
        method: 'POST',
        auth: 'player',
        body: { amountPoints: Number(withdrawAmt) },
      });
      setWdrFeedback({ type: 'ok', text: `${res.message} Reference ID: ${res.referenceId}` });
      await loadWallet();
    } catch (err) {
      setWdrFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Withdrawal failed.' });
    } finally {
      setWdrLoading(false);
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setBankFeedback(null);
    setBankLoading(true);
    try {
      const res = await apiRequest<{ user: PlayerUser }>('/api/wallet/bank', {
        method: 'PUT',
        auth: 'player',
        body: { holderName, bankName, accountNumber, ifsc, upiId },
      });
      onUserUpdated(res.user);
      setAccountNumber('');
      setBankFeedback({ type: 'ok', text: 'Bank details updated securely on the server.' });
    } catch (err) {
      setBankFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not save bank details.' });
    } finally {
      setBankLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Wallet Header Balance Card */}
      <Card3D maxTilt={3.8} className="rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0 shadow-inner">
              <Wallet className="w-7 h-7" />
            </div>
            <div>
              <div className="text-xs font-medium text-[var(--pm-text-muted)] leading-normal">
                {(user.heldPoints || 0) > 0 ? 'Available Points' : t('balance')}
              </div>
              <div className="mt-0.5 font-mono-num tabular-nums text-3xl sm:text-4xl font-bold text-[var(--pm-text)]">
                ₹{(user.availableBalancePoints ?? user.balancePoints).toLocaleString('en-IN')}{' '}
                <span className="text-sm font-semibold text-[var(--pm-accent)]">{t('points')}</span>
              </div>
              {(user.heldPoints || 0) > 0 && (
                <div className="mt-1 text-xs font-mono-num tabular-nums text-[var(--pm-accent-bright)]">
                  Held (Pending Withdrawal): ₹{(user.heldPoints || 0).toLocaleString('en-IN')} · Total Ledger: ₹
                  {user.balancePoints.toLocaleString('en-IN')}
                </div>
              )}
              <div className="mt-1 text-xs text-[var(--pm-text-muted)] flex flex-wrap items-center gap-2">
                <span className="font-mono-num tabular-nums">{t('userId')}: {user.publicId}</span>
                <span>·</span>
                <span>Server-backed atomic ledger</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={loadWallet}
            disabled={loading}
            className="min-h-[44px] px-4 pm-tile-3d text-xs font-semibold text-[var(--pm-text)] inline-flex items-center gap-2 self-start sm:self-center disabled:opacity-60"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </Card3D>

      {/* Segmented Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)]">
        {(
          [
            { id: 'ADD', label: t('addFunds'), Icon: PlusCircle },
            { id: 'WITHDRAW', label: t('withdraw'), Icon: ArrowDownToLine },
            { id: 'BANK', label: t('bankDetails'), Icon: Landmark },
            { id: 'HISTORY', label: t('history'), Icon: History },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          const TabIcon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] px-3 pm-themed-btn text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap leading-normal ${
                active
                  ? 'bg-[var(--pm-surface)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)] shadow-sm'
                  : 'text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] border border-transparent'
              }`}
            >
              <TabIcon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ADD FUNDS TAB — Luxury VIP Modal Launcher + 3-Step Fallback */}
      {tab === 'ADD' && (
        <div className="luxury-card rounded-2xl p-5 sm:p-6 max-w-2xl space-y-5">
          {onOpenVipDeposit && (
            <div
              style={{
                background:
                  'radial-gradient(100% 90% at 100% 0%, rgba(201, 169, 106, 0.18) 0%, transparent 60%), #0C0E14',
              }}
              className="rounded-2xl border border-[#C9A96A]/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#C9A96A]">
                  Instant Paytm &amp; Google Pay · Live QR Generator
                </div>
                <h3 className="font-display text-lg font-bold text-[#F6EFE0] leading-snug">
                  VIP Instant UPI Deposit
                </h3>
                <p className="text-xs text-[#98A2B3] leading-relaxed">
                  Launch Paytm or Google Pay with pre-filled amount, scan a live dynamic QR, and submit your 12-digit UTR directly to our immutable admin audit ledger.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenVipDeposit}
                className="min-h-[48px] px-5 rounded-xl bg-gradient-to-b from-[#E3C68A] to-[#B08A46] text-[#0B0D10] text-sm font-extrabold whitespace-nowrap shadow-[0_10px_24px_-10px_rgba(201,169,106,0.55)] hover:brightness-105 active:translate-y-[1px] transition-all inline-flex items-center justify-center gap-2 shrink-0"
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <span>Open VIP Deposit</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--pm-text)] leading-normal">{t('addFunds')}</h2>
              <p className="text-xs text-[var(--pm-text-muted)] leading-normal">
                {t('minimumDeposit')}:{' '}
                <span className="font-mono-num tabular-nums font-semibold text-[var(--pm-accent-bright)]">
                  ₹{minDeposit.toLocaleString('en-IN')}
                </span>{' '}
                · Manual UPI / QR Transfer (Admin Verified)
              </p>
            </div>
          </div>

          {/* 3-Step Progress Stepper */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { step: 1 as const, title: '1. Pay UPI / QR' },
                { step: 2 as const, title: '2. Amount & UTR' },
                { step: 3 as const, title: '3. Screenshot' },
              ]
            ).map((s) => {
              const isCurrent = depositStep === s.step;
              const isCompleted = depositStep > s.step;
              return (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => {
                    setDepFeedback(null);
                    setDepositStep(s.step);
                  }}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-all flex items-center gap-2 ${
                    isCurrent
                      ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                      : isCompleted
                      ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                      : 'bg-[var(--pm-bg-alt)] border-[var(--pm-border)] text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <span className="w-5 h-5 rounded-full border border-current flex items-center justify-center font-mono-num text-[11px] font-bold shrink-0">
                      {s.step}
                    </span>
                  )}
                  <span className="text-[11px] sm:text-xs font-semibold truncate leading-normal">
                    {s.title.replace(/^\d+\.\s*/, '')}
                  </span>
                </button>
              );
            })}
          </div>

          {depFeedback && (
            <div
              className={`rounded-xl px-4 py-3 text-xs border leading-normal ${
                depFeedback.type === 'ok'
                  ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                  : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
              }`}
            >
              {depFeedback.text}
            </div>
          )}

          {config?.featureFlags?.depositsEnabled === false && (
            <div className="rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 px-4 py-3 text-xs text-[var(--pm-danger)] leading-normal">
              Deposits are temporarily paused by platform administration. Please check back later.
            </div>
          )}

          {/* STEP 1: Pay via Official UPI / High-Contrast Pure White QR Container */}
          {depositStep === 1 && (
            <div className="space-y-4">
              {config?.manualUpi?.configured ? (
                <div className="rounded-2xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border-accent)] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--pm-accent-bright)]">
                      <QrCode className="w-4 h-4" />
                      <span>Step 1 · Scan &amp; Pay via Official UPI</span>
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--pm-text-secondary)]">
                      {config.manualUpi.payeeName || 'PRO MATKA'}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
                    {config.manualUpi.hasQrImage && config.manualUpi.qrImageUrl && (
                      /* Always pure white high-contrast padded container across ALL themes */
                      <div className="shrink-0 bg-[#FFFFFF] text-[#111827] rounded-2xl p-4 shadow-lg ring-1 ring-black/15 flex flex-col items-center gap-2">
                        <img
                          src={config.manualUpi.qrImageUrl}
                          alt="Official PRO MATKA UPI QR Code"
                          referrerPolicy="no-referrer"
                          className="w-44 h-44 sm:w-48 sm:h-48 object-contain bg-[#FFFFFF]"
                        />
                        <span className="text-[11px] font-semibold text-[#111827] tracking-wide">
                          Scan with any UPI App
                        </span>
                      </div>
                    )}

                    <div className="flex-1 w-full space-y-3">
                      {config.manualUpi.upiId && (
                        <div className="rounded-xl bg-[var(--pm-surface)] border border-[var(--pm-border)] p-3.5 space-y-2">
                          <div className="text-[11px] font-medium text-[var(--pm-text-muted)]">Official UPI ID</div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-num tabular-nums text-sm sm:text-base font-semibold text-[var(--pm-text)] break-all">
                              {config.manualUpi.upiId}
                            </span>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              className="shrink-0 min-h-[44px] px-3.5 pm-themed-btn bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              {copiedUpi ? <Check className="w-4 h-4 text-[var(--pm-success)]" /> : <Copy className="w-4 h-4" />}
                              <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {config.manualUpi.instructions && (
                        <p className="text-xs text-[var(--pm-text-secondary)] leading-relaxed">
                          {config.manualUpi.instructions}
                        </p>
                      )}

                      <div className="rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] px-3.5 py-2.5 text-[11px] text-[var(--pm-text)] leading-normal">
                        Funds are <strong className="text-[var(--pm-accent-bright)]">not</strong> added immediately. After
                        completing payment, submit your UTR and screenshot for admin verification.
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 p-4 text-xs text-[var(--pm-danger)] space-y-1">
                  <div className="font-semibold">Manual UPI / QR Details Not Configured Yet</div>
                  <p className="opacity-90 leading-normal">
                    Deposits are temporarily paused until an administrator sets the official UPI ID or QR code in the Admin
                    Panel.
                  </p>
                </div>
              )}

              <MetallicButton3D
                type="button"
                disabled={!config?.manualUpi?.configured || config?.featureFlags?.depositsEnabled === false}
                onClick={() => {
                  setDepFeedback(null);
                  setDepositStep(2);
                }}
                className="w-full min-h-[48px] text-sm"
              >
                <span>I Have Paid · Continue to Amount &amp; UTR</span>
                <ChevronRight className="w-4 h-4" />
              </MetallicButton3D>
            </div>
          )}

          {/* STEP 2: Enter Paid Amount & 12-Digit UTR */}
          {depositStep === 2 && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-[var(--pm-accent-bright)]">
                  Step 2 · Enter Paid Amount &amp; 12-Digit UTR
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {suggested.map((amt) => (
                    <NumericTile3D
                      key={amt}
                      selected={Number(depositAmt) === amt}
                      onClick={() => setDepositAmt(String(amt))}
                      className="min-h-[44px] text-sm font-semibold"
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </NumericTile3D>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                  Amount Paid (Points / ₹)
                </label>
                <input
                  type="number"
                  required
                  min={minDeposit}
                  max={500000}
                  value={depositAmt}
                  onChange={(e) => setDepositAmt(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-lg font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                  UTR / Transaction ID <span className="text-[var(--pm-danger)]">*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={6}
                  maxLength={32}
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="e.g. 423198765432 (12-digit UPI UTR)"
                  className="w-full h-12 px-4 rounded-xl pm-input font-mono-num tabular-nums text-sm"
                />
                <p className="mt-1 text-[11px] text-[var(--pm-text-muted)] leading-normal">
                  Copy the exact 12-digit UTR / Ref No. from your UPI app receipt. Duplicate UTRs are rejected.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setDepFeedback(null);
                    setDepositStep(1);
                  }}
                  className="min-h-[48px] pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-sm font-semibold text-[var(--pm-text-secondary)] inline-flex items-center justify-center gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Back to QR</span>
                </button>
                <MetallicButton3D
                  type="button"
                  onClick={handleDepositNextFromStep2}
                  className="min-h-[48px] text-sm"
                >
                  <span>Upload Screenshot</span>
                  <ChevronRight className="w-4 h-4" />
                </MetallicButton3D>
              </div>
            </div>
          )}

          {/* STEP 3: Upload Payment Screenshot & Submit */}
          {depositStep === 3 && (
            <form onSubmit={handleDepositSubmit} className="space-y-4">
              <div className="rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-3.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="text-[var(--pm-text-muted)]">Amount &amp; UTR Summary</div>
                  <div className="font-mono-num tabular-nums font-bold text-[var(--pm-text)] mt-0.5">
                    ₹{Number(depositAmt || 0).toLocaleString('en-IN')} · UTR {utrNumber || 'Not set'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDepositStep(2)}
                  className="min-h-[40px] px-3 rounded-lg bg-[var(--pm-surface)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-accent-bright)] shrink-0"
                >
                  Edit
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                  Step 3 · Upload Payment Screenshot <span className="text-[var(--pm-text-muted)] font-normal">(Optional)</span>
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleScreenshotSelect}
                  className="hidden"
                  id="deposit-screenshot-input"
                />
                {!screenshotDataUrl ? (
                  <label
                    htmlFor="deposit-screenshot-input"
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--pm-border-accent)] bg-[var(--pm-bg-alt)] px-4 py-8 text-center cursor-pointer hover:border-[var(--pm-accent)] transition-colors"
                  >
                    <Upload className="w-6 h-6 text-[var(--pm-accent)]" />
                    <div className="text-xs font-semibold text-[var(--pm-text)]">Tap to upload payment screenshot</div>
                    <div className="text-[11px] text-[var(--pm-text-muted)]">PNG, JPEG, or WebP · Max 5 MB</div>
                  </label>
                ) : (
                  <div className="rounded-2xl bg-[var(--pm-bg-alt)] border border-[var(--pm-success)]/40 p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ImageIcon className="w-4 h-4 text-[var(--pm-success)] shrink-0" />
                        <span className="text-xs text-[var(--pm-text)] truncate">{screenshotName || 'Payment screenshot'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearScreenshot}
                        className="min-h-[40px] px-3 rounded-lg bg-[var(--pm-danger-soft)] text-xs font-medium text-[var(--pm-danger)] inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                    <img
                      src={screenshotDataUrl}
                      alt="Selected payment receipt preview"
                      className="max-h-56 w-auto mx-auto rounded-xl border border-[var(--pm-border)] object-contain"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setDepFeedback(null);
                    setDepositStep(2);
                  }}
                  className="min-h-[48px] pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-sm font-semibold text-[var(--pm-text-secondary)] inline-flex items-center justify-center gap-1.5"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>
                <MetallicButton3D
                  type="submit"
                  disabled={depLoading || !config?.manualUpi?.configured || config?.featureFlags?.depositsEnabled === false}
                  className="sm:col-span-2 min-h-[48px] text-sm"
                >
                  {depLoading ? 'Submitting for Verification...' : 'Submit Payment for Admin Review'}
                </MetallicButton3D>
              </div>
            </form>
          )}
        </div>
      )}

      {/* WITHDRAW TAB */}
      {tab === 'WITHDRAW' && (
        <div className="luxury-card rounded-2xl p-5 sm:p-6 max-w-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
              <ArrowDownToLine className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--pm-text)] leading-normal">{t('withdrawFunds')}</h2>
              <p className="text-xs text-[var(--pm-text-muted)] leading-normal">
                {t('minimumWithdrawal')}:{' '}
                <span className="font-mono-num tabular-nums font-semibold text-[var(--pm-accent-bright)]">
                  ₹{minWithdraw.toLocaleString('en-IN')}
                </span>{' '}
                · Reviewed by Finance team
              </p>
            </div>
          </div>

          {!user.bankDetails.hasBankDetails ? (
            <div className="rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] p-4 text-xs text-[var(--pm-text)] space-y-3">
              <p className="leading-normal">You need saved bank details on file before requesting a withdrawal.</p>
              <button
                type="button"
                onClick={() => setTab('BANK')}
                className="min-h-[44px] px-4 pm-themed-btn gold-surface-btn text-xs font-semibold"
              >
                Add Bank Details
              </button>
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-4 text-xs space-y-1">
                <div className="text-[var(--pm-text-muted)]">Destination Bank Account</div>
                <div className="text-sm font-semibold text-[var(--pm-text)]">{user.bankDetails.holderName}</div>
                <div className="font-mono-num text-[var(--pm-text-secondary)]">
                  {user.bankDetails.bankName} · {user.bankDetails.accountNumberMasked} · {user.bankDetails.ifsc}
                </div>
                {user.bankDetails.upiId && (
                  <div className="font-mono-num text-[var(--pm-text-muted)]">UPI: {user.bankDetails.upiId}</div>
                )}
              </div>

              <form onSubmit={handleWithdrawSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                    Withdrawal Points (Available:{' '}
                    {(user.availableBalancePoints ?? user.balancePoints).toLocaleString('en-IN')} pts)
                  </label>
                  <input
                    type="number"
                    required
                    min={minWithdraw}
                    max={user.availableBalancePoints ?? user.balancePoints}
                    value={withdrawAmt}
                    onChange={(e) => setWithdrawAmt(e.target.value)}
                    className="w-full h-12 px-4 rounded-xl pm-input font-mono-num text-lg"
                  />
                  <p className="mt-1 text-[11px] text-[var(--pm-text-muted)]">
                    Requested points are reserved on hold until approved or declined by Admin.
                  </p>
                </div>

                {config?.featureFlags?.withdrawalsEnabled === false && (
                  <div className="rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 px-4 py-3 text-xs text-[var(--pm-danger)]">
                    Withdrawals are temporarily paused by platform administration.
                  </div>
                )}

                {wdrFeedback && (
                  <div
                    className={`rounded-xl px-4 py-3 text-xs border ${
                      wdrFeedback.type === 'ok'
                        ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                        : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
                    }`}
                  >
                    {wdrFeedback.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={wdrLoading || config?.featureFlags?.withdrawalsEnabled === false}
                  className="w-full h-12 pm-themed-btn gold-surface-btn font-semibold text-sm disabled:opacity-60"
                >
                  {wdrLoading ? 'Submitting...' : 'Submit Withdrawal Request'}
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* BANK DETAILS TAB */}
      {tab === 'BANK' && (
        <div className="luxury-card rounded-2xl p-5 sm:p-6 max-w-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--pm-text)] leading-normal">{t('bankDetails')}</h2>
              <p className="text-xs text-[var(--pm-text-muted)] leading-normal">
                Used exclusively for verified withdrawal payouts. Account numbers are masked in display views.
              </p>
            </div>
          </div>

          {user.bankDetails.hasBankDetails && (
            <div className="rounded-xl bg-[var(--pm-success-soft)] border border-[var(--pm-success)]/35 p-3.5 text-xs text-[var(--pm-success)] font-medium">
              Saved on file: {user.bankDetails.bankName} ({user.bankDetails.accountNumberMasked}) · IFSC {user.bankDetails.ifsc}
            </div>
          )}

          <form onSubmit={handleSaveBank} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                  Account Holder Name
                </label>
                <input
                  type="text"
                  required
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl pm-input text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                  Bank Name
                </label>
                <input
                  type="text"
                  required
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="HDFC Bank / SBI / ICICI"
                  className="w-full h-12 px-4 rounded-xl pm-input text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                  Account Number (9–18 digits)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 18))}
                  placeholder="Enter full account number"
                  className="w-full h-12 px-4 rounded-xl pm-input font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                  IFSC Code
                </label>
                <input
                  type="text"
                  required
                  maxLength={11}
                  value={ifsc}
                  onChange={(e) => setIfsc(e.target.value.toUpperCase().slice(0, 11))}
                  placeholder="HDFC0001234"
                  className="w-full h-12 px-4 rounded-xl pm-input font-mono-num text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">
                UPI ID (Optional)
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="name@okhdfcbank"
                className="w-full h-12 px-4 rounded-xl pm-input text-sm"
              />
            </div>

            {bankFeedback && (
              <div
                className={`rounded-xl px-4 py-3 text-xs border ${
                  bankFeedback.type === 'ok'
                    ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                    : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
                }`}
              >
                {bankFeedback.text}
              </div>
            )}

            <button
              type="submit"
              disabled={bankLoading}
              className="h-12 px-6 pm-themed-btn gold-surface-btn font-semibold text-sm disabled:opacity-60"
            >
              {bankLoading ? 'Saving...' : 'Save Bank Details'}
            </button>
          </form>
        </div>
      )}

      {/* HISTORY TAB (Deposits & Withdrawals with status, reference ID & admin reason) */}
      {tab === 'HISTORY' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="luxury-card rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">Deposit History</h3>
            {previewError && (
              <div className="rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 px-3 py-2 text-xs text-[var(--pm-danger)]">
                {previewError}
              </div>
            )}
            {deposits.length === 0 ? (
              <p className="text-xs text-[var(--pm-text-muted)] py-6 text-center">{t('noRecords')}</p>
            ) : (
              <div className="divide-y divide-[var(--pm-border)]">
                {deposits.map((d) => {
                  const statusLabel =
                    d.status === 'COMPLETED'
                      ? 'Approved'
                      : d.status === 'DECLINED' || d.status === 'FAILED'
                      ? 'Rejected'
                      : 'Pending';
                  const isRejected = statusLabel === 'Rejected';
                  return (
                    <div key={d.id} className="py-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-sm font-semibold text-[var(--pm-text)]">
                          +{d.amount_points.toLocaleString('en-IN')} pts
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            statusLabel === 'Approved'
                              ? 'text-[var(--pm-success)]'
                              : isRejected
                              ? 'text-[var(--pm-danger)]'
                              : 'text-[var(--pm-accent)]'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--pm-text-muted)] font-mono-num">
                        {d.reference_id} ·{' '}
                        {d.payment_channel === 'PAYTM'
                          ? 'Paytm UPI'
                          : d.payment_channel === 'GPAY'
                          ? 'Google Pay'
                          : d.payment_channel === 'UPI_QR'
                          ? 'Dynamic UPI QR'
                          : d.provider.replace(/_/g, ' ')}{' '}
                        · {d.created_at}
                      </div>
                      {(d.utr_number || d.utr_or_note) && (
                        <div className="text-xs font-mono-num text-[var(--pm-text-secondary)]">
                          UTR: <span className="text-[var(--pm-accent-bright)] font-semibold">{d.utr_number || d.utr_or_note}</span>
                        </div>
                      )}
                      {d.ledger_reference_id && statusLabel === 'Approved' && (
                        <div className="text-[11px] font-mono-num text-[var(--pm-success)]">
                          Ledger Ref: {d.ledger_reference_id}
                        </div>
                      )}
                      {d.admin_reason && (
                        <div
                          className={`text-xs ${
                            isRejected
                              ? 'rounded-lg bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/25 px-2.5 py-1.5 text-[var(--pm-danger)]'
                              : 'text-[var(--pm-text-secondary)]'
                          }`}
                        >
                          {isRejected ? 'Rejection Reason: ' : 'Admin Note: '}
                          {d.admin_reason}
                        </div>
                      )}
                      {d.screenshot_filename && (
                        <button
                          type="button"
                          onClick={() => handleOpenReceiptPreview(d)}
                          disabled={previewLoadingId === d.id}
                          className="mt-1 h-8 px-3 pm-themed-btn bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-[11px] font-semibold text-[var(--pm-accent-bright)] inline-flex items-center gap-1.5 hover:border-[var(--pm-border-accent)] disabled:opacity-50"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{previewLoadingId === d.id ? 'Loading...' : 'View Uploaded Screenshot'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="luxury-card rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">Withdrawal History</h3>
            {withdrawals.length === 0 ? (
              <p className="text-xs text-[var(--pm-text-muted)] py-6 text-center">{t('noRecords')}</p>
            ) : (
              <div className="divide-y divide-[var(--pm-border)]">
                {withdrawals.map((w) => (
                  <div key={w.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-sm font-semibold text-[var(--pm-text)]">
                        {w.amount_points.toLocaleString('en-IN')} pts
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          w.status === 'APPROVED'
                            ? 'text-[var(--pm-success)]'
                            : w.status === 'DECLINED'
                            ? 'text-[var(--pm-danger)]'
                            : 'text-[var(--pm-accent)]'
                        }`}
                      >
                        {w.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--pm-text-muted)] font-mono-num">
                      {w.reference_id} · {w.bank_name} · {w.created_at}
                    </div>
                    {w.payout_reference && (
                      <div className="text-[11px] text-[var(--pm-success)] font-mono-num">Payout Ref: {w.payout_reference}</div>
                    )}
                    {w.admin_reason && <div className="text-xs text-[var(--pm-text-secondary)]">Reason: {w.admin_reason}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="luxury-card rounded-2xl p-5 space-y-3 lg:col-span-2">
            <h3 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
              Admin Point Credit History
            </h3>
            {adminCredits.length === 0 ? (
              <p className="text-xs text-[var(--pm-text-muted)] py-6 text-center">{t('noRecords')}</p>
            ) : (
              <div className="divide-y divide-[var(--pm-border)]">
                {adminCredits.map((c) => (
                  <div key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-medium text-[var(--pm-text)]">{c.description}</div>
                      <div className="text-[11px] text-[var(--pm-text-muted)] font-mono-num flex flex-wrap gap-2">
                        <span>{c.reference_id}</span>
                        {c.actor && (
                          <>
                            <span>·</span>
                            <span>By: {c.actor}</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{c.created_at}</span>
                      </div>
                    </div>
                    <div className="text-left sm:text-right font-mono-num shrink-0">
                      <div className="text-sm font-bold text-[var(--pm-success)]">
                        +{c.amount_points.toLocaleString('en-IN')} pts
                      </div>
                      <div className="text-[11px] text-[var(--pm-text-muted)]">
                        {c.balance_before.toLocaleString('en-IN')} → {c.balance_after.toLocaleString('en-IN')} pts
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={handleCloseReceiptPreview}
        >
          <div
            className="luxury-card rounded-2xl max-w-lg w-full p-4 space-y-3 border border-[var(--pm-border-accent)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-mono-num font-semibold text-[var(--pm-accent-bright)] truncate">
                {previewReceipt.title}
              </div>
              <button
                type="button"
                onClick={handleCloseReceiptPreview}
                className="w-9 h-9 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-[var(--pm-text)] inline-flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-2 flex items-center justify-center max-h-[70vh] overflow-auto">
              <img
                src={previewReceipt.url}
                alt="Uploaded UPI Payment Screenshot"
                className="max-h-[65vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 2. MY BIDS VIEW
export function MyBidsView({ lang }: { lang: string }) {
  const t = useTranslations(lang);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'WON' | 'LOST'>('ALL');
  const [bets, setBets] = useState<BetRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadBids = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ bets: BetRecord[] }>(`/api/bets/my?status=${filter}`, { auth: 'player' });
      setBets(data.bets);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadBids();
  }, [loadBids]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)] leading-normal">{t('myBids')}</h1>
            <p className="text-xs text-[var(--pm-text-muted)] leading-normal">
              Complete server record of all placed bets and results
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] self-start">
          {(['ALL', 'PENDING', 'WON', 'LOST'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`min-h-[44px] px-3.5 pm-themed-btn text-xs font-semibold whitespace-nowrap ${
                filter === s
                  ? 'bg-[var(--pm-surface)] text-[var(--pm-accent-bright)] border border-[var(--pm-border-accent)]'
                  : 'text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] border border-transparent'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <BidsSkeleton rows={4} />
      ) : bets.length === 0 ? (
        <div className="luxury-card rounded-2xl p-10 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] mx-auto">
            <Receipt className="w-6 h-6" />
          </div>
          <p className="text-sm text-[var(--pm-text-muted)]">{t('noRecords')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {bets.map((b) => (
            <div key={b.id} className="luxury-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--pm-text)]">
                  <span>{b.market_name}</span>
                  <span aria-hidden="true" className="text-[var(--pm-text-muted)]">·</span>
                  <span className="text-[var(--pm-accent)]">{b.game_type.replace(/_/g, ' ')}</span>
                  <span aria-hidden="true" className="text-[var(--pm-text-muted)]">·</span>
                  <span className="text-xs text-[var(--pm-text-muted)]">{b.session}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--pm-text-muted)]">
                  <span>
                    Selection: <strong className="font-mono-num text-[var(--pm-accent-bright)] text-sm">{b.selection}</strong>
                  </span>
                  <span>·</span>
                  <span className="font-mono-num">Ref: {b.reference_id}</span>
                  <span>·</span>
                  <span className="font-mono-num">{b.bet_date}</span>
                </div>
                {b.result_display && (
                  <div className="text-xs text-[var(--pm-text-secondary)]">
                    Declared Result: <span className="font-mono-num text-[var(--pm-text)] font-semibold">{b.result_display}</span>
                  </div>
                )}
              </div>

              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-[var(--pm-border)]">
                <div className="font-mono-num text-sm font-semibold text-[var(--pm-text)]">
                  Stake: {b.stake_points.toLocaleString('en-IN')} pts
                </div>
                <div
                  className={`text-xs font-semibold ${
                    b.status === 'WON'
                      ? 'text-[var(--pm-success)]'
                      : b.status === 'LOST'
                      ? 'text-[var(--pm-danger)]'
                      : 'text-[var(--pm-accent)]'
                  }`}
                >
                  {b.status === 'WON' ? `WON +${b.win_points.toLocaleString('en-IN')} pts` : b.status}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// 3. PASSBOOK VIEW (Complete Ledger)
export function PassbookView({
  lang,
  onUserUpdated,
}: {
  lang: string;
  onUserUpdated?: (user: PlayerUser) => void;
}) {
  const t = useTranslations(lang);
  const [type, setType] = useState('ALL');
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadPassbook = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiRequest<{ user?: PlayerUser; entries: LedgerEntry[] }>(
        `/api/wallet/passbook?type=${type}`,
        { auth: 'player' }
      );
      setEntries(d.entries);
      if (d.user && onUserUpdated) {
        onUserUpdated(d.user);
      }
    } finally {
      setLoading(false);
    }
  }, [type, onUserUpdated]);

  useEffect(() => {
    void loadPassbook();
  }, [loadPassbook]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)] leading-normal">{t('passbook')}</h1>
            <p className="text-xs text-[var(--pm-text-muted)] leading-normal">
              Bank-style ledger with before &amp; after balance for every transaction
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start">
          <select
            aria-label="Filter passbook"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="min-h-[44px] rounded-xl pm-input px-3 text-xs"
          >
            <option value="ALL">All Entries</option>
            <option value="DEPOSIT">Deposits</option>
            <option value="BET_DEBIT">Bet Debits</option>
            <option value="BET_WIN_CREDIT">Winning Credits</option>
            <option value="WITHDRAWAL_HOLD">Withdrawals</option>
            <option value="WITHDRAWAL_REFUND">Withdrawal Refunds</option>
            <option value="ADMIN_CREDIT">Admin Credits</option>
            <option value="ADMIN_DEBIT">Admin Debits</option>
          </select>
          <button
            type="button"
            onClick={() => void loadPassbook()}
            disabled={loading}
            className="min-h-[44px] px-3.5 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] text-xs font-semibold text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)] inline-flex items-center gap-1.5 disabled:opacity-50"
            aria-label="Refresh passbook"
          >
            <RefreshCw className="w-4 h-4" />
            <span className="hidden sm:inline">{loading ? 'Syncing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <PassbookSkeleton rows={6} />
      ) : entries.length === 0 ? (
        <div className="luxury-card rounded-2xl p-10 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <p className="text-sm text-[var(--pm-text-muted)]">{t('noRecords')}</p>
        </div>
      ) : (
        <div className="luxury-card rounded-2xl overflow-hidden">
          <div className="divide-y divide-[var(--pm-border)]">
            {entries.map((e) => {
              const isCredit = e.amount_points >= 0;
              const absAmount = Math.abs(e.amount_points);
              const showActor =
                Boolean(e.actor) && (e.entry_type === 'ADMIN_CREDIT' || e.entry_type === 'ADMIN_DEBIT');
              return (
                <div
                  key={e.id}
                  className="p-4 flex items-start sm:items-center justify-between gap-3 hover:bg-[var(--pm-bg-alt)]/50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        isCredit
                          ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/35 text-[var(--pm-success)]'
                          : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/35 text-[var(--pm-danger)]'
                      }`}
                    >
                      {isCredit ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-semibold text-[var(--pm-text)] leading-normal">{e.description}</div>
                      <div className="text-[11px] text-[var(--pm-text-muted)] font-mono-num tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span
                          className={`font-semibold uppercase tracking-wide ${
                            isCredit ? 'text-[var(--pm-success)]' : 'text-[var(--pm-danger)]'
                          }`}
                        >
                          {isCredit ? 'CR' : 'DR'} · {e.entry_type.replace(/_/g, ' ')}
                        </span>
                        <span>·</span>
                        <span>{e.reference_id}</span>
                        {showActor && (
                          <>
                            <span>·</span>
                            <span>By: {e.actor}</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{e.created_at}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono-num tabular-nums shrink-0">
                    <div className={`text-base font-bold ${isCredit ? 'text-[var(--pm-success)]' : 'text-[var(--pm-danger)]'}`}>
                      {isCredit ? '+' : '-'}₹{absAmount.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-[var(--pm-text-muted)] whitespace-nowrap">
                      Before ₹{e.balance_before.toLocaleString('en-IN')} →{' '}
                      <span className="text-[var(--pm-text-secondary)] font-semibold">
                        After ₹{e.balance_after.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// 4. WINNING HISTORY VIEW
export function WinningHistoryView({ lang }: { lang: string }) {
  const t = useTranslations(lang);
  const [winnings, setWinnings] = useState<BetRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ winnings: BetRecord[] }>('/api/bets/winnings', { auth: 'player' })
      .then((d) => setWinnings(d.winnings))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
          <Trophy className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)] leading-normal">{t('winningHistory')}</h1>
          <p className="text-xs text-[var(--pm-text-muted)] leading-normal">Settled winning entries with full payout calculation details</p>
        </div>
      </div>

      {loading ? (
        <BidsSkeleton rows={3} />
      ) : winnings.length === 0 ? (
        <div className="luxury-card rounded-2xl p-10 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] mx-auto">
            <Trophy className="w-6 h-6" />
          </div>
          <p className="text-sm text-[var(--pm-text-muted)]">{t('noRecords')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {winnings.map((w) => (
            <div key={w.id} className="luxury-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[var(--pm-text)] leading-normal">
                  {w.market_name} · <span className="text-[var(--pm-accent-bright)]">{w.game_type.replace(/_/g, ' ')}</span>
                </div>
                <div className="text-xs text-[var(--pm-text-muted)] font-mono-num tabular-nums">
                  Selection: {w.selection} ({w.session}) · Result: {w.result_display} · Ref: {w.reference_id}
                </div>
                {w.calculation_details && (
                  <div className="text-xs text-[var(--pm-success)] font-mono-num tabular-nums mt-1">
                    Calculation: {w.calculation_details}
                  </div>
                )}
              </div>
              <div className="font-mono-num tabular-nums text-xl font-bold text-[var(--pm-success)] shrink-0">
                +₹{w.win_points.toLocaleString('en-IN')}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// 5. GAME RATE VIEW
export function GameRateView({
  rates,
  lang,
  gameRulesContent,
}: {
  rates: GameRateRow[];
  lang: string;
  gameRulesContent?: string;
}) {
  const t = useTranslations(lang);
  const customRules = (gameRulesContent || '').trim();

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
          <Percent className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)] leading-normal">{t('gameRate')}</h1>
          <p className="text-xs text-[var(--pm-text-muted)] leading-normal">
            Official server-managed payout multipliers for winning selections
          </p>
        </div>
      </div>

      <div className="luxury-card rounded-2xl overflow-hidden">
        <div className="divide-y divide-[var(--pm-border)]">
          {rates.map((r) => {
            const multiplier = r.payout_points / r.base_points;
            return (
              <div key={r.rate_key} className="p-4 sm:p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm sm:text-base font-semibold text-[var(--pm-text)]">
                    {lang === 'hi' ? r.label_hi : r.label}
                  </div>
                  <div className="text-xs text-[var(--pm-text-muted)] mt-0.5">
                    Formula: Stake × {multiplier.toLocaleString('en-IN')} ({r.base_points} pts base)
                  </div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <div className="text-base sm:text-lg font-bold text-[var(--pm-accent-bright)]">
                    {r.base_points} → {r.payout_points.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-[var(--pm-success)]">100 pts → {(100 * multiplier).toLocaleString('en-IN')} pts</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)] p-4 text-xs text-[var(--pm-text-secondary)] leading-relaxed">
        <strong className="text-[var(--pm-text)]">Calculation Notice:</strong> Winning payout is computed as{' '}
        <span className="font-mono-num font-semibold text-[var(--pm-accent)]">floor((Stake / Base Points) × Payout Rate)</span> using the rate active at the exact time your bet was confirmed. {t('rateDisclaimer')}
      </div>

      {customRules && (
        <div className="luxury-card rounded-2xl p-5 space-y-2">
          <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)]">
            Official Game Rules &amp; Settlement Policy
          </h2>
          <p className="text-xs sm:text-sm text-[var(--pm-text-secondary)] leading-relaxed whitespace-pre-line">
            {customRules}
          </p>
        </div>
      )}
    </div>
  );
}

// 6. STARLINE VIEW
export function StarlineView({
  markets,
  lang,
  highlightedMarketId,
  onSelectMarket,
}: {
  markets: MarketItem[];
  lang: string;
  highlightedMarketId?: number | null;
  onSelectMarket: (market: MarketItem) => void;
}) {
  const t = useTranslations(lang);
  const starlines = markets.filter((m) => m.isStarline);

  return (
    <div className="space-y-6">
      <div className="luxury-card rounded-3xl p-5 sm:p-6 flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
          <Sparkles className="w-7 h-7" />
        </div>
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-accent-bright)] leading-normal">
            PRO MATKA {t('starline')}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] mt-0.5 leading-normal">
            Fast single-session hourly draws supporting Single Digit, Single Digit Bulk, Single Pana, Double Pana, and Triple Pana.
          </p>
        </div>
      </div>

      <div className="pm-market-grid">
        {starlines.map((m) => {
          const isOpen = m.availability.isOpenForBetting;
          const isHighlighted = highlightedMarketId === m.id;
          const statusText = getMarketStatusText(m.availability, lang);
          const timingUnavailable = m.availability.statusLabel === 'TIMING_UNAVAILABLE';
          return (
            <div
              key={m.id}
              onClick={() => onSelectMarket(m)}
              className={`pm-market-card flex items-center justify-between gap-4 cursor-pointer ${
                isOpen ? '' : 'opacity-90'
              } ${isHighlighted ? 'ring-2 ring-[var(--pm-accent)] border-[var(--pm-accent)]' : ''}`}
            >
              <div className="min-w-0">
                <div className="font-display text-base font-bold text-[var(--pm-accent-bright)] uppercase truncate leading-normal">
                  {lang === 'hi' && m.nameHi ? m.nameHi : m.name}
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-[var(--pm-text-muted)] flex-wrap">
                  <Clock className="w-3.5 h-3.5" />
                  <span className="font-mono-num tabular-nums">
                    {timingUnavailable ? 'Timing unavailable' : `Cutoff ${formatHHMM12(m.openTime)}`}
                  </span>
                  <span>·</span>
                  <span
                    className={
                      isOpen
                        ? 'text-[var(--pm-success)] font-bold'
                        : 'text-[var(--pm-danger)] font-bold'
                    }
                  >
                    {statusText}
                  </span>
                </div>
                <div className="mt-2 font-mono-num tabular-nums text-xl font-bold text-[var(--pm-text)] tracking-widest">
                  {m.latestResult.display}
                </div>
              </div>

              <button
                type="button"
                aria-disabled={!isOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectMarket(m);
                }}
                aria-label={isOpen ? `Play ${m.name}` : `${m.name} — ${statusText}`}
                className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 border transition-transform ${
                  isOpen
                    ? 'bg-[var(--pm-success)] text-[#FFFFFF] border-[var(--pm-success)] hover:scale-105 active:scale-95 cursor-pointer shadow-md'
                    : 'bg-[var(--pm-danger-soft)] text-[var(--pm-danger)] border-[var(--pm-danger)]/40 active:scale-95'
                }`}
              >
                {isOpen ? <Play className="w-5 h-5 fill-current ml-0.5" /> : <Lock className="w-4 h-4" />}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 6B. GALI DESAWAR / NIGHT MARKETS VIEW
export function GaliDesawarView({
  markets,
  user,
  rates,
  todayDate,
  lang,
  highlightedMarketId,
  onBalanceUpdated,
  onGoToAddPoints,
  onGoToMyBids,
  onBlockedMarket,
}: {
  markets: MarketItem[];
  user: PlayerUser;
  rates: GameRateRow[];
  todayDate: string;
  lang: string;
  highlightedMarketId?: number | null;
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
  const [selectedMarketId, setSelectedMarketId] = useState<number | null>(null);

  const displayMarkets = markets.filter((m) => isGaliDisawarMarketIdentity(m));
  const activeMarket = selectedMarketId ? displayMarkets.find((m) => m.id === selectedMarketId) || null : null;

  if (activeMarket) {
    return (
      <GaliDisawarPlay
        market={activeMarket}
        user={user}
        lang={lang}
        rates={rates}
        todayDate={todayDate}
        onBack={() => setSelectedMarketId(null)}
        onBalanceUpdated={onBalanceUpdated}
        onGoToAddPoints={onGoToAddPoints}
        onGoToMyBids={onGoToMyBids}
        onBlockedMarket={onBlockedMarket}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="pm-quick-card p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
            <Moon className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--pm-text)] leading-normal">
              PRO MATKA {t('galiDesawar')}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] mt-0.5 leading-normal">
              Play Jodi (00–99, Min ₹10), Left Digit (0–9, 9x, Min ₹50), and Right Digit (0–9, 9x, Min ₹50).
            </p>
          </div>
        </div>
      </div>

      {displayMarkets.length === 0 ? (
        <div className="pm-quick-card p-8 text-center space-y-2">
          <div className="font-display text-base font-bold text-[var(--pm-text)]">
            {lang === 'hi' ? 'कोई गली देसावर मार्केट सक्रिय नहीं है' : 'No Gali Disawar Markets Active Yet'}
          </div>
          <p className="text-xs text-[var(--pm-text-muted)] max-w-md mx-auto leading-relaxed">
            {lang === 'hi'
              ? 'गली, दिसावर, फरीदाबाद और गाजियाबाद मार्केट एडमिन द्वारा जोड़ने और चालू करने के बाद यहाँ दिखाई देंगे (केवल जोड़ी, लेफ्ट डिजिट और राइट डिजिट)।'
              : 'Gali, Disawar, Faridabad, and Ghaziabad markets will appear here once added and enabled in Admin → Gali Disawar (Jodi, Left Digit, and Right Digit only).'}
          </p>
        </div>
      ) : (
      <div className="pm-market-grid">
        {displayMarkets.map((m) => {
          const isOpen = m.availability.isOpenForBetting;
          const isHighlighted = highlightedMarketId === m.id;
          const statusText = getMarketStatusText(m.availability, lang);
          const timingNotSet = m.availability.statusLabel === 'TIMING_NOT_SET';
          const timingUnavailable = m.availability.statusLabel === 'TIMING_UNAVAILABLE';
          const isPendingResult =
            Boolean(m.isGaliDisawar) &&
            (m.latestResult.status === 'PENDING' ||
              m.latestResult.display === 'Loading...' ||
              m.latestResult.display === 'Pending');
          const twoDigitResult =
            Boolean(m.isGaliDisawar) && /^\d{2}$/.test(m.latestResult.display)
              ? m.latestResult.display
              : null;

          const handleTapGldsMarket = () => {
            if (!isOpen) {
              onBlockedMarket?.(m.name, m.availability);
              return;
            }
            setSelectedMarketId(m.id);
          };

          return (
            <div
              key={m.id}
              onClick={handleTapGldsMarket}
              className={`pm-market-card flex flex-col justify-between cursor-pointer ${
                isHighlighted ? 'ring-2 ring-[var(--pm-accent)] border-[var(--pm-accent)]' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[17px] font-bold text-[var(--pm-accent-bright)] uppercase truncate leading-normal">
                    {lang === 'hi' && m.nameHi ? m.nameHi : m.name}
                  </div>
                  <div className="mt-1 flex items-center gap-2 flex-wrap">
                    <span
                      className={`font-mono-num tabular-nums text-[17px] font-bold tracking-wide ${
                        isPendingResult ? 'text-[var(--pm-accent-bright)]' : 'text-[var(--pm-text)]'
                      }`}
                    >
                      {isPendingResult
                        ? 'Loading / Pending'
                        : m.latestResult.display.replace(/\s*-\s*/g, ' - ')}
                    </span>
                    {twoDigitResult && (
                      <span className="text-[11px] font-mono-num tabular-nums font-semibold text-[var(--pm-text-muted)]">
                        (L: {twoDigitResult[0]} · R: {twoDigitResult[1]})
                      </span>
                    )}
                  </div>
                  <div
                    className={`mt-1 text-xs font-bold ${
                      isOpen
                        ? 'text-[var(--pm-success)]'
                        : timingNotSet
                        ? 'text-[var(--pm-accent-bright)]'
                        : 'text-[var(--pm-danger)]'
                    }`}
                  >
                    {statusText}
                  </div>
                </div>

                <button
                  type="button"
                  aria-disabled={!isOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTapGldsMarket();
                  }}
                  aria-label={isOpen ? `Play ${m.name}` : `${m.name} — ${statusText}`}
                  className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 border transition-transform ${
                    isOpen
                      ? 'bg-[var(--pm-success)] text-[#FFFFFF] border-[var(--pm-success)] hover:scale-105 active:scale-95 cursor-pointer shadow-md'
                      : 'bg-[var(--pm-danger-soft)] text-[var(--pm-danger)] border-[var(--pm-danger)]/40 active:scale-95'
                  }`}
                >
                  {isOpen ? <Play className="w-5 h-5 fill-current ml-0.5" /> : <Lock className="w-4 h-4" />}
                </button>
              </div>

              <div className="mt-3 pt-2.5 border-t border-[var(--pm-border)] flex items-center justify-between gap-2 text-xs font-bold text-[var(--pm-text)]">
                <span>Jodi · Left Digit · Right Digit</span>
                <span>
                  {timingNotSet ? (
                    <span className="text-[var(--pm-accent-bright)]">Timing not set</span>
                  ) : timingUnavailable ? (
                    <span className="text-[var(--pm-danger)]">Timing unavailable</span>
                  ) : (
                    <>
                      Open: <span className="font-mono-num">{formatHHMM12(m.openTime)}</span> · Close:{' '}
                      <span className="font-mono-num">{formatHHMM12(m.closeTime)}</span>
                    </>
                  )}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
}

// 7. PROFILE VIEW
export function ProfileView({
  user,
  lang,
  onUserUpdated,
  notificationPreferences,
  pushSubscriptionCount = 0,
  webPushEnabled = false,
  onUpdateNotificationPreferences,
  onRefreshNotifications,
}: {
  user: PlayerUser;
  lang: string;
  onUserUpdated: (u: PlayerUser) => void;
  notificationPreferences?: PlayerNotificationPreferences;
  pushSubscriptionCount?: number;
  webPushEnabled?: boolean;
  onUpdateNotificationPreferences?: (
    patch: Partial<{
      notificationsEnabled: boolean;
      marketOpenEnabled: boolean;
      marketCloseEnabled: boolean;
      resultPublishedEnabled: boolean;
      securityLoginEnabled: boolean;
      walletUpdatesEnabled: boolean;
    }>
  ) => Promise<void>;
  onRefreshNotifications?: () => void;
}) {
  const t = useTranslations(lang);
  const isHi = lang === 'hi';
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  const browserPerm = getBrowserNotificationPermission();
  const pushSupported = isWebPushSupported();
  const pushActive = browserPerm === 'granted' && pushSubscriptionCount > 0;
  const masterEnabled = notificationPreferences?.notificationsEnabled !== false;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await apiRequest<{ user: PlayerUser }>('/api/auth/profile', {
        method: 'PATCH',
        auth: 'player',
        body: { name },
      });
      onUserUpdated(res.user);
      setMsg(isHi ? 'प्रोफ़ाइल सफलतापूर्वक अपडेट हो गई है।' : 'Profile updated.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMasterNotifications = async () => {
    if (!onUpdateNotificationPreferences) return;
    const nextEnabled = !masterEnabled;
    setPushBusy(true);
    setPushMsg(null);
    try {
      await onUpdateNotificationPreferences({ notificationsEnabled: nextEnabled });
      if (!nextEnabled) {
        await disableBrowserPushNotifications();
        setPushMsg(
          isHi
            ? 'सभी नोटिफिकेशन बंद कर दिए गए हैं। आप इन्हें कभी भी पुनः चालू कर सकते हैं।'
            : 'All notifications have been disabled. You may re-enable them at any time.'
        );
      } else if (webPushEnabled && pushSupported && browserPerm !== 'denied') {
        const res = await enableBrowserPushNotifications(lang);
        setPushMsg(res.message);
      } else {
        setPushMsg(
          isHi
            ? 'सत्यापित नोटिफिकेशन पुनः सक्रिय कर दिए गए हैं।'
            : 'Verified notifications have been re-enabled.'
        );
      }
      onRefreshNotifications?.();
    } finally {
      setPushBusy(false);
    }
  };

  const handleToggleDevicePush = async () => {
    setPushBusy(true);
    setPushMsg(null);
    try {
      if (pushActive) {
        await disableBrowserPushNotifications();
        setPushMsg(
          isHi
            ? 'इस डिवाइस पर पुश नोटिफिकेशन बंद कर दिए गए हैं। इन-ऐप सूचनाएं सक्रिय रहेंगी।'
            : 'Device push notifications turned off. Verified in-app notifications remain active.'
        );
      } else {
        if (!masterEnabled && onUpdateNotificationPreferences) {
          await onUpdateNotificationPreferences({ notificationsEnabled: true });
        }
        const res = await enableBrowserPushNotifications(lang);
        setPushMsg(res.message);
      }
      onRefreshNotifications?.();
    } finally {
      setPushBusy(false);
    }
  };

  const categoryRows: Array<{
    key:
      | 'marketOpenEnabled'
      | 'marketCloseEnabled'
      | 'resultPublishedEnabled'
      | 'securityLoginEnabled'
      | 'walletUpdatesEnabled';
    title: string;
    desc: string;
    enabled: boolean;
  }> = notificationPreferences
    ? [
        {
          key: 'marketOpenEnabled',
          title: isHi ? 'बाज़ार प्रारंभ सूचनाएं' : 'Market Open Alerts',
          desc: isHi
            ? 'बाज़ार बोली के लिए खुलने पर सत्यापित सूचना प्राप्त करें'
            : 'Receive a verified alert when a market opens for bidding',
          enabled: notificationPreferences.marketOpenEnabled,
        },
        {
          key: 'marketCloseEnabled',
          title: isHi ? 'बाज़ार समाप्ति सूचनाएं' : 'Market Close Alerts',
          desc: isHi
            ? 'बाज़ार की बोली समय सीमा समाप्त होने पर सूचित हों'
            : 'Receive a confirmation when a market bidding window closes',
          enabled: notificationPreferences.marketCloseEnabled,
        },
        {
          key: 'resultPublishedEnabled',
          title: isHi ? 'लाइव आधिकारिक परिणाम' : 'Live Result Publication',
          desc: isHi
            ? 'आधिकारिक परिणाम प्रकाशित होते ही तुरंत सूचना प्राप्त करें'
            : 'Receive official market results immediately upon publication',
          enabled: notificationPreferences.resultPublishedEnabled,
        },
        {
          key: 'securityLoginEnabled',
          title: isHi ? 'अकाउंट सुरक्षा व लॉगिन पुष्टि' : 'Security & Sign-In Confirmations',
          desc: isHi
            ? 'आपके अकाउंट में प्रत्येक सत्यापित साइन-इन की पुष्टि प्राप्त करें'
            : 'Receive a confirmation whenever a verified sign-in occurs on your account',
          enabled: notificationPreferences.securityLoginEnabled,
        },
        {
          key: 'walletUpdatesEnabled',
          title: isHi ? 'वॉलेट जमा व निकासी अपडेट' : 'Wallet & Transaction Updates',
          desc: isHi
            ? 'जमा राशि क्रेडिट या निकासी निर्णय पर तुरंत सूचना प्राप्त करें'
            : 'Receive status updates when deposits or withdrawals are verified',
          enabled: notificationPreferences.walletUpdatesEnabled,
        },
      ]
    : [];

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
          <User className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)] leading-normal">{t('myProfile')}</h1>
          <p className="text-xs text-[var(--pm-text-muted)] leading-normal">
            {isHi ? 'सत्यापित अकाउंट विवरण और नोटिफिकेशन प्राथमिकताएं' : 'Verified account identity and notification preferences'}
          </p>
        </div>
      </div>

      <div className="luxury-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-[var(--pm-border)]">
          <div>
            <div className="text-[11px] text-[var(--pm-text-muted)]">{t('userId')}</div>
            <div className="font-mono-num tabular-nums text-base font-semibold text-[var(--pm-accent-bright)] mt-0.5">{user.publicId}</div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--pm-text-muted)]">{t('verifiedMobile')}</div>
            <div className="font-mono-num tabular-nums text-base font-semibold text-[var(--pm-text)] mt-0.5 flex items-center gap-1.5">
              <span>+91 {user.mobile}</span>
              <ShieldCheck className="w-4 h-4 text-[var(--pm-success)]" />
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--pm-text-muted)]">{t('balance')}</div>
            <div className="font-mono-num tabular-nums text-base font-semibold text-[var(--pm-success)] mt-0.5">
              ₹{user.balancePoints.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1.5">{t('fullName')}</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-12 px-4 rounded-xl pm-input text-sm"
            />
          </div>
          {msg && <div className="text-xs text-[var(--pm-accent-bright)]">{msg}</div>}
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 pm-themed-btn gold-surface-btn text-sm font-semibold"
          >
            {saving ? (isHi ? 'सहेजा जा रहा है...' : 'Saving...') : t('saveChanges')}
          </button>
        </form>
      </div>

      {/* Player Notification Preferences & Privacy Control */}
      {notificationPreferences && onUpdateNotificationPreferences && (
        <div className="luxury-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-[var(--pm-accent-bright)] leading-normal">
                  {isHi ? 'नोटिफिकेशन एवं गोपनीयता नियंत्रण' : 'Notifications & Privacy Controls'}
                </h2>
                <p className="text-xs text-[var(--pm-text-muted)] leading-normal">
                  {isHi
                    ? 'केवल महत्वपूर्ण सत्यापित घटनाओं के लिए — कोई प्रचार या अनावश्यक संदेश नहीं'
                    : 'Strictly event-driven for verified account and market milestones — zero promotional messages'}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            {/* Master Opt-In / Opt-Out Switch */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--pm-surface-elevated)] border border-[var(--pm-border-accent)]">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--pm-text)]">
                  {isHi ? 'सभी पुश एवं इन-ऐप नोटिफिकेशन' : 'Push & In-App Notifications'}
                </div>
                <div className="text-xs text-[var(--pm-text-muted)] mt-0.5">
                  {masterEnabled
                    ? isHi
                      ? 'डिफ़ॉल्ट रूप से सक्रिय — आप इसे किसी भी समय बंद कर सकते हैं'
                      : 'Active by default — you may disable notifications at any time'
                    : isHi
                    ? 'अस्थायी रूप से बंद — कोई भी नोटिफिकेशन नहीं भेजा जाएगा'
                    : 'Disabled — no push or in-app notifications will be dispatched'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={masterEnabled}
                disabled={pushBusy}
                onClick={handleToggleMasterNotifications}
                className={`min-h-[40px] px-4 pm-themed-btn text-xs font-semibold border transition-colors shrink-0 ${
                  masterEnabled
                    ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                    : 'bg-[var(--pm-surface)] border-[var(--pm-border)] text-[var(--pm-text-muted)]'
                }`}
              >
                {masterEnabled ? (isHi ? 'सक्रिय' : 'Enabled') : isHi ? 'बंद' : 'Disabled'}
              </button>
            </div>

            {masterEnabled &&
              categoryRows.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)]"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--pm-text)]">{row.title}</div>
                    <div className="text-xs text-[var(--pm-text-muted)] mt-0.5">{row.desc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={row.enabled}
                    onClick={() =>
                      onUpdateNotificationPreferences({
                        [row.key]: !row.enabled,
                      })
                    }
                    className={`min-h-[38px] px-3.5 pm-themed-btn text-xs font-semibold border transition-colors shrink-0 ${
                      row.enabled
                        ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
                        : 'bg-[var(--pm-surface)] border-[var(--pm-border)] text-[var(--pm-text-muted)]'
                    }`}
                  >
                    {row.enabled ? (isHi ? 'चालू' : 'Enabled') : isHi ? 'बंद' : 'Paused'}
                  </button>
                </div>
              ))}

            {masterEnabled && (
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--pm-bg-alt)] border border-[var(--pm-border)]">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--pm-text)]">
                    {isHi ? 'डिवाइस पुश वितरण' : 'Device Push Delivery'}
                  </div>
                  <div className="text-xs text-[var(--pm-text-muted)] mt-0.5">
                    {!webPushEnabled
                      ? isHi
                        ? 'इन-ऐप लाइव सूचनाएं सक्रिय हैं'
                        : 'Verified in-app notifications are active'
                      : !pushSupported
                      ? isHi
                        ? 'यह ब्राउज़र केवल इन-ऐप सूचनाओं का समर्थन करता है'
                        : 'This browser supports in-app notifications only'
                      : browserPerm === 'denied'
                      ? isHi
                        ? 'ब्राउज़र सेटिंग्स में अवरुद्ध (इन-ऐप सूचनाएं सक्रिय रहेंगी)'
                        : 'Blocked in browser settings (in-app notifications remain active)'
                      : pushActive
                      ? isHi
                        ? 'इस डिवाइस पर पुश नोटिफिकेशन सक्रिय हैं'
                        : 'Active on this device'
                      : isHi
                      ? 'ऐप बंद होने पर भी सत्यापित सूचनाएं प्राप्त करें'
                      : 'Receive verified lifecycle alerts even when the app is closed'}
                  </div>
                </div>
                {webPushEnabled && pushSupported && browserPerm !== 'denied' && (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={handleToggleDevicePush}
                    className={`min-h-[38px] px-3.5 pm-themed-btn text-xs font-semibold whitespace-nowrap shrink-0 ${
                      pushActive
                        ? 'bg-[var(--pm-surface)] border border-[var(--pm-border-accent)] text-[var(--pm-text-secondary)]'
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
          </div>

          {pushMsg && <div className="text-xs text-[var(--pm-accent-bright)] leading-relaxed">{pushMsg}</div>}
        </div>
      )}
    </div>
  );
}

// 8. LANGUAGE VIEW
export function LanguageView({
  lang,
  config,
  onSelectLanguage,
}: {
  lang: string;
  config: PublicConfig | null;
  onSelectLanguage: (code: string) => void;
}) {
  const t = useTranslations(lang);
  const langs = (config?.languages || [
    { code: 'en', name: 'English', nativeName: 'English', enabled: true },
    { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', enabled: true },
  ]).filter((l) => l.enabled);

  return (
    <div className="space-y-5 max-w-xl">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
          <Globe className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)] leading-normal">{t('language')}</h1>
          <p className="text-xs text-[var(--pm-text-muted)] leading-normal">Select your preferred Indian or English interface language</p>
        </div>
      </div>

      <div className="luxury-card rounded-2xl divide-y divide-[var(--pm-border)] overflow-hidden">
        {langs.map((item) => {
          const active = item.code === lang;
          return (
            <button
              key={item.code}
              type="button"
              onClick={() => onSelectLanguage(item.code)}
              className={`w-full min-h-[60px] p-4 sm:p-5 flex items-center justify-between text-left transition-colors ${
                active ? 'bg-[var(--pm-accent-soft)]' : 'hover:bg-[var(--pm-bg-alt)]'
              }`}
            >
              <div>
                <div className="text-base font-semibold text-[var(--pm-text)] leading-normal">{item.nativeName}</div>
                <div className="text-xs text-[var(--pm-text-muted)]">{item.name}</div>
              </div>
              {active && <Check className="w-5 h-5 text-[var(--pm-accent-bright)]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// 9. SUPPORT VIEW
export function SupportView({ config, lang }: { config: PublicConfig | null; lang: string }) {
  const t = useTranslations(lang);
  const rawUrl = config?.supportUrl || '';
  const safeHref = /^(https?:|mailto:|tel:)/i.test(rawUrl) ? rawUrl : null;
  const safeTelegram = config?.telegramUrl && /^https?:\/\//i.test(config.telegramUrl) ? config.telegramUrl : null;
  const safeWhatsapp = config?.whatsappUrl && /^https?:\/\//i.test(config.whatsappUrl) ? config.whatsappUrl : null;
  const safeEmail =
    config?.supportEmail && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(config.supportEmail.trim())
      ? config.supportEmail.trim()
      : null;

  return (
    <div className="space-y-5 max-w-xl">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] flex items-center justify-center text-[var(--pm-accent-bright)] shrink-0">
          <Headphones className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--pm-text)] leading-normal">{t('support')}</h1>
          <p className="text-xs text-[var(--pm-text-muted)] leading-normal">Official concierge channel managed by PRO MATKA Administration</p>
        </div>
      </div>

      <div className="luxury-card rounded-2xl p-6 space-y-4">
        <div>
          <div className="font-display text-lg font-semibold text-[var(--pm-accent-bright)] leading-normal">
            {config?.supportLabel || 'Official PRO MATKA Concierge'}
          </div>
          <div className="text-xs text-[var(--pm-text-muted)] mt-1">Hours: {config?.supportHours || '9:00 AM – 11:30 PM IST'}</div>
        </div>
        <p className="text-sm text-[var(--pm-text-secondary)] leading-relaxed">
          Reach our admin team for deposit verification queries, withdrawal updates, password reset assistance, or account support.
        </p>
        <div className="flex flex-wrap gap-3">
          {safeWhatsapp && (
            <a
              href={safeWhatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-5 pm-themed-btn pm-social-pill text-sm font-bold text-[var(--pm-text)] inline-flex items-center justify-center gap-2.5"
            >
              <MessageCircle className="w-4 h-4 text-[var(--pm-success)]" />
              <span>WhatsApp Admin</span>
              <ExternalLink className="w-4 h-4 text-[var(--pm-text-muted)]" />
            </a>
          )}
          {safeTelegram && (
            <a
              href={safeTelegram}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-5 pm-themed-btn pm-social-pill text-sm font-bold text-[var(--pm-text)] inline-flex items-center justify-center gap-2.5"
            >
              <Send className="w-4 h-4 text-[var(--pm-accent-bright)]" />
              <span>Telegram Admin</span>
              <ExternalLink className="w-4 h-4 text-[var(--pm-text-muted)]" />
            </a>
          )}
          {safeEmail && (
            <a
              href={`mailto:${encodeURIComponent(safeEmail)}`}
              className="min-h-[48px] px-5 pm-themed-btn pm-social-pill text-sm font-bold text-[var(--pm-text)] inline-flex items-center justify-center gap-2.5"
            >
              <Headphones className="w-4 h-4 text-[var(--pm-accent-bright)]" />
              <span>{safeEmail}</span>
            </a>
          )}
          {safeHref && safeHref !== safeWhatsapp && safeHref !== safeTelegram && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-5 pm-themed-btn gold-surface-btn text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Headphones className="w-4 h-4" />
              <span>Open Official Support Channel</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
