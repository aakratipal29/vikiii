import type { NextFunction, Request, Response } from 'express';
import { ensureAndGetProfile, updateUserProfile } from '../services/profile.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { updateProfileSchema } from '../validators/profile.validators.js';

export async function getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user || !req.supabase) {
      throw new UnauthorizedError();
    }
    const profile = await ensureAndGetProfile(req.user.id, req.user.email, req.supabase);
    sendSuccess(res, profile);
  } catch (err) {
    next(err);
  }
}

export async function patchProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user || !req.supabase) {
      throw new UnauthorizedError();
    }
    const input = updateProfileSchema.parse(req.body);
    const updated = await updateUserProfile(req.user.id, req.user.email, req.supabase, input);
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
}
