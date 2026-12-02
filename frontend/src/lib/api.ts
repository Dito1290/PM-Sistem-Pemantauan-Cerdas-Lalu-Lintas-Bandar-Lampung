/**
 * Thin client for the CitySight API. Every response is an envelope:
 * success `{data, meta}`, failure `{error: {code, message, details}}`.
 * The session (JWT) lives in localStorage so it survives new tabs; the
 * backend expires it after JWT_ACCESS_TOKEN_EXPIRES_MINUTES (60).
 */

export type Role = "admin" | "operator";

export type User = {
  id: number;
  username: string;
  email: string;
  role: Role;
  created_at: string | null;
};

export type Session = { token: string; user: User; expiresAt: number };

export type FieldError = { field: string | null; message: string };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Field messages of a 422 validation error, if any. */
  get fieldErrors(): FieldError[] {
    return Array.isArray(this.details) ? (this.details as FieldError[]) : [];
  }
}

const SESSION_KEY = "citysight.session";

export function loadSession(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null") as Session | null;
    return session && session.expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

let onUnauthorized: () => void = () => {};

/** Called when the server rejects the stored token (expired, revoked, user removed). */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

type Envelope<T> = { data: T; meta?: Record<string, unknown> };
type RequestOptions = Omit<RequestInit, "body"> & { json?: unknown };

async function send(path: string, { json, ...init }: RequestOptions = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const session = loadSession();
  if (session) headers.set("Authorization", `Bearer ${session.token}`);
  if (json !== undefined) headers.set("Content-Type", "application/json");

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, body: json === undefined ? undefined : JSON.stringify(json) });
  } catch {
    throw new ApiError(0, "network_error", "Tidak bisa menghubungi server. Periksa koneksi.");
  }
  if (res.ok) return res;

  const payload = await res.json().catch(() => null);
  const error = payload?.error;
  if (res.status === 401 && session) onUnauthorized();
  throw new ApiError(
    res.status,
    error?.code ?? "http_error",
    error?.message ?? `Permintaan gagal (${res.status}).`,
    error?.details,
  );
}

export async function api<T>(path: string, options?: RequestOptions): Promise<Envelope<T>> {
  const res = await send(path, options);
  if (res.status === 204) return { data: undefined as T };
  return res.json();
}

/** For endpoints that need the login header but return a file, e.g. anomaly photos. */
export async function apiBlob(path: string): Promise<Blob> {
  return (await send(path)).blob();
}

/** Builds `?a=1&b=2`, skipping empty values. */
export function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}
