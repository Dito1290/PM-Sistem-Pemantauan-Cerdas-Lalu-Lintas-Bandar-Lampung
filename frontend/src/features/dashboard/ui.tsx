import type { ReactNode } from "react";
import type { ApiError } from "@/lib/api";
import { STREAM_LABELS, type StreamState } from "@/lib/types";

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h1 className="text-[2.5rem] lg:text-[3.25rem]">{title}</h1>
      {children}
    </div>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lead tracking-[-0.03em]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ErrorNote({ error, onRetry }: { error: ApiError | null; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <p role="alert" className="m-0 flex flex-wrap items-center gap-3 bg-deep px-4 py-3 text-deep-ink">
      <span>{error.message}</span>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="underline underline-offset-4">
          Coba lagi
        </button>
      ) : null}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="m-0 bg-surface px-4 py-6 text-muted">{children}</p>;
}

// Status always pairs its colour with a word, never colour alone.
const STREAM_TONE: Record<StreamState, string> = {
  online: "bg-ink text-accent-ink",
  connecting: "bg-surface-2 text-ink",
  reconnecting: "bg-surface-2 text-ink",
  offline: "bg-deep text-deep-ink",
  stopped: "bg-surface-2 text-muted",
  unknown: "bg-surface-2 text-muted",
};

export function StreamBadge({ state }: { state: StreamState }) {
  return <Badge tone={STREAM_TONE[state] ?? STREAM_TONE.unknown}>{STREAM_LABELS[state] ?? state}</Badge>;
}

export function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`inline-block px-2 py-0.5 text-small font-medium whitespace-nowrap ${tone}`}>{children}</span>;
}

/** Plain select styled like the rest of the dashboard, with a visible label. */
export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="grid gap-1 text-small">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="field py-2 text-body">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export const button = "bg-ink px-4 py-2 text-accent-ink transition-transform active:translate-y-px disabled:opacity-50";
export const buttonQuiet = "bg-surface-2 px-4 py-2 text-ink transition-colors hover:bg-surface active:translate-y-px disabled:opacity-50";
