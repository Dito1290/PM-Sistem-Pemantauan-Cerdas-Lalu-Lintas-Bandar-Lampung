import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import type { FrameCounts } from "@/lib/api";

export const CLASSES: { key: keyof Omit<FrameCounts, "total_vehicle">; label: string }[] = [
  { key: "car_count", label: "Mobil" },
  { key: "motorcycle_count", label: "Motor" },
  { key: "bus_count", label: "Bus" },
  { key: "truck_count", label: "Truk" },
];

/*
 * The mix of one frame as four bars of a single colour: one magnitude per
 * vehicle type, named and counted on the row, so identity never rests on
 * colour. Bar length is the type's share of the frame.
 */
export function VehicleBars({ counts, barClassName = "bg-current" }: { counts: FrameCounts | null; barClassName?: string }) {
  const total = counts?.total_vehicle ?? 0;
  return (
    <dl className="m-0 grid w-full max-w-[560px] grid-cols-[4.5rem_1fr_3rem] items-center gap-x-4 gap-y-2.5">
      {CLASSES.map(({ key, label }) => {
        const value = counts?.[key] ?? 0;
        const share = total > 0 ? value / total : 0;
        return (
          <div key={key} className="contents">
            <dt>{label}</dt>
            <dd className="m-0 h-3" aria-hidden="true">
              <span
                className={`block h-full ${barClassName} transition-[width] duration-700 ease-[var(--ease-out-quint)] ${value > 0 ? "min-w-[3px]" : ""}`}
                style={{ width: `${share * 100}%` }}
              />
            </dd>
            <dd className="m-0 text-right text-lead font-medium">
              {counts ? <AnimatedNumber value={value} from={0} /> : "–"}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
