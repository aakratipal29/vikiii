import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { sendError } from '../utils/response.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = res.locals.requestId ?? 'unknown';

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.') || undefined,
      message: issue.message,
    }));
    sendError(res, 400, 'VALIDATION_ERROR', 'Request validation failed', details);
    return;
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error('operational_error', {
        requestId,
        code: err.code,
        message: err.message,
        path: req.originalUrl,
      });
    }
    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  // Handle malformed JSON body from express.json()
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    sendError(res, 400, 'INVALID_JSON', 'Malformed JSON request body');
    return;
  }

  logger.error('unhandled_error', {
    requestId,
    path: req.originalUrl,
    errorName: err instanceof Error ? err.name : 'UnknownError',
    message: err instanceof Error ? err.message : 'Unexpected failure',
  });

  sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected internal error occurred');
}
