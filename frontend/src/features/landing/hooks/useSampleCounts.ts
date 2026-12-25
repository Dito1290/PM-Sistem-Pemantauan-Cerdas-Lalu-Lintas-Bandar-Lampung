import { useEffect, useState } from "react";
import { DEMO_MODE } from "@/lib/api";
import type { CameraSample, VehicleCounts } from "../data/cameras";

const TICK_MS = 1400;

function vary(typical: VehicleCounts): VehicleCounts {
  const around = (n: number) => Math.max(0, Math.round(n * (0.75 + Math.random() * 0.5)));
  return {
    car: around(typical.car),
    motorcycle: around(typical.motorcycle),
    bus: Math.random() < 0.15 ? typical.bus + 1 : typical.bus,
    truck: around(typical.truck),
  };
}

/**
 * Sample per-frame counts per camera that move around its typical traffic.
 * Demo mode only: with a real backend this is null, so no made-up number ever shows.
 */
export function useSampleCounts(cameras: CameraSample[]): Map<number, VehicleCounts> | null {
  const [counts, setCounts] = useState(() => (DEMO_MODE ? new Map(cameras.map((c) => [c.id, c.typical])) : null));

  useEffect(() => {
    if (!DEMO_MODE) return;
    const id = window.setInterval(() => setCounts(new Map(cameras.map((c) => [c.id, vary(c.typical)]))), TICK_MS);
    return () => window.clearInterval(id);
  }, [cameras]);

  return counts;
}
