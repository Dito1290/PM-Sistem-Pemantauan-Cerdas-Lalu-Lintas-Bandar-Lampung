import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { VehicleIcon } from "../landing/sections/icons";
import type { RideChoice, RideKind } from "./scene/Ride";

const NAMES: Record<RideKind, string> = { car: "mobil", motorcycle: "motor" };
const KINDS: RideKind[] = ["car", "motorcycle"];
const BUTTON = "flex min-h-11 cursor-pointer items-center justify-center gap-2 px-4 font-semibold focus-visible:outline-3 focus-visible:outline-gold";
const DARK = `${BUTTON} bg-deep text-deep-ink hover:bg-accent hover:text-accent-ink`;

/** Two buttons over the scene: sit in a car or on a motorcycle. */
export function RideStart({ onStart }: { onStart: (kind: RideKind) => void }) {
  return (
    <div className="flex justify-end gap-2">
      {KINDS.map((kind) => (
        <button key={kind} type="button" onClick={() => onStart(kind)} className={DARK}>
          <VehicleIcon kind={kind} className="size-6 text-gold" />
          Naik {NAMES[kind]}
        </button>
      ))}
    </div>
  );
}

/** Works while held down, with a finger, the mouse or the keyboard. */
function Pedal({ value, pedal, children }: { value: 1 | -1; pedal: RefObject<number>; children: ReactNode }) {
  const press = () => { pedal.current = value; };
  const release = () => { if (pedal.current === value) pedal.current = 0; };
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        press();
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") press(); }}
      onKeyUp={release}
      onBlur={release}
      onContextMenu={(e) => e.preventDefault()}
      className={`${BUTTON} flex-1 touch-none bg-surface-2 text-ink select-none hover:bg-accent hover:text-accent-ink active:bg-accent active:text-accent-ink`}
    >
      {children}
    </button>
  );
}

const PEDAL_KEYS: Record<string, 1 | -1> = { ArrowUp: 1, w: 1, W: 1, ArrowDown: -1, s: -1, S: -1 };

export function RideControls({ ride, place, pedal, speed, seen, onChange, onExit }: {
  ride: RideChoice;
  place: string;
  pedal: RefObject<number>;
  /** Written by the scene many times a second. */
  speed: RefObject<HTMLSpanElement | null>;
  seen: RefObject<HTMLSpanElement | null>;
  onChange: (kind: RideKind) => void;
  onExit: () => void;
}) {
  const exit = useRef<HTMLButtonElement>(null);
  const leave = useRef(onExit);
  useEffect(() => {
    leave.current = onExit;
  });

  useEffect(() => {
    exit.current?.focus({ preventScroll: true });
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") return leave.current();
      const value = PEDAL_KEYS[e.key];
      if (!value || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      pedal.current = value;
    };
    const up = (e: KeyboardEvent) => {
      if (PEDAL_KEYS[e.key] === pedal.current) pedal.current = 0;
    };
    const stop = () => { pedal.current = 0; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
      stop();
    };
  }, [pedal]);

  return (
    <div role="group" aria-label={`Naik ${NAMES[ride.kind]}`} className="absolute inset-x-3 bottom-3 z-10 bg-surface p-3 lg:inset-x-auto lg:bottom-6 lg:left-6 lg:w-[352px] lg:border lg:border-surface-2 lg:p-4">
      <div className="flex items-end justify-between gap-3">
        <p className="m-0 leading-tight">
          <span className="block font-semibold">Naik {NAMES[ride.kind]}</span>
          <span className="text-small text-muted">{place}</span>
        </p>
        <p className="m-0 text-small text-muted">
          <span ref={speed} className="text-[2rem] leading-none font-semibold text-ink tabular-nums">0</span> km/jam
        </p>
      </div>
      <p className="mt-1 mb-0 min-h-6 text-small font-semibold text-accent"><span ref={seen} /></p>
      <div className="mt-1 flex gap-2">
        <Pedal value={-1} pedal={pedal}>Rem</Pedal>
        <Pedal value={1} pedal={pedal}>Gas</Pedal>
      </div>
      <div className="mt-2 flex gap-2">
        {KINDS.map((kind) => (
          <button key={kind} type="button" onClick={() => onChange(kind)} aria-label={kind === ride.kind ? `Pindah ke ${NAMES[kind]} lain` : `Pindah ke ${NAMES[kind]}`} className={`${BUTTON} flex-1 bg-surface-2 px-2 text-ink hover:bg-accent hover:text-accent-ink`}>
            <VehicleIcon kind={kind} className="size-6" />
            {kind === ride.kind ? "Ganti" : kind === "car" ? "Mobil" : "Motor"}
          </button>
        ))}
        <button ref={exit} type="button" onClick={onExit} className={`${DARK} flex-1 px-2`}>Keluar</button>
      </div>
      <p className="mt-2 mb-0 text-small text-muted">
        Setir otomatis. Geser layar untuk menoleh<span className="max-lg:hidden">, tahan ↑ untuk gas, ↓ untuk rem</span>.
      </p>
    </div>
  );
}
