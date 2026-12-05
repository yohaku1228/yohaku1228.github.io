// Pages does not support the Workers rate-limit binding. Keep the same limit in D1.
export function pagesLoginLimit(db) {
  return { async limit({ key }) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
    const ipKey = [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
    const now = Math.floor(Date.now() / 1000);
    const row = await db.prepare(`INSERT INTO pages_login_limits(ip_key,window_start,attempts)
      VALUES (?,?,1) ON CONFLICT(ip_key) DO UPDATE SET
      attempts=CASE WHEN pages_login_limits.window_start<=?-60 THEN 1 ELSE pages_login_limits.attempts+1 END,
      window_start=CASE WHEN pages_login_limits.window_start<=?-60 THEN excluded.window_start ELSE pages_login_limits.window_start END
      RETURNING attempts`).bind(ipKey, now, now, now).first();
    // Old limiter keys are only security metadata, never household ledger rows.
    if (crypto.getRandomValues(new Uint8Array(1))[0] < 8) await db.prepare('DELETE FROM pages_login_limits WHERE window_start<?').bind(now - 86400).run();
    return { success: !!row && row.attempts <= 5 };
  } };
}
