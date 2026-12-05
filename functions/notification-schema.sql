CREATE TABLE IF NOT EXISTS push_subscriptions (
 id TEXT PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
 device_label TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1,
 receive_own INTEGER NOT NULL DEFAULT 1, vapid_public_key TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notification_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), morning_time TEXT NOT NULL DEFAULT '07:00',
 combine_morning INTEGER NOT NULL DEFAULT 0,
 expense_enabled INTEGER NOT NULL DEFAULT 1, expense_show_category INTEGER NOT NULL DEFAULT 1,
 expense_show_store INTEGER NOT NULL DEFAULT 1, expense_show_payment INTEGER NOT NULL DEFAULT 1,
 expense_show_memo INTEGER NOT NULL DEFAULT 1, expense_include_excluded INTEGER NOT NULL DEFAULT 0,
 dinner_enabled INTEGER NOT NULL DEFAULT 1, dinner_show_memo INTEGER NOT NULL DEFAULT 1,
 dinner_remind_empty INTEGER NOT NULL DEFAULT 1,
 budget_enabled INTEGER NOT NULL DEFAULT 1, budget_show_detail INTEGER NOT NULL DEFAULT 1,
 budget_warn_over INTEGER NOT NULL DEFAULT 1,
 revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT OR IGNORE INTO notification_settings(id) VALUES(1);
CREATE TABLE IF NOT EXISTS notification_events (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL, actor_id TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL CHECK(json_valid(payload)),
 created_at TEXT NOT NULL, completed_at TEXT
);
CREATE TABLE IF NOT EXISTS notification_deliveries (
 event_id TEXT NOT NULL, subscription_id TEXT NOT NULL, message_kind TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt INTEGER NOT NULL DEFAULT 0, lease_until INTEGER NOT NULL DEFAULT 0,
 sent_at TEXT, last_status INTEGER, PRIMARY KEY(event_id,subscription_id,message_kind)
);
CREATE INDEX IF NOT EXISTS notification_pending ON notification_events(completed_at,created_at);
CREATE INDEX IF NOT EXISTS notification_retry ON notification_deliveries(status,next_attempt);
CREATE TABLE IF NOT EXISTS notification_test_limits (
 device_id TEXT PRIMARY KEY, last_test INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS notification_save_commits (
 id TEXT PRIMARY KEY, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notification_devices (
 id TEXT PRIMARY KEY, device_label TEXT NOT NULL DEFAULT '', receive_own INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL
);
