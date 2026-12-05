CREATE TABLE IF NOT EXISTS pages_login_limits (
  ip_key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
