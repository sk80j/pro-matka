import { useEffect, useState, useCallback, type CSSProperties } from 'react';
import {
  Palette,
  Image as ImageIcon,
  Type,
  Upload,
  RotateCcw,
  Check,
  Sparkles,
  Sun,
  Moon,
  AlertCircle,
  CheckCircle2,
  Eye,
  Trash2,
  Smartphone,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  BODY_FONTS,
  DEFAULT_APPEARANCE,
  FONT_SCALE_OPTIONS,
  HEADING_FONTS,
  PREMIUM_THEMES,
  getBodyFontById,
  getFontScaleOption,
  getHeadingFontById,
  getThemeById,
  type BrandingSlot,
  type FontScaleId,
  type PremiumThemeDefinition,
  type PublicAppearanceConfig,
} from '../shared/appearanceCatalog';
import { preloadCatalogPreviewFonts, resolveBrandAssets } from '../lib/appearance';
import { ASSET_URLS } from './BrandImage';
import { Icon3D } from './Icons3D';
import { AdminMobilePreviewDrawer } from './AdminMobilePreviewDrawer';

interface AdminBrandingSectionProps {
  onLivePreviewChange: (preview: PublicAppearanceConfig | null) => void;
  onSavedAppearance: (saved: PublicAppearanceConfig) => void;
}

type BrandingSubTab = 'THEMES' | 'LOGOS' | 'FONTS';

const BRANDING_SLOTS_META: Array<{
  slot: BrandingSlot;
  title: string;
  subtitle: string;
  recommended: string;
  aspectClass: string;
  defaultUrl: string;
  isBanner?: boolean;
}> = [
  {
    slot: 'inAppLogo',
    title: 'In-App Brand Logo',
    subtitle: 'Shown in the player navigation sidebar, mobile login header, and admin console.',
    recommended: 'Square PNG / WebP (512 × 512 px, max 5 MB)',
    aspectClass: 'w-28 h-28',
    defaultUrl: ASSET_URLS.logo,
  },
  {
    slot: 'externalAppIcon',
    title: 'External App Icon & Favicon',
    subtitle: 'Used for browser tab favicon, Apple Touch icon, and Add-to-Home-Screen web manifest.',
    recommended: 'Square PNG (512 × 512 px, max 5 MB)',
    aspectClass: 'w-28 h-28',
    defaultUrl: ASSET_URLS.logo,
  },
  {
    slot: 'splashLogo',
    title: 'Splash Launch Logo',
    subtitle: 'Displayed briefly on app launch before the sign-in screen appears.',
    recommended: 'Square PNG / WebP (512 × 512 px, max 5 MB)',
    aspectClass: 'w-28 h-28',
    defaultUrl: ASSET_URLS.logo,
  },
  {
    slot: 'loginBanner',
    title: 'Login Showcase Banner',
    subtitle: 'Architectural visual backdrop on desktop sign-in and registration screens.',
    recommended: 'Landscape JPG / WebP (1600 × 1200 px, max 5 MB)',
    aspectClass: 'w-full h-32',
    defaultUrl: ASSET_URLS.heroBanner,
    isBanner: true,
  },
];

function MiniThemeScreenPreview({
  theme,
  logoUrl,
  isCustomLogo,
  screenMode = 'HOME',
}: {
  theme: PremiumThemeDefinition;
  logoUrl: string;
  isCustomLogo: boolean;
  screenMode?: 'HOME' | 'GAME';
}) {
  const p = theme.palette;
  const s = theme.structure;
  const heading = getHeadingFontById(theme.defaultHeadingFontId);
  const body = getBodyFontById(theme.defaultBodyFontId);

  // Scale real theme radii faithfully into the miniature preview so every theme's geometry stands out
  const rawCardPx = parseInt(s.cardRadius, 10) || 16;
  const miniCardRadius = `${Math.max(4, Math.round(rawCardPx * 0.6))}px`;
  const rawBtnPx = parseInt(s.buttonRadius, 10);
  const miniBtnRadius = rawBtnPx > 500 ? '999px' : `${Math.max(4, Math.round((rawBtnPx || 10) * 0.65))}px`;

  const btnBg =
    theme.buttonStyle === 'solid-luxe'
      ? p.btnEnd
      : `linear-gradient(135deg, ${p.btnStart} 0%, ${p.btnEnd} 100%)`;

  // Per-architecture card visual treatment matching index.css (zero thick left borders)
  const cardLayoutStyle: CSSProperties = {
    borderRadius: miniCardRadius,
    backgroundColor: p.surface,
    border: `${s.borderWidth} solid ${p.borderAccent}`,
    boxShadow: p.cardShadow,
  };
  if (s.marketLayout === 'editorial-rule') {
    cardLayoutStyle.borderTop = `2.5px solid ${p.accent}`;
  } else if (s.marketLayout === 'obsidian-vault') {
    cardLayoutStyle.background = `linear-gradient(165deg, ${p.surfaceElevated} 0%, ${p.surface} 58%, ${p.bgAlt} 100%)`;
    cardLayoutStyle.borderTop = `2px solid ${p.accent}`;
  } else if (s.marketLayout === 'imperial-plush') {
    cardLayoutStyle.background = `linear-gradient(180deg, ${p.surface} 0%, ${p.bgAlt} 100%)`;
  } else if (s.marketLayout === 'sapphire-bezel') {
    cardLayoutStyle.background = `linear-gradient(180deg, ${p.surfaceElevated} 0%, ${p.surface} 42%, ${p.bgAlt} 100%)`;
    cardLayoutStyle.boxShadow = `inset 0 1px 0 rgba(147,197,253,0.32), ${p.cardShadow}`;
  } else if (s.marketLayout === 'club-double') {
    cardLayoutStyle.borderTop = `2.5px solid ${p.accent}`;
    cardLayoutStyle.outline = `1px solid ${p.borderAccent}`;
    cardLayoutStyle.outlineOffset = '-3px';
  } else if (s.marketLayout === 'platinum-chamfer') {
    cardLayoutStyle.background = `linear-gradient(145deg, ${p.surfaceElevated} 0%, ${p.surface} 52%, ${p.bgAlt} 100%)`;
    cardLayoutStyle.boxShadow = `inset 0 1px 0 rgba(248,250,252,0.24), ${p.cardShadow}`;
  } else if (s.marketLayout === 'teal-sheen') {
    cardLayoutStyle.background = `radial-gradient(120% 90% at 95% 0%, rgba(45,212,191,0.16) 0%, transparent 55%), ${p.surface}`;
  } else if (s.marketLayout === 'copper-forge') {
    cardLayoutStyle.background = `linear-gradient(170deg, ${p.surfaceElevated} 0%, ${p.surface} 60%, ${p.bgAlt} 100%)`;
    cardLayoutStyle.borderTop = `2px solid ${p.accent}`;
  } else if (s.marketLayout === 'cosmic-float') {
    cardLayoutStyle.background = `linear-gradient(155deg, ${p.surfaceElevated} 0%, ${p.surface} 65%)`;
  } else if (s.marketLayout === 'champagne-gallery') {
    cardLayoutStyle.background = `linear-gradient(180deg, #FFFEFC 0%, ${p.surfaceElevated} 100%)`;
    cardLayoutStyle.outline = `1px solid ${p.borderAccent}`;
    cardLayoutStyle.outlineOffset = '-3px';
  }

  return (
    <div
      className="rounded-xl overflow-hidden border text-left select-none shadow-sm flex flex-col"
      style={{
        background: p.canvasTopGrad,
        backgroundColor: p.bg,
        borderColor: p.borderAccent,
        color: p.text,
        fontFamily: body.cssFamily,
      }}
    >
      {/* Mini App Header (3D Menu + PRO MATKA + 3D Bell + 3D Wallet) */}
      <div
        className="px-2.5 py-2 flex items-center justify-between border-b"
        style={{ backgroundColor: p.header, borderColor: p.border }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Icon3D name="menu" size={15} metalOverride={theme.iconMetals} />
          <div
            className="w-4 h-4 rounded overflow-hidden border shrink-0 flex items-center justify-center"
            style={{ borderColor: p.borderAccent, backgroundColor: p.surfaceInput }}
          >
            <img
              src={logoUrl}
              alt=""
              referrerPolicy="no-referrer"
              className={`w-full h-full ${
                isCustomLogo ? 'object-contain p-0.5' : 'object-cover object-center scale-[1.12]'
              }`}
            />
          </div>
          <span
            className="text-[9.5px] font-extrabold truncate"
            style={{
              fontFamily: heading.cssFamily,
              letterSpacing: s.headingTracking,
              color: p.brandText,
            }}
          >
            PRO MATKA
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Icon3D name="notifications" size={14} metalOverride={theme.iconMetals} />
          <div
            className="px-1.5 py-0.5 text-[8.5px] font-mono-num font-bold flex items-center gap-1"
            style={{
              borderRadius: miniBtnRadius,
              background: btnBg,
              color: p.btnText,
              border: theme.buttonStyle === 'framed-gold' ? `1px solid ${p.accentBright}` : undefined,
            }}
          >
            <Icon3D name="balance" size={11} bare metalOverride={theme.iconMetals} />
            <span>12,450</span>
          </div>
        </div>
      </div>

      {/* Mini Body */}
      {screenMode === 'HOME' ? (
        <div className="p-2.5 space-y-2 flex-1">
          {/* Quick Actions Card with Theme-Shaped Buttons + 3D Icons */}
          <div className="p-1.5 grid grid-cols-2 gap-1.5" style={cardLayoutStyle}>
            {(
              [
                { label: 'Add Money', icon: 'addMoney' },
                { label: 'Withdraw', icon: 'withdraw' },
                { label: 'Starline', icon: 'starline' },
                { label: 'Gali', icon: 'galiDesawar' },
              ] as const
            ).map((qa) => (
              <div
                key={qa.label}
                className="px-1.5 py-1 flex items-center justify-center gap-1 text-[7.5px] font-bold truncate"
                style={{
                  borderRadius: miniBtnRadius,
                  background: btnBg,
                  color: p.btnText,
                  border: theme.buttonStyle === 'framed-gold' ? `1px solid ${p.accentBright}` : undefined,
                }}
              >
                <Icon3D name={qa.icon} size={11} bare metalOverride={theme.iconMetals} />
                <span className="truncate">{qa.label}</span>
              </div>
            ))}
          </div>

          {/* Mini Market Card showcasing exact architectural border, shadow & 3D actions */}
          <div className="p-2.5 space-y-1.5" style={cardLayoutStyle}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div
                  className="text-[10.5px] font-extrabold uppercase truncate"
                  style={{
                    fontFamily: heading.cssFamily,
                    letterSpacing: s.headingTracking,
                    color: p.accent,
                  }}
                >
                  KALYAN DAY
                </div>
                <div className="font-mono-num text-[10.5px] font-extrabold tracking-wide" style={{ color: p.text }}>
                  248 - 49 - 180
                </div>
                <div className="text-[7.5px] font-bold" style={{ color: p.success }}>
                  Market Open
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Icon3D name="marketChart" size={18} bare metalOverride={theme.iconMetals} />
                <Icon3D name="marketPlay" size={20} bare metalOverride={theme.iconMetals} />
              </div>
            </div>

            <div
              className="flex items-center justify-between gap-2 pt-1.5 border-t text-[7px] font-bold font-mono-num"
              style={{ borderColor: p.border, color: p.textSecondary }}
            >
              <span>Open: 03:45 PM</span>
              <span>Close: 05:45 PM</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-2.5 space-y-2 flex-1">
          {/* Mini Game Hub Screen */}
          <div className="flex items-center justify-between">
            <span
              className="text-[10px] font-extrabold uppercase"
              style={{
                fontFamily: heading.cssFamily,
                letterSpacing: s.headingTracking,
                color: p.accent,
              }}
            >
              KALYAN DAY · GAMES
            </span>
            <span className="text-[8px] font-bold" style={{ color: p.success }}>
              Open
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { label: 'Single Digit', rate: '10:100', icon: 'singleDigit' },
                { label: 'Jodi Digit', rate: '10:950', icon: 'jodiDigit' },
                { label: 'Single Pana', rate: '10:1500', icon: 'singlePana' },
                { label: 'Full Sangam', rate: '10:1L', icon: 'fullSangam' },
              ] as const
            ).map((g) => (
              <div key={g.label} className="p-1.5 flex items-center gap-1.5" style={cardLayoutStyle}>
                <Icon3D name={g.icon} size={17} metalOverride={theme.iconMetals} />
                <div className="min-w-0">
                  <div className="text-[8px] font-bold truncate" style={{ color: p.text }}>
                    {g.label}
                  </div>
                  <div className="text-[7px] font-mono-num" style={{ color: p.textMuted }}>
                    {g.rate}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div
            className="w-full py-1 text-center text-[8px] font-bold"
            style={{
              borderRadius: miniBtnRadius,
              background: btnBg,
              color: p.btnText,
              border: theme.buttonStyle === 'framed-gold' ? `1px solid ${p.accentBright}` : undefined,
            }}
          >
            Review &amp; Confirm Bet
          </div>
        </div>
      )}

      {/* Mini 5-Tab Bottom Navigation Bar with 3D Icons */}
      <div
        className="px-2 py-1.5 border-t grid grid-cols-5 items-center text-center"
        style={{ backgroundColor: p.sidebar, borderColor: p.border }}
      >
        {(
          [
            { label: 'Bids', icon: 'myBids', active: false },
            { label: 'Pass', icon: 'passbook', active: false },
            { label: 'Home', icon: 'home', active: true },
            { label: 'Funds', icon: 'wallet', active: false },
            { label: 'Chat', icon: 'support', active: false },
          ] as const
        ).map((tab) => (
          <div key={tab.label} className="flex flex-col items-center gap-0.5">
            {tab.active ? (
              <span
                className="w-6 h-5 flex items-center justify-center"
                style={{ borderRadius: miniBtnRadius, background: btnBg }}
              >
                <Icon3D name="home" size={12} bare metalOverride={theme.iconMetals} />
              </span>
            ) : (
              <>
                <Icon3D name={tab.icon} size={12} metalOverride={theme.iconMetals} />
                <span className="text-[6.5px] font-semibold leading-none" style={{ color: p.textMuted }}>
                  {tab.label}
                </span>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminBrandingSection({
  onLivePreviewChange,
  onSavedAppearance,
}: AdminBrandingSectionProps) {
  const [subTab, setSubTab] = useState<BrandingSubTab>('THEMES');
  const [themePreviewScreen, setThemePreviewScreen] = useState<'HOME' | 'GAME'>('HOME');
  const [previewDrawerOpen, setPreviewDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  type AdminAppearancePayload = PublicAppearanceConfig & {
    updatedBy?: string;
    updatedByAdminId?: number | null;
    previousThemeId?: string | null;
    previousHeadingFontId?: string | null;
    previousBodyFontId?: string | null;
    previousFontScale?: FontScaleId | null;
  };

  // Saved server state
  const [savedConfig, setSavedConfig] = useState<AdminAppearancePayload>({
    themeId: DEFAULT_APPEARANCE.themeId,
    headingFontId: DEFAULT_APPEARANCE.headingFontId,
    bodyFontId: DEFAULT_APPEARANCE.bodyFontId,
    fontScale: DEFAULT_APPEARANCE.fontScale,
    assets: { ...DEFAULT_APPEARANCE.assets },
    previousThemeId: null,
    updatedAt: null,
    updatedBy: 'SYSTEM',
    updatedByAdminId: null,
  });

  // Draft editing state (live-previewed before publishing)
  const [draftThemeId, setDraftThemeId] = useState<string>(DEFAULT_APPEARANCE.themeId);
  const [draftHeadingFontId, setDraftHeadingFontId] = useState<string>(DEFAULT_APPEARANCE.headingFontId);
  const [draftBodyFontId, setDraftBodyFontId] = useState<string>(DEFAULT_APPEARANCE.bodyFontId);
  const [draftFontScale, setDraftFontScale] = useState<FontScaleId>(DEFAULT_APPEARANCE.fontScale);

  // Pending branding image uploads & clears
  const [pendingUploads, setPendingUploads] = useState<Partial<Record<BrandingSlot, string>>>({});
  const [pendingClears, setPendingClears] = useState<BrandingSlot[]>([]);

  const loadAppearance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ appearance: AdminAppearancePayload }>(
        '/api/admin/appearance',
        { auth: 'admin' }
      );
      setSavedConfig(res.appearance);
      setDraftThemeId(res.appearance.themeId);
      setDraftHeadingFontId(res.appearance.headingFontId);
      setDraftBodyFontId(res.appearance.bodyFontId);
      setDraftFontScale(res.appearance.fontScale);
      setPendingUploads({});
      setPendingClears([]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load branding configuration.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    preloadCatalogPreviewFonts();
    loadAppearance();
  }, [loadAppearance]);

  // Cleanup live preview when leaving the Branding tab without saving
  useEffect(() => {
    return () => {
      onLivePreviewChange(null);
    };
  }, [onLivePreviewChange]);

  const computeEffectiveAssets = useCallback((): Record<BrandingSlot, string | null> => {
    const out: Record<BrandingSlot, string | null> = {
      inAppLogo: savedConfig.assets.inAppLogo,
      externalAppIcon: savedConfig.assets.externalAppIcon,
      splashLogo: savedConfig.assets.splashLogo,
      loginBanner: savedConfig.assets.loginBanner,
    };
    for (const slot of pendingClears) {
      out[slot] = null;
    }
    for (const [slot, dataUrl] of Object.entries(pendingUploads)) {
      if (dataUrl) {
        out[slot as BrandingSlot] = dataUrl;
      }
    }
    return out;
  }, [savedConfig.assets, pendingClears, pendingUploads]);

  const hasUnsavedChanges =
    draftThemeId !== savedConfig.themeId ||
    draftHeadingFontId !== savedConfig.headingFontId ||
    draftBodyFontId !== savedConfig.bodyFontId ||
    draftFontScale !== savedConfig.fontScale ||
    Object.keys(pendingUploads).length > 0 ||
    pendingClears.length > 0;

  // Broadcast live preview whenever draft state differs from saved state
  useEffect(() => {
    if (loading) return;
    if (!hasUnsavedChanges) {
      onLivePreviewChange(null);
      return;
    }
    onLivePreviewChange({
      themeId: draftThemeId,
      headingFontId: draftHeadingFontId,
      bodyFontId: draftBodyFontId,
      fontScale: draftFontScale,
      assets: computeEffectiveAssets(),
      updatedAt: savedConfig.updatedAt,
    });
  }, [
    loading,
    hasUnsavedChanges,
    draftThemeId,
    draftHeadingFontId,
    draftBodyFontId,
    draftFontScale,
    computeEffectiveAssets,
    savedConfig.updatedAt,
    onLivePreviewChange,
  ]);

  const handleFileSelected = (slot: BrandingSlot, e: React.ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFeedback({ type: 'err', text: 'Please upload a PNG, JPEG, or WebP image.' });
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: 'err', text: 'Image exceeds the 5 MB upload size limit.' });
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingUploads((prev) => ({ ...prev, [slot]: reader.result as string }));
        setPendingClears((prev) => prev.filter((s) => s !== slot));
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRevertSlot = (slot: BrandingSlot) => {
    setFeedback(null);
    setPendingUploads((prev) => {
      const next = { ...prev };
      delete next[slot];
      return next;
    });
    if (savedConfig.assets[slot]) {
      setPendingClears((prev) => (prev.includes(slot) ? prev : [...prev, slot]));
    }
  };

  const handleCancelDraft = () => {
    setDraftThemeId(savedConfig.themeId);
    setDraftHeadingFontId(savedConfig.headingFontId);
    setDraftBodyFontId(savedConfig.bodyFontId);
    setDraftFontScale(savedConfig.fontScale);
    setPendingUploads({});
    setPendingClears([]);
    onLivePreviewChange(null);
    setFeedback({ type: 'ok', text: 'Restored previously saved theme, fonts, and logos.' });
  };

  const handleSaveChanges = async () => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ appearance: AdminAppearancePayload }>(
        '/api/admin/appearance',
        {
          method: 'PUT',
          auth: 'admin',
          body: {
            themeId: draftThemeId,
            headingFontId: draftHeadingFontId,
            bodyFontId: draftBodyFontId,
            fontScale: draftFontScale,
            uploads: Object.keys(pendingUploads).length > 0 ? pendingUploads : undefined,
            clearSlots: pendingClears.length > 0 ? pendingClears : undefined,
          },
        }
      );
      setSavedConfig(res.appearance);
      setDraftThemeId(res.appearance.themeId);
      setDraftHeadingFontId(res.appearance.headingFontId);
      setDraftBodyFontId(res.appearance.bodyFontId);
      setDraftFontScale(res.appearance.fontScale);
      setPendingUploads({});
      setPendingClears([]);
      onLivePreviewChange(null);
      onSavedAppearance(res.appearance);
      setFeedback({
        type: 'ok',
        text: 'Branding, theme, and typography changes saved and published across PRO MATKA.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save branding changes. Existing saved assets were preserved.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRestorePreviousPublishedTheme = async () => {
    if (!savedConfig.previousThemeId) return;
    setFeedback(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ appearance: AdminAppearancePayload }>(
        '/api/admin/appearance',
        {
          method: 'PUT',
          auth: 'admin',
          body: { restorePreviousTheme: true },
        }
      );
      setSavedConfig(res.appearance);
      setDraftThemeId(res.appearance.themeId);
      setDraftHeadingFontId(res.appearance.headingFontId);
      setDraftBodyFontId(res.appearance.bodyFontId);
      setDraftFontScale(res.appearance.fontScale);
      setPendingUploads({});
      setPendingClears([]);
      onLivePreviewChange(null);
      onSavedAppearance(res.appearance);
      const restoredTheme = getThemeById(res.appearance.themeId);
      setFeedback({
        type: 'ok',
        text: `Restored previous published theme: ${restoredTheme.name}. Custom uploaded logos were preserved.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not restore previous theme.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreFontDefaults = () => {
    setDraftHeadingFontId(DEFAULT_APPEARANCE.headingFontId);
    setDraftBodyFontId(DEFAULT_APPEARANCE.bodyFontId);
    setDraftFontScale(DEFAULT_APPEARANCE.fontScale);
    setFeedback({
      type: 'ok',
      text: 'Default Hindi & English font pairing loaded in preview. Click Save & Publish to apply.',
    });
  };

  const handleFullReset = async () => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ appearance: AdminAppearancePayload }>(
        '/api/admin/appearance',
        {
          method: 'PUT',
          auth: 'admin',
          body: { resetToDefaults: true },
        }
      );
      setSavedConfig(res.appearance);
      setDraftThemeId(res.appearance.themeId);
      setDraftHeadingFontId(res.appearance.headingFontId);
      setDraftBodyFontId(res.appearance.bodyFontId);
      setDraftFontScale(res.appearance.fontScale);
      setPendingUploads({});
      setPendingClears([]);
      onLivePreviewChange(null);
      onSavedAppearance(res.appearance);
      setFeedback({ type: 'ok', text: 'All branding logos, theme, and fonts reset to PRO MATKA defaults.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not reset appearance.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="luxury-card rounded-2xl p-10 text-center text-sm text-[var(--pm-text-muted)]">
        Loading Branding & Appearance Studio...
      </div>
    );
  }

  const activeTheme = getThemeById(draftThemeId);
  const activeHeadingFont = getHeadingFontById(draftHeadingFontId);
  const activeBodyFont = getBodyFontById(draftBodyFontId);
  const activeScale = getFontScaleOption(draftFontScale);
  const effectiveAssets = computeEffectiveAssets();
  const resolvedBrands = resolveBrandAssets({
    themeId: draftThemeId,
    headingFontId: draftHeadingFontId,
    bodyFontId: draftBodyFontId,
    fontScale: draftFontScale,
    assets: effectiveAssets,
    updatedAt: savedConfig.updatedAt,
  });

  return (
    <div className="space-y-6">
      {/* Top Studio Header & Sub-tabs */}
      <div className="luxury-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--pm-accent-bright)]">
              Branding, Themes & Typography Studio
            </h2>
            <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] mt-1 max-w-2xl">
              Admin-only global design control: choose from {PREMIUM_THEMES.length} architecturally distinct PRO MATKA themes (unique typography, card layouts, button shapes, borders, shadows, and 3D icon finishes). Saving applies the selected theme globally for all users.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={() => setPreviewDrawerOpen(true)}
              className="h-10 px-4 rounded-xl border border-[var(--pm-border-accent)] bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
            >
              <Smartphone className="w-4 h-4" />
              <span>Live Mobile Preview</span>
            </button>
            {savedConfig.updatedAt && (
              <div className="text-right text-[11px] text-[var(--pm-text-muted)] font-mono-num">
                <div>
                  Last published by {savedConfig.updatedBy || 'Admin'}
                  {savedConfig.updatedByAdminId ? ` (#${savedConfig.updatedByAdminId})` : ''}
                </div>
                <div>{new Date(savedConfig.updatedAt).toLocaleString()}</div>
              </div>
            )}
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          {[
            { id: 'THEMES' as const, label: `${PREMIUM_THEMES.length} Premium Themes`, sub: activeTheme.name, icon: Palette },
            { id: 'LOGOS' as const, label: 'Logos & App Icons', sub: '4 Brand Slots', icon: ImageIcon },
            {
              id: 'FONTS' as const,
              label: 'Fonts & Text Scale',
              sub: `${activeScale.label} · EN + हिन्दी`,
              icon: Type,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`min-h-[54px] px-4 py-2.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                  active
                    ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)]'
                    : 'bg-[var(--pm-input)] border-[var(--pm-border)] text-[var(--pm-text-secondary)] hover:border-[var(--pm-border-accent)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold truncate">{item.label}</div>
                  <div className="text-[11px] text-[var(--pm-text-muted)] truncate">{item.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Unsaved Changes Action Bar */}
      {hasUnsavedChanges && (
        <div className="sticky top-16 z-20 rounded-2xl p-4 border-2 border-[var(--pm-accent)] bg-[var(--pm-surface)] shadow-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <Eye className="w-4 h-4 text-[var(--pm-accent)] shrink-0" />
            <div>
              <span className="font-semibold text-[var(--pm-text)]">Live Preview Active</span>
              <span className="text-[var(--pm-text-muted)] ml-2">
                Previewing <strong>{activeTheme.name}</strong> · {activeHeadingFont.name} ({activeScale.label}). Not yet published to players.
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewDrawerOpen(true)}
              className="h-10 px-3.5 rounded-xl border border-[var(--pm-border-accent)] bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile Preview</span>
            </button>
            <button
              type="button"
              onClick={handleCancelDraft}
              disabled={saving}
              className="h-10 px-4 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-input)] text-xs font-semibold text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Cancel & Restore Previous</span>
            </button>
            <button
              type="button"
              onClick={handleSaveChanges}
              disabled={saving}
              className="h-10 px-5 rounded-xl gold-surface-btn text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Publishing...' : 'Save & Apply Across App'}</span>
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-[var(--pm-success-soft)] border-[var(--pm-success)]/40 text-[var(--pm-success)]'
              : 'bg-[var(--pm-danger-soft)] border-[var(--pm-danger)]/40 text-[var(--pm-danger)]'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* ==================== TAB 1: 10 PREMIUM THEMES ==================== */}
      {subTab === 'THEMES' && (
        <div className="space-y-6">
          {/* Selected Theme Spotlight: Side-by-Side Home & Game Screen Preview */}
          <div className="luxury-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-semibold text-[var(--pm-text)]">
                    Selected: {activeTheme.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)] inline-flex items-center gap-1">
                    {activeTheme.mode === 'light' ? <Sun className="w-3 h-3" /> : <Moon className="w-3 h-3" />}
                    <span>{activeTheme.mode === 'light' ? 'Light Edition' : 'Dark Edition'}</span>
                  </span>
                  <span className="text-[11px] text-[var(--pm-text-muted)]">
                    · {activeTheme.structure.styleLabel} · {activeTheme.iconFinish} 3D Icons
                  </span>
                  {savedConfig.themeId === activeTheme.id && !hasUnsavedChanges && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[var(--pm-success-soft)] text-[var(--pm-success)]">
                      Published Live
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--pm-text-muted)]">{activeTheme.tagline}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {savedConfig.previousThemeId && savedConfig.previousThemeId !== savedConfig.themeId && (
                  <button
                    type="button"
                    onClick={handleRestorePreviousPublishedTheme}
                    disabled={saving}
                    className="h-9 px-3.5 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-input)] text-xs font-semibold text-[var(--pm-text-secondary)] hover:text-[var(--pm-text)] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      Restore Previous ({getThemeById(savedConfig.previousThemeId).name})
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDraftHeadingFontId(activeTheme.defaultHeadingFontId);
                    setDraftBodyFontId(activeTheme.defaultBodyFontId);
                  }}
                  className="h-9 px-3.5 rounded-xl border border-[var(--pm-border-accent)] bg-[var(--pm-accent-soft)] text-xs font-medium text-[var(--pm-accent-bright)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Apply Theme&apos;s Curated Fonts</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  disabled={saving || !hasUnsavedChanges}
                  className="h-9 px-4 rounded-xl gold-surface-btn text-xs font-semibold disabled:opacity-45 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save & Apply Theme'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--pm-border)]">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--pm-text-muted)]">
                  Mobile Home Screen Preview
                </div>
                <MiniThemeScreenPreview
                  theme={activeTheme}
                  logoUrl={resolvedBrands.inAppLogo}
                  isCustomLogo={resolvedBrands.isCustomInAppLogo}
                  screenMode="HOME"
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--pm-text-muted)]">
                  Mobile Game Screen Preview
                </div>
                <MiniThemeScreenPreview
                  theme={activeTheme}
                  logoUrl={resolvedBrands.inAppLogo}
                  isCustomLogo={resolvedBrands.isCustomInAppLogo}
                  screenMode="GAME"
                />
              </div>
            </div>
          </div>

          {/* Gallery Screen Mode Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--pm-text-muted)]">
              Compare all {PREMIUM_THEMES.length} PRO MATKA themes across real Home &amp; Game screens:
            </div>
            <div className="inline-flex rounded-xl p-1 bg-[var(--pm-surface)] border border-[var(--pm-border)]">
              <button
                type="button"
                onClick={() => setThemePreviewScreen('HOME')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  themePreviewScreen === 'HOME'
                    ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]'
                    : 'text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
                }`}
              >
                Home Screen
              </button>
              <button
                type="button"
                onClick={() => setThemePreviewScreen('GAME')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  themePreviewScreen === 'GAME'
                    ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]'
                    : 'text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
                }`}
              >
                Game Screen
              </button>
            </div>
          </div>

          {/* 10 Theme Full-Screen Preview Gallery */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {PREMIUM_THEMES.map((theme) => {
              const isSelected = draftThemeId === theme.id;
              const isPublished = savedConfig.themeId === theme.id;
              const recHeading = getHeadingFontById(theme.defaultHeadingFontId);
              const recBody = getBodyFontById(theme.defaultBodyFontId);

              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => {
                    setDraftThemeId(theme.id);
                    setDraftHeadingFontId(theme.defaultHeadingFontId);
                    setDraftBodyFontId(theme.defaultBodyFontId);
                    setFeedback(null);
                  }}
                  className={`group rounded-2xl p-4 text-left border-2 transition-all flex flex-col gap-3.5 ${
                    isSelected
                      ? 'border-[var(--pm-accent)] bg-[var(--pm-surface-elevated)] shadow-lg'
                      : 'border-[var(--pm-border)] bg-[var(--pm-surface)] hover:border-[var(--pm-border-accent)]'
                  }`}
                >
                  {/* Complete Miniature App Screen Preview */}
                  <MiniThemeScreenPreview
                    theme={theme}
                    logoUrl={resolvedBrands.inAppLogo}
                    isCustomLogo={resolvedBrands.isCustomInAppLogo}
                    screenMode={themePreviewScreen}
                  />

                  {/* Theme Metadata & Swatches */}
                  <div className="space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-[var(--pm-text)]">
                          {theme.name}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isPublished && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--pm-success-soft)] text-[var(--pm-success)]">
                              Active
                            </span>
                          )}
                          {isSelected && !isPublished && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]">
                              Previewing
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium border border-[var(--pm-border)] text-[var(--pm-text-muted)]">
                            {theme.mode === 'light' ? 'Light' : 'Dark'}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-[var(--pm-text-muted)] mt-1 leading-relaxed">
                        {theme.tagline}
                      </p>
                      <div className="mt-1.5 text-[10px] font-semibold text-[var(--pm-accent)]">
                        {theme.structure.styleLabel}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[var(--pm-border)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5" aria-label="Theme color swatches">
                        {theme.swatches.map((hex, i) => (
                          <span
                            key={`${theme.id}-sw-${i}`}
                            className="w-4 h-4 rounded-full border border-black/20"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                      </div>
                      <span className="text-[10px] text-[var(--pm-text-muted)] truncate">
                        {recHeading.name.split('+')[0].trim()} · {recBody.name.split('+')[0].trim()}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: LOGOS & APP ICONS ==================== */}
      {subTab === 'LOGOS' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {BRANDING_SLOTS_META.map((item) => {
              const currentUrl = effectiveAssets[item.slot];
              const isCustom = Boolean(currentUrl);
              const isPendingChange = Boolean(pendingUploads[item.slot]) || pendingClears.includes(item.slot);
              const previewSrc = currentUrl || item.defaultUrl;

              return (
                <div key={item.slot} className="luxury-card rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-[var(--pm-text)]">{item.title}</h3>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          isPendingChange
                            ? 'bg-[var(--pm-accent-soft)] text-[var(--pm-accent-bright)]'
                            : isCustom
                            ? 'bg-[var(--pm-success-soft)] text-[var(--pm-success)]'
                            : 'bg-[var(--pm-input)] text-[var(--pm-text-muted)] border border-[var(--pm-border)]'
                        }`}
                      >
                        {isPendingChange ? 'Pending Save' : isCustom ? 'Custom Uploaded' : 'Default Asset'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--pm-text-muted)] leading-relaxed">{item.subtitle}</p>
                    <p className="text-[11px] text-[var(--pm-accent)] font-mono-num">{item.recommended}</p>
                  </div>

                  {/* Crisp Aspect-Safe Preview */}
                  <div className="rounded-xl bg-[var(--pm-input)] border border-[var(--pm-border)] p-4 flex items-center justify-center">
                    <div
                      className={`${item.aspectClass} rounded-2xl overflow-hidden border border-[var(--pm-border-accent)] bg-[var(--pm-bg)] flex items-center justify-center`}
                    >
                      <img
                        src={previewSrc}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full ${
                          item.isBanner
                            ? 'object-cover'
                            : isCustom
                              ? 'object-contain p-1'
                              : 'object-cover object-center scale-[1.12]'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Upload / Revert Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="h-10 px-4 rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-border-accent)] text-[var(--pm-accent-bright)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isCustom ? 'Replace Image' : 'Upload Image'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleFileSelected(item.slot, e)}
                        className="hidden"
                      />
                    </label>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => handleRevertSlot(item.slot)}
                        className="h-10 px-3.5 rounded-xl bg-[var(--pm-danger-soft)] border border-[var(--pm-danger)]/35 text-[var(--pm-danger)] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Revert to Default</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="luxury-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--pm-text-muted)]">
              Uploaded logos are validated on the server (PNG, JPEG, WebP up to 5 MB) and stored durably in the SQLite database &amp; persistent storage directory. Failed uploads never overwrite your active logo.
            </div>
            <div className="flex flex-wrap gap-2">
              {hasUnsavedChanges && (
                <button
                  type="button"
                  onClick={handleCancelDraft}
                  className="h-10 px-4 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-input)] text-xs font-semibold text-[var(--pm-text-secondary)]"
                >
                  Discard Unsaved
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveChanges}
                disabled={saving || !hasUnsavedChanges}
                className="h-10 px-5 rounded-xl gold-surface-btn text-xs font-semibold disabled:opacity-45"
              >
                {saving ? 'Saving Logos...' : 'Save Branding Logos'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: FONTS & TEXT SCALE ==================== */}
      {subTab === 'FONTS' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Font Selectors */}
          <div className="xl:col-span-6 space-y-5">
            {/* Heading Font */}
            <div className="luxury-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[var(--pm-accent-bright)]">
                  Heading Font Family
                </h3>
                <span className="text-[11px] text-[var(--pm-text-muted)]">EN + देवनागरी</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {HEADING_FONTS.map((font) => {
                  const selected = draftHeadingFontId === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => setDraftHeadingFontId(font.id)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)]'
                          : 'bg-[var(--pm-input)] border-[var(--pm-border)] hover:border-[var(--pm-border-accent)]'
                      }`}
                    >
                      <div className="text-sm font-semibold text-[var(--pm-text)]" style={{ fontFamily: font.cssFamily }}>
                        PRO MATKA · प्रो मटका
                      </div>
                      <div className="text-[11px] font-medium text-[var(--pm-accent-bright)] mt-1">{font.name}</div>
                      <div className="text-[10px] text-[var(--pm-text-muted)] mt-0.5 line-clamp-1">
                        {font.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body Font */}
            <div className="luxury-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[var(--pm-accent-bright)]">
                  Body & UI Font Family
                </h3>
                <span className="text-[11px] text-[var(--pm-text-muted)]">Hindi & English</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {BODY_FONTS.map((font) => {
                  const selected = draftBodyFontId === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => setDraftBodyFontId(font.id)}
                      className={`p-3 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)]'
                          : 'bg-[var(--pm-input)] border-[var(--pm-border)] hover:border-[var(--pm-border-accent)]'
                      }`}
                    >
                      <div className="text-xs font-medium text-[var(--pm-text)]" style={{ fontFamily: font.cssFamily }}>
                        Single Digit · सिंगल डिजिट 0–9
                      </div>
                      <div className="text-[11px] font-semibold text-[var(--pm-accent-bright)] mt-1">{font.name}</div>
                      <div className="text-[10px] text-[var(--pm-text-muted)] mt-0.5 line-clamp-1">
                        {font.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Text Scale */}
            <div className="luxury-card rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-[var(--pm-accent-bright)]">
                Global Text Size Scale
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {FONT_SCALE_OPTIONS.map((opt) => {
                  const selected = draftFontScale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraftFontScale(opt.id)}
                      className={`min-h-[54px] p-2.5 rounded-xl border text-center transition-colors ${
                        selected
                          ? 'bg-[var(--pm-accent-soft)] border-[var(--pm-accent)] text-[var(--pm-accent-bright)]'
                          : 'bg-[var(--pm-input)] border-[var(--pm-border)] text-[var(--pm-text-secondary)]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[11px] font-mono-num text-[var(--pm-text-muted)]">
                        {opt.percent} ({opt.rootPx}px)
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleRestoreFontDefaults}
                  className="h-10 px-3.5 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-input)] text-xs font-semibold text-[var(--pm-text-secondary)] inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Default Fonts</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  disabled={saving || !hasUnsavedChanges}
                  className="h-10 px-5 rounded-xl gold-surface-btn text-xs font-semibold disabled:opacity-45"
                >
                  {saving ? 'Applying Fonts...' : 'Save & Apply Typography'}
                </button>
              </div>
            </div>
          </div>

          {/* Comprehensive Live Typography Preview (English + Hindi + Numbers + Forms + Rates) */}
          <div className="xl:col-span-6 space-y-5">
            <div className="luxury-card rounded-2xl p-6 space-y-5 sticky top-36">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--pm-border)] pb-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--pm-accent)]">Live Typography Specimen</div>
                  <div className="text-[11px] text-[var(--pm-text-muted)] mt-0.5">
                    Heading: {activeHeadingFont.name} · Body: {activeBodyFont.name} · Scale: {activeScale.label}
                  </div>
                </div>
              </div>

              {/* English & Hindi Headings */}
              <div className="space-y-2">
                <h1
                  className="text-2xl sm:text-3xl font-semibold text-[var(--pm-text)] leading-tight"
                  style={{ fontFamily: activeHeadingFont.cssFamily }}
                >
                  PRO MATKA — Royal Number Markets
                </h1>
                <h2
                  className="text-xl font-semibold text-[var(--pm-accent-bright)]"
                  style={{ fontFamily: activeHeadingFont.cssFamily }}
                >
                  प्रो मटका — कल्याण, राजधानी और स्टारलाइन बाज़ार
                </h2>
              </div>

              {/* English & Hindi Body */}
              <div className="space-y-2 text-sm leading-relaxed" style={{ fontFamily: activeBodyFont.cssFamily }}>
                <p className="text-[var(--pm-text-secondary)]">
                  Every market timing, valid Pana selection, and manual UPI payment approval is verified directly on the server ledger with full audit transparency.
                </p>
                <p className="text-[var(--pm-text-secondary)]">
                  आपका वॉलेट बैलेंस, सभी गेम रेट्स और यूटीआर भुगतान अनुरोध सर्वर पर सुरक्षित रूप से दर्ज किए जाते हैं।
                </p>
              </div>

              {/* Game Rates & Tabular Numbers Sample */}
              <div className="rounded-xl bg-[var(--pm-input)] border border-[var(--pm-border)] p-4 space-y-2">
                <div className="text-xs font-semibold text-[var(--pm-text-muted)]">
                  Game Rates & Tabular Numbers · गेम रेट्स
                </div>
                <div className="divide-y divide-[var(--pm-border)] text-xs">
                  {[
                    { en: 'Single Digit', hi: 'सिंगल डिजिट', rate: '10 → 95' },
                    { en: 'Jodi Digit', hi: 'जोड़ी डिजिट', rate: '10 → 950' },
                    { en: 'Single Pana', hi: 'सिंगल पाना', rate: '10 → 1,500' },
                    { en: 'Full Sangam', hi: 'फुल संगम', rate: '10 → 1,00,000' },
                  ].map((r) => (
                    <div key={r.en} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-[var(--pm-text)]" style={{ fontFamily: activeBodyFont.cssFamily }}>
                        {r.en} <span className="text-[var(--pm-text-muted)]">({r.hi})</span>
                      </span>
                      <span className="font-mono-num font-semibold text-[var(--pm-accent-bright)]">{r.rate}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Market Card & Game Screen Font Preview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="pm-market-card p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className="text-sm font-extrabold uppercase text-[var(--pm-accent)] truncate"
                        style={{ fontFamily: activeHeadingFont.cssFamily }}
                      >
                        KALYAN DAY · कल्याण डे
                      </div>
                      <div className="font-mono-num text-base font-extrabold text-[var(--pm-text)]">
                        248 - 49 - 180
                      </div>
                      <div
                        className="text-[11px] font-bold text-[var(--pm-success)]"
                        style={{ fontFamily: activeBodyFont.cssFamily }}
                      >
                        Market Open · मार्केट खुला है
                      </div>
                    </div>
                    <Icon3D name="marketPlay" size={32} bare />
                  </div>
                  <div
                    className="pt-1.5 border-t border-[var(--pm-border)] flex justify-between text-[10px] font-semibold text-[var(--pm-text-muted)] font-mono-num"
                  >
                    <span>Open: 03:45 PM</span>
                    <span>Close: 05:45 PM</span>
                  </div>
                </div>

                <div className="pm-market-card p-3.5 flex flex-col justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Icon3D name="jodiDigit" size={32} />
                    <div className="min-w-0">
                      <div
                        className="text-sm font-bold text-[var(--pm-text)] truncate"
                        style={{ fontFamily: activeHeadingFont.cssFamily }}
                      >
                        Jodi Digit · जोड़ी डिजिट
                      </div>
                      <div
                        className="text-[11px] text-[var(--pm-text-muted)]"
                        style={{ fontFamily: activeBodyFont.cssFamily }}
                      >
                        Select 00–99 · Rate 10 → 950
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--pm-border)]">
                    <span className="text-[var(--pm-text-muted)]" style={{ fontFamily: activeBodyFont.cssFamily }}>
                      Wallet Balance
                    </span>
                    <span className="font-mono-num font-bold text-[var(--pm-accent-bright)]">₹12,450</span>
                  </div>
                </div>
              </div>

              {/* Form & Button Sample */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label
                    className="block text-xs font-medium text-[var(--pm-text-secondary)] mb-1"
                    style={{ fontFamily: activeBodyFont.cssFamily }}
                  >
                    Bid Amount · बोली राशि (pts)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value="500"
                    className="w-full h-11 px-3.5 rounded-xl pm-input font-mono-num text-sm"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    className="w-full h-11 pm-themed-btn gold-surface-btn font-semibold text-sm"
                    style={{ fontFamily: activeBodyFont.cssFamily }}
                  >
                    Submit Bid · बोली लगाएँ
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Reset Footer */}
      <div className="rounded-2xl border border-[var(--pm-border)] bg-[var(--pm-input)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--pm-text-muted)]">
          Need to return everything (all 4 logo slots, theme, and fonts) to the default PRO MATKA appearance?
        </div>
        <button
          type="button"
          onClick={handleFullReset}
          disabled={saving}
          className="h-9 px-3.5 rounded-xl border border-[var(--pm-danger)]/35 bg-[var(--pm-danger-soft)] text-[var(--pm-danger)] text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset All Appearance to Defaults</span>
        </button>
      </div>
      <AdminMobilePreviewDrawer
        open={previewDrawerOpen}
        onClose={() => setPreviewDrawerOpen(false)}
        themeId={draftThemeId}
        headingFontId={draftHeadingFontId}
        bodyFontId={draftBodyFontId}
        fontScale={draftFontScale}
        logoUrl={resolvedBrands.inAppLogo}
        isCustomLogo={Boolean(effectiveAssets.inAppLogo)}
        draftLabel={hasUnsavedChanges ? 'Unsaved Draft' : 'Live'}
      />
    </div>
  );
}
