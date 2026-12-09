const DEVICE_STORAGE_KEY = 'blitzmath_device_id';
let memoryFallbackId: string | null = null;

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dev-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const fromLocal = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (fromLocal && fromLocal.trim().length >= 8) {
      return fromLocal.trim();
    }
    const created = makeUuid();
    window.localStorage.setItem(DEVICE_STORAGE_KEY, created);
    return created;
  } catch {
    try {
      const fromSession = window.sessionStorage.getItem(DEVICE_STORAGE_KEY);
      if (fromSession && fromSession.trim().length >= 8) {
        return fromSession.trim();
      }
      const created = makeUuid();
      window.sessionStorage.setItem(DEVICE_STORAGE_KEY, created);
      return created;
    } catch {
      if (!memoryFallbackId) {
        memoryFallbackId = makeUuid();
      }
      return memoryFallbackId;
    }
  }
}

export function adoptServerDeviceId(serverId: string | undefined | null): void {
  if (!serverId || typeof serverId !== 'string' || serverId.trim().length < 8) return;
  const clean = serverId.trim();
  memoryFallbackId = clean;
  if (typeof window === 'undefined') return;
  try {
    if (!window.localStorage.getItem(DEVICE_STORAGE_KEY)) {
      window.localStorage.setItem(DEVICE_STORAGE_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
}
