import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";

type State<T> = { data: T | null; meta: Record<string, unknown> | null; error: ApiError | null; loading: boolean };

/**
 * GET `path` (skipped while null), again whenever `path` or `version` changes,
 * and every `refreshMs` while the tab is visible. Old data stays on screen
 * while a refresh is in flight.
 */
export function useFetch<T>(path: string | null, { refreshMs, version = 0 }: { refreshMs?: number; version?: number } = {}) {
  const [state, setState] = useState<State<T>>({ data: null, meta: null, error: null, loading: path !== null });
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    const load = () => {
      setState((s) => ({ ...s, loading: true }));
      api<T>(path)
        .then((res) => !cancelled && setState({ data: res.data, meta: res.meta ?? null, error: null, loading: false }))
        .catch((error: ApiError) => !cancelled && setState((s) => ({ ...s, error, loading: false })));
    };
    load();
    const timer = refreshMs
      ? window.setInterval(() => document.visibilityState === "visible" && load(), refreshMs)
      : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [path, refreshMs, version, nonce]);

  return { ...state, reload };
}
