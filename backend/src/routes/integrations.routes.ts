import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  buildGoogleOAuthUrl,
  handleGoogleOAuthCallback,
  isGoogleOAuthConfigured,
} from '../integrations/google/googleOAuth.service.js';
import { searchWeb } from '../integrations/webResearch/webSearch.client.js';
import { createGmailDraft } from '../integrations/gmail/gmail.service.js';
import { requireAuth } from '../middleware/auth.js';
import * as integrationsService from '../services/integrations.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

const router = Router();

const webSearchSchema = z.object({
  query: z.string().trim().min(2, 'Search query must be at least 2 characters').max(300),
  limit: z.number().int().min(1).max(10).default(5),
});

const gmailDraftSchema = z
  .object({
    to: z.string().trim().email().max(320),
    subject: z.string().trim().min(1).max(998),
    body: z.string().trim().min(1).max(100000),
  })
  .strict();

// Public OAuth callback verified via HMAC-signed state parameter
router.get(
  '/google/callback',
  asyncHandler(async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!code || !state) {
      throw new ValidationError('Missing OAuth code or state parameter');
    }
    const result = await handleGoogleOAuthCallback(code, state);
    res.redirect(`${env.FRONTEND_URL}/app/settings?connected=${result.provider}`);
  })
);

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const accounts = await integrationsService.listConnectedAccounts(user.id, supabase);
    sendSuccess(res, {
      accounts,
      capabilities: {
        googleOAuthConfigured: isGoogleOAuthConfigured(),
        webSearchProvider: env.WEB_SEARCH_API_KEY ? 'tavily' : 'wikipedia_public',
      },
    });
  })
);

router.get(
  '/:provider/connect',
  asyncHandler(async (req, res) => {
    const { user } = getAuthContext(req);
    const provider = integrationsService.assertGoogleProvider(String(req.params.provider));
    const authUrl = buildGoogleOAuthUrl(user.id, provider);
    sendSuccess(res, { authUrl, provider });
  })
);

router.post(
  '/:provider/test-mode',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const provider = integrationsService.assertGoogleProvider(String(req.params.provider));
    const result = await integrationsService.enableLocalTestMode(user.id, supabase, provider);
    sendSuccess(res, result);
  })
);

router.post(
  '/:provider/sync',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const provider = integrationsService.assertGoogleProvider(String(req.params.provider));
    const result = await integrationsService.syncProvider(user.id, supabase, provider);
    sendSuccess(res, result);
  })
);

router.post(
  '/gmail/drafts',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = gmailDraftSchema.parse(req.body);
    const result = await createGmailDraft(user.id, supabase, input);
    sendSuccess(res, result, 201);
  })
);

router.delete(
  '/:provider',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    await integrationsService.disconnectProvider(user.id, supabase, String(req.params.provider));
    sendSuccess(res, { disconnected: true });
  })
);

router.post(
  '/web-research/search',
  asyncHandler(async (req, res) => {
    const input = webSearchSchema.parse(req.body);
    const data = await searchWeb(input.query, input.limit);
    sendSuccess(res, data);
  })
);

export default router;
