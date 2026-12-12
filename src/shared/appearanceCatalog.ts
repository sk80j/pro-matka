// Shared catalog of 11 distinct premium themes, Hindi + English font families, and branding configuration

export type FontScaleId = 'compact' | 'standard' | 'comfortable' | 'large';

export type BrandingSlot = 'inAppLogo' | 'externalAppIcon' | 'splashLogo' | 'loginBanner';

export interface ThemePalette {
  bg: string;
  bgAlt: string;
  surface: string;
  surfaceElevated: string;
  surfaceInput: string;
  sidebar: string;
  header: string;
  border: string;
  borderAccent: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentBright: string;
  accentSoft: string;
  brandText: string;
  canvasTopGrad: string;
  sheetBg: string;
  cardShadow: string;
  btnStart: string;
  btnEnd: string;
  btnText: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
}

export type ThemeCardStyle = 'beveled' | 'architectural' | 'editorial' | 'sculpted';
export type ThemeButtonStyle = 'metallic' | 'solid-luxe' | 'framed-gold' | 'pill-luxe';

export type MarketCardVariant =
  | 'sunlit-pill'
  | 'obsidian-vault'
  | 'imperial-plush'
  | 'sapphire-bezel'
  | 'editorial-rule'
  | 'club-double'
  | 'platinum-chamfer'
  | 'teal-sheen'
  | 'copper-forge'
  | 'cosmic-float'
  | 'champagne-gallery';

export interface ThemeStructure {
  styleLabel: string;
  marketLayout: MarketCardVariant;
  cardRadius: string;
  sheetRadius: string;
  quickCardRadius: string;
  buttonRadius: string;
  borderWidth: string;
  cardPadding: string;
  gridGap: string;
  headingTracking: string;
  headingWeight: string;
  btnShadow: string;
}

export interface ThemeIconMetals {
  hi: string;
  mid: string;
  lo: string;
  shell: string;
  shellLo: string;
}

export interface PremiumThemeDefinition {
  id: string;
  name: string;
  tagline: string;
  mode: 'dark' | 'light';
  cardStyle: ThemeCardStyle;
  buttonStyle: ThemeButtonStyle;
  iconFinish: string;
  iconMetals: ThemeIconMetals;
  defaultHeadingFontId: string;
  defaultBodyFontId: string;
  structure: ThemeStructure;
  swatches: [string, string, string, string];
  palette: ThemePalette;
}

export interface FontOption {
  id: string;
  name: string;
  category: 'serif' | 'sans';
  supportsHindiNative: boolean;
  description: string;
  cssFamily: string;
  googleFontsFamilies: string[];
}

export interface StoredAppearanceConfig {
  themeId: string;
  headingFontId: string;
  bodyFontId: string;
  fontScale: FontScaleId;
  assets: Record<BrandingSlot, string | null>;
  previousThemeId?: string | null;
  previousHeadingFontId?: string | null;
  previousBodyFontId?: string | null;
  previousFontScale?: FontScaleId | null;
  updatedAt: string | null;
  updatedBy: string;
  updatedByAdminId?: number | null;
}

export interface PublicAppearanceConfig {
  themeId: string;
  headingFontId: string;
  bodyFontId: string;
  fontScale: FontScaleId;
  assets: Record<BrandingSlot, string | null>; // Resolved URLs or null
  updatedAt: string | null;
}

export const DEFAULT_APPEARANCE: StoredAppearanceConfig = {
  themeId: 'obsidian-gold',
  headingFontId: 'plus-jakarta-sans',
  bodyFontId: 'plus-jakarta-sans',
  fontScale: 'standard',
  assets: {
    inAppLogo: null,
    externalAppIcon: null,
    splashLogo: null,
    loginBanner: null,
  },
  updatedAt: null,
  updatedBy: 'SYSTEM',
};

export const FONT_SCALE_OPTIONS: Array<{ id: FontScaleId; label: string; percent: string; rootPx: number }> = [
  { id: 'compact', label: 'Compact', percent: '94%', rootPx: 15 },
  { id: 'standard', label: 'Standard', percent: '100%', rootPx: 16 },
  { id: 'comfortable', label: 'Comfortable', percent: '106%', rootPx: 17 },
  { id: 'large', label: 'Large', percent: '112%', rootPx: 18 },
];

export const HEADING_FONTS: FontOption[] = [
  {
    id: 'plus-jakarta-sans',
    name: 'Plus Jakarta Sans + Noto Hindi',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Modern geometric Latin sans paired with Noto Sans Devanagari for crisp bilingual hierarchy',
    cssFamily: '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['Plus+Jakarta+Sans:wght@500;600;700;800', 'Noto+Sans+Devanagari:wght@400;500;600;700'],
  },
  {
    id: 'cinzel',
    name: 'Cinzel + Noto Devanagari',
    category: 'serif',
    supportsHindiNative: true,
    description: 'Regal engraved display serif paired with legible Devanagari',
    cssFamily: '"Cinzel", "Tiro Devanagari Hindi", "Noto Sans Devanagari", Georgia, serif',
    googleFontsFamilies: ['Cinzel:wght@500;600;700', 'Tiro+Devanagari+Hindi:ital@0;1', 'Noto+Sans+Devanagari:wght@500;600;700'],
  },
  {
    id: 'playfair-display',
    name: 'Playfair Display + Tiro Hindi',
    category: 'serif',
    supportsHindiNative: true,
    description: 'High-contrast editorial luxury serif for refined headlines',
    cssFamily: '"Playfair Display", "Tiro Devanagari Hindi", "Noto Sans Devanagari", Georgia, serif',
    googleFontsFamilies: ['Playfair+Display:wght@500;600;700', 'Tiro+Devanagari+Hindi:ital@0;1', 'Noto+Sans+Devanagari:wght@500;600;700'],
  },
  {
    id: 'cormorant-garamond',
    name: 'Cormorant Garamond + Noto Hindi',
    category: 'serif',
    supportsHindiNative: true,
    description: 'Sculpted haute-couture serif with clean Hindi Devanagari fallback',
    cssFamily: '"Cormorant Garamond", "Rozha One", "Noto Sans Devanagari", Georgia, serif',
    googleFontsFamilies: ['Cormorant+Garamond:wght@600;700', 'Rozha+One', 'Noto+Sans+Devanagari:wght@500;600;700'],
  },
  {
    id: 'fraunces',
    name: 'Fraunces + Noto Devanagari',
    category: 'serif',
    supportsHindiNative: true,
    description: 'Warm, expressive soft serif with clear Devanagari display',
    cssFamily: '"Fraunces", "Noto Sans Devanagari", Georgia, serif',
    googleFontsFamilies: ['Fraunces:opsz,wght@9..144,600;9..144,700', 'Noto+Sans+Devanagari:wght@500;600;700'],
  },
  {
    id: 'outfit',
    name: 'Outfit + Noto Sans Devanagari',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Precision geometric sans for crisp modern interfaces',
    cssFamily: '"Outfit", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['Outfit:wght@500;600;700', 'Noto+Sans+Devanagari:wght@500;600;700'],
  },
  {
    id: 'manrope',
    name: 'Manrope + Noto Devanagari',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Clean contemporary sans engineered for financial clarity',
    cssFamily: '"Manrope", "Noto Sans Devanagari", "Hind", system-ui, sans-serif',
    googleFontsFamilies: ['Manrope:wght@500;600;700', 'Noto+Sans+Devanagari:wght@500;600;700'],
  },
  {
    id: 'poppins',
    name: 'Poppins + Noto Devanagari',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Unified geometric typeface with native Latin and Devanagari glyphs',
    cssFamily: '"Poppins", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['Poppins:wght@500;600;700', 'Noto+Sans+Devanagari:wght@500;600;700'],
  },
];

export const BODY_FONTS: FontOption[] = [
  {
    id: 'plus-jakarta-sans',
    name: 'Plus Jakarta Sans + Noto Hindi',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Crisp luxury UI sans paired with Noto Sans Devanagari for zero matra clipping',
    cssFamily: '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['Plus+Jakarta+Sans:wght@400;500;600;700', 'Noto+Sans+Devanagari:wght@400;500;600;700'],
  },
  {
    id: 'dm-sans',
    name: 'DM Sans + Noto Hindi',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Clean low-contrast sans ideal for dense forms and tables',
    cssFamily: '"DM Sans", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['DM+Sans:wght@400;500;600;700', 'Noto+Sans+Devanagari:wght@400;500;600;700'],
  },
  {
    id: 'manrope',
    name: 'Manrope + Noto Hindi',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Modern humanist proportions with crisp Hindi numerals',
    cssFamily: '"Manrope", "Noto Sans Devanagari", "Hind", system-ui, sans-serif',
    googleFontsFamilies: ['Manrope:wght@400;500;600;700', 'Noto+Sans+Devanagari:wght@400;500;600;700'],
  },
  {
    id: 'poppins',
    name: 'Poppins + Noto Hindi',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Native bilingual Latin + Devanagari geometric sans',
    cssFamily: '"Poppins", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['Poppins:wght@400;500;600;700', 'Noto+Sans+Devanagari:wght@400;500;600;700'],
  },
  {
    id: 'mukta',
    name: 'Mukta + Noto Hindi',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Purpose-built Indian UI typeface for effortless Hindi & English reading',
    cssFamily: '"Mukta", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['Mukta:wght@400;500;600;700', 'Noto+Sans+Devanagari:wght@400;500;600;700'],
  },
  {
    id: 'hind',
    name: 'Hind + Noto Hindi',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Open-aperture Devanagari and Latin family for mobile screens',
    cssFamily: '"Hind", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['Hind:wght@400;500;600;700', 'Noto+Sans+Devanagari:wght@400;500;600;700'],
  },
  {
    id: 'public-sans',
    name: 'Public Sans + Noto Hindi',
    category: 'sans',
    supportsHindiNative: true,
    description: 'Neutral institutional clarity for ledgers and reports',
    cssFamily: '"Public Sans", "Noto Sans Devanagari", system-ui, sans-serif',
    googleFontsFamilies: ['Public+Sans:wght@400;500;600;700', 'Noto+Sans+Devanagari:wght@400;500;600;700'],
  },
];

export const PREMIUM_THEMES: PremiumThemeDefinition[] = [
  {
    id: 'obsidian-gold',
    name: 'Obsidian Champagne',
    tagline: 'Signature #0B0D10 dark base with #141820 elevated cards, subtle 1px metallic champagne gold borders, and emerald live statuses',
    mode: 'dark',
    cardStyle: 'beveled',
    buttonStyle: 'metallic',
    iconFinish: 'Brushed Champagne Gold',
    iconMetals: { hi: '#E8D5AD', mid: '#C9A96A', lo: '#8E6E35', shell: '#141820', shellLo: '#0B0D10' },
    defaultHeadingFontId: 'plus-jakarta-sans',
    defaultBodyFontId: 'plus-jakarta-sans',
    structure: {
      styleLabel: 'Obsidian Vault · 1px Champagne Gold',
      marketLayout: 'obsidian-vault',
      cardRadius: '16px',
      sheetRadius: '24px',
      quickCardRadius: '18px',
      buttonRadius: '12px',
      borderWidth: '1px',
      cardPadding: '16px 18px',
      gridGap: '14px',
      headingTracking: '-0.01em',
      headingWeight: '700',
      btnShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 8px 20px -8px rgba(201,169,106,0.35)',
    },
    swatches: ['#0B0D10', '#141820', '#C9A96A', '#10B981'],
    palette: {
      bg: '#0B0D10',
      bgAlt: '#101319',
      surface: '#141820',
      surfaceElevated: '#1A202B',
      surfaceInput: '#0F1218',
      sidebar: '#0D1015',
      header: 'rgba(11, 13, 16, 0.94)',
      border: 'rgba(201, 169, 106, 0.16)',
      borderAccent: 'rgba(201, 169, 106, 0.34)',
      text: '#F3F4F6',
      textSecondary: '#CBD5E1',
      textMuted: '#98A2B3',
      accent: '#C9A96A',
      accentBright: '#DFC690',
      accentSoft: 'rgba(201, 169, 106, 0.14)',
      brandText: '#DFC690',
      canvasTopGrad: 'linear-gradient(160deg, #12161F 0%, #0B0D10 52%, #0E1218 100%)',
      sheetBg: '#101319',
      cardShadow: 'inset 0 1px 0 rgba(223, 198, 144, 0.12), 0 12px 28px -12px rgba(0, 0, 0, 0.72)',
      btnStart: '#CEB075',
      btnEnd: '#AD8B4E',
      btnText: '#0B0D10',
      success: '#10B981',
      successSoft: 'rgba(16, 185, 129, 0.15)',
      danger: '#F87171',
      dangerSoft: 'rgba(239, 68, 68, 0.15)',
    },
  },
  {
    id: 'sunlit-gold',
    name: 'Sunlit Bronze',
    tagline: 'Daylight stone canvas with crisp white cards, WCAG-AA dark antique bronze typography, and emerald live status badges',
    mode: 'light',
    cardStyle: 'sculpted',
    buttonStyle: 'pill-luxe',
    iconFinish: 'Burnished Antique Bronze',
    iconMetals: { hi: '#D6B882', mid: '#9A6F26', lo: '#5E400C', shell: '#FBF9F4', shellLo: '#EAE2D2' },
    defaultHeadingFontId: 'plus-jakarta-sans',
    defaultBodyFontId: 'plus-jakarta-sans',
    structure: {
      styleLabel: 'Sunlit Daylight · Dark Bronze Contrast',
      marketLayout: 'sunlit-pill',
      cardRadius: '20px',
      sheetRadius: '26px',
      quickCardRadius: '22px',
      buttonRadius: '9999px',
      borderWidth: '1px',
      cardPadding: '16px 18px',
      gridGap: '14px',
      headingTracking: '-0.015em',
      headingWeight: '800',
      btnShadow: 'inset 0 1px 0 rgba(255,255,255,0.25), 0 6px 14px -4px rgba(109,73,11,0.34)',
    },
    swatches: ['#F4F2EC', '#FFFFFF', '#7A520B', '#047857'],
    palette: {
      bg: '#F4F2EC',
      bgAlt: '#EAE6DC',
      surface: '#FFFFFF',
      surfaceElevated: '#FAF8F4',
      surfaceInput: '#F8F6F1',
      sidebar: '#FFFFFF',
      header: 'rgba(250, 248, 244, 0.95)',
      border: 'rgba(28, 25, 23, 0.11)',
      borderAccent: 'rgba(122, 82, 11, 0.34)',
      text: '#111827',
      textSecondary: '#374151',
      textMuted: '#57534E',
      accent: '#7A520B',
      accentBright: '#5C3C06',
      accentSoft: 'rgba(122, 82, 11, 0.11)',
      brandText: '#5C3C06',
      canvasTopGrad: 'linear-gradient(135deg, #F7F2E8 0%, #F4F2EC 50%, #EAF3EE 100%)',
      sheetBg: '#F8F7F3',
      cardShadow: '0 6px 20px rgba(15, 23, 42, 0.07)',
      btnStart: '#8C6115',
      btnEnd: '#6D490B',
      btnText: '#FFFFFF',
      success: '#047857',
      successSoft: 'rgba(4, 120, 87, 0.11)',
      danger: '#B91C1C',
      dangerSoft: 'rgba(185, 28, 28, 0.1)',
    },
  },
  {
    id: 'emerald-royale',
    name: 'Emerald Royale',
    tagline: 'Imperial jade private lounge with Playfair Display serif, sculpted emerald surfaces, and champagne-trimmed CTAs',
    mode: 'dark',
    cardStyle: 'sculpted',
    buttonStyle: 'solid-luxe',
    iconFinish: 'Imperial Jade & Champagne',
    iconMetals: { hi: '#86EFAC', mid: '#10B981', lo: '#047857', shell: '#112B22', shellLo: '#071611' },
    defaultHeadingFontId: 'playfair-display',
    defaultBodyFontId: 'manrope',
    structure: {
      styleLabel: 'Imperial Casino Lounge · Sculpted Jade',
      marketLayout: 'imperial-plush',
      cardRadius: '20px',
      sheetRadius: '26px',
      quickCardRadius: '22px',
      buttonRadius: '12px',
      borderWidth: '1px',
      cardPadding: '17px 19px',
      gridGap: '15px',
      headingTracking: '0.02em',
      headingWeight: '700',
      btnShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 8px 20px -6px rgba(16,185,129,0.38)',
    },
    swatches: ['#07120F', '#0E221B', '#10B981', '#C9A96A'],
    palette: {
      bg: '#07120F',
      bgAlt: '#0A1A15',
      surface: '#0E221B',
      surfaceElevated: '#153127',
      surfaceInput: '#091712',
      sidebar: '#091813',
      header: 'rgba(7, 18, 15, 0.95)',
      border: 'rgba(16, 185, 129, 0.2)',
      borderAccent: 'rgba(201, 169, 106, 0.38)',
      text: '#ECFDF5',
      textSecondary: '#C6E7D9',
      textMuted: '#94B8A9',
      accent: '#34D399',
      accentBright: '#D8BE86',
      accentSoft: 'rgba(16, 185, 129, 0.16)',
      brandText: '#6EE7B7',
      canvasTopGrad: 'linear-gradient(135deg, #0D2920 0%, #07120F 55%, #091E18 100%)',
      sheetBg: '#0A1914',
      cardShadow: 'inset 0 1px 0 rgba(110,231,183,0.14), 0 14px 28px -12px rgba(0, 0, 0, 0.68)',
      btnStart: '#10B981',
      btnEnd: '#059669',
      btnText: '#04140E',
      success: '#34D399',
      successSoft: 'rgba(16, 185, 129, 0.18)',
      danger: '#FB7185',
      dangerSoft: 'rgba(244, 63, 94, 0.18)',
    },
  },
  {
    id: 'midnight-sapphire',
    name: 'Midnight Sapphire',
    tagline: 'High-precision celestial night console with architectural 10px corners, sapphire bezel rims, and geometric Outfit type',
    mode: 'dark',
    cardStyle: 'architectural',
    buttonStyle: 'framed-gold',
    iconFinish: 'Cobalt Sapphire Chrome',
    iconMetals: { hi: '#BFDBFE', mid: '#60A5FA', lo: '#2563EB', shell: '#122248', shellLo: '#070F24' },
    defaultHeadingFontId: 'outfit',
    defaultBodyFontId: 'dm-sans',
    structure: {
      styleLabel: 'Night Observatory · Precision Sapphire Bezel',
      marketLayout: 'sapphire-bezel',
      cardRadius: '10px',
      sheetRadius: '14px',
      quickCardRadius: '12px',
      buttonRadius: '10px',
      borderWidth: '1px',
      cardPadding: '15px 17px',
      gridGap: '13px',
      headingTracking: '0.03em',
      headingWeight: '700',
      btnShadow: '0 0 0 1px rgba(147,197,253,0.32), 0 6px 16px -4px rgba(59,114,232,0.42)',
    },
    swatches: ['#070B17', '#101B36', '#60A5FA', '#C9A96A'],
    palette: {
      bg: '#070B17',
      bgAlt: '#0B1329',
      surface: '#101B36',
      surfaceElevated: '#18284D',
      surfaceInput: '#0A1224',
      sidebar: '#091024',
      header: 'rgba(7, 11, 23, 0.95)',
      border: 'rgba(96, 165, 250, 0.2)',
      borderAccent: 'rgba(147, 197, 253, 0.42)',
      text: '#EFF6FF',
      textSecondary: '#C8D9F6',
      textMuted: '#93ACD4',
      accent: '#6FA3FF',
      accentBright: '#93C5FD',
      accentSoft: 'rgba(96, 165, 250, 0.18)',
      brandText: '#93C5FD',
      canvasTopGrad: 'linear-gradient(180deg, #0E1F45 0%, #070B17 55%, #09132E 100%)',
      sheetBg: '#0B1329',
      cardShadow: 'inset 0 1px 0 rgba(147,197,253,0.18), 0 10px 26px -8px rgba(0, 0, 0, 0.65)',
      btnStart: '#6CA2FF',
      btnEnd: '#3B72E8',
      btnText: '#040B1A',
      success: '#34D399',
      successSoft: 'rgba(16, 185, 129, 0.18)',
      danger: '#F87171',
      dangerSoft: 'rgba(239, 68, 68, 0.18)',
    },
  },
  {
    id: 'pearl-ivory',
    name: 'Pearl Ivory',
    tagline: 'Editorial porcelain gallery with Playfair Display headlines, WCAG-AA dark bronze hairline crests, and tailored buttons',
    mode: 'light',
    cardStyle: 'editorial',
    buttonStyle: 'solid-luxe',
    iconFinish: 'Antique Bronze Porcelain',
    iconMetals: { hi: '#D6B882', mid: '#8C6520', lo: '#573C0B', shell: '#FCF9F1', shellLo: '#E5DAC4' },
    defaultHeadingFontId: 'playfair-display',
    defaultBodyFontId: 'dm-sans',
    structure: {
      styleLabel: 'Editorial Porcelain · Top Bronze Crest',
      marketLayout: 'editorial-rule',
      cardRadius: '12px',
      sheetRadius: '16px',
      quickCardRadius: '14px',
      buttonRadius: '10px',
      borderWidth: '1px',
      cardPadding: '17px 19px',
      gridGap: '15px',
      headingTracking: '0.02em',
      headingWeight: '700',
      btnShadow: '0 4px 10px -4px rgba(87,60,11,0.34)',
    },
    swatches: ['#F2EFE7', '#FFFDF9', '#735112', '#047857'],
    palette: {
      bg: '#F2EFE7',
      bgAlt: '#E9E3D7',
      surface: '#FFFDF9',
      surfaceElevated: '#FAF6EE',
      surfaceInput: '#F7F3EA',
      sidebar: '#FAF7F0',
      header: 'rgba(250, 247, 240, 0.96)',
      border: 'rgba(42, 34, 22, 0.14)',
      borderAccent: 'rgba(115, 81, 18, 0.38)',
      text: '#1C1917',
      textSecondary: '#44403C',
      textMuted: '#57524C',
      accent: '#735112',
      accentBright: '#573C0B',
      accentSoft: 'rgba(115, 81, 18, 0.11)',
      brandText: '#573C0B',
      canvasTopGrad: 'linear-gradient(180deg, #EFE9DC 0%, #F5F2EB 100%)',
      sheetBg: '#F7F4EC',
      cardShadow: '0 2px 10px rgba(45, 34, 18, 0.07)',
      btnStart: '#855E17',
      btnEnd: '#69480D',
      btnText: '#FFFDF8',
      success: '#047857',
      successSoft: 'rgba(4, 120, 87, 0.12)',
      danger: '#B91C1C',
      dangerSoft: 'rgba(185, 28, 28, 0.1)',
    },
  },
  {
    id: 'royal-burgundy',
    name: 'Royal Burgundy',
    tagline: 'Velvet heritage club with Cormorant Garamond haute serif, double-framed rose-champagne borders, and engraved crest lines',
    mode: 'dark',
    cardStyle: 'editorial',
    buttonStyle: 'metallic',
    iconFinish: 'Brushed Rose Gold',
    iconMetals: { hi: '#F5D6BE', mid: '#DBA074', lo: '#93562F', shell: '#2E121E', shellLo: '#16070E' },
    defaultHeadingFontId: 'cormorant-garamond',
    defaultBodyFontId: 'mukta',
    structure: {
      styleLabel: 'Heritage Velvet Club · Double Rose Frame',
      marketLayout: 'club-double',
      cardRadius: '14px',
      sheetRadius: '20px',
      quickCardRadius: '16px',
      buttonRadius: '10px',
      borderWidth: '1px',
      cardPadding: '17px 19px',
      gridGap: '15px',
      headingTracking: '0.04em',
      headingWeight: '700',
      btnShadow: 'inset 0 1px 0 rgba(255,235,218,0.35), 0 8px 18px -6px rgba(193,124,78,0.38)',
    },
    swatches: ['#12070C', '#210D16', '#DBA074', '#10B981'],
    palette: {
      bg: '#12070C',
      bgAlt: '#1A0A11',
      surface: '#210D16',
      surfaceElevated: '#301421',
      surfaceInput: '#17080F',
      sidebar: '#17080F',
      header: 'rgba(18, 7, 12, 0.95)',
      border: 'rgba(219, 160, 116, 0.2)',
      borderAccent: 'rgba(219, 160, 116, 0.42)',
      text: '#FDF2F4',
      textSecondary: '#E7CAD2',
      textMuted: '#C49CA8',
      accent: '#DFA57A',
      accentBright: '#F2C7A4',
      accentSoft: 'rgba(219, 160, 116, 0.16)',
      brandText: '#F2C7A4',
      canvasTopGrad: 'linear-gradient(135deg, #2A101C 0%, #12070C 55%, #1E0B14 100%)',
      sheetBg: '#1A0A11',
      cardShadow: 'inset 0 0 0 1px rgba(242,199,164,0.12), 0 14px 28px -10px rgba(0, 0, 0, 0.65)',
      btnStart: '#E8B68F',
      btnEnd: '#BD794B',
      btnText: '#1A080E',
      success: '#34D399',
      successSoft: 'rgba(16, 185, 129, 0.18)',
      danger: '#FDA4AF',
      dangerSoft: 'rgba(244, 63, 94, 0.2)',
    },
  },
  {
    id: 'graphite-platinum',
    name: 'Graphite Platinum',
    tagline: 'Swiss horology dark titanium console with razor-crisp Manrope typography, brushed platinum 1px borders, and institutional precision',
    mode: 'dark',
    cardStyle: 'architectural',
    buttonStyle: 'framed-gold',
    iconFinish: 'Brushed Swiss Platinum',
    iconMetals: { hi: '#F8FAFC', mid: '#CBD5E1', lo: '#64748B', shell: '#222730', shellLo: '#0F1217' },
    defaultHeadingFontId: 'manrope',
    defaultBodyFontId: 'public-sans',
    structure: {
      styleLabel: 'Swiss Titanium · Brushed Platinum Chamfer',
      marketLayout: 'platinum-chamfer',
      cardRadius: '8px',
      sheetRadius: '12px',
      quickCardRadius: '10px',
      buttonRadius: '8px',
      borderWidth: '1px',
      cardPadding: '15px 17px',
      gridGap: '13px',
      headingTracking: '0.03em',
      headingWeight: '700',
      btnShadow: 'inset 0 1px 0 rgba(255,255,255,0.5), 0 6px 16px -4px rgba(148,163,184,0.3)',
    },
    swatches: ['#0B0D10', '#161A21', '#D4DCE6', '#10B981'],
    palette: {
      bg: '#0B0D10',
      bgAlt: '#11151B',
      surface: '#161A21',
      surfaceElevated: '#202630',
      surfaceInput: '#0F1218',
      sidebar: '#0E1117',
      header: 'rgba(11, 13, 16, 0.95)',
      border: 'rgba(203, 213, 225, 0.16)',
      borderAccent: 'rgba(226, 232, 240, 0.36)',
      text: '#F8FAFC',
      textSecondary: '#CBD5E1',
      textMuted: '#98A4B5',
      accent: '#D4DCE6',
      accentBright: '#F1F5F9',
      accentSoft: 'rgba(203, 213, 225, 0.14)',
      brandText: '#E2E8F0',
      canvasTopGrad: 'linear-gradient(160deg, #1B2029 0%, #0B0D10 52%, #13171E 100%)',
      sheetBg: '#11151B',
      cardShadow: 'inset 0 1px 0 rgba(255,255,255,0.1), 0 12px 26px -10px rgba(0, 0, 0, 0.65)',
      btnStart: '#E2E8F0',
      btnEnd: '#B8C4D4',
      btnText: '#0B0D10',
      success: '#34D399',
      successSoft: 'rgba(16, 185, 129, 0.16)',
      danger: '#F87171',
      dangerSoft: 'rgba(239, 68, 68, 0.16)',
    },
  },
  {
    id: 'deep-teal-luxe',
    name: 'Deep Teal Luxe',
    tagline: 'Abyssal marine pavilion with iridescent turquoise-teal sheen, sculpted cards, and crisp bilingual Hind balance',
    mode: 'dark',
    cardStyle: 'sculpted',
    buttonStyle: 'pill-luxe',
    iconFinish: 'Iridescent Peacock Teal',
    iconMetals: { hi: '#99F6E4', mid: '#14B8A6', lo: '#0F766E', shell: '#103036', shellLo: '#061518' },
    defaultHeadingFontId: 'plus-jakarta-sans',
    defaultBodyFontId: 'hind',
    structure: {
      styleLabel: 'Marine Pavilion · Iridescent Teal Rim',
      marketLayout: 'teal-sheen',
      cardRadius: '20px',
      sheetRadius: '26px',
      quickCardRadius: '22px',
      buttonRadius: '9999px',
      borderWidth: '1px',
      cardPadding: '17px 19px',
      gridGap: '15px',
      headingTracking: '0.01em',
      headingWeight: '700',
      btnShadow: 'inset 0 1px 0 rgba(204,251,241,0.36), 0 8px 20px -6px rgba(20,184,166,0.4)',
    },
    swatches: ['#071215', '#0D2227', '#2DD4BF', '#C9A96A'],
    palette: {
      bg: '#071215',
      bgAlt: '#0A1A1E',
      surface: '#0D2227',
      surfaceElevated: '#143239',
      surfaceInput: '#09181C',
      sidebar: '#09191D',
      header: 'rgba(7, 18, 21, 0.94)',
      border: 'rgba(45, 212, 191, 0.18)',
      borderAccent: 'rgba(45, 212, 191, 0.4)',
      text: '#F0FDFA',
      textSecondary: '#C2ECE8',
      textMuted: '#8DB8B5',
      accent: '#2DD4BF',
      accentBright: '#5EEAD4',
      accentSoft: 'rgba(45, 212, 191, 0.15)',
      brandText: '#5EEAD4',
      canvasTopGrad: 'linear-gradient(135deg, #0E2F37 0%, #071215 55%, #0A2026 100%)',
      sheetBg: '#0A1A1E',
      cardShadow: 'inset 0 1px 0 rgba(94,234,212,0.14), 0 16px 32px -12px rgba(0, 0, 0, 0.65)',
      btnStart: '#2DD4BF',
      btnEnd: '#0D9488',
      btnText: '#041619',
      success: '#34D399',
      successSoft: 'rgba(16, 185, 129, 0.18)',
      danger: '#FB7185',
      dangerSoft: 'rgba(244, 63, 94, 0.18)',
    },
  },
  {
    id: 'copper-noir',
    name: 'Copper Noir',
    tagline: 'Smoked espresso forge with expressive Fraunces serif, brushed copper 1px inlays, and warm burnished bronze buttons',
    mode: 'dark',
    cardStyle: 'beveled',
    buttonStyle: 'metallic',
    iconFinish: 'Burnished Hammered Copper',
    iconMetals: { hi: '#F6CFAF', mid: '#DC8650', lo: '#8F461C', shell: '#281811', shellLo: '#110A07' },
    defaultHeadingFontId: 'fraunces',
    defaultBodyFontId: 'dm-sans',
    structure: {
      styleLabel: 'Artisan Forge · Hammered Copper Inlay',
      marketLayout: 'copper-forge',
      cardRadius: '14px',
      sheetRadius: '20px',
      quickCardRadius: '16px',
      buttonRadius: '12px',
      borderWidth: '1px',
      cardPadding: '17px 19px',
      gridGap: '15px',
      headingTracking: '0.02em',
      headingWeight: '700',
      btnShadow: 'inset 0 1px 0 rgba(255,237,213,0.35), 0 8px 20px -6px rgba(204,113,56,0.38)',
    },
    swatches: ['#100B09', '#1E1511', '#DC8650', '#10B981'],
    palette: {
      bg: '#100B09',
      bgAlt: '#17100C',
      surface: '#1E1511',
      surfaceElevated: '#2C201A',
      surfaceInput: '#150F0B',
      sidebar: '#150F0B',
      header: 'rgba(16, 11, 9, 0.95)',
      border: 'rgba(220, 134, 80, 0.2)',
      borderAccent: 'rgba(220, 134, 80, 0.42)',
      text: '#FFF7ED',
      textSecondary: '#E7D1C2',
      textMuted: '#BAA08E',
      accent: '#E38D56',
      accentBright: '#F6B889',
      accentSoft: 'rgba(220, 134, 80, 0.16)',
      brandText: '#F6B889',
      canvasTopGrad: 'linear-gradient(135deg, #281912 0%, #100B09 55%, #1D130E 100%)',
      sheetBg: '#17100C',
      cardShadow: 'inset 0 1px 0 rgba(246,184,137,0.14), 0 14px 28px -10px rgba(0, 0, 0, 0.68)',
      btnStart: '#E89B67',
      btnEnd: '#BC632D',
      btnText: '#140A05',
      success: '#34D399',
      successSoft: 'rgba(16, 185, 129, 0.18)',
      danger: '#FCA5A5',
      dangerSoft: 'rgba(239, 68, 68, 0.18)',
    },
  },
  {
    id: 'amethyst-velvet',
    name: 'Amethyst Velvet',
    tagline: 'Luminous night-plum sanctuary with sculpted floating cards, Fraunces soft serif, and muted amethyst-champagne accents',
    mode: 'dark',
    cardStyle: 'sculpted',
    buttonStyle: 'pill-luxe',
    iconFinish: 'Imperial Amethyst Jewel',
    iconMetals: { hi: '#EFE3FF', mid: '#B980F5', lo: '#7A28C6', shell: '#23183F', shellLo: '#0E091C' },
    defaultHeadingFontId: 'fraunces',
    defaultBodyFontId: 'poppins',
    structure: {
      styleLabel: 'Cosmic Luxe · Floating Amethyst',
      marketLayout: 'cosmic-float',
      cardRadius: '22px',
      sheetRadius: '28px',
      quickCardRadius: '24px',
      buttonRadius: '9999px',
      borderWidth: '1px',
      cardPadding: '17px 19px',
      gridGap: '16px',
      headingTracking: '0.015em',
      headingWeight: '700',
      btnShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 8px 22px -6px rgba(155,93,229,0.45)',
    },
    swatches: ['#0C0816', '#161029', '#C084FC', '#C9A96A'],
    palette: {
      bg: '#0C0816',
      bgAlt: '#120C21',
      surface: '#161029',
      surfaceElevated: '#22183E',
      surfaceInput: '#100B1F',
      sidebar: '#100B1E',
      header: 'rgba(12, 8, 22, 0.94)',
      border: 'rgba(192, 132, 252, 0.2)',
      borderAccent: 'rgba(192, 132, 252, 0.42)',
      text: '#FAF5FF',
      textSecondary: '#DDD1F3',
      textMuted: '#AC9CC9',
      accent: '#C084FC',
      accentBright: '#DFC690',
      accentSoft: 'rgba(192, 132, 252, 0.16)',
      brandText: '#D8B4FE',
      canvasTopGrad: 'linear-gradient(135deg, #1E133B 0%, #0C0816 55%, #170E2E 100%)',
      sheetBg: '#120C21',
      cardShadow: '0 0 0 1px rgba(192,132,252,0.12), 0 16px 32px -10px rgba(88, 28, 135, 0.42)',
      btnStart: '#C994FA',
      btnEnd: '#9352E0',
      btnText: '#10071F',
      success: '#34D399',
      successSoft: 'rgba(16, 185, 129, 0.18)',
      danger: '#FB7185',
      dangerSoft: 'rgba(244, 63, 94, 0.18)',
    },
  },
  {
    id: 'modern-champagne',
    name: 'Modern Champagne',
    tagline: 'Parisian sunlit champagne atelier with Cormorant Garamond display, WCAG-AA dark bronze contrast, and satin hairline frames',
    mode: 'light',
    cardStyle: 'editorial',
    buttonStyle: 'metallic',
    iconFinish: 'Satin Dark Champagne',
    iconMetals: { hi: '#DFC69C', mid: '#8A6027', lo: '#5A3C11', shell: '#FBF7F0', shellLo: '#E9DEC9' },
    defaultHeadingFontId: 'cormorant-garamond',
    defaultBodyFontId: 'plus-jakarta-sans',
    structure: {
      styleLabel: 'Parisian Atelier · Satin Champagne Gallery',
      marketLayout: 'champagne-gallery',
      cardRadius: '18px',
      sheetRadius: '24px',
      quickCardRadius: '20px',
      buttonRadius: '14px',
      borderWidth: '1px',
      cardPadding: '17px 19px',
      gridGap: '15px',
      headingTracking: '0.03em',
      headingWeight: '700',
      btnShadow: 'inset 0 1px 0 rgba(255,250,240,0.34), 0 6px 16px -6px rgba(106,71,22,0.34)',
    },
    swatches: ['#F5EDE3', '#FFFCF7', '#78521A', '#047857'],
    palette: {
      bg: '#F5EDE3',
      bgAlt: '#EBDFCF',
      surface: '#FFFCF7',
      surfaceElevated: '#FBF5EC',
      surfaceInput: '#F8F1E7',
      sidebar: '#FBF6EE',
      header: 'rgba(249, 242, 232, 0.96)',
      border: 'rgba(90, 60, 17, 0.15)',
      borderAccent: 'rgba(120, 82, 26, 0.38)',
      text: '#231A12',
      textSecondary: '#4E3D2E',
      textMuted: '#5E4E3E',
      accent: '#78521A',
      accentBright: '#5A3C11',
      accentSoft: 'rgba(120, 82, 26, 0.11)',
      brandText: '#5A3C11',
      canvasTopGrad: 'linear-gradient(135deg, #F3E4D2 0%, #F8F2EA 52%, #EFE5DA 100%)',
      sheetBg: '#F9F3EA',
      cardShadow: 'inset 0 0 0 1px rgba(120,82,26,0.1), 0 10px 24px -12px rgba(92, 62, 26, 0.15)',
      btnStart: '#8A6024',
      btnEnd: '#6B4716',
      btnText: '#FFFDF9',
      success: '#047857',
      successSoft: 'rgba(4, 120, 87, 0.11)',
      danger: '#B91C1C',
      dangerSoft: 'rgba(185, 28, 28, 0.11)',
    },
  },
];

const LEGACY_THEME_MAP: Record<string, string> = {
  'mint-blossom': 'emerald-royale',
  'sky-azure': 'midnight-sapphire',
  'rose-quartz': 'modern-champagne',
};

export function getThemeById(themeId: string | null | undefined): PremiumThemeDefinition {
  if (!themeId) return PREMIUM_THEMES[0];
  const mapped = LEGACY_THEME_MAP[themeId] || themeId;
  return PREMIUM_THEMES.find((t) => t.id === mapped) || PREMIUM_THEMES[0];
}

export function getHeadingFontById(fontId: string | null | undefined): FontOption {
  return HEADING_FONTS.find((f) => f.id === fontId) || HEADING_FONTS[0];
}

export function getBodyFontById(fontId: string | null | undefined): FontOption {
  return BODY_FONTS.find((f) => f.id === fontId) || BODY_FONTS[0];
}

export function getFontScaleOption(scaleId: string | null | undefined) {
  return FONT_SCALE_OPTIONS.find((s) => s.id === scaleId) || FONT_SCALE_OPTIONS[1];
}
