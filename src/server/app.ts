import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import zlib from 'node:zlib';
import { checkDbHealth, ensureDatabaseReady, getDatabaseDiagnostics } from '../db/index.ts';
import { authAndBusinessRouter } from './routes/authAndBusiness.ts';
import { cashbookAndPlansRouter } from './routes/cashbookAndPlans.ts';
import { loansAndPaymentsRouter } from './routes/loansAndPayments.ts';
import { consentLenderAdminRouter } from './routes/consentLenderAdmin.ts';

const COMPRESSIBLE_RE =
  /^(text\/|application\/(json|javascript|xml|manifest\+json)|image\/svg\+xml)/i;

/**
 * Zero-dependency Brotli/Gzip response compression middleware for JSON, JS, CSS, HTML, and SVG.
 */
export function httpCompressionMiddleware(req: Request, res: Response, next: NextFunction) {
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

export function configureApiRoutes(app: Express): Express {
  app.disable('x-powered-by');
  app.set('etag', 'strong');
  app.set('trust proxy', 1);

  // Enable Brotli / Gzip compression for API JSON and static text assets
  app.use(httpCompressionMiddleware);

  // Guard against pre-consumed/pre-parsed request streams in serverless runtimes
  const jsonParser = express.json({ limit: '4mb' });
  app.use((req, res, next) => {
    const maybePreparsed = req as Request & { readableEnded?: boolean; body?: unknown };
    if (
      req.method !== 'GET' &&
      req.method !== 'HEAD' &&
      maybePreparsed.readableEnded &&
      maybePreparsed.body !== undefined
    ) {
      if (typeof maybePreparsed.body === 'string') {
        try {
          maybePreparsed.body = JSON.parse(maybePreparsed.body);
        } catch {
          // leave raw string if non-JSON
        }
      }
      return next();
    }
    return jsonParser(req, res, next);
  });

  // Health probe (supports optional ?deep=1 to verify active SQL connectivity & schema bootstrap)
  app.get('/api/v1/health', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.query.deep === '1') {
      const health = await checkDbHealth();
      return res.status(health.ok ? 200 : 503).json({
        status: health.ok ? 'ok' : 'degraded',
        service: 'samriddhi-modular-monolith',
        version: 'v1',
        runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
        database: health.diagnostics,
      });
    }
    return res.json({
      status: 'ok',
      service: 'samriddhi-modular-monolith',
      version: 'v1',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
      database: getDatabaseDiagnostics(),
    });
  });

  // Ensure PostgreSQL schema exists idempotently before handling any API domain call
  app.use('/api/v1', async (_req, res, next) => {
    try {
      await ensureDatabaseReady();
      return next();
    } catch (err: unknown) {
      console.error('Database initialization error:', err);
      return res.status(503).json({
        error: 'Database service unavailable. Verify PostgreSQL connection settings.',
        details: err instanceof Error ? err.message : String(err),
      });
    }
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

  // Structured JSON error handler
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (req.path.startsWith('/api')) {
      console.error('Unhandled API error:', err);
      return res.status(500).json({ error: 'Internal server error.' });
    }
    return next(err);
  });

  return app;
}

export function createApiApp(): Express {
  const app = express();
  return configureApiRoutes(app);
}
