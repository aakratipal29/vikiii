import { Router } from 'express';
import analyticsRoutes from './analytics.routes.js';
import approvalsRoutes from './approvals.routes.js';
import authRoutes from './auth.routes.js';
import automationsRoutes from './automations.routes.js';
import discoveriesRoutes from './discoveries.routes.js';
import eventsRoutes from './events.routes.js';
import healthRoutes from './health.routes.js';
import integrationsRoutes from './integrations.routes.js';
import { documentsRouter, notesRouter } from './knowledge.routes.js';
import memoriesRoutes from './memories.routes.js';
import profileRoutes from './profile.routes.js';
import projectsRoutes from './projects.routes.js';
import tasksRoutes from './tasks.routes.js';
import workflowsRoutes from './workflows.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/profile', profileRoutes);
apiRouter.use('/projects', projectsRoutes);
apiRouter.use('/tasks', tasksRoutes);
apiRouter.use('/discoveries', discoveriesRoutes);
apiRouter.use('/automations', automationsRoutes);
apiRouter.use('/approvals', approvalsRoutes);
apiRouter.use('/memories', memoriesRoutes);
apiRouter.use('/documents', documentsRouter);
apiRouter.use('/notes', notesRouter);
apiRouter.use('/workflows', workflowsRoutes);
apiRouter.use('/events', eventsRoutes);
apiRouter.use('/analytics', analyticsRoutes);
apiRouter.use('/integrations', integrationsRoutes);

export default apiRouter;
