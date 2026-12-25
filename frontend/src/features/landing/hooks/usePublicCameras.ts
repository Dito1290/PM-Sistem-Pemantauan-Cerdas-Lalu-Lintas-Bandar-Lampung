import { useEffect, useState } from "react";
import { DEMO_MODE } from "@/lib/api";
import type { VehicleCounts } from "../data/cameras";

// Matches FRAME_INTERVAL_SECONDS (1 fps): polling faster only refetches the same frame.
const POLL_MS = 1_000;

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
 * `code`, e.g. "CAM-01"): database ids differ between installations.
 * Empty while the backend is unreachable, and always in demo mode (no backend).
 */
export function usePublicCameras(): Map<string, PublicCamera> {
  const [cameras, setCameras] = useState(() => new Map<string, PublicCamera>());

  useEffect(() => {
    if (DEMO_MODE) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/public/cameras");
        if (!res.ok) return;
        const body: { data: ApiCamera[] } = await res.json();
        if (cancelled) return;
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
        // Backend offline: keep the last data (or the samples).
      }
    };
    load();
    // A hidden tab keeps no one informed but would still pull a ~1 MB frame per poll.
    const id = window.setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  return cameras;
}

export function frameUrl(camera: PublicCamera): string {
  return `/api/public/cameras/${camera.id}/frame.jpg?t=${encodeURIComponent(camera.timestamp ?? "")}`;
}
