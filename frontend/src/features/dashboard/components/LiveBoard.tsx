import { motion } from "motion/react";
import type { ReactNode } from "react";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { SigerPhoto } from "@/components/siger/SigerPhoto";
import type { FrameCounts } from "@/lib/api";
import { formatClock, formatLongDate } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { VehicleBars } from "./VehicleBars";

const EASE = [0.22, 1, 0.36, 1] as const;

const rise = (order: number) => ({
  initial: { opacity: 0, y: 22 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, ease: EASE, delay: 0.08 + order * 0.08 },
});

type LiveBoardProps = {
  title: string;
  /** One line under the title: place, status, counts of cameras. */
  subtitle: ReactNode;
  counts: FrameCounts | null;
  totalLabel: string;
  /** Extra lines under the clock: connection, last frame, last hour. */
  aside?: ReactNode;
  /** Shown at the foot of the right column in place of the Siger photo, e.g. the camera's live picture. */
  media?: ReactNode;
};

/*
 * The board at the top of every dashboard screen, the control-room
 * version of the landing hero: the live figure on the left, the WIB clock and
 * the Siger holding the city on the right.
 */
export function LiveBoard({ title, subtitle, counts, totalLabel, aside, media }: LiveBoardProps) {
  const now = useNow();

  return (
    <section aria-labelledby="board-title" className="bleed relative overflow-hidden bg-surface text-ink">
      <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
        <div className="pt-10 pb-12 lg:pt-14 lg:pb-16">
          <motion.div {...rise(0)}>
            <h1 id="board-title" className="text-head">
              {title}
            </h1>
            <div className="mt-4">{subtitle}</div>
          </motion.div>

          <motion.p {...rise(1)} className="mt-10 mb-0 flex flex-wrap items-baseline gap-x-5 gap-y-2">
            <span className="text-poster leading-[0.82] font-medium tracking-[-0.05em]" style={{ fontVariantNumeric: "tabular-nums" }}>
              {counts ? <AnimatedNumber value={counts.total_vehicle} from={0} /> : "–"}
            </span>
            <span className="max-w-[16ch] text-lead leading-tight">{totalLabel}</span>
          </motion.p>

          <motion.div {...rise(2)} className="mt-8">
            <VehicleBars counts={counts} barClassName="bg-accent" />
            <p className="mt-4 text-small text-muted">Dihitung per frame, bukan jumlah kendaraan unik yang lewat.</p>
          </motion.div>
        </div>

        <aside className="flex flex-col gap-8 pb-10 lg:pt-14 lg:pb-16">
          <motion.div {...rise(1)} aria-live="off">
            <p className="m-0 text-head leading-none font-medium tracking-[-0.04em]" style={{ fontVariantNumeric: "tabular-nums" }}>
              {formatClock(now)}
            </p>
            <p className="mt-2">WIB · {formatLongDate(now)}</p>
            {aside ? <div className="mt-6 flex flex-col gap-1">{aside}</div> : null}
          </motion.div>

          {media ? (
            <motion.div className="mt-auto w-full" {...rise(2)}>
              {media}
            </motion.div>
          ) : (
            <motion.div
              className="mt-auto hidden w-full max-w-[560px] lg:block"
              initial={{ y: "18%", opacity: 0 }}
              animate={{ y: "0%", opacity: 1 }}
              transition={{ duration: 1.2, ease: EASE, delay: 0.2 }}
              aria-hidden="true"
            >
              <SigerPhoto src="/media/bandar-lampung-teluk.jpg" width={2400} height={1440} />
            </motion.div>
          )}
        </aside>
      </div>
    </section>
  );
}
