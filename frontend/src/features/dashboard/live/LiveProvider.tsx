import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/features/auth/AuthProvider";
import { api, type AnomalyEvent, type DetectionEvent, type StreamConnection, type Summary } from "@/lib/api";
import { ANOMALY_LABELS } from "../anomaly/labels";
import { keys } from "../queries";
import { readAlert, writeAlert, type AlertSettings } from "./alert";
import { streetName } from "@/features/landing/data/cameras";

/*
 * One live feed for the whole dashboard (GET /api/stream/detections).
 * The backend can send 15 events a second (3 cameras × 5 frames); events are
 * buffered and the screen takes the newest per camera once a second, which is
 * as fast as a person can read a number. Each flush also adds one point to a
 * 60-second history per camera, and may raise a crowding notification.
 */

const FLUSH_MS = 1000;
const RETRY_MS = 5000;
const HISTORY_POINTS = 60;
/** One browser notification per camera at most this often, so a busy minute is not 60 pop-ups. */
const NOTIFY_COOLDOWN_MS = 5 * 60_000;

export type Point = { t: number; total: number };

type Feed = {
  connection: StreamConnection | "idle";
  latest: Record<number, DetectionEvent>;
  lastEventAt: number | null;
  history: Record<number, Point[]>;
};

type LiveValue = Feed & {
  alert: AlertSettings;
  setAlert: (next: AlertSettings) => void;
  /** The newest indication that started while this screen was open, until the operator dismisses it. */
  newAnomaly: AnomalyEvent | null;
  dismissAnomaly: () => void;
};

const EMPTY_FEED: Feed = { connection: "idle", latest: {}, lastEventAt: null, history: {} };

const LiveContext = createContext<LiveValue>({
  ...EMPTY_FEED,
  alert: { threshold: null, notify: false },
  setAlert: () => {},
  newAnomaly: null,
  dismissAnomaly: () => {},
});

/** True when a frame count reaches the operator's crowding threshold. */
export const isCrowded = (total: number | undefined, alert: AlertSettings) =>
  alert.threshold !== null && total !== undefined && total >= alert.threshold;

export function LiveProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const [feed, setFeed] = useState<Feed>(EMPTY_FEED);
  const [alert, setAlertState] = useState<AlertSettings>(readAlert);
  const [attempt, setAttempt] = useState(0);
  const [newAnomaly, setNewAnomaly] = useState<AnomalyEvent | null>(null);
  const dismissAnomaly = useCallback(() => setNewAnomaly(null), []);
  const buffer = useRef<Record<number, DetectionEvent>>({});
  const alertRef = useRef(alert);
  const notifiedAt = useRef(new Map<number, number>());

  const setAlert = useCallback((next: AlertSettings) => {
    alertRef.current = next;
    setAlertState(next);
    writeAlert(next);
  }, []);

  useEffect(() => {
    if (!token) return;
    let retry: number | undefined;
    const close = api.openDetectionStream(token, {
      onEvent: (event) => {
        buffer.current[event.camera_id] = event;
      },
      onAnomaly: (event) => {
        void queryClient.invalidateQueries({ queryKey: keys.anomalies });
        if (event.change !== "started") {
          // Ended or reviewed elsewhere: the banner for it is no longer news.
          setNewAnomaly((current) => (current?.id === event.id ? null : current));
          return;
        }
        setNewAnomaly(event);
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(`${ANOMALY_LABELS[event.type]}: ${event.camera_name ? streetName(event.camera_name) : `Kamera ${event.camera_id}`}`, {
            body: event.message,
            tag: `citysight-anomaly-${event.id}`,
            icon: "/siger.svg",
          });
        }
      },
      onConnection: (connection) => {
        setFeed((current) => ({ ...current, connection }));
        if (connection === "closed") {
          // The server refused the stream. If the session is still valid, try again;
          // if not, /me answers 401 and the sign-out flow takes over.
          retry = window.setTimeout(() => {
            api.me().then(() => setAttempt((n) => n + 1)).catch(() => undefined);
          }, RETRY_MS);
        }
      },
    });
    return () => {
      window.clearTimeout(retry);
      close();
    };
  }, [token, attempt, queryClient]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const fresh = buffer.current;
      if (Object.keys(fresh).length === 0) return;
      buffer.current = {};
      const now = Date.now();
      setFeed((current) => {
        const history = { ...current.history };
        for (const event of Object.values(fresh)) {
          const points = history[event.camera_id] ?? [];
          history[event.camera_id] = [...points, { t: now, total: event.total_vehicle }].slice(-HISTORY_POINTS);
        }
        return { ...current, latest: { ...current.latest, ...fresh }, lastEventAt: now, history };
      });
      notifyCrowding(Object.values(fresh), now);
    }, FLUSH_MS);
    return () => window.clearInterval(id);

    function notifyCrowding(events: DetectionEvent[], now: number) {
      const settings = alertRef.current;
      if (!settings.notify || !("Notification" in window) || Notification.permission !== "granted") return;
      const names = queryClient.getQueryData<Summary>(keys.summary)?.per_camera;
      for (const event of events) {
        if (!isCrowded(event.total_vehicle, settings)) continue;
        if (now - (notifiedAt.current.get(event.camera_id) ?? 0) < NOTIFY_COOLDOWN_MS) continue;
        notifiedAt.current.set(event.camera_id, now);
        const found = names?.find((c) => c.id === event.camera_id)?.name;
        const name = found ? streetName(found) : `Kamera ${event.camera_id}`;
        new Notification(`Padat: ${name}`, {
          body: `${event.total_vehicle} kendaraan dalam satu frame (batas ${settings.threshold}).`,
          tag: `citysight-crowd-${event.camera_id}`,
          icon: "/siger.svg",
        });
      }
    }
  }, [queryClient]);

  const value = useMemo(
    () => ({ ...feed, alert, setAlert, newAnomaly, dismissAnomaly }),
    [feed, alert, setAlert, newAnomaly, dismissAnomaly],
  );
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export const useLive = () => useContext(LiveContext);
