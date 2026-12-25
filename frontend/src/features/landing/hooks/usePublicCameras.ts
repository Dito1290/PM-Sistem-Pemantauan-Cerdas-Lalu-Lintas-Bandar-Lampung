import { useEffect, useState } from "react";
import { DEMO_MODE } from "@/lib/api";
import type { VehicleCounts } from "../data/cameras";

// The landing page only needs a recent number, not every frame.
const POLL_MS = 2_000;

export type PublicCamera = {
  id: number;
  name: string;
  location: string;
  hasFrame: boolean;
  timestamp: string | null;
  counts: VehicleCounts | null;
};

type ApiCamera = {
  id: number;
  name: string;
  location: string;
  has_frame: boolean;
  latest: {
    timestamp: string;
    car_count: number;
    motorcycle_count: number;
    bus_count: number;
    truck_count: number;
  } | null;
};

/**
 * Real cameras from GET /api/public/cameras, keyed by name (the landing data's
 * `code` or `name`, e.g. "CAM-01" or "Tugu Adipura"): database ids differ between installations.
 * null until the first answer; empty when the backend is unreachable, and always in demo mode (no backend).
 */
export function usePublicCameras(): Map<string, PublicCamera> | null {
  const [cameras, setCameras] = useState<Map<string, PublicCamera> | null>(() => (DEMO_MODE ? new Map() : null));

  useEffect(() => {
    if (DEMO_MODE) return;
    let cancelled = false;
    let timer: number | undefined;
    let last = "";
    const load = async () => {
      try {
        const res = await fetch("/api/public/cameras");
        if (!res.ok) throw new Error(String(res.status));
        const text = await res.text();
        // Same answer as last time: keep the old Map so nothing re-renders.
        if (cancelled || text === last) return;
        last = text;
        const body: { data: ApiCamera[] } = JSON.parse(text);
        setCameras(new Map(body.data.map((c) => [c.name, {
          id: c.id,
          name: c.name,
          location: c.location,
          hasFrame: c.has_frame,
          timestamp: c.latest?.timestamp ?? null,
          counts: c.latest && {
            car: c.latest.car_count,
            motorcycle: c.latest.motorcycle_count,
            bus: c.latest.bus_count,
            truck: c.latest.truck_count,
          },
        }])));
      } catch {
        // Backend offline: keep the last data, or stop "loading" with none.
        if (!cancelled) setCameras((current) => current ?? new Map());
      }
    };
    // Poll only while the tab is visible; a hidden tab informs no one.
    const sync = () => {
      window.clearInterval(timer);
      timer = undefined;
      if (document.visibilityState !== "visible") return;
      void load();
      timer = window.setInterval(load, POLL_MS);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return cameras;
}
