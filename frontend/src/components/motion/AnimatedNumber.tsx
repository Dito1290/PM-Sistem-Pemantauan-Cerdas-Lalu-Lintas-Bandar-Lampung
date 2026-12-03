import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

const formatter = new Intl.NumberFormat("id-ID");
// Module-level so the effect below does not restart on every parent render.
const formatDefault = (n: number) => formatter.format(n);

type AnimatedNumberProps = {
  value: number;
  /** Start value on first render; set 0 to count up when the number appears. */
  from?: number;
  format?: (n: number) => string;
  className?: string;
};

/** Counts from the previous value to the new one instead of jumping. */
export function AnimatedNumber({ value, from, format = formatDefault, className }: AnimatedNumberProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef(from ?? value);
  const reduce = useReducedMotion();
  // The text is written by the animation; React renders only the first value,
  // so a re-render mid-count never snaps the number to its end.
  const [initial] = useState(() => format(from ?? value));

  useEffect(() => {
    const controls = animate(previous.current, value, {
      duration: reduce ? 0 : 0.6,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        previous.current = v;
        if (ref.current) ref.current.textContent = format(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [value, format, reduce]);

  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: "tabular-nums" }}>
      {initial}
    </span>
  );
}
