import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { configureApiRoutes } from './src/server/app.ts';
import { startOutboxWorker } from './src/server/worker/outboxWorker.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = configureApiRoutes(express());
  const PORT = Number(process.env.PORT) || 3000;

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

  startOutboxWorker(8000);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Samriddhi Modular Monolith listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Samriddhi server:', err);
  process.exit(1);
});
