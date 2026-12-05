import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as approvalsService from '../services/approvals.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { sendSuccess } from '../utils/response.js';
import { decideApprovalSchema } from '../validators/workspace.validators.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const list = await approvalsService.listApprovals(user.id, supabase, status);
    sendSuccess(res, list);
  })
);

router.post(
  '/:id/approve',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = decideApprovalSchema.parse(req.body ?? {});
    const updated = await approvalsService.decideApproval(
      user.id,
      supabase,
      String(req.params.id),
      'approved',
      input
    );
    sendSuccess(res, updated);
  })
);

router.post(
  '/:id/reject',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = decideApprovalSchema.parse(req.body ?? {});
    const updated = await approvalsService.decideApproval(
      user.id,
      supabase,
      String(req.params.id),
      'rejected',
      input
    );
    sendSuccess(res, updated);
  })
);

router.post(
  '/:id/explain',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const updated = await approvalsService.explainApproval(
      user.id,
      supabase,
      String(req.params.id)
    );
    sendSuccess(res, updated);
  })
);

export default router;
