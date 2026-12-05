import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { config, errorHandler, prisma, requireAuth } from './lib';
import authRoutes from './routes/auth';
import projectRoutes from './routes/projects';
import taskRoutes from './routes/tasks';

// Structured JSON logs with GCP-compatible "severity", easy to filter in Cloud Logging.
export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  messageKey: 'message',
  formatters: { level: (label) => ({ severity: label.toUpperCase() }) },
  // Never write credentials to logs (they are readable by anyone with log access).
  redact: { paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'], censor: '[REDACTED]' },
});

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Render/Cloud Run proxy: real client IP for rate limiting
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin.split(',') }));
  app.use(express.json({ limit: '100kb' }));
  app.use(
    pinoHttp({
      logger,
      // Compact request/response entries instead of dumping every header.
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string) ?? randomUUID();
        res.setHeader('x-request-id', id); // lets QA quote an ID that maps to logs
        return id;
      },
    }),
  );

  app.get('/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/projects', requireAuth, projectRoutes);
  app.use('/api', requireAuth, taskRoutes);

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);
  return app;
}
