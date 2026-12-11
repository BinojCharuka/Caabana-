-- Distributed rate limiting table for serverless & multi-instance deployments
CREATE TABLE IF NOT EXISTS api_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 1 CHECK (hit_count >= 1),
  window_expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_expires
  ON api_rate_limits (window_expires_at);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'caabana_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON api_rate_limits TO caabana_app;
  END IF;
END
$$;
