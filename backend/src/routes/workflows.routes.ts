import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as workflowsService from '../services/workflows.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { sendSuccess } from '../utils/response.js';
import { createWorkflowSchema } from '../validators/workspace.validators.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const list = await workflowsService.listWorkflows(user.id, supabase);
    sendSuccess(res, list);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = createWorkflowSchema.parse(req.body);
    const created = await workflowsService.queueWorkflow(user.id, supabase, input);
    sendSuccess(res, created, 201);
  })
);

router.post(
  '/:id/run',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const result = await workflowsService.runQueuedWorkflow(
      user.id,
      supabase,
      String(req.params.id)
    );
    sendSuccess(res, result);
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const detail = await workflowsService.getWorkflowDetails(
      user.id,
      supabase,
      String(req.params.id)
    );
    sendSuccess(res, detail);
  })
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const cancelled = await workflowsService.cancelWorkflow(
      user.id,
      supabase,
      String(req.params.id)
    );
    sendSuccess(res, cancelled);
  })
);

export default router;
