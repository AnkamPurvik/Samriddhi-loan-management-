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

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await getApp();
    return (app as unknown as (r: IncomingMessage, s: ServerResponse) => unknown)(req, res);
  } catch (err: unknown) {
    console.error('Vercel serverless handler error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: 'Serverless function initialization failed.',
          details: err instanceof Error ? err.message : String(err),
        })
      );
    }
  }
}
