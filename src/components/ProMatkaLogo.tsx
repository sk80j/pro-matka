import { useId } from 'react';

interface ProMatkaLogoProps {
  variant?: 'emblem' | 'lockup' | 'stacked';
  className?: string;
  subtitle?: string;
  showSubtitle?: boolean;
}

/**
 * Scalable, in-built luxury vector logo for PRO MATKA.
 * Features a midnight obsidian architectural medallion, brushed metallic gold
 * faceted geometric Matka vessel, 3-peak crown + 4-point victory star crest,
 * and a 10-digit precision numerical dial (0–9).
 */
export function ProMatkaLogo({
  variant = 'emblem',
  className = '',
  subtitle = 'PRECISION NUMBERS · ROYAL LEDGER',
  showSubtitle = false,
}: ProMatkaLogoProps) {
  const uid = useId().replace(/:/g, '');
  const idObsidianBg = `pm-ob-bg-${uid}`;
  const idObsidianCore = `pm-ob-core-${uid}`;
  const idGoldPrimary = `pm-gd-pri-${uid}`;
  const idGoldBright = `pm-gd-bri-${uid}`;
  const idGoldDeep = `pm-gd-deep-${uid}`;
  const idGoldHairline = `pm-gd-hair-${uid}`;
  const idGoldGlow = `pm-gd-glow-${uid}`;

  const emblemSvg = (
    <svg
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="PRO MATKA Emblem"
      className={variant === 'emblem' ? `w-full h-full ${className}`.trim() : 'w-full h-full'}
    >
      <defs>
        <radialGradient id={idObsidianBg} cx="38%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#1A1F2B" />
          <stop offset="46%" stopColor="#0E1118" />
          <stop offset="100%" stopColor="#06080C" />
        </radialGradient>
        <radialGradient id={idObsidianCore} cx="50%" cy="42%" r="58%">
          <stop offset="0%" stopColor="#171C27" />
          <stop offset="68%" stopColor="#0B0E14" />
          <stop offset="100%" stopColor="#05070A" />
        </radialGradient>
        <linearGradient id={idGoldPrimary} x1="12%" y1="8%" x2="88%" y2="92%">
          <stop offset="0%" stopColor="#FFF0B8" />
          <stop offset="22%" stopColor="#E7C26A" />
          <stop offset="50%" stopColor="#C8933B" />
          <stop offset="76%" stopColor="#F2D180" />
          <stop offset="100%" stopColor="#8C601D" />
        </linearGradient>
        <linearGradient id={idGoldBright} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF6D2" />
          <stop offset="38%" stopColor="#E8C46D" />
          <stop offset="100%" stopColor="#B9832F" />
        </linearGradient>
        <linearGradient id={idGoldDeep} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D29E45" />
          <stop offset="52%" stopColor="#9A6B22" />
          <stop offset="100%" stopColor="#6B4612" />
        </linearGradient>
        <linearGradient id={idGoldHairline} x1="18%" y1="0%" x2="82%" y2="100%">
          <stop offset="0%" stopColor="#FDE8A6" stopOpacity="0.92" />
          <stop offset="50%" stopColor="#C59038" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#F4D384" stopOpacity="0.88" />
        </linearGradient>
        <radialGradient id={idGoldGlow} cx="50%" cy="48%" r="42%">
          <stop offset="0%" stopColor="#E6BE63" stopOpacity="0.16" />
          <stop offset="55%" stopColor="#C8933B" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#C8933B" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Midnight Obsidian Base */}
      <rect width="512" height="512" fill={`url(#${idObsidianBg})`} />
      <circle cx="256" cy="256" r="218" fill={`url(#${idGoldGlow})`} />

      {/* Architectural Octagonal Frame */}
      <polygon
        points="154,30 358,30 482,154 482,358 358,482 154,482 30,358 30,154"
        fill="none"
        stroke={`url(#${idGoldPrimary})`}
        strokeWidth="4"
        strokeLinejoin="miter"
        opacity="0.92"
      />
      <polygon
        points="162,44 350,44 468,162 468,350 350,468 162,468 44,350 44,162"
        fill="none"
        stroke={`url(#${idGoldHairline})`}
        strokeWidth="1.4"
        strokeLinejoin="miter"
        opacity="0.58"
      />

      {/* 10-Digit Numerical Precision Dial */}
      <circle
        cx="256"
        cy="256"
        r="188"
        fill="none"
        stroke={`url(#${idGoldHairline})`}
        strokeWidth="1.5"
        strokeDasharray="4 7"
        opacity="0.55"
      />
      <circle
        cx="256"
        cy="256"
        r="176"
        fill="none"
        stroke={`url(#${idGoldHairline})`}
        strokeWidth="1.1"
        opacity="0.32"
      />
      <g stroke={`url(#${idGoldBright})`} strokeLinecap="square" opacity="0.88">
        {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((deg) => (
          <line
            key={deg}
            x1="256"
            y1="62"
            x2="256"
            y2={deg === 0 || deg === 180 ? '76' : '75'}
            strokeWidth={deg === 0 || deg === 180 ? '2.8' : '2.2'}
            transform={deg === 0 ? undefined : `rotate(${deg} 256 256)`}
          />
        ))}
      </g>
      <g fill={`url(#${idGoldBright})`} opacity="0.9">
        <polygon points="74,256 82,250 90,256 82,262" />
        <polygon points="422,256 430,250 438,256 430,262" />
      </g>

      {/* Victory 4-Point Star Apex */}
      <polygon
        points="256,82 263,103 284,110 263,117 256,138 249,117 228,110 249,103"
        fill={`url(#${idGoldBright})`}
      />
      <polygon points="256,82 263,103 284,110 256,110" fill="#FFF8DC" opacity="0.65" />

      {/* 3-Peak Architectural Crown */}
      <polygon points="196,174 186,132 224,154 256,126 256,174" fill={`url(#${idGoldBright})`} />
      <polygon points="256,126 288,154 326,132 316,174 256,174" fill={`url(#${idGoldDeep})`} />
      <polyline
        points="186,132 224,154 256,126 288,154 326,132"
        fill="none"
        stroke="#FFF4CC"
        strokeWidth="2.2"
        strokeLinejoin="miter"
        opacity="0.82"
      />
      <rect x="196" y="168" width="120" height="8" rx="1.5" fill={`url(#${idGoldPrimary})`} />

      {/* Geometric Matka Collar & Neck */}
      <polygon points="178,186 334,186 314,205 198,205" fill={`url(#${idGoldPrimary})`} />
      <line x1="181" y1="188" x2="331" y2="188" stroke="#FFF6D6" strokeWidth="2" opacity="0.8" />
      <polygon points="198,205 314,205 304,220 208,220" fill={`url(#${idGoldDeep})`} />

      {/* Faceted Geometric Matka Vessel Body */}
      <polygon
        points="208,220 256,220 256,406 184,406 134,344 134,274"
        fill={`url(#${idGoldBright})`}
      />
      <polygon
        points="256,220 304,220 378,274 378,344 328,406 256,406"
        fill={`url(#${idGoldDeep})`}
      />
      <polygon
        points="218,236 294,236 356,281 356,338 314,390 198,390 156,338 156,281"
        fill={`url(#${idObsidianCore})`}
        stroke={`url(#${idGoldPrimary})`}
        strokeWidth="2.5"
        strokeLinejoin="miter"
      />

      {/* Shoulder Facet Accents */}
      <line x1="208" y1="220" x2="218" y2="236" stroke="#FFF4CE" strokeWidth="1.6" opacity="0.65" />
      <line x1="304" y1="220" x2="294" y2="236" stroke="#F0CC78" strokeWidth="1.6" opacity="0.55" />
      <line x1="134" y1="274" x2="156" y2="281" stroke="#FFF4CE" strokeWidth="1.6" opacity="0.6" />
      <line x1="378" y1="274" x2="356" y2="281" stroke="#D9A74D" strokeWidth="1.6" opacity="0.45" />
      <line x1="134" y1="344" x2="156" y2="338" stroke="#E5BE67" strokeWidth="1.6" opacity="0.5" />
      <line x1="378" y1="344" x2="356" y2="338" stroke="#9A6B22" strokeWidth="1.6" opacity="0.55" />

      {/* Pedestal Plinth */}
      <polygon points="192,406 320,406 306,422 206,422" fill={`url(#${idGoldPrimary})`} />
      <line x1="196" y1="408" x2="316" y2="408" stroke="#FFF5D4" strokeWidth="1.6" opacity="0.7" />

      {/* Numerical Diamond Core + Architectural M + 3 Pana Precision Diamonds */}
      <polygon
        points="256,254 316,312 256,370 196,312"
        fill="none"
        stroke={`url(#${idGoldPrimary})`}
        strokeWidth="3.2"
        strokeLinejoin="miter"
      />
      <polygon
        points="256,268 302,312 256,356 210,312"
        fill="none"
        stroke={`url(#${idGoldHairline})`}
        strokeWidth="1.2"
        opacity="0.7"
      />
      <path
        d="M 225 330 L 225 294 L 241 294 L 256 312 L 271 294 L 287 294 L 287 330 L 276 330 L 276 306 L 256 328 L 236 306 L 236 330 Z"
        fill={`url(#${idGoldBright})`}
      />
      <line x1="168" y1="312" x2="188" y2="312" stroke={`url(#${idGoldBright})`} strokeWidth="2.4" />
      <line x1="324" y1="312" x2="344" y2="312" stroke={`url(#${idGoldBright})`} strokeWidth="2.4" />
      <g fill={`url(#${idGoldBright})`}>
        <polygon points="240,342 244,338 248,342 244,346" />
        <polygon points="252,342 256,338 260,342 256,346" />
        <polygon points="264,342 268,338 272,342 268,346" />
      </g>
    </svg>
  );

  if (variant === 'emblem') {
    return emblemSvg;
  }

  if (variant === 'stacked') {
    return (
      <div className={`inline-flex flex-col items-center text-center select-none ${className}`.trim()}>
        <div className="w-24 h-24 rounded-2xl overflow-hidden shadow-[0_14px_34px_rgba(0,0,0,0.45)] ring-1 ring-[#E6C068]/45">
          {emblemSvg}
        </div>
        <div className="mt-4 flex flex-col items-center">
          <span className="font-display text-2xl sm:text-3xl font-bold tracking-[0.22em] bg-gradient-to-r from-[#FFF0B8] via-[#E6C068] to-[#C8933B] bg-clip-text text-transparent">
            PRO MATKA
          </span>
          <div className="mt-2 h-px w-36 bg-gradient-to-r from-transparent via-[#E6C068]/75 to-transparent" />
          {showSubtitle && (
            <span className="mt-2 text-[10px] font-semibold tracking-[0.28em] uppercase text-[var(--pm-text-muted)]">
              {subtitle}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`.trim()}>
      <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.38)] ring-1 ring-[#E6C068]/45">
        {emblemSvg}
      </div>
      <div className="min-w-0 flex flex-col">
        <span className="font-display text-lg sm:text-xl font-bold tracking-[0.18em] leading-none bg-gradient-to-r from-[#FFF0B8] via-[#E6C068] to-[#C8933B] bg-clip-text text-transparent">
          PRO MATKA
        </span>
        {showSubtitle && (
          <span className="mt-1.5 text-[9.5px] font-semibold tracking-[0.24em] uppercase text-[var(--pm-text-muted)] truncate">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
