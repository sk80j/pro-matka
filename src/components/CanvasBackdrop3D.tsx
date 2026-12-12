import { useEffect, useRef } from 'react';

interface CanvasBackdrop3DProps {
  /** Subtle ambient intensity: 'auth' is richer for login/splash, 'app' is calmer behind live markets */
  intensity?: 'auth' | 'app';
  className?: string;
}

interface DustParticle {
  /** Normalized 3D-like coordinates */
  x: number;
  y: number;
  /** Depth plane 0.25 (far) .. 1.0 (near) */
  z: number;
  radius: number;
  vx: number;
  vy: number;
  phase: number;
  twinkleSpeed: number;
  warm: boolean;
}

function parseColorToRgb(raw: string, fallback: [number, number, number]): [number, number, number] {
  const value = (raw || '').trim();
  if (!value) return fallback;

  // Hex (#RGB or #RRGGBB)
  if (value.startsWith('#')) {
    const hex = value.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
    } else if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
    }
  }

  // rgb(...) or rgba(...)
  const rgbMatch = value.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }

  return fallback;
}

function readThemePalette() {
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const isLight = root.getAttribute('data-mode') === 'light';

  const accent = parseColorToRgb(styles.getPropertyValue('--pm-accent'), [223, 165, 122]);
  const accentBright = parseColorToRgb(styles.getPropertyValue('--pm-accent-bright'), [242, 199, 164]);
  const surface = parseColorToRgb(styles.getPropertyValue('--pm-surface'), [33, 13, 22]);
  const bg = parseColorToRgb(styles.getPropertyValue('--pm-bg'), [18, 7, 12]);

  return { isLight, accent, accentBright, surface, bg };
}

/**
 * Self-contained HTML5 <canvas> procedural 3D particle & burgundy/theme vignette backdrop.
 * - Zero external libraries, zero network assets.
 * - Reads live --pm-* CSS custom properties so Royal Burgundy renders velvet burgundy
 *   vignettes with slow-floating rose-gold dust particles, and other themes harmonize automatically.
 * - Pauses automatically on document.visibilitychange and disables motion under prefers-reduced-motion.
 */
export function CanvasBackdrop3D({ intensity = 'auth', className = '' }: CanvasBackdrop3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarsePointerMq = window.matchMedia('(pointer: coarse)');

    let palette = readThemePalette();
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastTime = performance.now();

    // Smooth pointer parallax target (-1 .. +1)
    let targetPx = 0;
    let targetPy = 0;
    let currentPx = 0;
    let currentPy = 0;

    const particleCount =
      intensity === 'auth'
        ? coarsePointerMq.matches
          ? 28
          : 44
        : coarsePointerMq.matches
        ? 18
        : 28;

    const particles: DustParticle[] = Array.from({ length: particleCount }, (_, i) => {
      const z = 0.28 + ((i * 37) % 100) / 138;
      return {
        x: Math.random(),
        y: Math.random(),
        z,
        radius: (0.85 + z * 1.95) * (intensity === 'auth' ? 1.05 : 0.9),
        vx: (Math.random() - 0.5) * 0.008 * z,
        vy: -(0.006 + Math.random() * 0.012) * z,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.55 + Math.random() * 0.9,
        warm: i % 3 !== 0,
      };
    });

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (now: number, staticOnly = false) => {
      const dt = staticOnly ? 0 : Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Smooth pointer parallax interpolation
      if (!staticOnly && !coarsePointerMq.matches) {
        currentPx += (targetPx - currentPx) * Math.min(1, dt * 3.4);
        currentPy += (targetPy - currentPy) * Math.min(1, dt * 3.4);
      }

      ctx.clearRect(0, 0, width, height);

      const { isLight, accent, accentBright, surface, bg } = palette;
      const [ar, ag, ab] = accent;
      const [br, bgc, bb] = accentBright;
      const [sr, sg, sb] = surface;
      const [bgr, bgg, bgb] = bg;

      const glowScale = intensity === 'auth' ? (isLight ? 0.14 : 0.24) : isLight ? 0.08 : 0.14;

      // Soft ambient 3D light pool reacting subtly to pointer
      const cx1 = width * (0.28 + currentPx * 0.06);
      const cy1 = height * (0.22 + currentPy * 0.06);
      const r1 = Math.max(width, height) * 0.62;
      const orb1 = ctx.createRadialGradient(cx1, cy1, 0, cx1, cy1, r1);
      orb1.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, ${glowScale * 0.72})`);
      orb1.addColorStop(0.45, `rgba(${sr}, ${sg}, ${sb}, ${glowScale * 0.48})`);
      orb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = orb1;
      ctx.fillRect(0, 0, width, height);

      // Secondary opposing champagne/rose-gold counter-rim light
      const cx2 = width * (0.78 - currentPx * 0.05);
      const cy2 = height * (0.76 - currentPy * 0.05);
      const r2 = Math.max(width, height) * 0.56;
      const orb2 = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, r2);
      orb2.addColorStop(0, `rgba(${br}, ${bgc}, ${bb}, ${glowScale * 0.52})`);
      orb2.addColorStop(0.5, `rgba(${ar}, ${ag}, ${ab}, ${glowScale * 0.16})`);
      orb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = orb2;
      ctx.fillRect(0, 0, width, height);

      // Soft radial vignette in theme base tones (deep burgundy vignette on Royal Burgundy)
      if (!isLight) {
        const vx = width * 0.5;
        const vy = height * 0.45;
        const innerR = Math.min(width, height) * 0.22;
        const outerR = Math.hypot(width * 0.65, height * 0.65);
        const vig = ctx.createRadialGradient(vx, vy, innerR, vx, vy, outerR);
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, `rgba(${Math.max(0, bgr - 6)}, ${Math.max(0, bgg - 4)}, ${Math.max(0, bgb - 5)}, ${intensity === 'auth' ? 0.55 : 0.36})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, width, height);
      }

      // Floating 3D-parallax dust & bokeh particles
      const baseAlpha = intensity === 'auth' ? (isLight ? 0.28 : 0.56) : isLight ? 0.16 : 0.34;
      const tSec = now * 0.001;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!staticOnly) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y < -0.04) {
            p.y = 1.04;
            p.x = Math.random();
          }
          if (p.x < -0.04) p.x = 1.04;
          if (p.x > 1.04) p.x = -0.04;
        }

        const parallaxX = currentPx * 28 * p.z;
        const parallaxY = currentPy * 22 * p.z;
        const px = p.x * width + parallaxX;
        const py = p.y * height + parallaxY;

        const twinkle = staticOnly
          ? 0.72
          : 0.48 + 0.52 * Math.sin(tSec * p.twinkleSpeed + p.phase);
        const alpha = baseAlpha * (0.32 + p.z * 0.68) * twinkle;

        const [pr, pg, pb] = p.warm ? accentBright : accent;

        // Soft halo for nearer depth-plane particles
        if (p.z > 0.62) {
          const haloR = p.radius * 3.6;
          const halo = ctx.createRadialGradient(px, py, 0, px, py, haloR);
          halo.addColorStop(0, `rgba(${pr}, ${pg}, ${pb}, ${alpha * 0.65})`);
          halo.addColorStop(1, `rgba(${pr}, ${pg}, ${pb}, 0)`);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(px, py, haloR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp luminous core speck
        ctx.fillStyle = `rgba(${pr}, ${pg}, ${pb}, ${Math.min(0.9, alpha * 1.15)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      if (document.hidden || reducedMotionMq.matches) {
        rafId = 0;
        return;
      }
      drawFrame(now, false);
      rafId = requestAnimationFrame(tick);
    };

    const startOrStatic = () => {
      stopLoop();
      if (reducedMotionMq.matches) {
        drawFrame(performance.now(), true);
        return;
      }
      if (!document.hidden) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (coarsePointerMq.matches || reducedMotionMq.matches) return;
      targetPx = (e.clientX / Math.max(1, width) - 0.5) * 2;
      targetPy = (e.clientY / Math.max(1, height) - 0.5) * 2;
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startOrStatic();
      }
    };

    const handleResize = () => {
      resize();
      if (reducedMotionMq.matches) {
        drawFrame(performance.now(), true);
      }
    };

    const handleReducedMotionChange = () => {
      startOrStatic();
    };

    // Observe theme/mode attribute changes so particles adapt live when theme changes
    const themeObserver = new MutationObserver(() => {
      palette = readThemePalette();
      if (reducedMotionMq.matches) {
        drawFrame(performance.now(), true);
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-mode', 'style'],
    });

    resize();
    startOrStatic();

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    reducedMotionMq.addEventListener?.('change', handleReducedMotionChange);

    return () => {
      stopLoop();
      themeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibility);
      reducedMotionMq.removeEventListener?.('change', handleReducedMotionChange);
    };
  }, [intensity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 ${className}`}
    />
  );
}
