import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as tasksService from '../services/tasks.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { sendSuccess } from '../utils/response.js';
import { createTaskSchema, updateTaskSchema } from '../validators/workspace.validators.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const tasks = await tasksService.listTasks(user.id, supabase, {
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      priority: typeof req.query.priority === 'string' ? req.query.priority : undefined,
      projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    sendSuccess(res, tasks);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = createTaskSchema.parse(req.body);
    const task = await tasksService.createTask(user.id, supabase, input);
    sendSuccess(res, task, 201);
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = updateTaskSchema.parse(req.body);
    const task = await tasksService.updateTask(user.id, supabase, String(req.params.id), input);
    sendSuccess(res, task);
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    await tasksService.deleteTask(user.id, supabase, String(req.params.id));
    sendSuccess(res, { deleted: true });
  })
);

export default router;
