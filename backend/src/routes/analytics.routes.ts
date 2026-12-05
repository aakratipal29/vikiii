import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getAnalyticsSummary } from '../services/analytics.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { sendSuccess } from '../utils/response.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const summary = await getAnalyticsSummary(user.id, supabase);
    sendSuccess(res, summary);
  })
);

export default router;
