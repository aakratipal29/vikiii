import type { NextFunction, Request, Response } from 'express';
import * as authService from '../services/auth.service.js';
import { ensureAndGetProfile } from '../services/profile.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { loginSchema, registerSchema } from '../validators/auth.validators.js';

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = registerSchema.parse(req.body);
    const result = await authService.registerUser(input);
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = loginSchema.parse(req.body);
    const result = await authService.loginUser(input);
    sendSuccess(res, result, 200);
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.accessToken) {
      throw new UnauthorizedError();
    }
    const result = await authService.logoutUser(req.accessToken);
    sendSuccess(res, result, 200);
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user || !req.supabase) {
      throw new UnauthorizedError();
    }
    const profile = await ensureAndGetProfile(req.user.id, req.user.email, req.supabase);
    sendSuccess(res, { user: req.user, profile }, 200);
  } catch (err) {
    next(err);
  }
}
