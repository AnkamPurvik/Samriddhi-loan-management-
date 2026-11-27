import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { authAndBusinessRouter } from './src/server/routes/authAndBusiness.ts';
import { cashbookAndPlansRouter } from './src/server/routes/cashbookAndPlans.ts';
import { loansAndPaymentsRouter } from './src/server/routes/loansAndPayments.ts';
import { consentLenderAdminRouter } from './src/server/routes/consentLenderAdmin.ts';
import { startOutboxWorker } from './src/server/worker/outboxWorker.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Request parsing (4MB limit to support <=2MB base64 private document uploads)
  app.use(express.json({ limit: '4mb' }));

  // Health probe (no eager DB connection probe on import)
  app.get('/api/v1/health', (_req, res) => {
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
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Samriddhi Modular Monolith listening on http://0.0.0.0:${PORT}`);
    // Start background transactional Outbox Worker after server starts listening
    startOutboxWorker(8000);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Samriddhi server:', err);
  process.exit(1);
});
