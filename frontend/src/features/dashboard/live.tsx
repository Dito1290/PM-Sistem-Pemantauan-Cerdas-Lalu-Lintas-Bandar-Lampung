import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { AnomalyEvent, DetectionEvent } from "@/lib/types";
import { useAuth } from "../auth/auth";

type LiveValue = {
  /** Newest detection per camera id, from every frame the worker counts. */
  latest: Record<number, DetectionEvent>;
  connected: boolean;
  /** Bumped on every anomaly start/end, so pages can refetch their lists. */
  anomalyVersion: number;
  lastAnomaly: AnomalyEvent | null;
};

const LiveContext = createContext<LiveValue>({ latest: {}, connected: false, anomalyVersion: 0, lastAnomaly: null });

// Three cameras at ~4 frames per second would re-render the page 12 times a
// second; one batched update per second is plenty for people reading numbers.
const FLUSH_MS = 1000;
const RETRY_MS = 5000;

/**
 * One EventSource for the whole dashboard (GET /api/stream/detections).
 * EventSource cannot send headers, so the JWT goes in ?access_token=, which
 * the backend accepts on this endpoint only.
 */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const token = session?.token;
  const [latest, setLatest] = useState<Record<number, DetectionEvent>>({});
  const [connected, setConnected] = useState(false);
  const [anomalyVersion, setAnomalyVersion] = useState(0);
  const [lastAnomaly, setLastAnomaly] = useState<AnomalyEvent | null>(null);
  const pending = useRef<Record<number, DetectionEvent>>({});

  useEffect(() => {
    if (!token) return;
    let source: EventSource | null = null;
    let retry: number | undefined;

    const open = () => {
      source = new EventSource(`/api/stream/detections?access_token=${encodeURIComponent(token)}`);
      source.addEventListener("ready", () => setConnected(true));
      source.addEventListener("detection", (e) => {
        const event = JSON.parse((e as MessageEvent).data) as DetectionEvent;
        pending.current[event.camera_id] = event;
      });
      source.addEventListener("anomaly", (e) => {
        setLastAnomaly(JSON.parse((e as MessageEvent).data) as AnomalyEvent);
        setAnomalyVersion((v) => v + 1);
      });
      source.onerror = () => {
        setConnected(false);
        // The browser retries dropped streams by itself, but gives up on an
        // HTTP error (e.g. 503 while Redis restarts); reopen those ourselves.
        if (source?.readyState === EventSource.CLOSED) {
          source.close();
          retry = window.setTimeout(open, RETRY_MS);
        }
      };
    };
    open();

    const flush = window.setInterval(() => {
      if (Object.keys(pending.current).length === 0) return;
      const batch = pending.current;
      pending.current = {};
      setLatest((prev) => ({ ...prev, ...batch }));
    }, FLUSH_MS);

    return () => {
      source?.close();
      window.clearTimeout(retry);
      window.clearInterval(flush);
      setConnected(false);
    };
  }, [token]);

  return <LiveContext.Provider value={{ latest, connected, anomalyVersion, lastAnomaly }}>{children}</LiveContext.Provider>;
}

export const useLive = () => useContext(LiveContext);
