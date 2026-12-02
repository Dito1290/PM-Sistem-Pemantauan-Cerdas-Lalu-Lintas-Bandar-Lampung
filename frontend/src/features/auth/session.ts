import type { User } from "@/lib/api";

/**
 * The signed-in session lives in sessionStorage: it survives a reload but not
 * closing the tab, which suits a shared control-room computer. The token
 * expires on the server after JWT_ACCESS_TOKEN_EXPIRES_MINUTES anyway.
 */

const KEY = "citysight.session";

export type Session = { token: string; expiresAt: number; user: User };

export function readSession(): Session | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    return session.expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}

export function writeSession(session: Session) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // Private mode or blocked storage: the session simply ends with the page.
  }
}

export function clearSession() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
}
