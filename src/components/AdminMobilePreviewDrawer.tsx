import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Smartphone,
  Home,
  Wallet,
  Receipt,
  BookOpen,
  User,
  Play,
  Lock,
  Clock,
  QrCode,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Search,
  CheckCircle2,
  Sun,
  Moon,
} from 'lucide-react';
import {
  DEFAULT_APPEARANCE,
  getBodyFontById,
  getFontScaleOption,
  getHeadingFontById,
  getThemeById,
  type FontScaleId,
} from '../shared/appearanceCatalog';
import { ASSET_URLS } from './BrandImage';

export interface AdminMobilePreviewDrawerProps {
  open: boolean;
  onClose: () => void;
  themeId: string;
  headingFontId: string;
  bodyFontId: string;
  fontScale: FontScaleId;
  logoUrl?: string | null;
  isCustomLogo?: boolean;
  draftLabel?: string;
}

type PreviewScreen = 'HOME' | 'BETTING' | 'WALLET';

export function AdminMobilePreviewDrawer({
  open,
  onClose,
  themeId,
  headingFontId,
  bodyFontId,
  fontScale,
  logoUrl,
  isCustomLogo = false,
  draftLabel,
}: AdminMobilePreviewDrawerProps) {
  const [screen, setScreen] = useState<PreviewScreen>('HOME');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const theme = getThemeById(themeId || DEFAULT_APPEARANCE.themeId);
  const headingFont = getHeadingFontById(headingFontId || theme.defaultHeadingFontId);
  const bodyFont = getBodyFontById(bodyFontId || theme.defaultBodyFontId);
  const scale = getFontScaleOption(fontScale || DEFAULT_APPEARANCE.fontScale);
  const p = theme.palette;
  const s = theme.structure;
  const resolvedLogo = logoUrl || ASSET_URLS.logo;

  const btnBackground =
    theme.buttonStyle === 'solid-luxe'
      ? p.btnEnd
      : `linear-gradient(135deg, ${p.btnStart} 0%, ${p.btnEnd} 100%)`;

  const drawerNode = (
    <div
      className="fixed inset-0 z-[100] bg-black/65 backdrop-blur-xs flex justify-end"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Live Player Mobile Preview"
    >
      <div
        className="w-full max-w-[460px] h-full bg-[#0F131A] text-[#F1F5F9] border-l border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#141923]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#C9A96A]/15 border border-[#C9A96A]/35 flex items-center justify-center text-[#DFC690] shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">Live Player Mobile Preview</div>
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                <span>{theme.name}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5">
                  {theme.mode === 'light' ? <Sun className="w-3 h-3" /> : <Moon className="w-3 h-3" />}
                  {theme.mode === 'light' ? 'Light AA' : 'Dark AA'}
                </span>
                {draftLabel && (
                  <>
                    <span>·</span>
                    <span className="text-[#DFC690] font-semibold">{draftLabel}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile preview"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Screen Switcher + Active Tokens Bar */}
        <div className="px-5 py-3 border-b border-white/10 bg-[#11151E] space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10">
            {(
              [
                { id: 'HOME', label: 'Home & Markets' },
                { id: 'BETTING', label: 'Betting UX' },
                { id: 'WALLET', label: 'Wallet & QR' },
              ] as const
            ).map((tab) => {
              const active = screen === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScreen(tab.id)}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#C9A96A] text-[#0B0D10]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="truncate">
              Fonts: <strong className="text-slate-200">{headingFont.name}</strong> /{' '}
              <strong className="text-slate-200">{bodyFont.name}</strong>
            </span>
            <span className="font-mono tabular-nums text-[#DFC690] shrink-0">
              Scale: {scale.label} ({scale.rootPx}px)
            </span>
          </div>
        </div>

        {/* Interactive Phone Viewport (Isolated from .pm-admin-shell) */}
        <div className="flex-1 overflow-y-auto p-5 flex items-start justify-center bg-[#090C10]">
          <div
            className="w-full max-w-[375px] rounded-[32px] border-[6px] border-[#1F2530] shadow-2xl overflow-hidden flex flex-col"
            style={{
              background: p.canvasTopGrad,
              backgroundColor: p.bg,
              color: p.text,
              fontFamily: bodyFont.cssFamily,
              fontSize: `${scale.rootPx}px`,
              lineHeight: 1.5,
            }}
          >
            {/* Mobile Status Bar */}
            <div
              className="px-5 pt-2.5 pb-1.5 flex items-center justify-between text-[10px] font-semibold"
              style={{ backgroundColor: p.header, color: p.textMuted }}
            >
              <span className="tabular-nums">9:41 AM IST</span>
              <div className="w-16 h-3.5 rounded-full bg-black/25" />
              <span>5G · 100%</span>
            </div>

            {/* Mobile App Header */}
            <div
              className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b"
              style={{ backgroundColor: p.header, borderColor: p.border }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg overflow-hidden border flex items-center justify-center shrink-0"
                  style={{ borderColor: p.borderAccent, backgroundColor: p.surface }}
                >
                  <img
                    src={resolvedLogo}
                    alt="Preview Brand Logo"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full ${isCustomLogo ? 'object-contain p-0.5' : 'object-cover'}`}
                  />
                </div>
                <span
                  className="text-sm font-bold tracking-tight truncate"
                  style={{ fontFamily: headingFont.cssFamily, color: p.brandText }}
                >
                  PRO MATKA
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div
                  className="h-8 px-2.5 rounded-lg border flex items-center gap-1 text-xs font-bold tabular-nums"
                  style={{
                    backgroundColor: p.accentSoft,
                    borderColor: p.borderAccent,
                    color: p.accentBright,
                  }}
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>₹12,450</span>
                </div>
                <div
                  className="w-8 h-8 rounded-lg border flex items-center justify-center"
                  style={{ backgroundColor: p.surface, borderColor: p.border, color: p.textSecondary }}
                >
                  <Bell className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>

            {/* Mobile Body Content */}
            <div className="p-3.5 space-y-3 min-h-[470px]">
              {screen === 'HOME' && (
                <>
                  {/* Search Bar Sample */}
                  <div
                    className="h-10 px-3 rounded-xl border flex items-center gap-2 text-xs"
                    style={{
                      backgroundColor: p.surfaceInput,
                      borderColor: p.border,
                      color: p.textMuted,
                    }}
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Search markets · बाज़ार खोजें...</span>
                  </div>

                  {/* Market Card 1 — OPEN */}
                  <div
                    className="p-3.5 space-y-2.5"
                    style={{
                      backgroundColor: p.surface,
                      border: `1px solid ${p.borderAccent}`,
                      borderRadius: s.cardRadius,
                      boxShadow: p.cardShadow,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className="text-sm font-bold uppercase truncate"
                          style={{ fontFamily: headingFont.cssFamily, color: p.accentBright }}
                        >
                          KALYAN DAY · कल्याण डे
                        </div>
                        <div
                          className="text-lg font-bold tracking-wider tabular-nums mt-0.5"
                          style={{ color: p.text }}
                        >
                          248 - 49 - 180
                        </div>
                        <div className="text-[11px] font-semibold" style={{ color: p.success }}>
                          Betting Open · बोली खुली है
                        </div>
                      </div>
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center shrink-0"
                        style={{ backgroundColor: p.success, color: '#FFFFFF' }}
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    </div>
                    <div
                      className="pt-2 border-t flex items-center justify-between text-[11px] tabular-nums"
                      style={{ borderColor: p.border, color: p.textMuted }}
                    >
                      <span>Open: 03:45 PM</span>
                      <span>Close: 05:45 PM</span>
                    </div>
                  </div>

                  {/* Market Card 2 — CLOSED */}
                  <div
                    className="p-3.5 space-y-2.5"
                    style={{
                      backgroundColor: p.surface,
                      border: `1px solid ${p.border}`,
                      borderRadius: s.cardRadius,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className="text-sm font-bold uppercase truncate"
                          style={{ fontFamily: headingFont.cssFamily, color: p.accent }}
                        >
                          MILAN NIGHT · मिलन नाइट
                        </div>
                        <div
                          className="text-lg font-bold tracking-wider tabular-nums mt-0.5"
                          style={{ color: p.text }}
                        >
                          567 - 82 - 390
                        </div>
                        <div className="text-[11px] font-semibold" style={{ color: p.danger }}>
                          Market Closed · मार्केट बंद है
                        </div>
                      </div>
                      <div
                        className="w-11 h-11 rounded-full border flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: p.dangerSoft,
                          borderColor: p.danger,
                          color: p.danger,
                        }}
                      >
                        <Lock className="w-4 h-4" />
                      </div>
                    </div>
                  </div>

                  {/* Primary CTA Button Sample */}
                  <div
                    className="h-11 px-4 flex items-center justify-center text-xs font-bold"
                    style={{
                      background: btnBackground,
                      color: p.btnText,
                      borderRadius: s.buttonRadius,
                      boxShadow: s.btnShadow,
                    }}
                  >
                    Explore All Markets · सभी बाज़ार देखें
                  </div>
                </>
              )}

              {screen === 'BETTING' && (
                <>
                  {/* Sticky Countdown + Session Toggle */}
                  <div
                    className="p-3 rounded-xl border space-y-2"
                    style={{ backgroundColor: p.surface, borderColor: p.borderAccent }}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5" style={{ color: p.textSecondary }}>
                        <Clock className="w-3.5 h-3.5" style={{ color: p.success }} />
                        <span>Open cutoff in</span>
                      </span>
                      <span
                        className="font-mono tabular-nums font-bold px-2 py-0.5 rounded-md"
                        style={{ backgroundColor: p.successSoft, color: p.success }}
                      >
                        01:42:18
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div
                        className="h-9 rounded-lg border flex items-center justify-center text-xs font-bold"
                        style={{
                          backgroundColor: p.accentSoft,
                          borderColor: p.accent,
                          color: p.accentBright,
                        }}
                      >
                        Open · 03:45 PM
                      </div>
                      <div
                        className="h-9 rounded-lg border flex items-center justify-center text-xs font-semibold"
                        style={{
                          backgroundColor: p.bgAlt,
                          borderColor: p.border,
                          color: p.textMuted,
                        }}
                      >
                        Close · 05:45 PM
                      </div>
                    </div>
                  </div>

                  {/* Quick-Stake Chips */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold" style={{ color: p.textSecondary }}>
                      Quick Stake · त्वरित राशि
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[10, 50, 100, 500, 1000].map((amt) => (
                        <div
                          key={amt}
                          className="h-9 rounded-lg border flex items-center justify-center text-[11px] font-bold tabular-nums"
                          style={
                            amt === 100
                              ? {
                                  backgroundColor: p.accentSoft,
                                  borderColor: p.accent,
                                  color: p.accentBright,
                                }
                              : {
                                  backgroundColor: p.surfaceInput,
                                  borderColor: p.border,
                                  color: p.textSecondary,
                                }
                          }
                        >
                          ₹{amt}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Decade Filter Tabs + Jodi Grid */}
                  <div className="space-y-2">
                    <div className="flex gap-1.5 overflow-hidden">
                      {['00–09', '10–19', '20–29', '30–39'].map((d, idx) => (
                        <div
                          key={d}
                          className="h-8 px-2.5 rounded-lg border flex items-center text-[11px] font-semibold tabular-nums shrink-0"
                          style={
                            idx === 0
                              ? {
                                  backgroundColor: p.accentSoft,
                                  borderColor: p.accent,
                                  color: p.accentBright,
                                }
                              : {
                                  backgroundColor: p.bgAlt,
                                  borderColor: p.border,
                                  color: p.textMuted,
                                }
                          }
                        >
                          {d}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {['00', '01', '02', '03', '04', '05', '06', '07', '08', '09'].map((j) => (
                        <div
                          key={j}
                          className="h-10 rounded-lg border flex items-center justify-center text-xs font-bold tabular-nums"
                          style={
                            j === '04' || j === '07'
                              ? {
                                  backgroundColor: p.successSoft,
                                  borderColor: p.success,
                                  color: p.success,
                                }
                              : {
                                  backgroundColor: p.surface,
                                  borderColor: p.border,
                                  color: p.text,
                                }
                          }
                        >
                          {j}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Sticky Bid Summary Bar Preview */}
                  <div
                    className="p-3 rounded-xl border flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: p.surfaceElevated,
                      borderColor: p.borderAccent,
                    }}
                  >
                    <div>
                      <div className="text-[10px]" style={{ color: p.textMuted }}>
                        2 Selections · OPEN
                      </div>
                      <div className="text-sm font-bold tabular-nums" style={{ color: p.accentBright }}>
                        ₹200
                      </div>
                    </div>
                    <div
                      className="h-9 px-3.5 flex items-center justify-center text-xs font-bold"
                      style={{
                        background: btnBackground,
                        color: p.btnText,
                        borderRadius: s.buttonRadius,
                      }}
                    >
                      Review &amp; Confirm
                    </div>
                  </div>
                </>
              )}

              {screen === 'WALLET' && (
                <>
                  {/* Pure White High-Contrast QR Container */}
                  <div
                    className="p-3.5 rounded-2xl border space-y-3"
                    style={{ backgroundColor: p.surface, borderColor: p.borderAccent }}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5" style={{ color: p.accentBright }}>
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Step 1 · Pay via UPI QR</span>
                      </span>
                      <span className="text-[10px]" style={{ color: p.success }}>
                        High-Contrast White
                      </span>
                    </div>
                    <div className="bg-[#FFFFFF] text-[#111827] rounded-xl p-3 flex flex-col items-center gap-1.5 shadow-md">
                      <div className="w-24 h-24 rounded-lg border-2 border-[#111827]/15 flex items-center justify-center bg-[#FFFFFF]">
                        <QrCode className="w-16 h-16 text-[#111827]" />
                      </div>
                      <span className="text-[10px] font-bold text-[#111827]">
                        promatka@upi · Always White Box
                      </span>
                    </div>
                  </div>

                  {/* Bank-Style Passbook Preview Rows */}
                  <div
                    className="rounded-2xl border overflow-hidden divide-y"
                    style={{ backgroundColor: p.surface, borderColor: p.border }}
                  >
                    <div className="p-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: p.successSoft, color: p.success }}
                        >
                          <ArrowDownLeft className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate" style={{ color: p.text }}>
                            UPI Deposit Approved
                          </div>
                          <div className="text-[10px] tabular-nums" style={{ color: p.textMuted }}>
                            CR · DEP-849201
                          </div>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="text-xs font-bold" style={{ color: p.success }}>
                          +₹1,000
                        </div>
                        <div className="text-[10px]" style={{ color: p.textMuted }}>
                          ₹11,450 → ₹12,450
                        </div>
                      </div>
                    </div>

                    <div
                      className="p-3 flex items-center justify-between gap-2"
                      style={{ borderColor: p.border }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: p.dangerSoft, color: p.danger }}
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate" style={{ color: p.text }}>
                            Kalyan Day · Jodi Bid
                          </div>
                          <div className="text-[10px] tabular-nums" style={{ color: p.textMuted }}>
                            DR · BET-204190
                          </div>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="text-xs font-bold" style={{ color: p.danger }}>
                          -₹250
                        </div>
                        <div className="text-[10px]" style={{ color: p.textMuted }}>
                          ₹12,700 → ₹12,450
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Sticky 5-Tab Mobile Bottom Nav */}
            <div
              className="grid grid-cols-5 border-t px-1 py-1.5"
              style={{ backgroundColor: p.header, borderColor: p.border }}
            >
              {[
                { label: 'Home', Icon: Home, active: screen === 'HOME' },
                { label: 'Bids', Icon: Receipt, active: screen === 'BETTING' },
                { label: 'Wallet', Icon: Wallet, active: screen === 'WALLET' },
                { label: 'Ledger', Icon: BookOpen, active: false },
                { label: 'Profile', Icon: User, active: false },
              ].map((nav) => {
                const NavIcon = nav.Icon;
                return (
                  <div
                    key={nav.label}
                    className="py-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold"
                    style={{ color: nav.active ? p.accentBright : p.textMuted }}
                  >
                    <NavIcon className="w-4 h-4" />
                    <span>{nav.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer WCAG Confirmation Strip */}
        <div className="px-5 py-3 border-t border-white/10 bg-[#141923] flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>WCAG AA Contrast &amp; Devanagari Safe</span>
          </span>
          <span className="tabular-nums">375px Mobile Viewport</span>
        </div>
      </div>
    </div>
  );

  return createPortal(drawerNode, document.body);
}
