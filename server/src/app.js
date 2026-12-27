// Express application (no listening here, so tests can import it).
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // one proxy (the hosting platform) sits in front of us
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, methods: ['GET', 'POST'], allowedHeaders: ['Content-Type', 'Authorization'] }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes());
  app.use('/api/matches', matchRoutes());

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((error, _req, res, _next) => {
    const status = error.status || 500;
    if (status === 500) console.error(error);
    if (res.headersSent) return res.destroy();
    // Never leak internal error details to the client.
    res.status(status).json({ error: status === 500 ? 'Something went wrong' : error.message });
  });
  return app;
}
