import { useElementWidth } from "@/components/charts/useElementWidth";
import type { Point } from "../live/LiveProvider";

type SparklineProps = {
  points: Point[] | undefined;
  /** Dashed line at the crowding threshold, when one is set. */
  threshold?: number | null;
  height?: number;
  label: string;
};

/*
 * The last minute of one camera as a single line in currentColor, so it reads
 * on the red board and on grey cards alike. The newest point is a dot.
 */
export function Sparkline({ points = [], threshold = null, height = 44, label }: SparklineProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  // Scale to the minute's own range (and the threshold), so small swings stay visible.
  const values = points.map((p) => p.total).concat(threshold ?? []);
  const low = Math.min(...values, Infinity);
  const high = Math.max(...values, -Infinity);
  const spread = Math.max(4, high - low);
  const bottom = Math.max(0, low - spread * 0.15);
  const top = high + spread * 0.15;
  const pad = 3;
  const x = (i: number) => pad + (i / Math.max(1, points.length - 1)) * (width - pad * 2);
  const y = (v: number) => pad + (1 - (v - bottom) / (top - bottom)) * (height - pad * 2);
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.total).toFixed(1)}`).join(" ");
  const last = points.at(-1);

  return (
    <div ref={ref} className="w-full" style={{ height }}>
      {width > 0 && points.length > 1 ? (
        <svg width={width} height={height} role="img" aria-label={label} className="block overflow-visible">
          {threshold !== null ? (
            <line x1={0} x2={width} y1={y(threshold)} y2={y(threshold)} stroke="currentColor" strokeDasharray="4 4" strokeOpacity={0.55} />
          ) : null}
          <polyline points={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {last ? <circle cx={x(points.length - 1)} cy={y(last.total)} r={3.5} fill="currentColor" /> : null}
        </svg>
      ) : (
        <p className="m-0 flex h-full items-center text-small opacity-75">Menunggu data live…</p>
      )}
    </div>
  );
}
