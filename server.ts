import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { db, initializeDatabase } from './server/db/database.js';
import { apiV1Router } from './server/routes/apiV1.js';
import { logEvent } from './server/services/logger.js';
import { recoverInterruptedWorkflowsOnBoot } from './server/services/workflowEngine.js';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;

async function startServer() {
  initializeDatabase();
  recoverInterruptedWorkflowsOnBoot();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  app.use('/api/v1', apiV1Router);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    logEvent('info', 'server_started', `Paper2Module server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = (signal: string) => {
    logEvent('info', 'server_shutdown', `Received ${signal}; closing HTTP server and SQLite.`);
    server.close(() => {
      try {
        db.close();
      } catch {
        // ignore
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Fatal server startup failure:', err);
  process.exit(1);
});
