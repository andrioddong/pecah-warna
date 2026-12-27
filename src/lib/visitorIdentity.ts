const STORAGE_KEY = 'pecah-warna-anonymous-visitor';
const VISITOR_ID_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

interface StoredVisitorIdentity {
  id: string;
  expiresAt: number;
}

export function getAnonymousVisitorId(): string {
  const now = Date.now();
  const storedValue = localStorage.getItem(STORAGE_KEY);
  if (storedValue) {
    try {
      const identity = JSON.parse(storedValue) as Partial<StoredVisitorIdentity>;
      if (
        typeof identity.id === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identity.id) &&
        typeof identity.expiresAt === 'number' &&
        identity.expiresAt > now
      ) {
        return identity.id;
      }
    } catch {
      // Replace malformed or expired local identity with a new random identifier.
    }
  }

  const identity: StoredVisitorIdentity = {
    id: crypto.randomUUID(),
    expiresAt: now + VISITOR_ID_RETENTION_MS,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity.id;
}
