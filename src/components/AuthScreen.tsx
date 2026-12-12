import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldCheck,
  Lock,
  Phone,
  User as UserIcon,
  ArrowRight,
  Eye,
  EyeOff,
  X,
  MessageCircle,
  Send,
  ExternalLink,
  KeyRound,
  CheckCircle2,
  RotateCcw,
  ChevronDown,
  Globe,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import {
  ApiError,
  apiRequest,
  setAdminToken,
  setPlayerToken,
  type AdminUser,
  type PlayerUser,
  type LanguageOption,
} from '../lib/api';
import { resolveBrandAssets } from '../lib/appearance';
import type { PublicAppearanceConfig } from '../shared/appearanceCatalog';
import { useTranslations } from '../i18n/translations';
import { BrandImage } from './BrandImage';

type AuthMode = 'LOGIN' | 'REGISTER' | 'FORGOT';

interface AuthScreenProps {
  lang: string;
  languages: LanguageOption[];
  telegramUrl: string;
  whatsappUrl: string;
  termsContent?: string;
  privacyContent?: string;
  appearance?: PublicAppearanceConfig | null;
  smsOtpEnabled?: boolean;
  onChangeLang: (code: string) => void;
  onAuthenticated: (user: PlayerUser, admin?: AdminUser | null) => void;
  onAdminOnlyAuthenticated: (admin: AdminUser) => void;
  showSplashInitially?: boolean;
}

function getSafeHttpUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function AuthScreen({
  lang,
  languages,
  telegramUrl,
  whatsappUrl,
  termsContent,
  privacyContent,
  appearance,
  smsOtpEnabled = false,
  onChangeLang,
  onAuthenticated,
  onAdminOnlyAuthenticated,
  showSplashInitially = true,
}: AuthScreenProps) {
  const t = useTranslations(lang);
  const isHindi = lang === 'hi';
  const brand = resolveBrandAssets(appearance);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [cardTilt, setCardTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });
  const [inputFocused, setInputFocused] = useState(false);

  const [showSplash, setShowSplash] = useState(showSplashInitially);
  const [mode, setMode] = useState<AuthMode>('LOGIN');

  // Form fields (Registration strictly: Full Name, Mobile Number, Password, Confirm Password)
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Server-backed SMS OTP state (EXCLUSIVELY for Forgot Password recovery)
  const [otpCode, setOtpCode] = useState('');
  const [otpSentForMobile, setOtpSentForMobile] = useState<string | null>(null);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [verifiedMobile, setVerifiedMobile] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [smsSetupRequiredError, setSmsSetupRequiredError] = useState(false);

  const [loginSuccessNotice, setLoginSuccessNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [legalModal, setLegalModal] = useState<'PRIVACY' | 'TERMS' | null>(null);

  const safeTelegramUrl = getSafeHttpUrl(telegramUrl);
  const safeWhatsappUrl = getSafeHttpUrl(whatsappUrl);

  useEffect(() => {
    if (!showSplash) return;
    const timer = setTimeout(() => setShowSplash(false), 1200);
    return () => clearTimeout(timer);
  }, [showSplash]);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const interval = setInterval(() => {
      setResendCountdown((sec) => (sec <= 1 ? 0 : sec - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCountdown]);

  const resetOtpFlow = () => {
    setOtpCode('');
    setOtpSentForMobile(null);
    setOtpNotice(null);
    setVerifiedMobile(null);
    setVerificationToken(null);
    setResendCountdown(0);
    setSmsSetupRequiredError(false);
  };

  const switchMode = (nextMode: AuthMode, keepSuccessNotice = false) => {
    setMode(nextMode);
    setError(null);
    if (!keepSuccessNotice) setLoginSuccessNotice(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    resetOtpFlow();
  };

  const handleMobileChange = (rawValue: string) => {
    const digits = rawValue.replace(/\D/g, '').slice(0, 10);
    setMobile(digits);
    setError(null);
    if (otpSentForMobile && otpSentForMobile !== digits) {
      setOtpSentForMobile(null);
      setOtpCode('');
      setOtpNotice(null);
    }
    if (verifiedMobile && verifiedMobile !== digits) {
      setVerifiedMobile(null);
      setVerificationToken(null);
    }
  };

  // Subtle hardware-accelerated 3D tilt on desktop hover (stationary while typing)
  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || inputFocused || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setCardTilt({ rx: -py * 4.5, ry: px * 4.5 });
  };

  const handleCardPointerLeave = () => {
    setCardTilt({ rx: 0, ry: 0 });
  };

  const handleSendResetOtp = async () => {
    setError(null);
    setOtpNotice(null);
    setSmsSetupRequiredError(false);
    const digits = mobile.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError(
        isHindi
          ? 'कृपया 6–9 से शुरू होने वाला मान्य 10-अंकीय मोबाइल नंबर दर्ज करें।'
          : 'Please enter a valid 10-digit mobile number starting with 6–9.'
      );
      return;
    }

    setSendingOtp(true);
    try {
      const res = await apiRequest<{
        success: boolean;
        mobile: string;
        resendAfterSeconds: number;
        message: string;
      }>('/api/auth/otp/send', {
        method: 'POST',
        body: { mobile: digits, purpose: 'RESET_PASSWORD' },
      });
      setOtpSentForMobile(digits);
      setOtpCode('');
      setOtpNotice(res.message);
      setResendCountdown(res.resendAfterSeconds || 60);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SMS_NOT_CONFIGURED') {
        setSmsSetupRequiredError(true);
      }
      if (err instanceof ApiError && err.retryAfterSeconds) {
        setResendCountdown(err.retryAfterSeconds);
      }
      setError(err instanceof Error ? err.message : 'Unable to send OTP right now.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyResetOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    const digits = mobile.replace(/\D/g, '');
    const cleanOtp = otpCode.replace(/\D/g, '');

    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError(isHindi ? 'कृपया मान्य 10-अंकीय मोबाइल नंबर दर्ज करें।' : 'Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError(isHindi ? 'कृपया 6-अंकीय SMS OTP दर्ज करें।' : 'Please enter the 6-digit SMS verification code.');
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await apiRequest<{
        verified: boolean;
        mobile: string;
        verificationToken: string;
        message: string;
      }>('/api/auth/otp/verify', {
        method: 'POST',
        body: { mobile: digits, purpose: 'RESET_PASSWORD', otp: cleanOtp },
      });
      if (!res.verified || !res.verificationToken) {
        setError('Mobile verification could not be confirmed by the server.');
        return;
      }
      setVerifiedMobile(digits);
      setVerificationToken(res.verificationToken);
      setOtpNotice(res.message);
      setOtpCode('');
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'OTP_LOCKED' || err.code === 'OTP_EXPIRED')) {
        setOtpCode('');
      }
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoginSuccessNotice(null);

    const digits = mobile.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError(
        isHindi
          ? 'कृपया 6–9 से शुरू होने वाला मान्य 10-अंकीय मोबाइल नंबर दर्ज करें।'
          : 'Please enter a valid 10-digit mobile number starting with 6–9.'
      );
      return;
    }

    if (mode === 'REGISTER') {
      const trimmedName = name.trim();
      if (trimmedName.length < 2 || trimmedName.length > 60) {
        setError(
          isHindi
            ? 'कृपया अपना पूरा नाम दर्ज करें (2 से 60 अक्षर)।'
            : 'Please enter your full name (2 to 60 characters).'
        );
        return;
      }
      if (password.length < 8) {
        setError(
          isHindi
            ? 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।'
            : 'Password must be at least 8 characters long.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(
          isHindi
            ? 'पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।'
            : 'Password and confirm password do not match.'
        );
        return;
      }

      setLoading(true);
      try {
        const res = await apiRequest<{ token: string; user: PlayerUser }>('/api/auth/register', {
          method: 'POST',
          body: {
            name: trimmedName,
            mobile: digits,
            password,
            confirmPassword,
          },
        });
        setPlayerToken(res.token);
        onAuthenticated(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'FORGOT') {
      if (!smsOtpEnabled || smsSetupRequiredError) {
        return;
      }
      if (!verificationToken || verifiedMobile !== digits) {
        if (otpSentForMobile === digits) {
          await handleVerifyResetOtp();
        } else {
          await handleSendResetOtp();
        }
        return;
      }
      if (password.length < 8) {
        setError(
          isHindi
            ? 'नया पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।'
            : 'New password must be at least 8 characters long.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(
          isHindi
            ? 'नया पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।'
            : 'New password and confirm password do not match.'
        );
        return;
      }

      setLoading(true);
      try {
        const res = await apiRequest<{ success: boolean; message: string }>('/api/auth/password-reset', {
          method: 'POST',
          body: {
            mobile: digits,
            password,
            confirmPassword,
            verificationToken,
          },
        });
        setLoginSuccessNotice(
          res.message ||
            (isHindi
              ? 'आपका पासवर्ड अपडेट हो गया है। कृपया नए पासवर्ड से साइन इन करें।'
              : 'Password updated successfully. Please sign in with your new password.')
        );
        switchMode('LOGIN', true);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'OTP_VERIFICATION_REQUIRED') {
          setVerifiedMobile(null);
          setVerificationToken(null);
          setOtpSentForMobile(null);
        }
        setError(err instanceof Error ? err.message : 'Password reset failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    // LOGIN (Unified Role-Aware Sign In: Mobile Number + Password)
    if (!password) {
      setError(isHindi ? 'कृपया अपना पासवर्ड दर्ज करें।' : 'Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{
        token?: string;
        user?: PlayerUser;
        adminToken?: string;
        admin?: AdminUser;
        adminOnly?: boolean;
      }>('/api/auth/login', {
        method: 'POST',
        body: { mobile: digits, password },
      });
      if (res.adminToken) {
        setAdminToken(res.adminToken);
      } else {
        setAdminToken(null);
      }
      if (res.adminOnly && res.admin) {
        setPlayerToken(null);
        onAdminOnlyAuthenticated(res.admin);
      } else if (res.token && res.user) {
        setPlayerToken(res.token);
        onAuthenticated(res.user, res.admin || null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const digits = mobile.replace(/\D/g, '');
  const isResetVerified = mode === 'FORGOT' && Boolean(verificationToken && verifiedMobile === digits);
  const isResetOtpStage = mode === 'FORGOT' && !isResetVerified && otpSentForMobile === digits;
  const passwordsMatch = Boolean(password && confirmPassword && password === confirmPassword);
  const passwordsMismatch = Boolean(confirmPassword && password !== confirmPassword);

  const enabledLanguages = languages.filter((l) => l.enabled);

  return (
    <div className="pm-auth-luxury-root relative min-h-screen flex flex-col overflow-x-clip selection:bg-[#D4AF37]/30 selection:text-[#F7F8FA]">
      {/* Subtle architectural perspective grid */}
      <div aria-hidden="true" className="pm-auth-luxury-grid-overlay pointer-events-none fixed inset-0 z-0" />

      <AnimatePresence mode="wait">
        {showSplash ? (
          <motion.div
            key="splash"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0D10] px-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center text-center"
            >
              <div className="pm-auth-3d-medallion w-28 h-28 mb-6">
                <div className="w-full h-full rounded-full overflow-hidden bg-[#141820]">
                  <BrandImage
                    src={brand.splashLogo}
                    alt="PRO MATKA Emblem"
                    className="w-full h-full object-cover"
                    fallbackType="logo"
                    isCustomUploaded={brand.isCustomSplashLogo}
                  />
                </div>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[0.22em] text-[#F3D58D]">
                PRO MATKA
              </h1>
              <p className="mt-2.5 text-sm text-[#B8C0CC] tracking-wide">
                {isHindi ? 'प्रीमियम मेंबर प्लेटफॉर्म' : 'Premium Member Platform'}
              </p>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div
            key="auth-content"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex-1 flex flex-col"
          >
            {/* Top Minimal Header Bar */}
            <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="pm-auth-3d-medallion w-10 h-10 shrink-0">
                  <div className="w-full h-full rounded-full overflow-hidden bg-[#141820]">
                    <BrandImage
                      src={brand.inAppLogo}
                      alt="PRO MATKA"
                      className="w-full h-full object-cover"
                      fallbackType="logo"
                      isCustomUploaded={brand.isCustomInAppLogo}
                    />
                  </div>
                </div>
                <div>
                  <span className="font-display text-base sm:text-lg font-bold tracking-[0.16em] text-[#F3D58D] block leading-tight">
                    PRO MATKA
                  </span>
                  <span className="text-[11px] text-[#9AA4B4] block leading-snug">
                    {isHindi ? 'सुरक्षित सदस्य पोर्टल' : 'Verified Member Portal'}
                  </span>
                </div>
              </div>

              {enabledLanguages.length > 1 && (
                <div className="relative">
                  <Globe className="w-4 h-4 text-[#D4AF37] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                  <select
                    aria-label="Language"
                    value={lang}
                    onChange={(e) => onChangeLang(e.target.value)}
                    className="appearance-none h-10 pl-9 pr-8 rounded-xl bg-[#141820] border border-[#D4AF37]/30 text-xs font-semibold text-[#F7F8FA] focus:outline-none focus:border-[#D4AF37] cursor-pointer"
                  >
                    {enabledLanguages.map((l) => (
                      <option key={l.code} value={l.code} className="bg-[#141820] text-[#F7F8FA]">
                        {l.nativeName}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#B8C0CC] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              )}
            </header>

            {/* Responsive Mobile-First Layout Expanding Cleanly to 12-Col Desktop Split */}
            <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 flex items-center justify-center">
              <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                {/* Desktop Luxury Showcase Column (Hidden on compact mobile so form is front & center) */}
                <section className="hidden lg:flex lg:col-span-6 flex-col justify-center">
                  <div className="pm-auth-3d-showcase p-9 xl:p-11 space-y-7">
                    <div className="flex items-center gap-5">
                      <div className="pm-auth-3d-medallion w-24 h-24 shrink-0">
                        <div className="w-full h-full rounded-full overflow-hidden bg-[#141820]">
                          <BrandImage
                            src={brand.splashLogo}
                            alt="PRO MATKA Royal Emblem"
                            className="w-full h-full object-cover"
                            fallbackType="logo"
                            isCustomUploaded={brand.isCustomSplashLogo}
                          />
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                          {isHindi ? 'प्रो मटका · आधिकारिक मंच' : 'PRO MATKA · Official Platform'}
                        </p>
                        <h1 className="mt-1.5 font-display text-3xl xl:text-4xl font-bold text-[#F7F8FA] leading-tight">
                          {isHindi ? 'तेज़, पारदर्शी और सुरक्षित अनुभव' : 'Precision. Speed. Verified Ledger.'}
                        </h1>
                      </div>
                    </div>

                    <p className="text-[15px] text-[#B8C0CC] leading-relaxed">
                      {isHindi
                        ? 'अपने मोबाइल नंबर और पासवर्ड के साथ सुरक्षित रूप से लॉगिन करें। आपका खाता, वॉलेट बैलेंस, बिड रिकॉर्ड और पासबुक इतिहास क्लाउड सर्वर पर स्थायी रूप से सुरक्षित रहते हैं।'
                        : 'Sign in or create your PRO MATKA member account in seconds. Every wallet balance, ticket, and passbook entry is safeguarded on our persistent central ledger.'}
                    </p>

                    <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#D4AF37]/15">
                      <div className="rounded-xl bg-[#0D1016]/90 border border-[#D4AF37]/18 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#F3D58D]">
                          {isHindi ? 'त्वरित पंजीकरण' : 'Instant Onboarding'}
                        </p>
                        <p className="mt-1 text-xs text-[#B8C0CC] leading-relaxed">
                          {isHindi
                            ? 'केवल नाम, मोबाइल नंबर और पासवर्ड से तुरंत खाता बनाएं।'
                            : 'Register in seconds with your full name, mobile number, and password.'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#0D1016]/90 border border-[#D4AF37]/18 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#F3D58D]">
                          {isHindi ? 'स्थायी डेटा सुरक्षा' : 'Permanent Account Ledger'}
                        </p>
                        <p className="mt-1 text-xs text-[#B8C0CC] leading-relaxed">
                          {isHindi
                            ? 'सत्यापित परिणाम, सटीक सेटलमेंट और सुरक्षित वॉलेट रिकॉर्ड।'
                            : 'Verified results, atomic settlements, and encrypted credentials.'}
                        </p>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Primary 3D Elevated Auth Card Column */}
                <section className="lg:col-span-6 w-full max-w-[460px] mx-auto pm-auth-3d-stage">
                  {/* Compact Mobile Brand Crest */}
                  <div className="flex lg:hidden flex-col items-center text-center mb-6">
                    <div className="pm-auth-3d-medallion w-20 h-20 mb-3.5">
                      <div className="w-full h-full rounded-full overflow-hidden bg-[#141820]">
                        <BrandImage
                          src={brand.splashLogo}
                          alt="PRO MATKA Emblem"
                          className="w-full h-full object-cover"
                          fallbackType="logo"
                          isCustomUploaded={brand.isCustomSplashLogo}
                        />
                      </div>
                    </div>
                    <h1 className="font-display text-2xl font-bold tracking-[0.18em] text-[#F3D58D]">
                      PRO MATKA
                    </h1>
                    <p className="mt-1 text-xs text-[#B8C0CC]">
                      {mode === 'REGISTER'
                        ? isHindi
                          ? 'नया सदस्य खाता बनाएं'
                          : 'Create your member account'
                        : mode === 'FORGOT'
                        ? isHindi
                          ? 'पासवर्ड रिकवरी'
                          : 'Account Password Recovery'
                        : isHindi
                        ? 'अपने खाते में सुरक्षित साइन इन करें'
                        : 'Sign in securely to your account'}
                    </p>
                  </div>

                  <div
                    ref={cardRef}
                    onPointerMove={handleCardPointerMove}
                    onPointerLeave={handleCardPointerLeave}
                    style={{
                      transform: inputFocused
                        ? 'none'
                        : `rotateX(${cardTilt.rx}deg) rotateY(${cardTilt.ry}deg)`,
                    }}
                    className="pm-auth-3d-card p-6 sm:p-8"
                  >
                    {/* Segmented Mode Switcher for Login & Register */}
                    {mode !== 'FORGOT' ? (
                      <div className="pm-auth-3d-tabs grid grid-cols-2 gap-1 mb-6" role="tablist">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={mode === 'LOGIN'}
                          onClick={() => switchMode('LOGIN')}
                          className={`h-11 rounded-xl text-sm font-semibold transition-all duration-150 ${
                            mode === 'LOGIN'
                              ? 'pm-auth-3d-tab-active'
                              : 'text-[#B8C0CC] hover:text-[#F7F8FA]'
                          }`}
                        >
                          {isHindi ? 'साइन इन' : t('signIn') || 'Sign In'}
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={mode === 'REGISTER'}
                          onClick={() => switchMode('REGISTER')}
                          className={`h-11 rounded-xl text-sm font-semibold transition-all duration-150 ${
                            mode === 'REGISTER'
                              ? 'pm-auth-3d-tab-active'
                              : 'text-[#B8C0CC] hover:text-[#F7F8FA]'
                          }`}
                        >
                          {isHindi ? 'नया खाता' : t('register') || 'Create Account'}
                        </button>
                      </div>
                    ) : (
                      <div className="mb-6 pb-4 border-b border-[#D4AF37]/18 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/14 border border-[#D4AF37]/35 flex items-center justify-center text-[#F3D58D]">
                            <KeyRound className="w-4 h-4" />
                          </div>
                          <div>
                            <h2 className="text-base font-bold text-[#F7F8FA] leading-tight">
                              {isHindi ? 'पासवर्ड रीसेट करें' : 'Reset Password'}
                            </h2>
                            <p className="text-xs text-[#9AA4B4]">
                              {isHindi ? 'मोबाइल OTP सत्यापन द्वारा रिकवरी' : 'OTP-verified account recovery'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => switchMode('LOGIN')}
                          className="h-9 px-3 rounded-lg border border-[#B8C0CC]/25 text-xs font-semibold text-[#E5E9F0] hover:border-[#D4AF37]/50 hover:text-[#F3D58D] transition-colors flex items-center gap-1.5"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'वापस' : 'Back'}</span>
                        </button>
                      </div>
                    )}

                    {/* Success Banner (e.g., after password reset) */}
                    {loginSuccessNotice && mode === 'LOGIN' && (
                      <div
                        role="status"
                        className="mb-5 rounded-xl bg-emerald-500/12 border border-emerald-400/35 px-4 py-3 text-xs font-medium text-emerald-200 flex items-start gap-2.5"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{loginSuccessNotice}</span>
                      </div>
                    )}

                    {/* FORM AREA */}
                    <form
                      onSubmit={handleSubmit}
                      onFocus={() => setInputFocused(true)}
                      onBlur={() => setInputFocused(false)}
                      className="space-y-4"
                      noValidate
                    >
                      {/* ================= LOGIN VIEW ================= */}
                      {mode === 'LOGIN' && (
                        <>
                          <div>
                            <label
                              htmlFor="pm-login-mobile"
                              className="block text-xs font-semibold text-[#D6DCE6] mb-1.5"
                            >
                              {isHindi ? 'मोबाइल नंबर' : 'Mobile Number'}
                            </label>
                            <div className="relative">
                              <Phone className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <span className="absolute left-10 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#9AA4B4] select-none">
                                +91
                              </span>
                              <input
                                id="pm-login-mobile"
                                type="tel"
                                inputMode="numeric"
                                autoComplete="tel"
                                value={mobile}
                                onChange={(e) => handleMobileChange(e.target.value)}
                                placeholder={isHindi ? '10 अंकों का मोबाइल नंबर' : '10-digit mobile number'}
                                className="pm-auth-3d-input w-full h-12 pl-[4.75rem] pr-4 text-sm font-medium tracking-wide"
                                maxLength={10}
                                required
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <label
                                htmlFor="pm-login-password"
                                className="block text-xs font-semibold text-[#D6DCE6]"
                              >
                                {isHindi ? 'पासवर्ड' : 'Password'}
                              </label>
                              <button
                                type="button"
                                onClick={() => switchMode('FORGOT')}
                                className="text-xs font-semibold text-[#F3D58D] hover:text-[#FFF0C2] transition-colors py-0.5"
                              >
                                {isHindi ? 'पासवर्ड भूल गए?' : 'Forgot Password?'}
                              </button>
                            </div>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="pm-login-password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => {
                                  setPassword(e.target.value);
                                  setError(null);
                                }}
                                placeholder={isHindi ? 'अपना पासवर्ड दर्ज करें' : 'Enter your password'}
                                className="pm-auth-3d-input w-full h-12 pl-10 pr-12 text-sm"
                                required
                              />
                              <button
                                type="button"
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                onClick={() => setShowPassword((v) => !v)}
                                className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#9AA4B4] hover:text-[#F7F8FA] transition-colors"
                              >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>

                          <div className="pt-2">
                            <button
                              type="submit"
                              disabled={loading}
                              className="pm-auth-3d-cta w-full h-12 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <span>
                                {loading
                                  ? isHindi
                                    ? 'साइन इन हो रहा है...'
                                    : 'Signing In...'
                                  : isHindi
                                  ? 'साइन इन करें'
                                  : t('signIn') || 'Sign In'}
                              </span>
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      )}

                      {/* ================= REGISTRATION VIEW (Strictly 4 Fields, NO OTP) ================= */}
                      {mode === 'REGISTER' && (
                        <>
                          <div>
                            <label
                              htmlFor="pm-reg-name"
                              className="block text-xs font-semibold text-[#D6DCE6] mb-1.5"
                            >
                              {isHindi ? 'पूरा नाम' : 'Full Name'}
                            </label>
                            <div className="relative">
                              <UserIcon className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="pm-reg-name"
                                type="text"
                                autoComplete="name"
                                value={name}
                                onChange={(e) => {
                                  setName(e.target.value.slice(0, 60));
                                  setError(null);
                                }}
                                placeholder={isHindi ? 'अपना पूरा नाम दर्ज करें' : 'Enter your full name'}
                                className="pm-auth-3d-input w-full h-12 pl-10 pr-4 text-sm"
                                maxLength={60}
                                required
                              />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="pm-reg-mobile"
                              className="block text-xs font-semibold text-[#D6DCE6] mb-1.5"
                            >
                              {isHindi ? 'मोबाइल नंबर' : 'Mobile Number'}
                            </label>
                            <div className="relative">
                              <Phone className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <span className="absolute left-10 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#9AA4B4] select-none">
                                +91
                              </span>
                              <input
                                id="pm-reg-mobile"
                                type="tel"
                                inputMode="numeric"
                                autoComplete="tel"
                                value={mobile}
                                onChange={(e) => handleMobileChange(e.target.value)}
                                placeholder={isHindi ? '10 अंकों का मोबाइल नंबर' : '10-digit mobile number'}
                                className="pm-auth-3d-input w-full h-12 pl-[4.75rem] pr-4 text-sm font-medium tracking-wide"
                                maxLength={10}
                                required
                              />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="pm-reg-password"
                              className="block text-xs font-semibold text-[#D6DCE6] mb-1.5"
                            >
                              {isHindi ? 'पासवर्ड (कम से कम 8 अक्षर)' : 'Password (min. 8 characters)'}
                            </label>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="pm-reg-password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="new-password"
                                value={password}
                                onChange={(e) => {
                                  setPassword(e.target.value);
                                  setError(null);
                                }}
                                placeholder={isHindi ? 'मजबूत पासवर्ड बनाएं' : 'Create a strong password'}
                                className="pm-auth-3d-input w-full h-12 pl-10 pr-12 text-sm"
                                required
                              />
                              <button
                                type="button"
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                onClick={() => setShowPassword((v) => !v)}
                                className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#9AA4B4] hover:text-[#F7F8FA] transition-colors"
                              >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="pm-reg-confirm-password"
                              className="block text-xs font-semibold text-[#D6DCE6] mb-1.5"
                            >
                              {isHindi ? 'पासवर्ड की पुष्टि करें' : 'Confirm Password'}
                            </label>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="pm-reg-confirm-password"
                                type={showConfirmPassword ? 'text' : 'password'}
                                autoComplete="new-password"
                                value={confirmPassword}
                                onChange={(e) => {
                                  setConfirmPassword(e.target.value);
                                  setError(null);
                                }}
                                placeholder={isHindi ? 'पासवर्ड दोबारा दर्ज करें' : 'Re-enter your password'}
                                className="pm-auth-3d-input w-full h-12 pl-10 pr-12 text-sm"
                                required
                              />
                              <button
                                type="button"
                                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                                onClick={() => setShowConfirmPassword((v) => !v)}
                                className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#9AA4B4] hover:text-[#F7F8FA] transition-colors"
                              >
                                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                            {passwordsMatch && (
                              <p className="mt-1.5 text-xs text-emerald-300 flex items-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                <span>{isHindi ? 'पासवर्ड मेल खाता है' : 'Passwords match'}</span>
                              </p>
                            )}
                            {passwordsMismatch && (
                              <p className="mt-1.5 text-xs text-rose-300">
                                {isHindi ? 'पासवर्ड मेल नहीं खा रहा है' : 'Passwords do not match yet'}
                              </p>
                            )}
                          </div>

                          <div className="pt-2">
                            <button
                              type="submit"
                              disabled={loading}
                              className="pm-auth-3d-cta w-full h-12 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <span>
                                {loading
                                  ? isHindi
                                    ? 'खाता बन रहा है...'
                                    : 'Creating Account...'
                                  : isHindi
                                  ? 'खाता बनाएं'
                                  : 'Create Account'}
                              </span>
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      )}

                      {/* ================= FORGOT PASSWORD VIEW (OTP Recovery Only / Clear Setup-Required State) ================= */}
                      {mode === 'FORGOT' && (
                        <>
                          {!smsOtpEnabled || smsSetupRequiredError ? (
                            <div className="rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/35 p-4 sm:p-5 space-y-3.5">
                              <div className="flex items-start gap-3">
                                <AlertTriangle className="w-5 h-5 text-[#F3D58D] shrink-0 mt-0.5" />
                                <div className="space-y-1.5">
                                  <h3 className="text-sm font-bold text-[#F7F8FA]">
                                    {isHindi
                                      ? 'SMS OTP सेवा कॉन्फ़िगरेशन लंबित है'
                                      : 'SMS OTP Gateway Setup Pending'}
                                  </h3>
                                  <p className="text-xs text-[#C7CFDC] leading-relaxed">
                                    {isHindi
                                      ? 'स्वचालित पासवर्ड रीसेट OTP भेजने के लिए लाइव SMS गेटवे क्रेडेंशियल अभी सेट नहीं हैं। तुरंत और सुरक्षित पासवर्ड रिकवरी के लिए कृपया हमारे आधिकारिक एडमिन सहायता केंद्र से संपर्क करें।'
                                      : 'Live SMS gateway credentials are not yet configured for automated OTP delivery. For immediate and secure password recovery, please contact our official Admin Concierge below.'}
                                  </p>
                                </div>
                              </div>

                              {(safeWhatsappUrl || safeTelegramUrl) && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                  {safeWhatsappUrl && (
                                    <a
                                      href={safeWhatsappUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="h-11 px-4 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25 transition-colors text-xs font-semibold flex items-center justify-center gap-2"
                                    >
                                      <MessageCircle className="w-4 h-4" />
                                      <span>{isHindi ? 'WhatsApp सहायता' : 'WhatsApp Recovery'}</span>
                                      <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                                    </a>
                                  )}
                                  {safeTelegramUrl && (
                                    <a
                                      href={safeTelegramUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="h-11 px-4 rounded-xl bg-sky-500/15 border border-sky-400/40 text-sky-200 hover:bg-sky-500/25 transition-colors text-xs font-semibold flex items-center justify-center gap-2"
                                    >
                                      <Send className="w-4 h-4" />
                                      <span>{isHindi ? 'Telegram सहायता' : 'Telegram Recovery'}</span>
                                      <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                                    </a>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <>
                              <div>
                                <label
                                  htmlFor="pm-forgot-mobile"
                                  className="block text-xs font-semibold text-[#D6DCE6] mb-1.5"
                                >
                                  {isHindi ? 'पंजीकृत मोबाइल नंबर' : 'Registered Mobile Number'}
                                </label>
                                <div className="relative">
                                  <Phone className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <span className="absolute left-10 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#9AA4B4] select-none">
                                    +91
                                  </span>
                                  <input
                                    id="pm-forgot-mobile"
                                    type="tel"
                                    inputMode="numeric"
                                    value={mobile}
                                    onChange={(e) => handleMobileChange(e.target.value)}
                                    disabled={isResetVerified}
                                    placeholder={isHindi ? '10 अंकों का मोबाइल नंबर' : '10-digit mobile number'}
                                    className="pm-auth-3d-input w-full h-12 pl-[4.75rem] pr-4 text-sm font-medium tracking-wide disabled:opacity-70"
                                    maxLength={10}
                                    required
                                  />
                                </div>
                              </div>

                              {!isResetVerified && !isResetOtpStage && (
                                <button
                                  type="button"
                                  disabled={sendingOtp || digits.length !== 10}
                                  onClick={handleSendResetOtp}
                                  className="pm-auth-3d-cta w-full h-12 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  <span>
                                    {sendingOtp
                                      ? isHindi
                                        ? 'OTP भेजा जा रहा है...'
                                        : 'Sending SMS OTP...'
                                      : isHindi
                                      ? 'SMS OTP भेजें'
                                      : 'Send Recovery OTP'}
                                  </span>
                                  <ArrowRight className="w-4 h-4" />
                                </button>
                              )}

                              {isResetOtpStage && (
                                <div className="space-y-4">
                                  {otpNotice && (
                                    <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/35 px-3.5 py-2.5 text-xs text-emerald-200">
                                      {otpNotice}
                                    </div>
                                  )}
                                  <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                      <label
                                        htmlFor="pm-forgot-otp"
                                        className="block text-xs font-semibold text-[#D6DCE6]"
                                      >
                                        {isHindi ? '6-अंकीय SMS OTP' : '6-Digit SMS OTP'}
                                      </label>
                                      <button
                                        type="button"
                                        disabled={sendingOtp || resendCountdown > 0}
                                        onClick={handleSendResetOtp}
                                        className="text-xs font-semibold text-[#F3D58D] hover:text-[#FFF0C2] disabled:opacity-50 flex items-center gap-1"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>
                                          {resendCountdown > 0
                                            ? `${resendCountdown}s`
                                            : isHindi
                                            ? 'पुनः भेजें'
                                            : 'Resend OTP'}
                                        </span>
                                      </button>
                                    </div>
                                    <input
                                      id="pm-forgot-otp"
                                      type="text"
                                      inputMode="numeric"
                                      autoComplete="one-time-code"
                                      value={otpCode}
                                      onChange={(e) => {
                                        setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                                        setError(null);
                                      }}
                                      placeholder="• • • • • •"
                                      className="pm-auth-3d-input w-full h-12 px-4 text-center font-mono text-lg tracking-[0.45em]"
                                      maxLength={6}
                                      required
                                    />
                                  </div>

                                  <button
                                    type="button"
                                    disabled={verifyingOtp || otpCode.length !== 6}
                                    onClick={() => handleVerifyResetOtp()}
                                    className="pm-auth-3d-cta w-full h-12 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer"
                                  >
                                    <span>
                                      {verifyingOtp
                                        ? isHindi
                                          ? 'सत्यापन हो रहा है...'
                                          : 'Verifying OTP...'
                                        : isHindi
                                        ? 'OTP सत्यापित करें'
                                        : 'Verify OTP'}
                                    </span>
                                    <ArrowRight className="w-4 h-4" />
                                  </button>
                                </div>
                              )}

                              {isResetVerified && (
                                <div className="space-y-4">
                                  <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/35 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                    <span>
                                      {isHindi
                                        ? 'मोबाइल सत्यापित हो गया। नीचे नया पासवर्ड सेट करें।'
                                        : 'Mobile verified. Enter your new password below.'}
                                    </span>
                                  </div>

                                  <div>
                                    <label
                                      htmlFor="pm-reset-password"
                                      className="block text-xs font-semibold text-[#D6DCE6] mb-1.5"
                                    >
                                      {isHindi ? 'नया पासवर्ड' : 'New Password'}
                                    </label>
                                    <div className="relative">
                                      <Lock className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                      <input
                                        id="pm-reset-password"
                                        type={showPassword ? 'text' : 'password'}
                                        autoComplete="new-password"
                                        value={password}
                                        onChange={(e) => {
                                          setPassword(e.target.value);
                                          setError(null);
                                        }}
                                        placeholder={isHindi ? 'कम से कम 8 अक्षर' : 'Minimum 8 characters'}
                                        className="pm-auth-3d-input w-full h-12 pl-10 pr-12 text-sm"
                                        required
                                      />
                                      <button
                                        type="button"
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        onClick={() => setShowPassword((v) => !v)}
                                        className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#9AA4B4] hover:text-[#F7F8FA]"
                                      >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                      </button>
                                    </div>
                                  </div>

                                  <div>
                                    <label
                                      htmlFor="pm-reset-confirm"
                                      className="block text-xs font-semibold text-[#D6DCE6] mb-1.5"
                                    >
                                      {isHindi ? 'नए पासवर्ड की पुष्टि करें' : 'Confirm New Password'}
                                    </label>
                                    <div className="relative">
                                      <Lock className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                      <input
                                        id="pm-reset-confirm"
                                        type={showConfirmPassword ? 'text' : 'password'}
                                        autoComplete="new-password"
                                        value={confirmPassword}
                                        onChange={(e) => {
                                          setConfirmPassword(e.target.value);
                                          setError(null);
                                        }}
                                        placeholder={isHindi ? 'नया पासवर्ड दोबारा दर्ज करें' : 'Re-enter new password'}
                                        className="pm-auth-3d-input w-full h-12 pl-10 pr-12 text-sm"
                                        required
                                      />
                                      <button
                                        type="button"
                                        aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                                        onClick={() => setShowConfirmPassword((v) => !v)}
                                        className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg text-[#9AA4B4] hover:text-[#F7F8FA]"
                                      >
                                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                      </button>
                                    </div>
                                  </div>

                                  <button
                                    type="submit"
                                    disabled={loading}
                                    className="pm-auth-3d-cta w-full h-12 px-5 text-sm flex items-center justify-center gap-2 cursor-pointer"
                                  >
                                    <span>
                                      {loading
                                        ? isHindi
                                          ? 'अपडेट हो रहा है...'
                                          : 'Updating Password...'
                                        : isHindi
                                        ? 'पासवर्ड अपडेट करें'
                                        : 'Update Password'}
                                    </span>
                                    <ArrowRight className="w-4 h-4" />
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </>
                      )}

                      {error && (
                        <div
                          role="alert"
                          className="rounded-xl bg-rose-500/12 border border-rose-400/40 px-4 py-3 text-xs font-medium text-rose-200 leading-relaxed"
                        >
                          {error}
                        </div>
                      )}
                    </form>

                    {/* Footer Security Note inside Card */}
                    <div className="mt-6 pt-4 border-t border-[#D4AF37]/15 flex items-center justify-center gap-2 text-xs text-[#9AA4B4]">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        {isHindi
                          ? 'एन्क्रिप्टेड क्रेडेंशियल · स्थायी सुरक्षित खाता'
                          : 'Encrypted credentials · Persistent member ledger'}
                      </span>
                    </div>
                  </div>

                  {/* Legal Links */}
                  <div className="mt-5 flex items-center justify-center gap-4 text-xs text-[#9AA4B4]">
                    <button
                      type="button"
                      onClick={() => setLegalModal('PRIVACY')}
                      className="hover:text-[#F3D58D] transition-colors py-1"
                    >
                      {t('privacyNotice')}
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setLegalModal('TERMS')}
                      className="hover:text-[#F3D58D] transition-colors py-1"
                    >
                      {t('termsOfUse')}
                    </button>
                  </div>
                </section>
              </div>
            </main>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Privacy & Terms Modal */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg pm-auth-3d-card p-6 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-[#D4AF37]/20">
              <h3 className="font-display text-lg font-semibold text-[#F3D58D]">
                {legalModal === 'PRIVACY' ? `PRO MATKA — ${t('privacyNotice')}` : `PRO MATKA — ${t('termsOfUse')}`}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setLegalModal(null)}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-[#9AA4B4] hover:text-[#F7F8FA] hover:bg-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-4 overflow-y-auto space-y-3 text-sm text-[#C7CFDC] leading-relaxed">
              {legalModal === 'PRIVACY' ? (
                privacyContent && privacyContent.trim() ? (
                  <p className="whitespace-pre-line">{privacyContent.trim()}</p>
                ) : (
                  <>
                    <p>PRO MATKA collects your full name, mobile number, and payout bank details solely to operate your member account, support password recovery, process deposits and withdrawals, and maintain auditable financial ledgers.</p>
                    <p>Passwords and recovery verification codes are stored exclusively using salted cryptographic hashing. We never store plaintext passwords.</p>
                    <p>All wallet mutations, bets, and settlement records are stored on our persistent server database for accuracy and dispute verification.</p>
                  </>
                )
              ) : termsContent && termsContent.trim() ? (
                <p className="whitespace-pre-line">{termsContent.trim()}</p>
              ) : (
                <>
                  <p>Participation on PRO MATKA is restricted to eligible adults in jurisdictions where skill and number games are permitted. Users are responsible for complying with local laws.</p>
                  <p>All bets are final once confirmed on the server. Market open/close cutoffs, valid number formats, and payout rates are enforced centrally by the server.</p>
                  <p>Game rates illustrate potential returns for winning selections only. No outcome is ever guaranteed. Play responsibly.</p>
                </>
              )}
            </div>
            <div className="pt-4 border-t border-[#D4AF37]/20 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="pm-auth-3d-cta h-11 px-6 text-sm cursor-pointer"
              >
                {isHindi ? 'समझ गया' : 'Understood'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
