import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { initDatabase, getAppSetting } from './server/db.ts';
import { createPlayerRouter, resolvePublicAppearance } from './server/routes/playerRoutes.ts';
import { createAdminRouter, getAuthenticatedAdminFromRequest } from './server/routes/adminRoutes.ts';
import { createSuperAdminRouter } from './server/routes/superAdminRoutes.ts';
import { isSuperAdminRole } from './server/security.ts';
import { startResultScheduler } from './server/settlement.ts';
import { startResultApiPoller } from './server/resultApiPoller.ts';
import { startMarketOpenMonitor } from './server/notifications.ts';
import { readBrandingAsset } from './server/uploads.ts';
import { pgPersistenceMiddleware, syncFirebaseIdentityToPostgres } from './src/db/pgPersistence.ts';
import { requireAuth, type AuthenticatedRequest } from './src/middleware/auth.ts';
import {
  DEFAULT_APPEARANCE,
  getBodyFontById,
  getFontScaleOption,
  getHeadingFontById,
  getThemeById,
  type StoredAppearanceConfig,
} from './src/shared/appearanceCatalog.ts';

function escapeHtmlAttr(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonForInlineScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Injects the active published theme CSS tokens, favicon/apple-icon URLs, and
 * window.__PRO_MATKA_INITIAL_APPEARANCE__ directly into index.html so the browser
 * paints the exact saved theme & custom logo on frame 0 with zero flash.
 */
function injectAppearanceBootstrapHtml(html: string): string {
  const appearance = resolvePublicAppearance();
  const theme = getThemeById(appearance.themeId);
  const headingFont = getHeadingFontById(appearance.headingFontId);
  const bodyFont = getBodyFontById(appearance.bodyFontId);
  const scale = getFontScaleOption(appearance.fontScale);
  const p = theme.palette;
  const s = theme.structure;

  const inlineVars = [
    `font-size:${scale.rootPx}px`,
    `--pm-font-display:${headingFont.cssFamily}`,
    `--pm-font-sans:${bodyFont.cssFamily}`,
    `--pm-icon-hi:${theme.iconMetals.hi}`,
    `--pm-icon-mid:${theme.iconMetals.mid}`,
    `--pm-icon-lo:${theme.iconMetals.lo}`,
    `--pm-icon-shell:${theme.iconMetals.shell}`,
    `--pm-icon-shell-lo:${theme.iconMetals.shellLo}`,
    `--pm-card-radius:${s.cardRadius}`,
    `--pm-sheet-radius:${s.sheetRadius}`,
    `--pm-quick-radius:${s.quickCardRadius}`,
    `--pm-btn-radius:${s.buttonRadius}`,
    `--pm-border-width:${s.borderWidth}`,
    `--pm-card-pad:${s.cardPadding}`,
    `--pm-grid-gap:${s.gridGap}`,
    `--pm-heading-tracking:${s.headingTracking}`,
    `--pm-heading-weight:${s.headingWeight}`,
    `--pm-btn-shadow:${s.btnShadow}`,
    `--pm-bg:${p.bg}`,
    `--pm-bg-alt:${p.bgAlt}`,
    `--pm-surface:${p.surface}`,
    `--pm-surface-elevated:${p.surfaceElevated}`,
    `--pm-input:${p.surfaceInput}`,
    `--pm-sidebar:${p.sidebar}`,
    `--pm-header:${p.header}`,
    `--pm-border:${p.border}`,
    `--pm-border-accent:${p.borderAccent}`,
    `--pm-text:${p.text}`,
    `--pm-text-secondary:${p.textSecondary}`,
    `--pm-text-muted:${p.textMuted}`,
    `--pm-accent:${p.accent}`,
    `--pm-accent-bright:${p.accentBright}`,
    `--pm-accent-soft:${p.accentSoft}`,
    `--pm-brand-text:${p.brandText}`,
    `--pm-canvas-grad:${p.canvasTopGrad}`,
    `--pm-sheet-bg:${p.sheetBg}`,
    `--pm-card-shadow:${p.cardShadow}`,
    `--pm-btn-start:${p.btnStart}`,
    `--pm-btn-end:${p.btnEnd}`,
    `--pm-btn-text:${p.btnText}`,
    `--pm-success:${p.success}`,
    `--pm-success-soft:${p.successSoft}`,
    `--pm-danger:${p.danger}`,
    `--pm-danger-soft:${p.dangerSoft}`,
  ].join(';');

  const htmlOpenTag = `<html lang="en" data-theme="${escapeHtmlAttr(theme.id)}" data-mode="${escapeHtmlAttr(
    theme.mode
  )}" data-card-style="${escapeHtmlAttr(theme.cardStyle)}" data-button-style="${escapeHtmlAttr(
    theme.buttonStyle
  )}" data-market-layout="${escapeHtmlAttr(s.marketLayout)}"${
    theme.mode === 'dark' ? ' class="dark"' : ''
  } style="${escapeHtmlAttr(inlineVars)}">`;

  let out = html.replace(/<html[^>]*>/i, htmlOpenTag);
  out = out.replace(
    /<meta\s+name="theme-color"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="theme-color" content="${escapeHtmlAttr(p.bg)}" />`
  );

  const customIconUrl = appearance.assets.externalAppIcon || appearance.assets.inAppLogo;
  const manifestVersion = encodeURIComponent(
    appearance.updatedAt || (customIconUrl ? customIconUrl.split('?v=')[1] || '1' : 'default')
  );
  out = out.replace(
    /<link\s+rel="manifest"\s+href="[^"]*"\s*\/?>/i,
    `<link id="pro-matka-manifest" rel="manifest" href="/manifest.json?v=${escapeHtmlAttr(manifestVersion)}" />`
  );
  if (customIconUrl) {
    out = out.replace(
      /<link\s+id="pro-matka-favicon"[^>]*>/i,
      `<link id="pro-matka-favicon" rel="icon" href="${escapeHtmlAttr(customIconUrl)}" />`
    );
    out = out.replace(
      /<link\s+id="pro-matka-apple-icon"[^>]*>/i,
      `<link id="pro-matka-apple-icon" rel="apple-touch-icon" href="${escapeHtmlAttr(customIconUrl)}" />`
    );
  }

  const fontFamilies = Array.from(
    new Set([
      ...headingFont.googleFontsFamilies,
      ...bodyFont.googleFontsFamilies,
      'JetBrains+Mono:wght@400;500;600;700',
    ])
  );
  const dynamicFontsHref = `https://fonts.googleapis.com/css2?${fontFamilies
    .map((f) => `family=${f}`)
    .join('&')}&display=swap`;

  const bootstrapSnippet =
    `<link id="pro-matka-dynamic-fonts" rel="stylesheet" href="${escapeHtmlAttr(dynamicFontsHref)}" />\n` +
    `    <script id="pro-matka-bootstrap">window.__PRO_MATKA_INITIAL_APPEARANCE__=${safeJsonForInlineScript(
      appearance
    )};</script>\n  </head>`;

  out = out.replace(/<\/head>/i, bootstrapSnippet);
  return out;
}

async function startServer() {
  initDatabase();
  startResultScheduler();
  startResultApiPoller();
  startMarketOpenMonitor();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // Basic security headers (preserving iframe embedding compatibility for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Service Worker for Web Push Notifications & Deep-Link Tap Routing
  app.get('/sw.js', (_req, res) => {
    const swPath = path.resolve(process.cwd(), 'public', 'sw.js');
    if (!fs.existsSync(swPath)) {
      return res.status(404).send('// Service worker not found');
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(swPath);
  });

  // Dynamic Web App Manifest for installable external app icon & active theme color
  app.get(['/manifest.json', '/manifest.webmanifest'], (_req, res) => {
    const appearance = getAppSetting<StoredAppearanceConfig>('branding_appearance', DEFAULT_APPEARANCE);
    const theme = getThemeById(appearance.themeId);
    const extAsset =
      readBrandingAsset('externalAppIcon', appearance.assets?.externalAppIcon) ||
      readBrandingAsset('inAppLogo', appearance.assets?.inAppLogo);
    const extSlot = readBrandingAsset('externalAppIcon', appearance.assets?.externalAppIcon)
      ? 'externalAppIcon'
      : 'inAppLogo';
    const iconSrc = extAsset
      ? `/api/branding/asset/${extSlot}?v=${encodeURIComponent(extAsset.sha256.slice(0, 12))}`
      : '/assets/aistudio/Gemini_Generated_Image_7ti1rt7ti1rt7ti1_3275778d.png';
    const iconType = extAsset?.mimeType || 'image/png';

    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      id: '/',
      name: 'PRO MATKA',
      short_name: 'PRO MATKA',
      description: 'Luxury mobile-first number-game platform with server-backed ledger.',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: theme.palette.bg,
      theme_color: theme.palette.bg,
      icons: [
        { src: iconSrc, sizes: '192x192', type: iconType, purpose: 'any' },
        { src: iconSrc, sizes: '512x512', type: iconType, purpose: 'any' },
      ],
    });
  });

  // Cloud SQL PostgreSQL lazy hydration & durable write-through persistence (no startup probes)
  app.use('/api', pgPersistenceMiddleware);

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'PRO MATKA', timestamp: new Date().toISOString() });
  });

  // Firebase Auth verified identity sync endpoint (Cloud SQL PostgreSQL)
  app.post('/api/auth/firebase-sync', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const row = await syncFirebaseIdentityToPostgres({
        uid,
        email: req.user?.email,
        name: req.user?.name,
      });
      return res.json({ synced: true, uid, linkedUserId: row?.id ?? null });
    } catch (err) {
      console.error('[PRO MATKA] Firebase identity sync error:', err);
      return res.status(500).json({ error: 'Unable to sync account identity.' });
    }
  });

  // Mount player, admin, and superadmin API routers
  app.use('/api', createPlayerRouter());
  app.use('/api/admin', createAdminRouter());
  app.use('/api/superadmin', createSuperAdminRouter());

  // 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Server-side page route guard for /admin and /superadmin direct URL access
  app.use(['/admin', '/superadmin'], (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next();
    }
    const resolved = getAuthenticatedAdminFromRequest(req);
    if (!resolved) {
      return res.redirect(302, '/');
    }
    if (req.baseUrl === '/superadmin' && !isSuperAdminRole(resolved.admin.role)) {
      return res.redirect(302, '/admin');
    }
    return next();
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const hydrated = injectAppearanceBootstrapHtml(transformed);
        res.status(200);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(hydrated);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        return next(err);
      }
    });
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      const rawHtml = fs.readFileSync(indexPath, 'utf-8');
      const hydrated = injectAppearanceBootstrapHtml(rawHtml);
      res.status(200);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(hydrated);
    });
  }

  // Centralized error logger
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[PRO MATKA] Unhandled server error:', err);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[PRO MATKA] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[PRO MATKA] Fatal boot error:', err);
  process.exit(1);
});
