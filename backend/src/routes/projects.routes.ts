import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as tasksService from '../services/tasks.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { sendSuccess } from '../utils/response.js';
import { createProjectSchema, updateProjectSchema } from '../validators/workspace.validators.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const projects = await tasksService.listProjects(user.id, supabase);
    sendSuccess(res, projects);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = createProjectSchema.parse(req.body);
    const project = await tasksService.createProject(user.id, supabase, input);
    sendSuccess(res, project, 201);
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = updateProjectSchema.parse(req.body);
    const project = await tasksService.updateProject(user.id, supabase, String(req.params.id), input);
    sendSuccess(res, project);
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    await tasksService.deleteProject(user.id, supabase, String(req.params.id));
    sendSuccess(res, { deleted: true });
  })
);

export default router;
