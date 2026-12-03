import type { FieldError } from "./types";

/**
 * Thin fetch wrapper for the backend's JSON envelopes:
 * success `{ data, meta }`, failure `{ error: { code, message, details } }`.
 */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: FieldError[];
  /** Seconds to wait, from the Retry-After header of a 429. */
  readonly retryAfter: number | null;

  constructor(status: number, code: string, message: string, fields: FieldError[] = [], retryAfter: number | null = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.retryAfter = retryAfter;
  }

  /** The message for one form field, if the server rejected it. */
  fieldMessage(field: string): string | undefined {
    return this.fields.find((f) => f.field === field)?.message;
  }
}

type ClientHooks = {
  getToken: () => string | null;
  /** Called when the server rejects the session (expired, revoked, invalid). */
  onUnauthorized: (code: string) => void;
};

let hooks: ClientHooks = { getToken: () => null, onUnauthorized: () => {} };

export function configureClient(next: ClientHooks) {
  hooks = next;
}

/** The token of the signed-in user, for callers that cannot go through request(). */
export const currentToken = () => hooks.getToken();

/** Reports a rejected session, as request() does on a 401. */
export const notifyUnauthorized = (code: string) => hooks.onUnauthorized(code);

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  /** Login must not trigger the session-expired flow on a 401. */
  anonymous?: boolean;
};

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await send(path, options))?.data as T;
}

/** Like request(), but also returns the envelope's `meta` (pagination). */
export async function requestWithMeta<T, M>(path: string, options: RequestOptions = {}): Promise<{ data: T; meta: M }> {
  const payload = await send(path, options);
  return { data: payload?.data as T, meta: payload?.meta as M };
}

/** A binary file behind the login (anomaly photos), with the same error handling. */
export async function requestBlob(path: string): Promise<Blob> {
  return (await send(path, { raw: true })) as Blob;
}

async function send(path: string, options: RequestOptions & { raw?: boolean }) {
  const { method = "GET", body, query, anonymous = false, raw = false } = options;
  const url = new URL(path, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = anonymous ? null : hooks.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "network_error", "Tidak dapat terhubung ke server. Periksa koneksi atau pastikan backend berjalan.");
  }

  if (response.status === 204) return undefined;
  if (raw && response.ok) return response.blob();

  const payload = await response.json().catch(() => null);
  if (response.ok) return payload;

  const error = payload?.error;
  const retryAfter = Number(response.headers.get("Retry-After")) || null;
  const failure = new ApiError(
    response.status,
    error?.code ?? "http_error",
    error?.message ?? `Permintaan gagal (HTTP ${response.status}).`,
    Array.isArray(error?.details) ? error.details : [],
    retryAfter,
  );
  // A request sent with a token that is no longer current (signed out or signed in
  // again meanwhile) must not end the session that replaced it.
  if (response.status === 401 && token && token === hooks.getToken()) hooks.onUnauthorized(failure.code);
  throw failure;
}
