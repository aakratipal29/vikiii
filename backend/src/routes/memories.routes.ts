import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as memoriesService from '../services/memories.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { sendSuccess } from '../utils/response.js';
import { createMemorySchema, updateMemorySchema } from '../validators/workspace.validators.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const list = await memoriesService.listMemories(user.id, supabase, category);
    sendSuccess(res, list);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = createMemorySchema.parse(req.body);
    const created = await memoriesService.createMemory(user.id, supabase, input);
    sendSuccess(res, created, 201);
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = updateMemorySchema.parse(req.body);
    const updated = await memoriesService.updateMemory(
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
    await memoriesService.deleteMemory(user.id, supabase, String(req.params.id));
    sendSuccess(res, { deleted: true });
  })
);

export default router;
