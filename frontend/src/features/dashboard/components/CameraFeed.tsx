import { useEffect, useState } from "react";
import { DEMO_MODE } from "@/lib/api";
import { demoFrame } from "@/lib/demoMedia";

type CameraFeedProps = {
  cameraId: number;
  name: string;
  active: boolean;
  /** No detection for 2 minutes: the backend may still hold an old frame, so show none. */
  stale?: boolean;
  className?: string;
};

/*
 * The camera's live picture with the counted boxes drawn in, from the
 * backend's MJPEG stream (GET /api/public/cameras/:id/stream.mjpg): one
 * connection, each new frame swapped in place without flicker.
 */
export function CameraFeed({ cameraId, name, active, stale = false, className = "" }: CameraFeedProps) {
  const [broken, setBroken] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const src = !active || stale ? null : DEMO_MODE ? demoFrame(cameraId) : `/api/public/cameras/${cameraId}/stream.mjpg`;

  useEffect(() => setBroken(false), [src]);

  // A failed stream gets another try a minute later; the camera may be back by then.
  useEffect(() => {
    if (!broken) return;
    const id = window.setTimeout(() => {
      setBroken(false);
      setAttempt((n) => n + 1); // a new key remounts the <img>, so the browser asks again
    }, 60_000);
    return () => window.clearTimeout(id);
  }, [broken]);

  return (
    <div className={`relative aspect-video w-full overflow-hidden bg-surface-2 ${className}`}>
      {src && !broken ? (
        <img key={attempt} src={src} alt={`Gambar langsung kamera ${name}`} onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <p className="m-0 flex h-full items-center justify-center p-4 text-center text-small text-muted">
          {active ? "Kamera sedang tidak mengirim gambar" : "Kamera nonaktif, tidak ada gambar."}
        </p>
      )}
      {src && !broken ? (
        <span className="absolute top-2 right-2 flex items-center gap-1.5 bg-deep/85 px-2 py-0.5 text-small font-medium text-deep-ink">
          <span aria-hidden="true" className="size-2 rounded-full bg-[#e5484d]" />
          {DEMO_MODE ? "Contoh" : "Live"}
        </span>
      ) : null}
    </div>
  );
}
