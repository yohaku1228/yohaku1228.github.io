let fallback = ''
export function notificationDeviceId(): string {
 try {
  const key = 'moneyflow:notification-device', existing = localStorage.getItem(key)
  if (existing && /^[a-f0-9-]{36}$/i.test(existing)) return existing
  const id = crypto.randomUUID(); localStorage.setItem(key,id); return id
 } catch { return fallback || (fallback = crypto.randomUUID()) }
}
