import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { authAndBusinessRouter } from './src/server/routes/authAndBusiness.ts';
import { cashbookAndPlansRouter } from './src/server/routes/cashbookAndPlans.ts';
import { loansAndPaymentsRouter } from './src/server/routes/loansAndPayments.ts';
import { consentLenderAdminRouter } from './src/server/routes/consentLenderAdmin.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const COMPRESSIBLE_RE =
  /^(text\/|application\/(json|javascript|xml|manifest\+json)|image\/svg\+xml)/i;

/**
 * Zero-dependency Brotli/Gzip response compression middleware for JSON, JS, CSS, HTML, and SVG.
 */
function httpCompressionMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'HEAD') return next();
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const useBr = /\bbr\b/i.test(acceptEncoding);
  const useGzip = !useBr && /\bgzip\b/i.test(acceptEncoding);
  if (!useBr && !useGzip) return next();

  const origSend = res.send.bind(res);
  res.send = function compressedSend(body?: any): Response {
    if (res.headersSent || res.getHeader('Content-Encoding')) {
      return origSend(body);
    }

    const contentType = String(res.getHeader('Content-Type') || '');
    const buf = Buffer.isBuffer(body)
      ? body
      : typeof body === 'string'
        ? Buffer.from(body)
        : body !== null && typeof body === 'object'
          ? Buffer.from(JSON.stringify(body))
          : null;

    if (!buf || buf.length < 1024) {
      return origSend(body);
    }

    const effectiveType =
      contentType || (typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json' : '');
    if (effectiveType && !COMPRESSIBLE_RE.test(effectiveType)) {
      return origSend(body);
    }

    try {
      const compressed = useBr
        ? zlib.brotliCompressSync(buf, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : zlib.gzipSync(buf, { level: 6 });

      res.setHeader('Content-Encoding', useBr ? 'br' : 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      if (!contentType && typeof body === 'object' && !Buffer.isBuffer(body)) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
      }
      return origSend(compressed);
    } catch {
      return origSend(body);
    }
  };

  return next();
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.set('etag', 'strong');

  // Enable Brotli / Gzip compression for API JSON and static text assets
  app.use(httpCompressionMiddleware);

  // Request parsing (4MB limit to support <=2MB base64 private document uploads)
  app.use(express.json({ limit: '4mb' }));

  // Health probe (no eager DB connection probe on import)
  app.get('/api/v1/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ status: 'ok', service: 'samriddhi-modular-monolith', version: 'v1' });
  });

  // Mount Modular Monolith /api/v1 domain routers (in-process)
  app.use('/api/v1', authAndBusinessRouter);
  app.use('/api/v1', cashbookAndPlansRouter);
  app.use('/api/v1', loansAndPaymentsRouter);
  app.use('/api/v1', consentLenderAdminRouter);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    // Cache static public icons/assets in dev too
    app.use((req, res, next) => {
      if (/\.(?:png|ico|svg|webp|woff2?)$/i.test(req.path)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
      next();
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');

    // Long-term immutable CDN/browser caching for fingerprinted Vite assets
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
        etag: true,
      })
    );

    // Moderate browser/CDN caching for icons, manifest, and service worker helpers
    app.use(
      express.static(distPath, {
        etag: true,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (/\.(?:png|ico|svg|webp|avif|woff2?|webmanifest)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          }
        },
      })
    );

    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Samriddhi Modular Monolith listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Samriddhi server:', err);
  process.exit(1);
});
