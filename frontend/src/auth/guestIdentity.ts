const GUEST_ID_KEY = "ludo-guest-id";
const USER_KEY = "ludo-user";

function createGuestId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) {
    return `guest-${cryptoApi.randomUUID()}`;
  }

  return `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function nameFromGuestId(guestId: string): string {
  const suffix = guestId.replace(/^guest-/, "").replace(/-/g, "").slice(0, 8).toUpperCase();
  return `Guest-${suffix || "LOCAL"}`;
}

export function getGuestId(): string | null {
  return localStorage.getItem(GUEST_ID_KEY);
}

export function getOrCreateGuestIdentity(): { id: string; name: string } {
  const existingId = getGuestId();
  const id = existingId || createGuestId();
  const name = nameFromGuestId(id);

  localStorage.setItem(GUEST_ID_KEY, id);
  localStorage.setItem(USER_KEY, name);

  return { id, name };
}

export function isGuestSession(): boolean {
  return Boolean(getGuestId());
}

export function clearGuestIdentity(): void {
  localStorage.removeItem(GUEST_ID_KEY);
}

export function getGuestRequestHeaders(includeGuestIdentity = true): Record<string, string> {
  const guestId = includeGuestIdentity ? getGuestId() : null;
  return guestId ? { "X-Guest-Id": guestId } : {};
}
