import type { NextFunction, Request, Response } from 'express';
import {
  createSupabaseUserClient,
  getSupabaseAdminClient,
  getSupabaseAnonClient,
  isSupabaseConfigured,
} from '../config/supabase.js';
import { AppError, UnauthorizedError } from '../utils/errors.js';

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.trim().split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token;
}

/**
 * Verifies the Supabase JWT using Supabase Auth and binds req.user + an RLS-scoped Supabase client.
 * Never trusts any userId supplied in request bodies or query strings.
 */
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!isSupabaseConfigured()) {
      throw new AppError(
        'Supabase authentication is not configured on the server',
        503,
        'SERVICE_UNAVAILABLE'
      );
    }

    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      throw new UnauthorizedError('Missing or malformed Authorization Bearer token');
    }

    const verifierClient = getSupabaseAdminClient() ?? getSupabaseAnonClient();
    if (!verifierClient) {
      throw new AppError('Supabase client unavailable', 503, 'SERVICE_UNAVAILABLE');
    }

    const { data, error } = await verifierClient.auth.getUser(token);
    if (error || !data.user) {
      throw new UnauthorizedError('Invalid or expired authentication token');
    }

    const userClient = createSupabaseUserClient(token);
    if (!userClient) {
      throw new AppError('Unable to initialize user-scoped database client', 503, 'SERVICE_UNAVAILABLE');
    }

    req.user = {
      id: data.user.id,
      email: data.user.email ?? '',
    };
    req.accessToken = token;
    req.supabase = userClient;

    next();
  } catch (err) {
    next(err);
  }
}
