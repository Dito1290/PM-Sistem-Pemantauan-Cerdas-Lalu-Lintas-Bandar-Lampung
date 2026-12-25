/** A frame older than this means the camera stopped sending: show "–", not the old numbers. */
export const STALE_AFTER_MS = 2 * 60_000;

export const isFresh = (iso: string | null | undefined, now: number) => Boolean(iso) && now - Date.parse(iso!) < STALE_AFTER_MS;
