import { AppError, ConflictError, NotFoundError } from './errors.js';

export function handleDbError(
  error: { code?: string; message: string },
  resourceName = 'record'
): never {
  if (error.code === '42P01' || error.message.includes('schema cache')) {
    throw new AppError(
      'Database tables are not initialized yet. Apply migrations in backend/supabase/migrations/.',
      503,
      'DATABASE_NOT_INITIALIZED'
    );
  }
  if (error.code === '23505') {
    throw new ConflictError(`Duplicate ${resourceName} already exists`);
  }
  if (error.code === 'PGRST116') {
    throw new NotFoundError(`${resourceName} not found`);
  }
  throw new AppError(
    `Database operation failed for ${resourceName}: ${error.message}`,
    500,
    'DATABASE_ERROR'
  );
}
