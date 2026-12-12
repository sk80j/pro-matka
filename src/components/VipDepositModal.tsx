import { useState, useEffect, useRef, useMemo } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Copy,
  Check,
  QrCode,
  ShieldCheck,
  ExternalLink,
  Download,
  Upload,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  ClipboardPaste,
  ArrowRight,
  Lock,
  Sparkles,
} from 'lucide-react';
import { apiRequest, type PlayerUser, type PublicConfig } from '../lib/api';

type PaymentChannel = 'PAYTM' | 'GPAY' | 'UPI_QR' | 'MANUAL_UPI';

interface DepositReceipt {
  referenceId: string;
  utrNumber: string;
  amountPoints: number;
  paymentChannel: PaymentChannel;
  auditLogId?: number;
  auditHash?: string;
  submittedAt?: string;
  message: string;
}

interface VipDepositModalProps {
  open: boolean;
  onClose: () => void;
  user: PlayerUser;
  config: PublicConfig | null;
  lang: string;
  onDepositSubmitted?: () => void;
  onOpenWalletHistory?: () => void;
}

function PaytmBrandMark() {
  return (
    <svg
      viewBox="0 0 88 28"
      className="h-5 w-auto shrink-0"
      aria-hidden="true"
      fill="none"
    >
      <text
        x="0"
        y="21"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontWeight="900"
        fontSize="21"
        letterSpacing="-0.5"
        fill="#FFFFFF"
      >
        Pay
      </text>
      <text
        x="38"
        y="21"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontWeight="900"
        fontSize="21"
        letterSpacing="-0.5"
        fill="#38BDF8"
      >
        tm
      </text>
    </svg>
  );
}

function GooglePayBrandMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      aria-hidden="true"
      fill="none"
    >
      <path
        d="M21.8 12.23c0-.72-.06-1.42-.19-2.09H12v3.96h5.5a4.7 4.7 0 0 1-2.04 3.09v2.57h3.3c1.93-1.78 3.04-4.4 3.04-7.53Z"
        fill="#4285F4"
      />
      <path
        d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.57c-.91.61-2.08.98-3.46.98-2.66 0-4.92-1.8-5.72-4.22H2.87v2.65A10 10 0 0 0 12 22Z"
        fill="#34A853"
      />
      <path
        d="M6.28 13.72a6.03 6.03 0 0 1 0-3.44V7.63H2.87a10 10 0 0 0 0 8.74l3.41-2.65Z"
        fill="#FBBC05"
      />
      <path
        d="M12 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.75 2 12 2a10 10 0 0 0-9.13 5.63l3.41 2.65C7.08 7.86 9.34 6.06 12 6.06Z"
        fill="#EA4335"
      />
    </svg>
  );
}

function buildSafeUpiQuery(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
  tr: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('pa', params.upiId.trim());
  qs.set('pn', params.payeeName.trim() || 'PRO MATKA');
  if (Number.isInteger(params.amount) && params.amount > 0) {
    qs.set('am', String(params.amount));
  }
  qs.set('cu', 'INR');
  qs.set('tn', params.note.slice(0, 50));
  qs.set('tr', params.tr.slice(0, 32));
  return qs.toString();
}

function channelLabel(ch: PaymentChannel): string {
  switch (ch) {
    case 'PAYTM':
      return 'Paytm UPI';
    case 'GPAY':
      return 'Google Pay';
    case 'UPI_QR':
      return 'Dynamic UPI QR';
    default:
      return 'Manual UPI';
  }
}

export function VipDepositModal({
  open,
  onClose,
  user,
  config,
  lang,
  onDepositSubmitted,
  onOpenWalletHistory,
}: VipDepositModalProps) {
  const minDeposit = config?.minDepositPoints ?? 200;
  const quickAmounts = useMemo(() => {
    const base =
      Array.isArray(config?.suggestedDeposits) && config!.suggestedDeposits.length >= 4
        ? config!.suggestedDeposits.slice(0, 5)
        : [500, 1000, 2500, 5000, 10000];
    return Array.from(new Set(base.filter((n) => Number.isFinite(n) && n >= minDeposit))).slice(0, 5);
  }, [config, minDeposit]);

  const [amountInput, setAmountInput] = useState<string>(String(quickAmounts[1] || quickAmounts[0] || minDeposit));
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>('UPI_QR');
  const [qrMode, setQrMode] = useState<'DYNAMIC' | 'MERCHANT'>('DYNAMIC');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [launchedAppHint, setLaunchedAppHint] = useState<string | null>(null);

  // Post-payment UTR + optional screenshot
  const [utrNumber, setUtrNumber] = useState('');
  const [showReceiptUpload, setShowReceiptUpload] = useState(false);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [screenshotName, setScreenshotName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DepositReceipt | null>(null);

  const utrInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sessionOrderTag = useMemo(
    () => `PM${user.publicId.replace(/[^A-Z0-9]/gi, '')}${Date.now().toString(36).toUpperCase().slice(-5)}`,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, user.publicId]
  );

  const manualUpi = config?.manualUpi;
  const upiId = (manualUpi?.upiId || '').trim();
  const payeeName = (manualUpi?.payeeName || 'PRO MATKA').trim();
  const hasMerchantQr = Boolean(manualUpi?.hasQrImage && manualUpi?.qrImageUrl);
  const isUpiConfigured = Boolean(manualUpi?.configured && (upiId || hasMerchantQr));
  const depositsDisabled = config?.featureFlags?.depositsEnabled === false;

  const parsedAmount = Number(amountInput);
  const isAmountValid =
    Number.isInteger(parsedAmount) && parsedAmount >= minDeposit && parsedAmount <= 500000;

  const upiQueryString = useMemo(() => {
    if (!upiId) return '';
    return buildSafeUpiQuery({
      upiId,
      payeeName,
      amount: isAmountValid ? parsedAmount : minDeposit,
      note: `PRO MATKA ${user.publicId}`,
      tr: sessionOrderTag,
    });
  }, [upiId, payeeName, isAmountValid, parsedAmount, minDeposit, user.publicId, sessionOrderTag]);

  const upiStandardUri = upiQueryString ? `upi://pay?${upiQueryString}` : '';
  const paytmDeepLink = upiQueryString ? `paytmmp://pay?${upiQueryString}` : '';
  const gpayDeepLink = upiQueryString ? `tez://upi/pay?${upiQueryString}` : '';

  // Lock body scroll & handle Escape key while modal is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, submitting, onClose]);

  // Reset transient feedback when modal re-opens
  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setLaunchedAppHint(null);
      if (!upiId && hasMerchantQr) {
        setQrMode('MERCHANT');
      } else {
        setQrMode('DYNAMIC');
      }
    }
  }, [open, upiId, hasMerchantQr]);

  // Built-in client-side QR code generation (zero external network calls)
  useEffect(() => {
    let cancelled = false;
    if (!open || !upiStandardUri) {
      setQrDataUrl(null);
      return;
    }
    setQrError(null);
    QRCode.toDataURL(upiStandardUri, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0B0D10',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
          setQrError('Unable to generate QR code.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, upiStandardUri]);

  if (!open) return null;

  const handleCopyUpi = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyReference = async (refText: string) => {
    try {
      await navigator.clipboard.writeText(refText);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handlePasteUtr = async () => {
    setErrorMsg(null);
    try {
      const text = await navigator.clipboard.readText();
      const cleaned = text.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);
      if (cleaned) {
        setUtrNumber(cleaned);
        utrInputRef.current?.focus();
      }
    } catch {
      utrInputRef.current?.focus();
    }
  };

  const handleDownloadQr = () => {
    const source = qrMode === 'DYNAMIC' && qrDataUrl ? qrDataUrl : manualUpi?.qrImageUrl;
    if (!source) return;
    const link = document.createElement('a');
    link.href = source;
    link.download = `PRO-MATKA-UPI-QR-${isAmountValid ? parsedAmount : minDeposit}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const triggerUpiAppLaunch = (app: 'PAYTM' | 'GPAY' | 'UPI_QR', deepLinkUri: string) => {
    setErrorMsg(null);
    if (!isAmountValid) {
      setErrorMsg(
        `Enter a whole amount between ₹${minDeposit.toLocaleString('en-IN')} and ₹5,00,000 before launching UPI.`
      );
      return;
    }
    if (!deepLinkUri || !/^(paytmmp|tez|upi):\/\//i.test(deepLinkUri)) {
      setErrorMsg('Official UPI ID is not configured yet. Please scan the merchant QR or contact support.');
      return;
    }

    setPaymentChannel(app);
    const label = app === 'PAYTM' ? 'Paytm' : app === 'GPAY' ? 'Google Pay' : 'your UPI app';
    setLaunchedAppHint(
      `${label} payment intent launched for ₹${parsedAmount.toLocaleString('en-IN')}. After completing payment, enter your 12-digit UTR below.`
    );

    // Safe hidden anchor navigation for mobile UPI intents (avoids window.open popup blocks)
    const a = document.createElement('a');
    a.href = deepLinkUri;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Smoothly guide focus to UTR field when user returns from the payment app
    window.setTimeout(() => {
      utrInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 350);
  };

  const handleScreenshotSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Only PNG, JPEG, or WebP screenshots are accepted.');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Screenshot file is too large (maximum 5 MB).');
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
    reader.onerror = () => setErrorMsg('Could not read the selected image.');
    reader.readAsDataURL(file);
  };

  const handleClearScreenshot = () => {
    setScreenshotDataUrl(null);
    setScreenshotName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isAmountValid) {
      setErrorMsg(
        `Enter a valid deposit amount between ₹${minDeposit.toLocaleString('en-IN')} and ₹5,00,000.`
      );
      return;
    }

    const cleanedUtr = utrNumber.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,32}$/.test(cleanedUtr)) {
      setErrorMsg('Enter a valid 12-digit UTR / UPI Transaction ID (6–32 alphanumeric characters, no spaces).');
      utrInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        referenceId: string;
        utrNumber: string;
        paymentChannel?: PaymentChannel;
        auditLogId?: number;
        auditHash?: string;
        submittedAt?: string;
        message: string;
      }>('/api/wallet/deposit/initiate', {
        method: 'POST',
        auth: 'player',
        body: {
          amountPoints: parsedAmount,
          utrNumber: cleanedUtr,
          paymentChannel,
          screenshotDataUrl: screenshotDataUrl || undefined,
        },
      });

      setReceipt({
        referenceId: res.referenceId,
        utrNumber: res.utrNumber,
        amountPoints: parsedAmount,
        paymentChannel: res.paymentChannel || paymentChannel,
        auditLogId: res.auditLogId,
        auditHash: res.auditHash,
        submittedAt: res.submittedAt,
        message: res.message,
      });
      setUtrNumber('');
      handleClearScreenshot();
      setShowReceiptUpload(false);
      setLaunchedAppHint(null);
      onDepositSubmitted?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit UTR for verification.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetForNewDeposit = () => {
    setReceipt(null);
    setErrorMsg(null);
    setLaunchedAppHint(null);
    setUtrNumber('');
    handleClearScreenshot();
  };

  const utrDigitCount = utrNumber.trim().length;
  const utrLooksReady = /^[A-Z0-9]{6,32}$/.test(utrNumber.trim());

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050609]/82 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="vip-deposit-modal-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          background:
            'radial-gradient(110% 55% at 50% 0%, rgba(201, 169, 106, 0.14) 0%, rgba(12, 14, 20, 0) 60%), #0C0E14',
        }}
        className="relative w-full sm:max-w-3xl max-h-[94dvh] sm:max-h-[90dvh] rounded-t-3xl sm:rounded-3xl border border-[#C9A96A]/35 text-[#F3F4F6] shadow-[0_32px_90px_-18px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden"
      >
        {/* Top metallic gold hairline highlight */}
        <div
          aria-hidden="true"
          className="h-[1px] w-full bg-gradient-to-r from-transparent via-[#E5C98E]/75 to-transparent shrink-0"
        />

        {/* Mobile drag handle */}
        <div className="pt-2.5 pb-0.5 flex justify-center sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-[#C9A96A]/45" />
        </div>

        {/* Modal Header */}
        <div className="px-5 sm:px-7 py-4 border-b border-[#C9A96A]/18 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#C9A96A] font-medium">
              <span>PRO MATKA VIP Desk</span>
              <span aria-hidden="true" className="text-[#C9A96A]/45">·</span>
              <span className="text-[#98A2B3] font-mono-num tabular-nums">
                Balance ₹{(user.availableBalancePoints ?? user.balancePoints).toLocaleString('en-IN')}
              </span>
            </div>
            <h2
              id="vip-deposit-modal-title"
              className="mt-0.5 font-display text-xl sm:text-2xl font-bold tracking-tight text-[#F6EFE0] leading-snug"
            >
              {lang === 'hi' ? 'VIP इंस्टेंट UPI डिपॉज़िट' : 'VIP Instant UPI Deposit'}
            </h2>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close VIP deposit modal"
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-[#151923] border border-[#C9A96A]/22 text-[#CBD5E1] hover:text-[#F6EFE0] hover:border-[#C9A96A]/55 flex items-center justify-center transition-colors shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 pb-safe space-y-5">
          {receipt ? (
            /* POST-SUBMISSION IMMUTABLE AUDIT RECEIPT */
            <div className="max-w-xl mx-auto py-3 space-y-5">
              <div className="text-center space-y-2.5">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#10B981]/15 border border-[#10B981]/40 flex items-center justify-center text-[#34D399]">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h3 className="font-display text-xl font-bold text-[#F6EFE0]">
                  {lang === 'hi' ? 'UTR सफलतापूर्वक दर्ज किया गया' : 'UTR Recorded in Admin Audit Log'}
                </h3>
                <p className="text-sm text-[#CBD5E1] leading-relaxed max-w-md mx-auto">
                  {receipt.message}
                </p>
              </div>

              <div className="rounded-2xl bg-[#121620] border border-[#C9A96A]/30 divide-y divide-white/8 text-sm">
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[#98A2B3]">Deposit Amount</span>
                  <span className="font-mono-num tabular-nums text-lg font-bold text-[#DFC690]">
                    ₹{receipt.amountPoints.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[#98A2B3]">Reference ID</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num tabular-nums font-semibold text-[#F6EFE0]">
                      {receipt.referenceId}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyReference(receipt.referenceId)}
                      aria-label="Copy Reference ID"
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#1A202D] border border-[#C9A96A]/25 text-xs text-[#DFC690] inline-flex items-center gap-1 hover:border-[#C9A96A]/60"
                    >
                      {copiedRef ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedRef ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[#98A2B3]">Submitted UTR</span>
                  <span className="font-mono-num tabular-nums font-bold text-[#34D399] tracking-wider">
                    {receipt.utrNumber}
                  </span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[#98A2B3]">Payment Channel</span>
                  <span className="font-medium text-[#F3F4F6]">{channelLabel(receipt.paymentChannel)}</span>
                </div>
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[#98A2B3]">Verification Status</span>
                  <span className="font-semibold text-[#DFC690]">Pending Admin Verification</span>
                </div>
                {(receipt.auditLogId || receipt.auditHash) && (
                  <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-[#0D1018]">
                    <span className="text-xs text-[#98A2B3] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#C9A96A]" />
                      <span>Immutable Audit Entry</span>
                    </span>
                    <span className="font-mono-num tabular-nums text-xs text-[#CBD5E1]">
                      {receipt.auditLogId ? `Log #${receipt.auditLogId}` : 'Sealed'}
                      {receipt.auditHash ? ` · SHA256 ${receipt.auditHash.slice(0, 12)}…` : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleResetForNewDeposit}
                  className="min-h-[48px] px-4 rounded-xl bg-[#151A24] border border-[#C9A96A]/28 text-sm font-semibold text-[#F3F4F6] hover:border-[#C9A96A]/60 transition-colors"
                >
                  New Deposit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenWalletHistory?.();
                  }}
                  className="min-h-[48px] px-4 rounded-xl bg-gradient-to-b from-[#DFC186] to-[#B28C49] text-[#0B0D10] text-sm font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_22px_-8px_rgba(201,169,106,0.5)] hover:brightness-105 active:translate-y-[1px] transition-all"
                >
                  Done &amp; Track Status
                </button>
              </div>
            </div>
          ) : (
            /* MAIN LUXURY VIP DEPOSIT WORKSPACE */
            <>
              {depositsDisabled && (
                <div className="rounded-xl bg-[#2A1218] border border-[#F87171]/40 px-4 py-3 text-xs text-[#FCA5A5] flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
                  <span>Deposits are temporarily paused by administration. Please try again shortly.</span>
                </div>
              )}

              {!isUpiConfigured && (
                <div className="rounded-xl bg-[#2A1218] border border-[#F87171]/40 px-4 py-3 text-xs text-[#FCA5A5] flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
                  <span>
                    Official UPI payment details have not been configured by the administrator yet. Once configured in the Admin Panel, live QR codes and Paytm/Google Pay links activate automatically.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* LEFT COLUMN: Amount Selection + Built-In Dynamic QR Generator */}
                <div className="lg:col-span-6 rounded-2xl bg-[#121620] border border-[#C9A96A]/22 p-4 sm:p-5 flex flex-col justify-between gap-4">
                  {/* Step 1: Amount Selector */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="vip-deposit-amount"
                        className="text-xs font-semibold text-[#DFC690]"
                      >
                        1. Select Deposit Amount
                      </label>
                      <span className="text-xs text-[#98A2B3] font-mono-num tabular-nums">
                        Min ₹{minDeposit.toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 font-mono-num text-xl font-bold text-[#C9A96A]">
                        ₹
                      </span>
                      <input
                        id="vip-deposit-amount"
                        type="number"
                        inputMode="numeric"
                        min={minDeposit}
                        max={500000}
                        step={1}
                        value={amountInput}
                        onChange={(e) => {
                          setAmountInput(e.target.value.replace(/[^0-9]/g, ''));
                          setErrorMsg(null);
                        }}
                        className="w-full h-13 pl-10 pr-4 rounded-xl bg-[#080A0F] border border-[#C9A96A]/30 focus:border-[#DFC690] font-mono-num tabular-nums text-2xl font-bold text-[#F6EFE0] transition-colors"
                      />
                    </div>

                    {/* Quick VIP Stakes */}
                    <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5 gap-2">
                      {quickAmounts.map((amt) => {
                        const selected = Number(amountInput) === amt;
                        return (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => {
                              setAmountInput(String(amt));
                              setErrorMsg(null);
                            }}
                            className={`min-h-[42px] px-2 rounded-xl font-mono-num tabular-nums text-xs font-bold transition-all whitespace-nowrap ${
                              selected
                                ? 'bg-gradient-to-b from-[#DFC186] to-[#B28C49] text-[#0B0D10] shadow-[0_4px_14px_-4px_rgba(201,169,106,0.55)]'
                                : 'bg-[#0B0E15] border border-[#C9A96A]/22 text-[#E5E7EB] hover:border-[#C9A96A]/55'
                            }`}
                          >
                            ₹{amt.toLocaleString('en-IN')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Built-in Dynamic QR Code Container (Pure White High Contrast) */}
                  <div className="pt-3 border-t border-white/8 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#DFC690]">
                        <QrCode className="w-4 h-4 shrink-0" />
                        <span>Live Built-In UPI QR</span>
                      </div>

                      {upiId && hasMerchantQr && (
                        <div className="inline-flex items-center p-0.5 rounded-lg bg-[#080A0F] border border-[#C9A96A]/22">
                          <button
                            type="button"
                            onClick={() => setQrMode('DYNAMIC')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              qrMode === 'DYNAMIC'
                                ? 'bg-[#C9A96A] text-[#0B0D10]'
                                : 'text-[#98A2B3] hover:text-[#F3F4F6]'
                            }`}
                          >
                            Live QR
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrMode('MERCHANT')}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              qrMode === 'MERCHANT'
                                ? 'bg-[#C9A96A] text-[#0B0D10]'
                                : 'text-[#98A2B3] hover:text-[#F3F4F6]'
                            }`}
                          >
                            Merchant QR
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-center gap-3">
                      {/* Pure white padded QR surface guarantees instant scanning in every lighting condition */}
                      <div className="p-3.5 rounded-2xl bg-[#FFFFFF] text-[#0B0D10] shadow-[0_14px_34px_-12px_rgba(0,0,0,0.85)] ring-2 ring-[#C9A96A]/50 flex flex-col items-center gap-2">
                        {qrMode === 'DYNAMIC' && qrDataUrl ? (
                          <img
                            src={qrDataUrl}
                            alt={`PRO MATKA UPI QR Code for ₹${isAmountValid ? parsedAmount : minDeposit}`}
                            className="w-44 h-44 sm:w-48 sm:h-48 object-contain block"
                          />
                        ) : hasMerchantQr && manualUpi?.qrImageUrl ? (
                          <img
                            src={manualUpi.qrImageUrl}
                            alt="Official PRO MATKA Merchant UPI QR Code"
                            referrerPolicy="no-referrer"
                            className="w-44 h-44 sm:w-48 sm:h-48 object-contain block"
                          />
                        ) : (
                          <div className="w-44 h-44 sm:w-48 sm:h-48 flex flex-col items-center justify-center text-center px-3 text-xs text-slate-600 gap-2">
                            <QrCode className="w-8 h-8 text-slate-400" />
                            <span>{qrError || 'UPI QR pending admin configuration'}</span>
                          </div>
                        )}
                        <div className="text-[11px] font-bold font-mono-num tabular-nums text-[#0B0D10] tracking-tight">
                          {isAmountValid
                            ? `Scan to pay ₹${parsedAmount.toLocaleString('en-IN')} · ${payeeName}`
                            : `Scan with Paytm, GPay or any UPI App`}
                        </div>
                      </div>

                      {/* Official UPI ID Copy + Save QR Bar */}
                      {upiId && (
                        <div className="w-full rounded-xl bg-[#080A0F] border border-[#C9A96A]/22 px-3 py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] text-[#98A2B3]">Official UPI ID</div>
                            <div className="font-mono-num text-xs sm:text-sm font-semibold text-[#F6EFE0] truncate">
                              {upiId}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              className="min-h-[40px] px-3 rounded-lg bg-[#181D29] border border-[#C9A96A]/30 text-xs font-semibold text-[#DFC690] hover:border-[#C9A96A]/65 inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              {copiedUpi ? (
                                <Check className="w-3.5 h-3.5 text-[#34D399]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                            </button>
                            {(qrDataUrl || hasMerchantQr) && (
                              <button
                                type="button"
                                onClick={handleDownloadQr}
                                aria-label="Save QR code image"
                                title="Save QR image"
                                className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-lg bg-[#181D29] border border-[#C9A96A]/22 text-[#CBD5E1] hover:text-[#DFC690] hover:border-[#C9A96A]/55 flex items-center justify-center"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: Instant Paytm & Google Pay Deep-Links + UTR Verification Form */}
                <div className="lg:col-span-6 flex flex-col justify-between gap-4">
                  {/* Step 2: Instant UPI Deep-Linking to Paytm & Google Pay */}
                  <div className="rounded-2xl bg-[#121620] border border-[#C9A96A]/22 p-4 sm:p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#DFC690]">
                        2. Instant UPI App Launch
                      </span>
                      <span className="text-[11px] text-[#98A2B3] font-mono-num tabular-nums">
                        {isAmountValid ? `₹${parsedAmount.toLocaleString('en-IN')} pre-filled` : 'Enter amount'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Paytm Deep-Link Button */}
                      <button
                        type="button"
                        disabled={!upiId || depositsDisabled}
                        onClick={() => triggerUpiAppLaunch('PAYTM', paytmDeepLink)}
                        className={`min-h-[54px] px-4 rounded-xl border flex items-center justify-between gap-2.5 transition-all active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed ${
                          paymentChannel === 'PAYTM'
                            ? 'bg-[#002970] border-[#38BDF8]/75 shadow-[0_10px_24px_-10px_rgba(56,189,248,0.5)]'
                            : 'bg-[#091833] border-[#38BDF8]/30 hover:border-[#38BDF8]/65 hover:bg-[#0D2144]'
                        }`}
                      >
                        <div className="flex flex-col items-start text-left min-w-0">
                          <PaytmBrandMark />
                          <span className="text-[11px] text-[#BAE6FD] font-medium whitespace-nowrap">
                            Instant UPI Pay
                          </span>
                        </div>
                        <ExternalLink className="w-4 h-4 text-[#7DD3FC] shrink-0" />
                      </button>

                      {/* Google Pay Deep-Link Button */}
                      <button
                        type="button"
                        disabled={!upiId || depositsDisabled}
                        onClick={() => triggerUpiAppLaunch('GPAY', gpayDeepLink)}
                        className={`min-h-[54px] px-4 rounded-xl border flex items-center justify-between gap-2.5 transition-all active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed ${
                          paymentChannel === 'GPAY'
                            ? 'bg-[#172133] border-[#DFC690]/75 shadow-[0_10px_24px_-10px_rgba(201,169,106,0.35)]'
                            : 'bg-[#101622] border-white/15 hover:border-[#C9A96A]/55 hover:bg-[#161E2E]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-[#FFFFFF] flex items-center justify-center shrink-0">
                            <GooglePayBrandMark />
                          </div>
                          <div className="text-left min-w-0">
                            <div className="text-sm font-bold text-[#F6EFE0] leading-tight whitespace-nowrap">
                              Google Pay
                            </div>
                            <div className="text-[11px] text-[#98A2B3] whitespace-nowrap">
                              Instant UPI Pay
                            </div>
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-[#DFC690] shrink-0" />
                      </button>
                    </div>

                    {upiId && (
                      <button
                        type="button"
                        disabled={depositsDisabled}
                        onClick={() => triggerUpiAppLaunch('UPI_QR', upiStandardUri)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#0A0D14] border border-white/10 hover:border-[#C9A96A]/45 text-xs font-medium text-[#CBD5E1] hover:text-[#F6EFE0] flex items-center justify-between gap-2 transition-colors disabled:opacity-45"
                      >
                        <span>Open in any other UPI app (PhonePe, BHIM, Cred)</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#C9A96A] shrink-0" />
                      </button>
                    )}

                    {launchedAppHint && (
                      <div className="rounded-xl bg-[#10B981]/12 border border-[#10B981]/35 px-3.5 py-2.5 text-xs text-[#A7F3D0] leading-relaxed">
                        {launchedAppHint}
                      </div>
                    )}
                  </div>

                  {/* Step 3: Post-Payment UTR Submission -> Immutable Admin Audit Log */}
                  <form
                    onSubmit={handleSubmitUtr}
                    className="rounded-2xl bg-[#121620] border border-[#C9A96A]/30 p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between"
                  >
                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="vip-deposit-utr"
                          className="text-xs font-semibold text-[#DFC690]"
                        >
                          3. Submit 12-Digit UTR Number
                        </label>
                        <span
                          className={`text-[11px] font-mono-num tabular-nums ${
                            utrLooksReady ? 'text-[#34D399] font-semibold' : 'text-[#98A2B3]'
                          }`}
                        >
                          {utrDigitCount} {utrDigitCount === 12 ? 'digits · Ready' : 'chars'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          ref={utrInputRef}
                          id="vip-deposit-utr"
                          type="text"
                          required
                          minLength={6}
                          maxLength={32}
                          autoComplete="off"
                          value={utrNumber}
                          onChange={(e) => {
                            setUtrNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                            setErrorMsg(null);
                          }}
                          placeholder="Enter 12-digit UTR (e.g. 423198765432)"
                          className="flex-1 min-w-0 h-12 px-3.5 rounded-xl bg-[#080A0F] border border-[#C9A96A]/32 focus:border-[#DFC690] font-mono-num tabular-nums tracking-[0.1em] text-sm sm:text-base font-bold text-[#F6EFE0] placeholder:text-[#64748B] placeholder:font-normal placeholder:tracking-normal transition-colors"
                        />
                        <button
                          type="button"
                          onClick={handlePasteUtr}
                          aria-label="Paste UTR from clipboard"
                          className="h-12 px-3 rounded-xl bg-[#181D29] border border-[#C9A96A]/28 text-xs font-semibold text-[#DFC690] hover:border-[#C9A96A]/65 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                        >
                          <ClipboardPaste className="w-4 h-4" />
                          <span className="hidden sm:inline">Paste</span>
                        </button>
                      </div>

                      {/* Optional Screenshot Attachment */}
                      <div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleScreenshotSelect}
                          className="hidden"
                          id="vip-deposit-screenshot"
                        />
                        {!screenshotDataUrl ? (
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => setShowReceiptUpload((v) => !v)}
                              className="text-[#CBD5E1] hover:text-[#DFC690] inline-flex items-center gap-1.5 font-medium py-1"
                            >
                              <Upload className="w-3.5 h-3.5 text-[#C9A96A]" />
                              <span>Attach payment screenshot (optional)</span>
                            </button>
                            <span className="text-[11px] text-[#98A2B3] whitespace-nowrap">
                              Via {channelLabel(paymentChannel)}
                            </span>
                          </div>
                        ) : (
                          <div className="rounded-xl bg-[#080A0F] border border-[#10B981]/40 px-3 py-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <ImageIcon className="w-4 h-4 text-[#34D399] shrink-0" />
                              <span className="text-xs text-[#E5E7EB] truncate">{screenshotName}</span>
                            </div>
                            <button
                              type="button"
                              onClick={handleClearScreenshot}
                              className="text-xs text-[#F87171] hover:underline shrink-0 px-1.5 py-1"
                            >
                              Remove
                            </button>
                          </div>
                        )}

                        {showReceiptUpload && !screenshotDataUrl && (
                          <label
                            htmlFor="vip-deposit-screenshot"
                            className="mt-2 flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#C9A96A]/40 bg-[#080A0F] px-3 py-3 text-xs text-[#CBD5E1] hover:border-[#DFC690] cursor-pointer transition-colors"
                          >
                            <Upload className="w-4 h-4 text-[#C9A96A]" />
                            <span>Tap to select PNG, JPEG, or WebP receipt (max 5 MB)</span>
                          </label>
                        )}
                      </div>

                      {errorMsg && (
                        <div
                          role="alert"
                          className="rounded-xl bg-[#2A1218] border border-[#F87171]/45 px-3.5 py-2.5 text-xs text-[#FCA5A5] leading-relaxed"
                        >
                          {errorMsg}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-2">
                      <button
                        type="submit"
                        disabled={submitting || !isUpiConfigured || depositsDisabled}
                        className="w-full min-h-[50px] px-5 rounded-xl bg-gradient-to-b from-[#E3C68A] to-[#B08A46] text-[#0B0D10] text-sm font-extrabold tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.5),0_4px_0_#7F602A,0_14px_28px_-10px_rgba(201,169,106,0.55)] hover:brightness-105 active:translate-y-[2px] active:shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_2px_0_#7F602A] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>
                          {submitting
                            ? 'Logging UTR to Audit Ledger...'
                            : `Submit UTR · ₹${isAmountValid ? parsedAmount.toLocaleString('en-IN') : '0'}`}
                        </span>
                      </button>

                      <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#98A2B3] text-center">
                        <Lock className="w-3 h-3 text-[#C9A96A] shrink-0" />
                        <span>
                          Routed directly to the immutable Admin Audit Log for swift verification &amp; wallet credit.
                        </span>
                      </div>
                    </div>
                  </form>
                </div>
              </div>

              {manualUpi?.instructions && (
                <div className="rounded-xl bg-[#10141D] border border-white/8 px-4 py-2.5 text-xs text-[#98A2B3] flex items-start gap-2 leading-relaxed">
                  <Sparkles className="w-3.5 h-3.5 text-[#C9A96A] shrink-0 mt-0.5" />
                  <span>{manualUpi.instructions}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
