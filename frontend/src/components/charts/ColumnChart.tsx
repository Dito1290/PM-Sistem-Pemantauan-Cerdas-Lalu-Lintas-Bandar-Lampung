import { useState } from "react";
import { useElementWidth } from "./useElementWidth";

/*
 * A single-series column chart in plain SVG. Follows the dataviz mark specs:
 * columns at most 24px wide with a 4px rounded data end and a square base,
 * at least a 2px gap between columns, hairline gridlines, one value label
 * (the highest column), and a hover tooltip on a hit area wider than the mark.
 */

export type Column = {
  key: string;
  /** Axis label; shown only every `tickEvery` columns. */
  label: string;
  value: number | null;
  /** Tooltip lines: the first is the title. */
  detail: string[];
};

type ColumnChartProps = {
  columns: Column[];
  ariaLabel: string;
  formatValue: (value: number) => string;
  /** Gridline labels; round steps read better without decimals. */
  formatTick?: (value: number) => string;
  tickEvery?: number;
  height?: number;
};

const MARGIN = { top: 28, right: 4, bottom: 30, left: 36 };
const MAX_BAR = 24;
const RADIUS = 4;

/** A round step (1, 2, 5 × 10ⁿ) so that about three gridlines cover `max`. */
function niceStep(max: number): number {
  const rough = Math.max(max, 1) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const factor = rough / power;
  return (factor <= 1 ? 1 : factor <= 2 ? 2 : factor <= 5 ? 5 : 10) * power;
}

function columnPath(x: number, y: number, width: number, base: number): string {
  const r = Math.min(RADIUS, width / 2, base - y);
  return `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${base} Z`;
}

export function ColumnChart({ columns, ariaLabel, formatValue, formatTick = formatValue, tickEvery = 1, height = 260 }: ColumnChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const values = columns.map((c) => c.value ?? 0);
  const peak = Math.max(0, ...values);
  const step = niceStep(peak);
  const top = Math.max(step, Math.ceil(peak / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = height - MARGIN.top - MARGIN.bottom;
  const base = MARGIN.top + plotHeight;
  const band = columns.length ? plotWidth / columns.length : 0;
  const barWidth = Math.max(2, Math.min(MAX_BAR, band - 2, band * 0.62));
  const y = (value: number) => base - (value / top) * plotHeight;
  const peakIndex = values.indexOf(peak);
  // Thin the axis labels when they would touch: about 6.5px per character at 12px, plus air.
  const labelWidth = Math.max(...columns.map((c) => c.label.length)) * 6.5 + 10;
  const labelEvery = Math.max(tickEvery, band > 0 ? Math.ceil(labelWidth / band) : tickEvery);
  const active = hover === null ? null : columns[hover];

  return (
    <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
      {width > 0 ? (
        <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block overflow-visible">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} stroke="var(--color-surface-2)" strokeWidth={1} />
              <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--color-muted)">
                {formatTick(tick)}
              </text>
            </g>
          ))}

          {columns.map((column, i) => {
            const x = MARGIN.left + i * band + (band - barWidth) / 2;
            const showTick = i % labelEvery === 0;
            return (
              <g key={column.key}>
                {column.value !== null && column.value > 0 ? (
                  <path
                    className="col-grow"
                    style={{ animationDelay: `${i * 22}ms`, transition: "fill 150ms" }}
                    d={columnPath(x, y(column.value), barWidth, base)}
                    fill={hover === i ? "var(--color-deep)" : "var(--color-accent)"}
                  />
                ) : null}
                {i === peakIndex && peak > 0 ? (
                  <text className="fade-late" x={x + barWidth / 2} y={y(peak) - 8} textAnchor="middle" fontSize={12} fontWeight={500} fill="var(--color-deep)">
                    {formatValue(peak)}
                  </text>
                ) : null}
                {showTick ? (
                  <text x={MARGIN.left + i * band + band / 2} y={base + 20} textAnchor="middle" fontSize={12} fill="var(--color-muted)">
                    {column.label}
                  </text>
                ) : null}
                <rect
                  x={MARGIN.left + i * band}
                  y={MARGIN.top}
                  width={band}
                  height={plotHeight}
                  fill="transparent"
                  onPointerEnter={() => setHover(i)}
                  onPointerDown={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>
      ) : (
        <div style={{ height }} />
      )}

      {active && hover !== null ? (
        <div
          role="presentation"
          className="pointer-events-none absolute z-10 min-w-[11rem] -translate-x-1/2 -translate-y-full bg-deep px-3 py-2 text-small text-deep-ink"
          style={{
            left: Math.min(Math.max(MARGIN.left + hover * band + band / 2, 90), width - 90),
            top: active.value ? y(active.value) - 10 : base - 10,
          }}
        >
          {active.detail.map((line, i) => (
            <p key={i} className={i === 0 ? "font-medium" : ""}>
              {line}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
