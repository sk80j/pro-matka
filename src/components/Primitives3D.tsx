import {
  useRef,
  useState,
  useCallback,
  type ReactNode,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type FocusEvent as ReactFocusEvent,
} from 'react';

function prefersStatic3D(): boolean {
  if (typeof window === 'undefined') return true;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  return Boolean(reduced || coarse);
}

/* ============================================================================
   1. Card3D — Pointer-tracked pure CSS 3D Perspective Card (max ±5deg)
   - Clamps rotation strictly within [-maxTilt, +maxTilt] (default 5deg).
   - Moves specular rim highlight via CSS custom properties (--gx, --gy).
   - Automatically disables tilt while any input/select/textarea inside is focused
     so typing never shifts or causes subpixel blur.
   - Touch/coarse pointers and prefers-reduced-motion keep crisp static 3D depth.
   ============================================================================ */
interface Card3DProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /** Maximum tilt in degrees along X and Y axes (clamped <= 5deg) */
  maxTilt?: number;
  /** Disable pointer tilt while preserving static 3D layered depth */
  disableTilt?: boolean;
  /** Optional class for outer perspective stage wrapper */
  stageClassName?: string;
  /** Optional live-state data attribute for adaptive glass cards */
  'data-live'?: 'true' | 'false';
}

export function Card3D({
  children,
  className = '',
  stageClassName = '',
  maxTilt = 4.5,
  disableTilt = false,
  onClick,
  ...rest
}: Card3DProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number>(0);
  const [inputFocused, setInputFocused] = useState(false);
  const [isTilting, setIsTilting] = useState(false);

  const clampedMax = Math.min(Math.max(maxTilt, 0), 5);

  const resetTilt = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    const el = cardRef.current;
    if (el) {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
      el.style.setProperty('--glow-o', '0');
    }
    setIsTilting(false);
  }, []);

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (disableTilt || inputFocused || clampedMax === 0 || e.pointerType === 'touch' || prefersStatic3D()) {
        return;
      }
      const el = cardRef.current;
      if (!el) return;

      const clientX = e.clientX;
      const clientY = e.clientY;

      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const nx = (clientX - rect.left) / rect.width; // 0..1
        const ny = (clientY - rect.top) / rect.height; // 0..1
        const clampedX = Math.max(0, Math.min(1, nx));
        const clampedY = Math.max(0, Math.min(1, ny));

        const ry = (clampedX - 0.5) * 2 * clampedMax;
        const rx = -(clampedY - 0.5) * 2 * clampedMax;

        el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
        el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
        el.style.setProperty('--gx', `${(clampedX * 100).toFixed(1)}%`);
        el.style.setProperty('--gy', `${(clampedY * 100).toFixed(1)}%`);
        el.style.setProperty('--glow-o', '1');
      });
      if (!isTilting) setIsTilting(true);
    },
    [disableTilt, inputFocused, clampedMax, isTilting]
  );

  const handleFocusCapture = useCallback(
    (e: ReactFocusEvent<HTMLDivElement>) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        setInputFocused(true);
        resetTilt();
      }
    },
    [resetTilt]
  );

  const handleBlurCapture = useCallback((e: ReactFocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as HTMLElement | null;
    if (
      !next ||
      !cardRef.current?.contains(next) ||
      (next.tagName !== 'INPUT' && next.tagName !== 'TEXTAREA' && next.tagName !== 'SELECT')
    ) {
      setInputFocused(false);
    }
  }, []);

  return (
    <div className={`pm-card-3d-stage ${stageClassName}`}>
      <div
        ref={cardRef}
        data-input-focused={inputFocused ? 'true' : 'false'}
        data-tilting={isTilting ? 'true' : 'false'}
        onPointerMove={handlePointerMove}
        onPointerLeave={resetTilt}
        onPointerCancel={resetTilt}
        onFocusCapture={handleFocusCapture}
        onBlurCapture={handleBlurCapture}
        onClick={onClick}
        className={`pm-card-3d ${className}`}
        {...rest}
      >
        <div className="pm-card-3d-inner">{children}</div>
      </div>
    </div>
  );
}

/* ============================================================================
   2. MetallicButton3D — Tactile 3D Beveled Metallic CTA Button
   - Features 3D bronze/rose-gold bottom bevel, top specular highlight,
     animated diagonal metallic sheen on hover, and physical press depression.
   ============================================================================ */
interface MetallicButton3DProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

export function MetallicButton3D({
  children,
  className = '',
  type = 'button',
  ...rest
}: MetallicButton3DProps) {
  return (
    <button
      type={type}
      className={`pm-btn-3d pm-themed-btn font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-55 disabled:cursor-not-allowed ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ============================================================================
   3. NumericTile3D — Tactile 3D Keycap Tile for Digits, Jodis, Panas & Stakes
   ============================================================================ */
interface NumericTile3DProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  tone?: 'default' | 'success';
  children: ReactNode;
}

export function NumericTile3D({
  selected = false,
  tone = 'default',
  className = '',
  type = 'button',
  children,
  ...rest
}: NumericTile3DProps) {
  return (
    <button
      type={type}
      data-selected={selected ? 'true' : 'false'}
      data-tone={tone === 'success' && !selected ? 'success' : undefined}
      className={`pm-tile-3d font-mono-num tabular-nums inline-flex flex-col items-center justify-center disabled:opacity-45 disabled:cursor-not-allowed ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ============================================================================
   4. SegmentedControl3D — Hardware-Accelerated Sliding 3D Pill Switcher
   - Uses transform: translate3d(...) for silky 60fps transitions with zero reflow.
   ============================================================================ */
export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControl3DProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}

export function SegmentedControl3D<T extends string>({
  options,
  value,
  onChange,
  className = '',
  ariaLabel,
}: SegmentedControl3DProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );
  const count = Math.max(1, options.length);

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`pm-segmented-3d ${className}`}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      <div
        aria-hidden="true"
        className="pm-segmented-3d-thumb"
        style={{
          width: `calc((100% - 8px) / ${count})`,
          transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
        }}
      />
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`relative z-10 min-h-[42px] px-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              active
                ? 'text-[var(--pm-accent-bright)]'
                : 'text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================================
   5. Medallion3D — Framed 3D Metallic Brand Emblem Badge
   ============================================================================ */
interface Medallion3DProps {
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  coinReveal?: boolean;
  className?: string;
}

const MEDALLION_SIZE_CLASSES: Record<NonNullable<Medallion3DProps['size']>, string> = {
  sm: 'w-10 h-10 rounded-xl',
  md: 'w-11 h-11 rounded-xl',
  lg: 'w-14 h-14 rounded-2xl',
  xl: 'w-28 h-28 rounded-3xl',
};

const MEDALLION_INNER_RADIUS: Record<NonNullable<Medallion3DProps['size']>, string> = {
  sm: 'rounded-[9.5px]',
  md: 'rounded-[9.5px]',
  lg: 'rounded-[13.5px]',
  xl: 'rounded-[21px]',
};

export function Medallion3D({
  children,
  size = 'md',
  coinReveal = false,
  className = '',
}: Medallion3DProps) {
  return (
    <div
      className={`pm-medallion-3d shrink-0 ${MEDALLION_SIZE_CLASSES[size]} ${
        coinReveal ? 'pm-coin-reveal' : ''
      } ${className}`}
    >
      <div className={`pm-medallion-3d-inner ${MEDALLION_INNER_RADIUS[size]}`}>
        {children}
        <div className="pm-medallion-3d-glint" aria-hidden="true" />
        {coinReveal && <div className="pm-medallion-shimmer-sweep" aria-hidden="true" />}
      </div>
    </div>
  );
}
