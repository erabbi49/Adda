CREATE TABLE IF NOT EXISTS rate_limits (
 rate_key TEXT PRIMARY KEY,
 window_started_at INTEGER NOT NULL,
 request_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS rate_limits_window_idx ON rate_limits(window_started_at);
