// Zero-external-dependency ESM entrypoint for Vercel Serverless Functions.
// Keeping third-party imports inside lazy dynamic import('./_server.mjs')
// ensures any runtime/module boot error is caught inside try/catch and
// returned as structured JSON instead of an opaque FUNCTION_INVOCATION_FAILED.

let cachedHandler = null;

export default async function handler(req, res) {
  try {
    if (!cachedHandler) {
      const mod = await import('./_server.mjs');
      cachedHandler = mod.default;
      if (typeof cachedHandler !== 'function') {
        throw new Error('api/_server.mjs did not export a default handler function.');
      }
    }
    return await cachedHandler(req, res);
  } catch (err) {
    const isProd = process.env.NODE_ENV === 'production';
    console.error('Vercel serverless bootstrap error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('X-Samriddhi-Boot-Error', '1');
      res.end(
        JSON.stringify({
          error: 'Serverless function bootstrap failed.',
          ...(isProd
            ? {}
            : {
                message: err instanceof Error ? err.message : String(err),
                code: err && typeof err === 'object' && 'code' in err ? err.code : null,
              }),
        })
      );
    }
  }
}
