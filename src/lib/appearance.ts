import {
  BODY_FONTS,
  DEFAULT_APPEARANCE,
  HEADING_FONTS,
  getBodyFontById,
  getFontScaleOption,
  getHeadingFontById,
  getThemeById,
  type PublicAppearanceConfig,
} from '../shared/appearanceCatalog';
import { ASSET_URLS } from '../components/BrandImage';

const DYNAMIC_FONT_LINK_ID = 'pro-matka-dynamic-fonts';
const CATALOG_FONT_LINK_ID = 'pro-matka-catalog-preview-fonts';

// Purge any legacy client-side theme override so the admin's global theme is always authoritative
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem('pro_matka_user_theme');
  }
} catch {
  // ignore storage errors
}

declare global {
  interface Window {
    __PRO_MATKA_INITIAL_APPEARANCE__?: PublicAppearanceConfig;
  }
}

export function getInitialBootAppearance(): PublicAppearanceConfig {
  if (typeof window !== 'undefined' && window.__PRO_MATKA_INITIAL_APPEARANCE__) {
    return window.__PRO_MATKA_INITIAL_APPEARANCE__;
  }
  return {
    themeId: DEFAULT_APPEARANCE.themeId,
    headingFontId: DEFAULT_APPEARANCE.headingFontId,
    bodyFontId: DEFAULT_APPEARANCE.bodyFontId,
    fontScale: DEFAULT_APPEARANCE.fontScale,
    assets: {
      inAppLogo: null,
      externalAppIcon: null,
      splashLogo: null,
      loginBanner: null,
    },
    updatedAt: null,
  };
}

function buildGoogleFontsUrl(families: string[]): string {
  const unique = Array.from(new Set(families.filter(Boolean)));
  const query = unique.map((f) => `family=${f}`).join('&');
  return `https://fonts.googleapis.com/css2?${query}&display=swap`;
}

function ensureStylesheetLink(id: string, href: string) {
  let link = document.getElementById(id) as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  if (link.href !== href) {
    link.href = href;
  }
}

export function preloadCatalogPreviewFonts() {
  const allFamilies: string[] = [];
  for (const f of HEADING_FONTS) {
    allFamilies.push(...f.googleFontsFamilies);
  }
  for (const f of BODY_FONTS) {
    allFamilies.push(...f.googleFontsFamilies);
  }
  ensureStylesheetLink(CATALOG_FONT_LINK_ID, buildGoogleFontsUrl(allFamilies));
}

export function applyAppearanceToDocument(appearance?: PublicAppearanceConfig | null) {
  const effective: PublicAppearanceConfig = {
    themeId: appearance?.themeId || DEFAULT_APPEARANCE.themeId,
    headingFontId: appearance?.headingFontId || DEFAULT_APPEARANCE.headingFontId,
    bodyFontId: appearance?.bodyFontId || DEFAULT_APPEARANCE.bodyFontId,
    fontScale: appearance?.fontScale || DEFAULT_APPEARANCE.fontScale,
    assets: {
      inAppLogo: appearance?.assets?.inAppLogo || null,
      externalAppIcon: appearance?.assets?.externalAppIcon || null,
      splashLogo: appearance?.assets?.splashLogo || null,
      loginBanner: appearance?.assets?.loginBanner || null,
    },
    updatedAt: appearance?.updatedAt || null,
  };

  const theme = getThemeById(effective.themeId);
  const headingFont = getHeadingFontById(effective.headingFontId);
  const bodyFont = getBodyFontById(effective.bodyFontId);
  const scale = getFontScaleOption(effective.fontScale);

  const root = document.documentElement;
  root.dataset.theme = theme.id;
  root.dataset.mode = theme.mode;
  root.dataset.cardStyle = theme.cardStyle;
  root.dataset.buttonStyle = theme.buttonStyle;
  root.dataset.marketLayout = theme.structure.marketLayout;

  if (theme.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  // Apply typography and font scale
  root.style.fontSize = `${scale.rootPx}px`;
  root.style.setProperty('--pm-font-display', headingFont.cssFamily);
  root.style.setProperty('--pm-font-sans', bodyFont.cssFamily);

  // Apply 3D icon metallic treatment variables
  root.style.setProperty('--pm-icon-hi', theme.iconMetals.hi);
  root.style.setProperty('--pm-icon-mid', theme.iconMetals.mid);
  root.style.setProperty('--pm-icon-lo', theme.iconMetals.lo);
  root.style.setProperty('--pm-icon-shell', theme.iconMetals.shell);
  root.style.setProperty('--pm-icon-shell-lo', theme.iconMetals.shellLo);

  // Apply theme-specific architectural structure tokens (distinct per theme)
  const s = theme.structure;
  root.style.setProperty('--pm-card-radius', s.cardRadius);
  root.style.setProperty('--pm-sheet-radius', s.sheetRadius);
  root.style.setProperty('--pm-quick-radius', s.quickCardRadius);
  root.style.setProperty('--pm-btn-radius', s.buttonRadius);
  root.style.setProperty('--pm-border-width', s.borderWidth);
  root.style.setProperty('--pm-card-pad', s.cardPadding);
  root.style.setProperty('--pm-grid-gap', s.gridGap);
  root.style.setProperty('--pm-heading-tracking', s.headingTracking);
  root.style.setProperty('--pm-heading-weight', s.headingWeight);
  root.style.setProperty('--pm-btn-shadow', s.btnShadow);

  // Apply palette custom properties
  const p = theme.palette;
  root.style.setProperty('--pm-bg', p.bg);
  root.style.setProperty('--pm-bg-alt', p.bgAlt);
  root.style.setProperty('--pm-surface', p.surface);
  root.style.setProperty('--pm-surface-elevated', p.surfaceElevated);
  root.style.setProperty('--pm-input', p.surfaceInput);
  root.style.setProperty('--pm-sidebar', p.sidebar);
  root.style.setProperty('--pm-header', p.header);
  root.style.setProperty('--pm-border', p.border);
  root.style.setProperty('--pm-border-accent', p.borderAccent);
  root.style.setProperty('--pm-text', p.text);
  root.style.setProperty('--pm-text-secondary', p.textSecondary);
  root.style.setProperty('--pm-text-muted', p.textMuted);
  root.style.setProperty('--pm-accent', p.accent);
  root.style.setProperty('--pm-accent-bright', p.accentBright);
  root.style.setProperty('--pm-accent-soft', p.accentSoft);
  root.style.setProperty('--pm-brand-text', p.brandText);
  root.style.setProperty('--pm-canvas-grad', p.canvasTopGrad);
  root.style.setProperty('--pm-sheet-bg', p.sheetBg);
  root.style.setProperty('--pm-card-shadow', p.cardShadow);
  root.style.setProperty('--pm-btn-start', p.btnStart);
  root.style.setProperty('--pm-btn-end', p.btnEnd);
  root.style.setProperty('--pm-btn-text', p.btnText);
  root.style.setProperty('--pm-success', p.success);
  root.style.setProperty('--pm-success-soft', p.successSoft);
  root.style.setProperty('--pm-danger', p.danger);
  root.style.setProperty('--pm-danger-soft', p.dangerSoft);

  // Load Google Fonts dynamically for active heading + body + mono
  const activeFamilies = [
    ...headingFont.googleFontsFamilies,
    ...bodyFont.googleFontsFamilies,
    'JetBrains+Mono:wght@400;500;600;700',
  ];
  ensureStylesheetLink(DYNAMIC_FONT_LINK_ID, buildGoogleFontsUrl(activeFamilies));

  // Sync favicon, Apple Touch Icon, web manifest version, and theme-color meta tag
  const externalIconUrl = effective.assets.externalAppIcon || effective.assets.inAppLogo || ASSET_URLS.logo;

  const favicon = document.getElementById('pro-matka-favicon') as HTMLLinkElement | null;
  if (favicon && favicon.getAttribute('href') !== externalIconUrl) {
    favicon.setAttribute('href', externalIconUrl);
  }
  const appleIcon = document.getElementById('pro-matka-apple-icon') as HTMLLinkElement | null;
  if (appleIcon && appleIcon.getAttribute('href') !== externalIconUrl) {
    appleIcon.setAttribute('href', externalIconUrl);
  }
  const manifestLink =
    (document.getElementById('pro-matka-manifest') as HTMLLinkElement | null) ||
    (document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null);
  if (manifestLink) {
    const version = encodeURIComponent(effective.updatedAt || externalIconUrl.split('?v=')[1] || 'default');
    const nextManifestHref = `/manifest.webmanifest?v=${version}`;
    if (manifestLink.getAttribute('href') !== nextManifestHref) {
      manifestLink.setAttribute('href', nextManifestHref);
    }
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', p.bg);
  }
}

export function resolveBrandAssets(appearance?: PublicAppearanceConfig | null) {
  return {
    inAppLogo: appearance?.assets?.inAppLogo || ASSET_URLS.logo,
    isCustomInAppLogo: Boolean(appearance?.assets?.inAppLogo),
    externalAppIcon: appearance?.assets?.externalAppIcon || ASSET_URLS.logo,
    isCustomExternalIcon: Boolean(appearance?.assets?.externalAppIcon),
    splashLogo: appearance?.assets?.splashLogo || appearance?.assets?.inAppLogo || ASSET_URLS.logo,
    isCustomSplashLogo: Boolean(appearance?.assets?.splashLogo || appearance?.assets?.inAppLogo),
    loginBanner: appearance?.assets?.loginBanner || ASSET_URLS.heroBanner,
    isCustomLoginBanner: Boolean(appearance?.assets?.loginBanner),
  };
}
