import { fmtNumber } from "@/lib/format";

export type Bar = {
  key: string;
  /** Axis label, shown only where `showLabel` is true. */
  label: string;
  showLabel: boolean;
  /** null = no data for this slot (drawn as a gap, not as zero). */
  value: number | null;
  /** Tooltip and screen-reader text. */
  detail: string;
};

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= value) return m * step;
  return 10 * step;
}

/**
 * Single-series bar chart. One series, so no legend: the figure caption names
 * it. Bars sit on the baseline with 4px rounded tops and a 2px gap; each
 * column is focusable and shows its detail on hover or keyboard focus.
 */
export function BarChart({ title, bars }: { title: string; bars: Bar[] }) {
  const max = niceMax(Math.max(0, ...bars.map((b) => b.value ?? 0)));
  const ticks = [max, max / 2, 0];

  return (
    <figure className="m-0">
      <figcaption className="mb-3 text-small text-muted">{title}</figcaption>
      <div className="grid grid-cols-[2.75rem_1fr] gap-2">
        <div className="relative h-56" aria-hidden="true">
          {ticks.map((t, i) => (
            <span key={t} className="absolute right-0 text-small text-muted" style={{ top: `${(i / 2) * 100}%`, transform: "translateY(-50%)" }}>
              {fmtNumber(t)}
            </span>
          ))}
        </div>
        <div className="relative h-56">
          {ticks.map((t, i) => (
            <span key={t} aria-hidden="true" className="absolute inset-x-0 border-t border-surface-2" style={{ top: `${(i / 2) * 100}%` }} />
          ))}
          <ol className="relative m-0 flex h-full list-none items-end gap-[2px] p-0">
            {bars.map((bar, i) => (
              <li
                key={bar.key}
                tabIndex={0}
                aria-label={bar.detail}
                className="group relative flex h-full min-w-0 flex-1 items-end outline-offset-1 hover:bg-surface focus-visible:bg-surface"
              >
                {bar.value !== null ? (
                  <span
                    className="mx-auto block w-full max-w-12 rounded-t-[4px] bg-ink"
                    style={{ height: `${(bar.value / max) * 100}%`, minHeight: bar.value > 0 ? 2 : 0 }}
                  />
                ) : null}
                <span
                  role="tooltip"
                  className={`pointer-events-none absolute -top-2 z-10 hidden w-max max-w-[14rem] -translate-y-full bg-deep px-3 py-2 text-small text-deep-ink group-hover:block group-focus-visible:block ${
                    i < bars.length / 2 ? "left-0" : "right-0"
                  }`}
                >
                  {bar.detail}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <span />
        <div className="flex gap-[2px]" aria-hidden="true">
          {bars.map((bar) => (
            <span key={bar.key} className="relative min-w-0 flex-1">
              {bar.showLabel ? (
                <span className="absolute left-1/2 -translate-x-1/2 text-small whitespace-nowrap text-muted">{bar.label}</span>
              ) : null}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
