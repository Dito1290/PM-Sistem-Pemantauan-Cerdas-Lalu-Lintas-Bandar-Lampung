import type { ReactNode, SVGProps } from "react";
import type { VehicleCounts } from "../data/cameras";

type IconProps = SVGProps<SVGSVGElement>;

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Line drawings of the four counted vehicle types, in a 40 × 24 box. */
const VEHICLE_PATHS: Record<keyof VehicleCounts, ReactNode> = {
  motorcycle: (
    <>
      <circle cx="8" cy="17" r="5" />
      <circle cx="32" cy="17" r="5" />
      <path d="M8 17l6-7h9l4 7M14 10l-2-4H9M23 10l4-4h4M17 10h5" />
    </>
  ),
  car: (
    <>
      <path d="M4 17V12l6-1 4-5h12l5 5 5 1v5" />
      <path d="M8 17h-4M32 17h-17M36 17h-1M14 6l-1 5h18l-5-5" />
      <circle cx="11.5" cy="17" r="3" />
      <circle cx="28.5" cy="17" r="3" />
    </>
  ),
  bus: (
    <>
      <path d="M7 18H3V4h34v14h-4M14 18h12" />
      <path d="M3 11h34M12 4v7M21 4v7M30 4v7" />
      <circle cx="10.5" cy="18" r="3" />
      <circle cx="29.5" cy="18" r="3" />
    </>
  ),
  truck: (
    <>
      <path d="M6 18H3V5h21v13h-12M24 9h7l5 5v4h-1M28 18h-4" />
      <circle cx="9" cy="18" r="3" />
      <circle cx="31.5" cy="18" r="3" />
    </>
  ),
};

export function VehicleIcon({ kind, ...props }: IconProps & { kind: keyof VehicleCounts }) {
  return (
    <svg viewBox="0 0 40 24" aria-hidden="true" {...line} {...props}>
      {VEHICLE_PATHS[kind]}
    </svg>
  );
}

const icon = (d: string) =>
  function Icon(props: IconProps) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...line} {...props}>
        <path d={d} />
      </svg>
    );
  };

export const MapIcon = icon("M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15");
export const StepsIcon = icon("M4 6h16M4 12h10M4 18h13");
export const HelpIcon = icon("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01");
export const MenuIcon = icon("M4 7h16M4 12h16M4 17h16");
export const CloseIcon = icon("M6 6l12 12M18 6L6 18");
