import { Router } from 'express';
import multer from 'multer';
import {
  getSignedDocumentUrl,
  MAX_UPLOAD_SIZE_BYTES,
  uploadDocumentToStorage,
} from '../integrations/storage/storage.service.js';
import { requireAuth } from '../middleware/auth.js';
import { analyzeSourceItem } from '../services/sourceIntelligence.service.js';
import * as knowledgeService from '../services/knowledge.service.js';
import { enqueueAutomationEvents, enqueueSourceAnalysis } from '../services/backgroundJobs.service.js';
import { asyncHandler, getAuthContext } from '../utils/controllerHelpers.js';
import { ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';
import { createNoteSchema, updateNoteSchema } from '../validators/workspace.validators.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
});

export const documentsRouter = Router();
documentsRouter.use(requireAuth);

documentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const itemType = typeof req.query.itemType === 'string' ? req.query.itemType : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const items = await knowledgeService.listSourceItems(user.id, supabase, itemType, search);
    sendSuccess(res, items);
  })
);

documentsRouter.post(
  '/upload',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    if (!req.file) {
      throw new ValidationError('No file provided in form field "file"');
    }
    const result = await uploadDocumentToStorage(user.id, supabase, req.file);
    if (!result.deduplicated || result.item.processingStatus !== 'analyzed') {
      await enqueueSourceAnalysis(
        supabase,
        user.id,
        result.item.id,
        result.item.updatedAt
      );
    }
    if (!result.deduplicated) {
      await enqueueAutomationEvents(supabase, user.id, 'file_upload', `upload:${result.item.id}`);
    }
    sendSuccess(res, {
      ...result,
      queuedAnalysis: !result.deduplicated || result.item.processingStatus !== 'analyzed',
      discoveriesCreated: 0,
    }, result.deduplicated ? 200 : 202);
  })
);

documentsRouter.post(
  '/:id/analyze',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const result = await analyzeSourceItem(user.id, supabase, String(req.params.id));
    sendSuccess(res, result);
  })
);

documentsRouter.get(
  '/:id/signed-url',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const result = await getSignedDocumentUrl(user.id, supabase, String(req.params.id));
    sendSuccess(res, result);
  })
);

documentsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    await knowledgeService.deleteSourceItem(user.id, supabase, String(req.params.id));
    sendSuccess(res, { deleted: true });
  })
);

export const notesRouter = Router();
notesRouter.use(requireAuth);

notesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const notes = await knowledgeService.listSourceItems(user.id, supabase, 'note', search);
    sendSuccess(res, notes);
  })
);

notesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = createNoteSchema.parse(req.body);
    const created = await knowledgeService.createNote(user.id, supabase, input);
    await enqueueSourceAnalysis(supabase, user.id, created.id, created.updatedAt);
    await enqueueAutomationEvents(supabase, user.id, 'note_change', `note:${created.id}:${created.updatedAt}`);
    sendSuccess(res, { ...created, queuedAnalysis: true }, 202);
  })
);

notesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { user, supabase } = getAuthContext(req);
    const input = updateNoteSchema.parse(req.body);
    const updated = await knowledgeService.updateNote(
      user.id,
      supabase,
      String(req.params.id),
      input
    );
    await enqueueSourceAnalysis(supabase, user.id, updated.id, updated.updatedAt);
    await enqueueAutomationEvents(supabase, user.id, 'note_change', `note:${updated.id}:${updated.updatedAt}`);
    sendSuccess(res, { ...updated, queuedAnalysis: true });
  })
);
