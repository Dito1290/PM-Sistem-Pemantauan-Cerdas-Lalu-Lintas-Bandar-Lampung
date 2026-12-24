import { motion } from "motion/react";
import type { ReactNode } from "react";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import type { FrameCounts } from "@/lib/api";
import { formatClock } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { CLASSES } from "./VehicleBars";

const EASE = [0.22, 1, 0.36, 1] as const;

type LiveBoardProps = {
  title: string;
  /** Lines under the title: place, status, counts of cameras. */
  subtitle: ReactNode;
  counts: FrameCounts | null;
  totalLabel: string;
};

/** The title with one compact live line under it: total, the four vehicle types and the WIB clock. */
export function LiveBoard({ title, subtitle, counts, totalLabel }: LiveBoardProps) {
  const now = useNow();

  return (
    <motion.section
      aria-labelledby="board-title"
      className="bleed bg-surface pt-8 pb-6 text-ink lg:pt-10"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: EASE }}
    >
      <h1 id="board-title" className="text-head">
        {title}
      </h1>
      <div className="mt-3">{subtitle}</div>

      <p className="mt-6 mb-0 flex flex-wrap items-baseline gap-x-6 gap-y-2" style={{ fontVariantNumeric: "tabular-nums" }}>
        <span className="flex items-baseline gap-2.5">
          <span className="text-head leading-none font-medium tracking-[-0.04em]">
            {counts ? <AnimatedNumber value={counts.total_vehicle} from={0} /> : "–"}
          </span>
          <span>{totalLabel}</span>
        </span>
        {CLASSES.map(({ key, label }) => (
          <span key={key}>
            {label} <span className="text-lead font-medium">{counts ? <AnimatedNumber value={counts[key]} from={0} /> : "–"}</span>
          </span>
        ))}
        <span className="lg:ml-auto" aria-live="off">
          <span className="text-lead font-medium">{formatClock(now)}</span> WIB
        </span>
      </p>
    </motion.section>
  );
}
