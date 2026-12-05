import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { requestContext } from './middleware/requestContext.js';
import apiRouter from './routes/index.js';

export function createApp(): express.Express {
  const app = express();
  const allowedOrigins = new Set([env.FRONTEND_URL]);
  if (env.NODE_ENV !== 'production') {
    const configuredOrigin = new URL(env.FRONTEND_URL);
    if (['localhost', '127.0.0.1'].includes(configuredOrigin.hostname)) {
      for (const hostname of ['localhost', '127.0.0.1']) {
        const loopbackOrigin = new URL(configuredOrigin);
        loopbackOrigin.hostname = hostname;
        allowedOrigins.add(loopbackOrigin.origin);
      }
    }
  }

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) callback(null, true);
        else callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests, please try again later.',
        },
      },
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(requestContext);

  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
