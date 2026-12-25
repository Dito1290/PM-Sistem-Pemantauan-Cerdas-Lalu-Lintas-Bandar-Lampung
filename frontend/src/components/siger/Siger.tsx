import type { SVGProps } from "react";
import { SIGER_LARGE, SIGER_SMALL, SIGER_VIEWBOX } from "./sigerPath";

type SigerProps = SVGProps<SVGSVGElement> & { title?: string; size?: "small" | "large" };

/** The Siger as a flat shape. Colour comes from `currentColor`; "large" adds the inner detail. */
export function Siger({ title, size = "small", ...props }: SigerProps) {
  return (
    <svg
      viewBox={SIGER_VIEWBOX}
      fill="currentColor"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      <path fillRule="evenodd" d={size === "large" ? SIGER_LARGE : SIGER_SMALL} />
    </svg>
  );
}
