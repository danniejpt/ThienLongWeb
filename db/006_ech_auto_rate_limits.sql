-- Shared atomic fixed-window counters for Ech Auto; independent of event Redis.
CREATE TABLE IF NOT EXISTS auto_rate_limits (
  bucket_key text PRIMARY KEY CHECK (char_length(bucket_key) BETWEEN 1 AND 160),
  request_count integer NOT NULL CHECK (request_count > 0),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS auto_rate_limits_expiry ON auto_rate_limits (expires_at, bucket_key);
COMMENT ON TABLE auto_rate_limits IS 'Expiring HMAC-keyed Ech Auto counters. No raw IP addresses or installation IDs.';
