import type { StreamConnection, StreamStateName } from "@/lib/api";

/*
 * Status colours are reserved for state and always come with a word, never
 * colour alone: good (green), waiting (amber), stopped or unknown (grey).
 */

type Tone = "good" | "waiting" | "idle";

const DOT: Record<Tone, string> = {
  good: "bg-[#2f7d32]",
  waiting: "bg-[#b26a00]",
  idle: "bg-[#8a8484]",
};

/** `beat` changes on every live event; each change sends one ring out of the dot. */
function Status({ tone, beat, labelClassName, children }: { tone: Tone; beat?: number | null; labelClassName?: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden="true" className={`relative inline-block size-2.5 shrink-0 rounded-full ${DOT[tone]}`}>
        {beat ? <span key={beat} className={`pulse-ring ${DOT[tone]}`} /> : null}
      </span>
      {labelClassName ? <span className={labelClassName}>{children}</span> : children}
    </span>
  );
}

const STREAM: Record<StreamStateName, [Tone, string]> = {
  online: ["good", "Online"],
  connecting: ["waiting", "Menyambung"],
  reconnecting: ["waiting", "Menyambung ulang"],
  offline: ["idle", "Offline"],
  stopped: ["idle", "Dihentikan"],
  unknown: ["idle", "Tidak diketahui"],
};

/** The camera's video stream, as the ingest worker last reported it. */
export function StreamStatus({ state }: { state: StreamStateName | undefined }) {
  const [tone, label] = STREAM[state ?? "unknown"];
  return <Status tone={tone}>{label}</Status>;
}

const CONNECTION: Record<StreamConnection | "idle", [Tone, string]> = {
  open: ["good", "Data langsung"],
  connecting: ["waiting", "Menyambung"],
  reconnecting: ["waiting", "Menyambung ulang"],
  closed: ["idle", "Terputus"],
  idle: ["idle", "Belum tersambung"],
};

/**
 * This browser's live feed from the server. `labelClassName` can hide the word
 * visually (e.g. "max-sm:sr-only") while screen readers still hear it.
 */
export function ConnectionStatus({ connection, beat, labelClassName }: { connection: StreamConnection | "idle"; beat?: number | null; labelClassName?: string }) {
  const [tone, label] = CONNECTION[connection];
  return (
    <Status tone={tone} beat={connection === "open" ? beat : null} labelClassName={labelClassName}>
      {label}
    </Status>
  );
}
