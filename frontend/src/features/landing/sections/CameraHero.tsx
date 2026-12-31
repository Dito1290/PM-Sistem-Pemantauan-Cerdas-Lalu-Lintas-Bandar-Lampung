import { lazy, Suspense, useEffect, useMemo, useRef, useState, type Ref } from "react";
import { Link } from "react-router-dom";
import { GoogleMapsLink } from "@/components/map/GoogleMapsLink";
import { DEMO_MODE } from "@/lib/api";
import { demoFrame } from "@/lib/demoMedia";
import { formatClock, formatDayTime, formatInteger } from "@/lib/format";
import { isFresh } from "@/lib/fresh";
import { useNow } from "@/lib/useNow";
import { CAMERAS, VEHICLE_LABELS, type CameraSample, type VehicleCounts } from "../data/cameras";
import { usePublicCameras, type PublicCamera } from "../hooks/usePublicCameras";
import { useSampleCounts } from "../hooks/useSampleCounts";
import { VehicleIcon } from "./icons";

// Leaflet is the heaviest part of the page: load it after the panel shows.
const HeroMap = lazy(() => import("./HeroMap"));

const KINDS: (keyof VehicleCounts)[] = ["motorcycle", "car", "bus", "truck"];
const total = (c: VehicleCounts) => c.car + c.motorcycle + c.bus + c.truck;

export function CameraHero() {
  const [activeId, setActiveId] = useState(CAMERAS[CAMERAS.length - 1].id);
  const camera = CAMERAS.find((c) => c.id === activeId) ?? CAMERAS[0];
  const live = usePublicCameras();
  // An installation names its cameras by code ("CAM-01") or by place ("Tugu Adipura"): accept both.
  const liveOf = (c: CameraSample) => live?.get(c.code) ?? live?.get(c.name);
  const samples = useSampleCounts(CAMERAS);
  // Re-checks staleness when the poll brings nothing new.
  const now = useNow(10_000);
  // Active = a detection from the last 2 minutes. Demo cameras are always active.
  const activeOf = (c: CameraSample) => DEMO_MODE || isFresh(liveOf(c)?.timestamp, now);
  // Demo mode shows sample numbers; a real backend shows fresh numbers or nothing.
  const countsOf = (c: CameraSample) => (samples ? samples.get(c.id) ?? null : activeOf(c) ? liveOf(c)?.counts ?? null : null);
  const counts = countsOf(camera);
  const real = liveOf(camera);
  const pending = live === null;
  const active = activeOf(camera);

  const panel = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const covers = useMemo(() => ({ panel, card }), []);

  return (
    <section id="peta" aria-labelledby="peta-judul" className="scroll-mt-[68px] bg-surface">
      <div className="relative flex flex-col gap-4 pb-4 lg:min-h-[calc(100svh-68px-6rem)] lg:p-6">
        <div ref={panel} className="page-x relative z-10 bg-surface pt-6 lg:w-[420px] lg:border lg:border-surface-2 lg:p-7">
          <h1 id="peta-judul" className="text-[clamp(2rem,1.5rem+1.4vw,2.75rem)]">
            Mau lihat jalan yang mana?
          </h1>
          <p className="mt-3 text-muted">Pilih kamera untuk melihat kepadatannya sekarang.</p>

          <fieldset className="mt-5 flex flex-col gap-2">
            <legend className="sr-only">Pilih kamera</legend>
            {CAMERAS.map((c) => {
              const n = countsOf(c);
              return (
                <label
                  key={c.id}
                  className="flex min-h-[72px] cursor-pointer items-center gap-4 border border-surface-2 px-4 py-3 hover:border-muted has-checked:border-accent has-checked:outline has-checked:outline-accent"
                >
                  <input
                    type="radio"
                    name="kamera"
                    value={c.id}
                    checked={c.id === activeId}
                    onChange={() => setActiveId(c.id)}
                    className="size-5 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{c.name}</span>
                    <span className="block text-small text-muted">{c.area}</span>
                  </span>
                  <span className="text-[1.75rem] font-semibold tabular-nums" aria-label={n ? `${total(n)} kendaraan` : "belum ada data"}>
                    {n ? formatInteger(total(n)) : "–"}
                  </span>
                </label>
              );
            })}
          </fieldset>

          <Link to={`/masuk?kamera=${real?.id ?? camera.id}`} className="btn btn-primary mt-5 w-full">
            Masuk untuk memantau
          </Link>
        </div>

        <CameraCard ref={card} camera={camera} live={real} active={active} pending={pending} />

        <div className="relative isolate h-[320px] bg-surface-2 lg:absolute lg:inset-0 lg:h-auto">
          <Suspense fallback={null}>
            <HeroMap camera={camera} onSelect={setActiveId} covers={covers} />
          </Suspense>
        </div>
      </div>

      <Counts camera={camera} counts={counts} timestamp={real?.timestamp ?? null} active={active} pending={pending} />
    </section>
  );
}

/** The selected camera's picture: bottom right over the map on a desktop, under the choices on a phone. */
export function CameraCard({
  ref,
  camera,
  live,
  active,
  pending,
}: {
  ref?: Ref<HTMLElement>;
  camera: CameraSample;
  live?: PublicCamera;
  active: boolean;
  pending: boolean;
}) {
  // MJPEG: one connection, the server pushes each frame and the browser swaps them without flicker.
  const src = DEMO_MODE ? demoFrame(camera.id) : active && live?.hasFrame ? `/api/public/cameras/${live.id}/stream.mjpg` : null;
  // Status belongs to one src: a new camera drops the old picture at once and shows "loading" until its first frame.
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // Coming back to a camera reopens its stream: "loading" again until the first frame.
  const [shown, setShown] = useState(src);
  if (shown !== src) {
    setShown(src);
    setLoaded(null);
  }
  const state = src && failed === src ? "broken" : src && loaded === src ? "ready" : "loading";
  // A failed stream gets another try after 30 s; the camera may be back by then.
  useEffect(() => {
    if (!failed) return;
    const id = window.setTimeout(() => setFailed(null), 30_000);
    return () => window.clearTimeout(id);
  }, [failed]);

  return (
    <figure
      ref={ref}
      aria-live="polite"
      className="page-x relative z-10 m-0 lg:absolute lg:right-6 lg:bottom-10 lg:w-[320px] lg:border lg:border-surface-2 lg:bg-surface lg:p-2"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-surface-2">
        {src && state !== "broken" ? (
          <img
            key={src}
            src={src}
            alt={`Gambar terbaru ${camera.name}`}
            onLoad={() => setLoaded(src)}
            onError={() => setFailed(src)}
            className={`h-full w-full object-cover ${state === "ready" ? "" : "invisible"}`}
          />
        ) : null}
        {!src || state !== "ready" ? (
          <p className="absolute inset-0 m-0 grid place-items-center p-4 text-center text-small text-muted">
            {pending || (src && state === "loading") ? "Memuat gambar kamera…" : "Kamera sedang tidak mengirim gambar"}
          </p>
        ) : null}
      </div>
      <figcaption className="mt-2 text-small">
        <span className="font-semibold">{camera.name}</span>
        <span className="text-muted">{DEMO_MODE ? " · foto contoh, bukan gambar kamera" : pending ? "" : active ? " · diperbarui beberapa detik sekali" : " · tidak aktif"}</span>
        <div>
          <GoogleMapsLink name={camera.name} lat={camera.lat} lng={camera.lng} />
        </div>
      </figcaption>
    </figure>
  );
}

function Counts({
  camera,
  counts,
  timestamp,
  active,
  pending,
}: {
  camera: CameraSample;
  counts: VehicleCounts | null;
  timestamp: string | null;
  active: boolean;
  pending: boolean;
}) {
  const status = DEMO_MODE
    ? "Terlihat saat ini, angka contoh"
    : pending
      ? "Memuat data kamera…"
      : active && timestamp
      ? `Terlihat pukul ${formatClock(timestamp)} WIB`
      : timestamp
        ? `Terakhir terlihat ${formatDayTime(timestamp)} WIB`
        : "Belum ada data dari kamera ini.";
  return (
    <div className="grid grid-cols-2 border-t border-surface-2 lg:grid-cols-[1.25fr_repeat(4,1fr)]" aria-live="polite">
      <div className="page-x col-span-2 py-4 lg:col-span-1 lg:py-5">
        <p className="m-0 font-semibold">{camera.name}</p>
        <p className="m-0 text-small text-muted">{status}</p>
      </div>
      {KINDS.map((kind) => (
        <div key={kind} className="flex items-center gap-3 border-t border-surface-2 px-4 py-4 odd:border-l lg:border-t-0 lg:border-l lg:px-6 lg:py-5">
          <VehicleIcon kind={kind} className="size-9 shrink-0 text-accent" />
          <p className="m-0 leading-tight">
            <span className="block text-[1.75rem] font-semibold tabular-nums">{counts ? formatInteger(counts[kind]) : "–"}</span>
            <span className="text-small text-muted">{VEHICLE_LABELS[kind].toLowerCase()}</span>
          </p>
        </div>
      ))}
    </div>
  );
}
