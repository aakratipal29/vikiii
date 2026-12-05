import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthUser } from '@vikiii/shared';
import { UnauthorizedError } from './errors.js';

export function getAuthContext(req: Request): { user: AuthUser; supabase: SupabaseClient } {
  if (!req.user || !req.supabase) {
    throw new UnauthorizedError();
  }
  return { user: req.user, supabase: req.supabase };
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
