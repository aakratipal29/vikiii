-- Vikiii database bootstrap fix: explicitly grant PostgREST roles table privileges.
-- Row Level Security remains enabled and continues to scope authenticated users.
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL PRIVILEGES
  ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT
  ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

-- Never expose encrypted Google credentials to the browser role.
REVOKE SELECT ON TABLE public.connected_accounts FROM anon, authenticated;
GRANT SELECT (
  id, user_id, provider, provider_account_email, status, scopes,
  last_synced_at, last_error, created_at, updated_at
) ON TABLE public.connected_accounts TO authenticated;

-- Keep grants consistent for tables/sequences created later by the migration owner.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL PRIVILEGES ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;
