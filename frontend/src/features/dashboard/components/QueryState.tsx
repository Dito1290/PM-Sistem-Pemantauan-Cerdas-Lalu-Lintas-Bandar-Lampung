import { ApiError } from "@/lib/api";

/** Plain-text loading line; the dashboard never shows placeholder bars. */
export function Loading({ children }: { children: string }) {
  return (
    <p role="status" className="py-6 text-muted">
      {children}
    </p>
  );
}

/** The server's own message, and a way to try again. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message = error instanceof ApiError ? error.message : "Data tidak dapat dimuat.";
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-4 bg-surface px-5 py-4">
      <p>{message}</p>
      <button type="button" className="btn btn-quiet" onClick={onRetry}>
        Coba lagi
      </button>
    </div>
  );
}
