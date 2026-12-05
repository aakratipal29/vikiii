import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as discoveriesService from '../services/discoveries.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { sendSuccess } from '../utils/response.js';
import { updateDiscoverySchema } from '../validators/workspace.validators.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const items = await discoveriesService.listDiscoveries(user.id, supabase, status);
    sendSuccess(res, items);
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = updateDiscoverySchema.parse(req.body);
    const updated = await discoveriesService.updateDiscovery(
      user.id,
      supabase,
      String(req.params.id),
      input
    );
    sendSuccess(res, updated);
  })
);

router.post(
  '/:id/convert',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const result = await discoveriesService.convertDiscoveryToTask(
      user.id,
      supabase,
      String(req.params.id)
    );
    sendSuccess(res, result, 201);
  })
);

export default router;
