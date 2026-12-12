import { useId } from 'react';
import type { GameType } from '../shared/matkaRules';

export type Icon3DName =
  | 'menu'
  | 'balance'
  | 'home'
  | 'wallet'
  | 'addMoney'
  | 'withdraw'
  | 'starline'
  | 'galiDesawar'
  | 'whatsapp'
  | 'telegram'
  | 'support'
  | 'myBids'
  | 'passbook'
  | 'notifications'
  | 'marketChart'
  | 'marketPlay'
  | 'marketClosed'
  | 'marketLocked'
  | 'marketChip'
  | 'refresh'
  | 'trophy'
  | 'gameRate'
  | 'profile'
  | 'language'
  | 'admin'
  | 'logout'
  | 'singleDigit'
  | 'singleDigitBulk'
  | 'jodiDigit'
  | 'jodiDigitBulk'
  | 'singlePana'
  | 'doublePana'
  | 'triplePana'
  | 'halfSangam'
  | 'fullSangam'
  | 'dashboard'
  | 'users'
  | 'markets'
  | 'results'
  | 'branding'
  | 'settings'
  | 'audit';

export interface Icon3DProps {
  name: Icon3DName;
  size?: number;
  className?: string;
  /** Render the sculpted 3D object directly without the outer square tile plinth */
  bare?: boolean;
  /** Optional explicit metal palette override (used inside multi-theme previews) */
  metalOverride?: { hi: string; mid: string; lo: string; shell: string; shellLo?: string };
}

export function getGameIcon3DName(gameType: GameType): Icon3DName {
  switch (gameType) {
    case 'SINGLE_DIGIT':
      return 'singleDigit';
    case 'SINGLE_DIGIT_BULK':
      return 'singleDigitBulk';
    case 'JODI_DIGIT':
      return 'jodiDigit';
    case 'JODI_DIGIT_BULK':
      return 'jodiDigitBulk';
    case 'SINGLE_PANA':
      return 'singlePana';
    case 'DOUBLE_PANA':
      return 'doublePana';
    case 'TRIPLE_PANA':
      return 'triplePana';
    case 'HALF_SANGAM':
      return 'halfSangam';
    case 'FULL_SANGAM':
      return 'fullSangam';
  }
}

/**
 * Cohesive Studio 3D-Style Dimensional Icon System for PRO MATKA.
 * Shared top-left directional studio lighting, beveled slabs, rim highlights,
 * grounded drop shadows, and theme-adaptive light/dark metallic materials.
 */
export function Icon3D({ name, size = 28, className = '', bare = false, metalOverride }: Icon3DProps) {
  const uid = useId().replace(/:/g, '');
  const hi = metalOverride?.hi || 'var(--pm-icon-hi, #FDE68A)';
  const mid = metalOverride?.mid || 'var(--pm-icon-mid, #E59407)';
  const lo = metalOverride?.lo || 'var(--pm-icon-lo, #9A5B04)';
  const shell = metalOverride?.shell || 'var(--pm-icon-shell, #FFFBF0)';
  const shellLo = metalOverride?.shellLo || 'var(--pm-icon-shell-lo, #F3E3BE)';

  const gMetal = `${uid}-m`;
  const gEmerald = `${uid}-e`;
  const gSapphire = `${uid}-s`;
  const gCrimson = `${uid}-c`;
  const gAmber = `${uid}-a`;
  const gSilver = `${uid}-v`;
  const gShell = `${uid}-sh`;
  const gRim = `${uid}-r`;
  const gShadow = `${uid}-d`;
  const gGloss = `${uid}-gl`;

  const isOrbIcon = name === 'marketPlay' || name === 'marketClosed' || name === 'whatsapp' || name === 'telegram';
  const showPlinth = !bare && !isOrbIcon;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <defs>
        <linearGradient id={gMetal} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={hi} />
          <stop offset="52%" stopColor={mid} />
          <stop offset="100%" stopColor={lo} />
        </linearGradient>
        <linearGradient id={gEmerald} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#86EFAC" />
          <stop offset="48%" stopColor="#16A34A" />
          <stop offset="100%" stopColor="#065F46" />
        </linearGradient>
        <linearGradient id={gSapphire} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#BAE6FD" />
          <stop offset="48%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#0369A1" />
        </linearGradient>
        <linearGradient id={gCrimson} x1="10" y1="6" x2="38" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDA4AF" />
          <stop offset="46%" stopColor="#E11D48" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id={gAmber} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id={gSilver} x1="10" y1="6" x2="38" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="52%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <linearGradient id={gShell} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={shell} stopOpacity="0.98" />
          <stop offset="100%" stopColor={shellLo} stopOpacity="0.98" />
        </linearGradient>
        <linearGradient id={gRim} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.7" />
          <stop offset="48%" stopColor={mid} stopOpacity="0.45" />
          <stop offset="100%" stopColor={lo} stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={gGloss} x1="24" y1="5" x2="24" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={gShadow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0F172A" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Grounded contact shadow */}
      {!bare && <ellipse cx="24" cy="43.8" rx="14.5" ry="2.8" fill={`url(#${gShadow})`} />}

      {/* Extruded 3D Beveled Plinth Base */}
      {showPlinth && (
        <g>
          <rect x="6" y="7.5" width="36" height="34.5" rx="11" fill={lo} fillOpacity="0.28" />
          <rect
            x="6"
            y="4.8"
            width="36"
            height="34.8"
            rx="11"
            fill={`url(#${gShell})`}
            stroke={`url(#${gRim})`}
            strokeWidth="1.35"
          />
          <path
            d="M14 6.3H34C37.5 6.3 40.3 9.1 40.3 12.6V14.3C32 10.6 18 11.1 7.7 17.2V12.6C7.7 9.1 10.5 6.3 14 6.3Z"
            fill="#FFFFFF"
            fillOpacity="0.24"
          />
        </g>
      )}

      {/* === NAVIGATION & HEADER 3D ICONS === */}
      {name === 'menu' && (
        <g>
          {[14.5, 22, 29.5].map((y, idx) => (
            <g key={y}>
              <rect
                x="11.5"
                y={y + 1.5}
                width={idx === 1 ? 21 : 25}
                height="4.4"
                rx="2.2"
                fill="#0F172A"
                fillOpacity="0.24"
              />
              <rect
                x="11.5"
                y={y}
                width={idx === 1 ? 21 : 25}
                height="4.4"
                rx="2.2"
                fill={`url(#${gMetal})`}
                stroke={hi}
                strokeWidth="0.7"
              />
            </g>
          ))}
        </g>
      )}

      {name === 'balance' && (
        <g>
          <rect x="7" y="13" width="30" height="24" rx="6" fill="#0F172A" fillOpacity="0.26" transform="translate(0 1.8)" />
          <rect x="10" y="9.5" width="23" height="8" rx="3" fill={`url(#${gEmerald})`} stroke="#BBF7D0" strokeWidth="0.9" />
          <rect x="7" y="13" width="30" height="23.5" rx="6" fill={`url(#${gSilver})`} stroke="#FFFFFF" strokeWidth="1" />
          <rect x="24" y="20" width="13.5" height="9" rx="3.2" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
          <circle cx="28.5" cy="24.5" r="2" fill="#FFFFFF" />
          <circle cx="35.5" cy="34" r="8.5" fill="#0F172A" fillOpacity="0.26" transform="translate(0 1.2)" />
          <circle cx="35.5" cy="33.5" r="8.5" fill={`url(#${gEmerald})`} stroke="#DCFCE7" strokeWidth="1.2" />
          <path d="M35.5 29.5V37.5M31.5 33.5H39.5" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      )}

      {name === 'home' && (
        <g>
          <path
            d="M11 23.5L24 11.8L37 23.5V35C37 36.4 35.9 37.5 34.5 37.5H13.5C12.1 37.5 11 36.4 11 35V23.5Z"
            fill="#0F172A"
            fillOpacity="0.28"
            transform="translate(0 1.7)"
          />
          <path
            d="M11.5 22.8L24 11.5L36.5 22.8V34.5C36.5 35.9 35.4 37 34 37H14C12.6 37 11.5 35.9 11.5 34.5V22.8Z"
            fill={bare ? `url(#${gSilver})` : `url(#${gMetal})`}
            stroke={bare ? '#FFFFFF' : hi}
            strokeWidth="0.9"
          />
          <path
            d="M8.5 23.2L24 9.5L39.5 23.2L36.8 25.8L24 14.4L11.2 25.8L8.5 23.2Z"
            fill={bare ? '#FFFFFF' : hi}
          />
          <rect
            x="19.5"
            y="25.5"
            width="9"
            height="11.5"
            rx="3"
            fill={bare ? lo : lo}
            stroke={bare ? '#FFFFFF' : hi}
            strokeWidth="0.9"
          />
        </g>
      )}

      {name === 'wallet' && (
        <g>
          <rect x="10.5" y="15.5" width="27" height="20.5" rx="5" fill="#0F172A" fillOpacity="0.28" transform="translate(0 1.6)" />
          <rect x="12.5" y="11.5" width="21" height="8" rx="2.8" fill={`url(#${gEmerald})`} stroke="#BBF7D0" strokeWidth="0.8" />
          <rect x="10.5" y="15.5" width="27" height="20" rx="5" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
          <rect x="26" y="21.5" width="12" height="8" rx="2.8" fill={lo} stroke={hi} strokeWidth="1" />
          <circle cx="30.5" cy="25.5" r="2" fill={hi} />
        </g>
      )}

      {name === 'addMoney' && (
        <g>
          <ellipse cx="20.5" cy="31.5" rx="10.5" ry="4.4" fill="#0F172A" fillOpacity="0.25" />
          <ellipse cx="20.5" cy="29.5" rx="10.5" ry="4.4" fill={lo} />
          <ellipse cx="20.5" cy="25.2" rx="10.5" ry="4.4" fill={mid} />
          <ellipse cx="20.5" cy="20.8" rx="10.5" ry="4.4" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="1" />
          <circle cx="32" cy="29" r="8.2" fill="#0F172A" fillOpacity="0.3" transform="translate(0 1.3)" />
          <circle cx="32" cy="28.2" r="8.2" fill={`url(#${gEmerald})`} stroke="#DCFCE7" strokeWidth="1.2" />
          <path d="M32 24V32.4M27.8 28.2H36.2" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      )}

      {name === 'withdraw' && (
        <g>
          <rect x="10" y="17.5" width="26.5" height="18" rx="4.5" fill="#0F172A" fillOpacity="0.28" transform="translate(0 1.6)" />
          <rect x="10" y="17" width="26.5" height="18" rx="4.5" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
          <rect x="10" y="21.8" width="26.5" height="4.2" fill={lo} fillOpacity="0.72" />
          <circle cx="33.5" cy="17.2" r="7.8" fill="#0F172A" fillOpacity="0.26" transform="translate(0 1.2)" />
          <circle cx="33.5" cy="16.6" r="7.8" fill={`url(#${gEmerald})`} stroke="#DCFCE7" strokeWidth="1.1" />
          <path
            d="M30.4 19.6L36.4 13.6M36.4 13.6H31.8M36.4 13.6V18.2"
            stroke="#FFFFFF"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {name === 'starline' && (
        <g>
          <circle cx="24" cy="24.2" r="13" fill="#0F172A" fillOpacity="0.25" />
          <circle cx="24" cy="22.8" r="12.8" fill={`url(#${gAmber})`} stroke={hi} strokeWidth="1.4" />
          <path
            d="M24 10.8L27.4 19.2L36 22.8L27.4 26.4L24 34.8L20.6 26.4L12 22.8L20.6 19.2L24 10.8Z"
            fill="#FFFFFF"
            stroke={hi}
            strokeWidth="0.8"
          />
          <circle cx="24" cy="22.8" r="2.7" fill={mid} />
        </g>
      )}

      {name === 'galiDesawar' && (
        <g>
          <circle cx="24" cy="24.2" r="13" fill="#0F172A" fillOpacity="0.26" />
          <circle cx="24" cy="22.8" r="12.8" fill={`url(#${gSapphire})`} stroke="#E0F2FE" strokeWidth="1.3" />
          <path
            d="M27.8 29.8C22.2 31.1 16.6 27.6 15.4 22C14.3 17.1 17 12.2 21.5 10.6C19.8 14.1 20.5 18.6 23.6 21.3C26.4 23.8 30.3 24.2 33.4 22.6C32.7 26.2 30.8 29.1 27.8 29.8Z"
            fill={`url(#${gAmber})`}
            stroke="#FEF9C3"
            strokeWidth="0.8"
          />
          <path
            d="M30 13L31 15.4L33.4 16.4L31 17.4L30 19.8L29 17.4L26.6 16.4L29 15.4L30 13Z"
            fill="#FFFFFF"
          />
        </g>
      )}

      {/* === 3D SOCIAL MEDALLIONS (WhatsApp & Telegram) === */}
      {name === 'whatsapp' && (
        <g>
          <circle cx="24" cy="25.5" r="18.5" fill="#064E3B" fillOpacity="0.28" />
          <circle cx="24" cy="23.5" r="18.5" fill={`url(#${gEmerald})`} stroke="#BBF7D0" strokeWidth="1.8" />
          <ellipse cx="24" cy="14" rx="12" ry="6.5" fill={`url(#${gGloss})`} />
          <path
            d="M15.2 32.8L16.6 27.9C15.5 26 15 23.8 15.3 21.5C15.9 17.1 19.7 13.7 24.2 13.7C29.4 13.7 33.6 17.9 33.6 23.1C33.6 28.3 29.4 32.5 24.2 32.5C22.3 32.5 20.5 31.9 19 30.9L15.2 32.8Z"
            fill="#FFFFFF"
            fillOpacity="0.96"
          />
          <path
            d="M21 18.9C21.3 18.4 21.8 18.4 22.2 18.9L23.1 20.4C23.3 20.8 23.2 21.3 22.8 21.6L22.3 22C22.8 23.3 23.9 24.3 25.2 24.9L25.6 24.4C25.9 24 26.4 23.9 26.8 24.1L28.3 25C28.8 25.3 28.8 25.9 28.3 26.4C27.5 27.2 26.1 27.5 24.5 26.9C22.3 26 20.4 24.1 19.6 21.8C19.3 20.6 20 19.4 21 18.9Z"
            fill="#15803D"
          />
        </g>
      )}

      {name === 'telegram' && (
        <g>
          <circle cx="24" cy="25.5" r="18.5" fill="#0C4A6E" fillOpacity="0.28" />
          <circle cx="24" cy="23.5" r="18.5" fill={`url(#${gSapphire})`} stroke="#E0F2FE" strokeWidth="1.8" />
          <ellipse cx="24" cy="14" rx="12" ry="6.5" fill={`url(#${gGloss})`} />
          <path
            d="M32.8 15.8L29.1 31.9C28.8 33.1 28 33.4 27 32.8L21.9 29L19.4 31.4C19.1 31.7 18.8 31.9 18.2 31.9L18.7 26.6L28.5 17.7C28.9 17.3 28.4 17.1 27.9 17.5L15.8 25.1L10.7 23.5C9.6 23.1 9.6 22.4 10.9 21.8L31.1 14C32.1 13.6 33.1 14.3 32.8 15.8Z"
            fill="#FFFFFF"
          />
        </g>
      )}

      {/* === 3D MARKET ACTION ICONS (Chart, Play Orb, Closed Orb) === */}
      {name === 'marketChart' && (
        <g>
          {/* Grounded chart base */}
          <rect x="4" y="38.2" width="40" height="3.2" rx="1.6" fill="#475569" fillOpacity="0.45" />
          <rect x="4" y="37" width="40" height="2.8" rx="1.4" fill="#64748B" />
          {/* 4 Extruded 3D color bars */}
          <g>
            <rect x="7" y="28" width="6.8" height="9.2" rx="2" fill="#B45309" transform="translate(1.2 0)" />
            <rect x="6.5" y="27.2" width="6.8" height="9.8" rx="2" fill={`url(#${gAmber})`} stroke="#FEF08A" strokeWidth="0.7" />
          </g>
          <g>
            <rect x="16.2" y="23.5" width="6.8" height="13.7" rx="2" fill="#9A3412" transform="translate(1.2 0)" />
            <rect x="15.7" y="22.8" width="6.8" height="14.2" rx="2" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.7" />
          </g>
          <g>
            <rect x="25.4" y="18.8" width="6.8" height="18.4" rx="2" fill="#065F46" transform="translate(1.2 0)" />
            <rect x="24.9" y="18" width="6.8" height="19" rx="2" fill={`url(#${gEmerald})`} stroke="#BBF7D0" strokeWidth="0.7" />
          </g>
          <g>
            <rect x="34.6" y="14.2" width="6.8" height="23" rx="2" fill="#075985" transform="translate(1.2 0)" />
            <rect x="34.1" y="13.4" width="6.8" height="23.6" rx="2" fill={`url(#${gSapphire})`} stroke="#E0F2FE" strokeWidth="0.7" />
          </g>
          {/* Sweeping 3D Crimson Upward Arrow */}
          <path
            d="M8.5 22C17 20.5 25.5 15.8 34.5 7.5"
            stroke="#881337"
            strokeOpacity="0.35"
            strokeWidth="3.8"
            strokeLinecap="round"
            transform="translate(0 1.4)"
          />
          <path
            d="M8.5 21.2C17 19.7 25.5 15 34.5 6.8"
            stroke={`url(#${gCrimson})`}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path
            d="M28.5 6.8H35.2V13.4"
            stroke={`url(#${gCrimson})`}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {name === 'marketPlay' && (
        <g>
          <circle cx="24" cy="25.8" r="19.5" fill="#064E3B" fillOpacity="0.32" />
          {/* Sculpted Gold Rim */}
          <circle cx="24" cy="23.5" r="19.5" fill={`url(#${gAmber})`} />
          {/* Glossy Emerald Inner Dome */}
          <circle cx="24" cy="23.5" r="16.2" fill={`url(#${gEmerald})`} />
          <ellipse cx="24" cy="15.2" rx="10.8" ry="5.6" fill={`url(#${gGloss})`} />
          {/* Extruded Play Prism */}
          <path d="M20 16.4L32.8 23.5L20 30.6V16.4Z" fill="#052E16" fillOpacity="0.32" transform="translate(0 1.4)" />
          <path d="M20 15.8L32.8 23.2L20 30.6V15.8Z" fill="#FFFFFF" stroke="#DCFCE7" strokeWidth="0.8" strokeLinejoin="round" />
        </g>
      )}

      {name === 'marketClosed' && (
        <g>
          <circle cx="24" cy="25.8" r="19.5" fill="#4C0519" fillOpacity="0.32" />
          {/* Sculpted Gold Rim */}
          <circle cx="24" cy="23.5" r="19.5" fill={`url(#${gAmber})`} />
          {/* Glossy Crimson Inner Dome */}
          <circle cx="24" cy="23.5" r="16.2" fill={`url(#${gCrimson})`} />
          <ellipse cx="24" cy="15.2" rx="10.8" ry="5.6" fill={`url(#${gGloss})`} />
          {/* Extruded Cross */}
          <path
            d="M17.5 17.5L30.5 30.5M30.5 17.5L17.5 30.5"
            stroke="#4C0519"
            strokeOpacity="0.35"
            strokeWidth="3.8"
            strokeLinecap="round"
            transform="translate(0 1.3)"
          />
          <path
            d="M17.5 17L30.5 30M30.5 17L17.5 30"
            stroke="#FFFFFF"
            strokeWidth="3.4"
            strokeLinecap="round"
          />
        </g>
      )}

      {name === 'marketLocked' && (
        <g>
          <path
            d="M18 21V17C18 13.8 20.7 11.2 24 11.2C27.3 11.2 30 13.8 30 17V21"
            stroke="#94A3B8"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <rect x="13.5" y="21" width="21" height="15" rx="4" fill="#0F172A" fillOpacity="0.28" transform="translate(0 1.4)" />
          <rect x="13.5" y="20.5" width="21" height="15" rx="4" fill="#64748B" stroke="#E2E8F0" strokeWidth="1" />
          <circle cx="24" cy="27.8" r="2.2" fill="#0F172A" />
        </g>
      )}

      {name === 'marketChip' && (
        <g>
          <polygon
            points="24,10.5 35.5,17 35.5,29.5 24,36 12.5,29.5 12.5,17"
            fill="#0F172A"
            fillOpacity="0.26"
            transform="translate(0 1.5)"
          />
          <polygon
            points="24,10.5 35.5,17 35.5,29.5 24,36 12.5,29.5 12.5,17"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="1"
          />
          <polygon points="24,15.5 30.2,19.1 30.2,26.3 24,29.9 17.8,26.3 17.8,19.1" fill={lo} />
          <circle cx="24" cy="22.7" r="2.8" fill={hi} />
        </g>
      )}

      {name === 'refresh' && (
        <g>
          <path
            d="M34.5 21.5A11 11 0 0 0 15 16.8M13.5 26.5A11 11 0 0 0 33 31.2"
            stroke={`url(#${gMetal})`}
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path d="M35.5 14.5V22.2H27.8" stroke={mid} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12.5 33.5V25.8H20.2" stroke={mid} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}

      {/* === BOTTOM BAR & SIDEBAR 3D ICONS === */}
      {name === 'myBids' && (
        <g>
          {/* 3D Sculpted Auction / Bid Gavel */}
          <g transform="translate(0 1.4)" opacity="0.26">
            <rect x="19" y="11" width="14" height="8" rx="2.8" transform="rotate(-42 26 15)" fill="#0F172A" />
            <rect x="21" y="19" width="4.4" height="16" rx="2.2" transform="rotate(-42 23 27)" fill="#0F172A" />
            <rect x="12" y="32" width="16" height="4.2" rx="2.1" fill="#0F172A" />
          </g>
          <rect
            x="21.5"
            y="18.5"
            width="4.4"
            height="16.5"
            rx="2.2"
            transform="rotate(-42 23.7 26.8)"
            fill={lo}
            stroke={mid}
            strokeWidth="0.7"
          />
          <rect
            x="17.5"
            y="10.8"
            width="15.5"
            height="8.6"
            rx="3"
            transform="rotate(-42 25.2 15.1)"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="0.9"
          />
          <rect x="11.5" y="31.5" width="16.5" height="4.4" rx="2.2" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.8" />
        </g>
      )}

      {name === 'passbook' && (
        <g>
          <rect x="12.5" y="11.5" width="23" height="24.5" rx="4" fill="#0F172A" fillOpacity="0.28" transform="translate(0 1.5)" />
          <rect x="12.5" y="11" width="23" height="24.5" rx="4" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
          <rect x="12.5" y="11" width="5.5" height="24.5" rx="2.2" fill={lo} />
          <path d="M27.2 11H31.5V20.5L29.35 18.8L27.2 20.5V11Z" fill={`url(#${gEmerald})`} />
          <rect x="20.5" y="24" width="11.5" height="2.4" rx="1.2" fill={lo} />
          <rect x="20.5" y="28.4" width="8.5" height="2.4" rx="1.2" fill={lo} />
        </g>
      )}

      {name === 'support' && (
        <g>
          {/* Back bubble */}
          <path
            d="M21 15C21 12.2 23.4 10.5 26.5 10.5H33C36.1 10.5 38.5 12.2 38.5 15V20.5C38.5 23.3 36.1 25 33 25H31.8V28.8L27.2 25H26.5C23.4 25 21 23.3 21 20.5V15Z"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="0.8"
          />
          {/* Front glossy sapphire bubble */}
          <path
            d="M9.5 20.2C9.5 16.9 12.3 14.8 16 14.8H24.5C28.2 14.8 31 16.9 31 20.2V26.2C31 29.5 28.2 31.6 24.5 31.6H17.8L11.5 35.8V31.1C10.2 29.8 9.5 28.1 9.5 26.2V20.2Z"
            fill="#0F172A"
            fillOpacity="0.26"
            transform="translate(0 1.4)"
          />
          <path
            d="M9.5 20.2C9.5 16.9 12.3 14.8 16 14.8H24.5C28.2 14.8 31 16.9 31 20.2V26.2C31 29.5 28.2 31.6 24.5 31.6H17.8L11.5 35.8V31.1C10.2 29.8 9.5 28.1 9.5 26.2V20.2Z"
            fill={`url(#${gSapphire})`}
            stroke="#E0F2FE"
            strokeWidth="1"
          />
          <circle cx="15.8" cy="23.2" r="1.7" fill="#FFFFFF" />
          <circle cx="20.3" cy="23.2" r="1.7" fill="#FFFFFF" />
          <circle cx="24.8" cy="23.2" r="1.7" fill="#FFFFFF" />
        </g>
      )}

      {name === 'notifications' && (
        <g>
          <path
            d="M24 11C18.6 11 15 14.9 15 20.5V26.2L11.8 30V31.8H36.2V30L33 26.2V20.5C33 14.9 29.4 11 24 11Z"
            fill="#0F172A"
            fillOpacity="0.28"
            transform="translate(0 1.6)"
          />
          <path
            d="M24 11C18.6 11 15 14.9 15 20.5V26.2L11.8 30V31.8H36.2V30L33 26.2V20.5C33 14.9 29.4 11 24 11Z"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="0.95"
          />
          <path d="M20.6 32.8C21.1 34.8 22.4 36.1 24 36.1C25.6 36.1 26.9 34.8 27.4 32.8H20.6Z" fill={lo} />
        </g>
      )}

      {name === 'trophy' && (
        <g>
          <path
            d="M15.5 12H32.5V20.5C32.5 25.2 28.7 28.8 24 28.8C19.3 28.8 15.5 25.2 15.5 20.5V12Z"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="0.95"
          />
          <path d="M15.5 14.8H11.8C11.8 19 13.4 21.6 16 22.1" stroke={mid} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M32.5 14.8H36.2C36.2 19 34.6 21.6 32 22.1" stroke={mid} strokeWidth="2.4" strokeLinecap="round" />
          <rect x="21.8" y="28.3" width="4.4" height="4.6" fill={lo} />
          <rect x="17" y="32.4" width="14" height="3.5" rx="1.6" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.7" />
        </g>
      )}

      {name === 'gameRate' && (
        <g>
          <circle cx="24" cy="24" r="12" fill="#0F172A" fillOpacity="0.25" />
          <circle cx="24" cy="22.8" r="12" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="1.1" />
          <path d="M18.8 28L29.2 17.6" stroke={lo} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="19.3" cy="18.3" r="2.2" fill={lo} />
          <circle cx="28.7" cy="27.3" r="2.2" fill={lo} />
        </g>
      )}

      {name === 'profile' && (
        <g>
          <circle cx="24" cy="18.2" r="5.8" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
          <path
            d="M13 34.2C14 28.2 18.4 25.2 24 25.2C29.6 25.2 34 28.2 35 34.2H13Z"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="0.9"
          />
        </g>
      )}

      {name === 'language' && (
        <g>
          <circle cx="24" cy="24" r="11.5" fill="#0F172A" fillOpacity="0.24" />
          <circle cx="24" cy="22.8" r="11.5" fill={`url(#${gSapphire})`} stroke="#E0F2FE" strokeWidth="1.1" />
          <ellipse cx="24" cy="22.8" rx="5.4" ry="11.2" stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="1.4" />
          <path d="M13 22.8H35M14.8 17.6H33.2M14.8 28H33.2" stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="1.35" />
        </g>
      )}

      {name === 'admin' && (
        <g>
          <path
            d="M24 10.5L35.5 14.8V23.6C35.5 30.2 30.6 34.4 24 36.8C17.4 34.4 12.5 30.2 12.5 23.6V14.8L24 10.5Z"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="1"
          />
          <path d="M19.2 23.8L22.6 27.2L29.2 20.4" stroke={lo} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}

      {name === 'logout' && (
        <g>
          <rect x="11.5" y="11.5" width="15" height="23.5" rx="3.5" fill={`url(#${gCrimson})`} stroke="#FECDD3" strokeWidth="1" />
          <path d="M22.5 23.2H36M31.5 18.6L36.2 23.2L31.5 27.8" stroke={`url(#${gCrimson})`} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}

      {/* === 9 DEDICATED 3D GAME FORMAT ICONS === */}
      {name === 'singleDigit' && (
        <g>
          <rect x="13" y="12.5" width="22" height="22" rx="6" fill="#0F172A" fillOpacity="0.25" transform="translate(0 1.4)" />
          <rect x="13" y="12" width="22" height="22" rx="6" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="1" />
          <text x="24" y="28.2" textAnchor="middle" fill={lo} fontSize="15.5" fontWeight="900" fontFamily="monospace">
            7
          </text>
        </g>
      )}

      {name === 'singleDigitBulk' && (
        <g>
          {[
            [12.5, 12.5],
            [25, 12.5],
            [12.5, 24.5],
            [25, 24.5],
          ].map(([x, y], i) => (
            <rect
              key={i}
              x={x}
              y={y}
              width="10.5"
              height="10"
              rx="2.8"
              fill={i === 0 ? `url(#${gEmerald})` : `url(#${gMetal})`}
              stroke={i === 0 ? '#DCFCE7' : hi}
              strokeWidth="0.8"
            />
          ))}
        </g>
      )}

      {name === 'jodiDigit' && (
        <g>
          <rect x="10" y="13.5" width="13.5" height="19" rx="4" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.95" />
          <rect x="24.5" y="13.5" width="13.5" height="19" rx="4" fill={`url(#${gEmerald})`} stroke="#DCFCE7" strokeWidth="0.95" />
          <text x="16.8" y="26.5" textAnchor="middle" fill={lo} fontSize="11.5" fontWeight="900" fontFamily="monospace">
            4
          </text>
          <text x="31.2" y="26.5" textAnchor="middle" fill="#FFFFFF" fontSize="11.5" fontWeight="900" fontFamily="monospace">
            9
          </text>
        </g>
      )}

      {name === 'jodiDigitBulk' && (
        <g>
          <rect x="10.5" y="16" width="15.5" height="17.5" rx="3.5" fill={lo} />
          <rect x="15.5" y="13.5" width="15.5" height="17.5" rx="3.5" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.85" />
          <rect x="20.5" y="11" width="16.5" height="17.5" rx="3.5" fill={`url(#${gSapphire})`} stroke="#E0F2FE" strokeWidth="0.95" />
          <text x="28.7" y="23" textAnchor="middle" fill="#FFFFFF" fontSize="9.8" fontWeight="900" fontFamily="monospace">
            99
          </text>
        </g>
      )}

      {name === 'singlePana' && (
        <g>
          <polygon points="24,10.5 36,17.2 24,23.9 12,17.2" fill={hi} stroke={mid} strokeWidth="0.7" />
          <polygon points="12,21.8 24,28.5 36,21.8 36,26.4 24,33.1 12,26.4" fill={`url(#${gMetal})`} />
        </g>
      )}

      {name === 'doublePana' && (
        <g>
          <polygon points="24,9.8 35.5,16 24,22.2 12.5,16" fill={hi} stroke={mid} strokeWidth="0.6" />
          <polygon points="12.5,20 24,26.2 35.5,20 35.5,24 24,30.2 12.5,24" fill={`url(#${gEmerald})`} />
          <polygon points="12.5,27 24,33.2 35.5,27 35.5,30.8 24,37 12.5,30.8" fill={`url(#${gMetal})`} />
        </g>
      )}

      {name === 'triplePana' && (
        <g>
          <rect x="10.5" y="15.2" width="7.8" height="15.8" rx="2.5" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.75" />
          <rect x="20.1" y="12" width="7.8" height="22" rx="2.5" fill={`url(#${gEmerald})`} stroke="#DCFCE7" strokeWidth="0.85" />
          <rect x="29.7" y="15.2" width="7.8" height="15.8" rx="2.5" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.75" />
        </g>
      )}

      {name === 'halfSangam' && (
        <g>
          <circle cx="18.8" cy="22.8" r="8.8" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.95" />
          <circle cx="29.2" cy="22.8" r="8.8" fill={`url(#${gEmerald})`} fillOpacity="0.94" stroke="#DCFCE7" strokeWidth="0.95" />
        </g>
      )}

      {name === 'fullSangam' && (
        <g>
          <path
            d="M12 29.8L14.6 16.2L21 21.4L24 12.5L27 21.4L33.4 16.2L36 29.8H12Z"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <rect x="12.5" y="31.2" width="23" height="3.5" rx="1.75" fill={hi} stroke={mid} strokeWidth="0.7" />
        </g>
      )}

      {/* === 7 DEDICATED 3D ADMIN CONSOLE ICONS === */}
      {name === 'dashboard' && (
        <g>
          <rect x="11.5" y="11.5" width="11" height="12.5" rx="3" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
          <rect x="25.5" y="11.5" width="11" height="8" rx="3" fill={`url(#${gEmerald})`} stroke="#DCFCE7" strokeWidth="0.85" />
          <rect x="11.5" y="26.5" width="11" height="8.5" rx="3" fill={`url(#${gSapphire})`} stroke="#E0F2FE" strokeWidth="0.85" />
          <rect x="25.5" y="22" width="11" height="13" rx="3" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
        </g>
      )}

      {name === 'users' && (
        <g>
          <circle cx="30" cy="17.5" r="4.2" fill={`url(#${gSapphire})`} stroke="#E0F2FE" strokeWidth="0.8" />
          <path d="M24 32.5C24.8 27.6 27.6 25.4 31.2 25.4C34.4 25.4 36.8 27.4 37.5 32.5H24Z" fill={`url(#${gSapphire})`} stroke="#E0F2FE" strokeWidth="0.8" />
          <circle cx="19.5" cy="17.8" r="5.2" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
          <path d="M10.5 34C11.4 28.4 14.8 25.6 19.5 25.6C24.2 25.6 27.6 28.4 28.5 34H10.5Z" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.9" />
        </g>
      )}

      {name === 'markets' && (
        <g>
          <circle cx="24" cy="24.2" r="12.5" fill="#0F172A" fillOpacity="0.24" />
          <circle cx="24" cy="22.8" r="12.5" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="1.2" />
          <circle cx="24" cy="22.8" r="9.4" fill={lo} fillOpacity="0.72" />
          <path d="M24 16.8V22.8L28.5 25.5" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24" cy="22.8" r="1.8" fill={hi} />
        </g>
      )}

      {name === 'results' && (
        <g>
          <path
            d="M24 11.2L27.5 18.2L35.2 19.4L29.6 24.8L31 32.5L24 28.8L17 32.5L18.4 24.8L12.8 19.4L20.5 18.2L24 11.2Z"
            fill="#0F172A"
            fillOpacity="0.26"
            transform="translate(0 1.4)"
          />
          <path
            d="M24 11.2L27.5 18.2L35.2 19.4L29.6 24.8L31 32.5L24 28.8L17 32.5L18.4 24.8L12.8 19.4L20.5 18.2L24 11.2Z"
            fill={`url(#${gAmber})`}
            stroke="#FEF9C3"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="22.5" r="3" fill="#FFFFFF" fillOpacity="0.88" />
        </g>
      )}

      {name === 'branding' && (
        <g>
          <path
            d="M24 11C16.8 11 11 16.4 11 23C11 29.6 16.5 34.8 23.2 34.8C25.3 34.8 26.8 33.4 26.8 31.6C26.8 30.8 26.5 30 26 29.4C25.5 28.8 25.2 28.2 25.2 27.5C25.2 26.3 26.2 25.3 27.4 25.3H30.2C34 25.3 37 22.3 37 18.8C37 14.3 31.2 11 24 11Z"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="1"
          />
          <circle cx="17.5" cy="21" r="2.2" fill={`url(#${gCrimson})`} />
          <circle cx="21.5" cy="16" r="2.2" fill={`url(#${gEmerald})`} />
          <circle cx="28" cy="16.2" r="2.2" fill={`url(#${gSapphire})`} />
          <circle cx="32.2" cy="20.4" r="2" fill="#FFFFFF" />
        </g>
      )}

      {name === 'settings' && (
        <g>
          <circle cx="24" cy="24" r="11.5" fill="#0F172A" fillOpacity="0.24" />
          <path
            d="M21.4 11.5H26.6L27.5 14.8C28.4 15.1 29.3 15.6 30.1 16.2L33.2 14.9L35.8 19.4L33.3 21.7C33.4 22.1 33.4 22.5 33.4 23C33.4 23.5 33.4 23.9 33.3 24.3L35.8 26.6L33.2 31.1L30.1 29.8C29.3 30.4 28.4 30.9 27.5 31.2L26.6 34.5H21.4L20.5 31.2C19.6 30.9 18.7 30.4 17.9 29.8L14.8 31.1L12.2 26.6L14.7 24.3C14.6 23.9 14.6 23.5 14.6 23C14.6 22.5 14.6 22.1 14.7 21.7L12.2 19.4L14.8 14.9L17.9 16.2C18.7 15.6 19.6 15.1 20.5 14.8L21.4 11.5Z"
            fill={`url(#${gMetal})`}
            stroke={hi}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="23" r="4.5" fill={lo} stroke={hi} strokeWidth="0.9" />
        </g>
      )}

      {name === 'audit' && (
        <g>
          <rect x="13" y="11.5" width="22" height="25" rx="4" fill="#0F172A" fillOpacity="0.25" transform="translate(0 1.4)" />
          <rect x="13" y="11" width="22" height="25" rx="4" fill={`url(#${gMetal})`} stroke={hi} strokeWidth="0.95" />
          <rect x="17.5" y="16.2" width="13" height="2.4" rx="1.2" fill={lo} />
          <rect x="17.5" y="21.2" width="13" height="2.4" rx="1.2" fill={lo} />
          <rect x="17.5" y="26.2" width="8.5" height="2.4" rx="1.2" fill={lo} />
          <circle cx="31.5" cy="30.5" r="5.6" fill={`url(#${gEmerald})`} stroke="#DCFCE7" strokeWidth="1" />
          <path d="M29.2 30.5L30.8 32.1L34 28.9" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
}
