import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as automationsService from '../services/automations.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { sendSuccess } from '../utils/response.js';
import { createAutomationSchema, updateAutomationSchema } from '../validators/workspace.validators.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const list = await automationsService.listAutomations(user.id, supabase);
    sendSuccess(res, list);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = createAutomationSchema.parse(req.body);
    const created = await automationsService.createAutomation(user.id, supabase, input);
    sendSuccess(res, created, 201);
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = updateAutomationSchema.parse(req.body);
    const updated = await automationsService.updateAutomation(
      user.id,
      supabase,
      String(req.params.id),
      input
    );
    sendSuccess(res, updated);
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    await automationsService.deleteAutomation(user.id, supabase, String(req.params.id));
    sendSuccess(res, { deleted: true });
  })
);

export default router;
