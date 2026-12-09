import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';

let cachedApp: Express | null = null;

async function getApp(): Promise<Express> {
  if (!cachedApp) {
    const { createApiApp } = await import('./app.ts');
    cachedApp = createApiApp();
  }
  return cachedApp;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const app = await getApp();
    if (res.writableFinished) return;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      res.once('finish', done);
      res.once('close', done);

      (app as unknown as (r: IncomingMessage, s: ServerResponse, next: (e?: unknown) => void) => void)(
        req,
        res,
        (err?: unknown) => {
          if (err) {
            if (!settled) {
              settled = true;
              reject(err);
            }
            return;
          }
          done();
        }
      );
    });
  } catch (err: unknown) {
    console.error('Vercel serverless handler error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: 'Serverless function invocation failed.',
          ...(process.env.NODE_ENV === 'production'
            ? {}
            : { details: err instanceof Error ? err.message : String(err) }),
        })
      );
    }
  }
}
