import { lazy, Suspense, useEffect, useMemo, useRef, useState, type Ref } from "react";
import { Link } from "react-router-dom";
import { DEMO_MODE } from "@/lib/api";
import { demoFrame } from "@/lib/demoMedia";
import { formatClock, formatInteger } from "@/lib/format";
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
  const samples = useSampleCounts(CAMERAS);
  // Demo mode shows sample numbers; a real backend shows its numbers or nothing.
  const countsOf = (c: CameraSample) => (samples ? samples.get(c.id) ?? null : live.get(c.code)?.counts ?? null);
  const counts = countsOf(camera);
  const real = live.get(camera.code);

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

          <Link to={`/masuk?kamera=${camera.id}`} className="btn btn-primary mt-5 w-full">
            Masuk untuk memantau
          </Link>
        </div>

        <CameraCard ref={card} camera={camera} live={real} />

        <div className="relative isolate h-[320px] bg-surface-2 lg:absolute lg:inset-0 lg:h-auto">
          <Suspense fallback={null}>
            <HeroMap camera={camera} onSelect={setActiveId} covers={covers} />
          </Suspense>
        </div>
      </div>

      <Counts camera={camera} counts={counts} timestamp={real?.counts ? real.timestamp : null} />
    </section>
  );
}

/** The selected camera's picture: bottom right over the map on a desktop, under the choices on a phone. */
function CameraCard({ ref, camera, live }: { ref: Ref<HTMLElement>; camera: CameraSample; live?: PublicCamera }) {
  const [broken, setBroken] = useState(false);
  // MJPEG: one connection, the server pushes each frame and the browser swaps them without flicker.
  const src = DEMO_MODE ? demoFrame(camera.id) : live?.hasFrame ? `/api/public/cameras/${live.id}/stream.mjpg` : null;
  useEffect(() => setBroken(false), [src]);

  return (
    <figure
      ref={ref}
      aria-live="polite"
      className="page-x relative z-10 m-0 lg:absolute lg:right-6 lg:bottom-10 lg:w-[320px] lg:border lg:border-surface-2 lg:bg-surface lg:p-2"
    >
      {src && !broken ? (
        <img src={src} alt={`Gambar terbaru ${camera.name}`} onError={() => setBroken(true)} className="aspect-video w-full bg-surface-2 object-cover" />
      ) : (
        <div className="grid aspect-video w-full place-items-center bg-surface-2 p-4 text-center text-small text-muted">
          {live ? "Menunggu gambar berikutnya dari kamera…" : "Belum ada gambar dari kamera ini."}
        </div>
      )}
      <figcaption className="mt-2 text-small">
        <span className="font-semibold">{camera.name}</span>
        <span className="text-muted">{DEMO_MODE ? " · foto contoh, bukan gambar kamera" : " · langsung"}</span>
      </figcaption>
    </figure>
  );
}

function Counts({ camera, counts, timestamp }: { camera: CameraSample; counts: VehicleCounts | null; timestamp: string | null }) {
  return (
    <div className="grid grid-cols-2 border-t border-surface-2 lg:grid-cols-[1.25fr_repeat(4,1fr)]" aria-live="polite">
      <div className="page-x col-span-2 py-4 lg:col-span-1 lg:py-5">
        <p className="m-0 font-semibold">{camera.name}</p>
        <p className="m-0 text-small text-muted">
          {!counts ? "Belum ada data dari kamera ini." : DEMO_MODE ? "Terlihat saat ini, angka contoh" : timestamp ? `Terlihat pukul ${formatClock(timestamp)} WIB` : "Terlihat saat ini"}
        </p>
      </div>
      {counts
        ? KINDS.map((kind) => (
            <div key={kind} className="flex items-center gap-3 border-t border-surface-2 px-4 py-4 odd:border-l lg:border-t-0 lg:border-l lg:px-6 lg:py-5">
              <VehicleIcon kind={kind} className="h-7 w-12 shrink-0 text-accent" />
              <p className="m-0 leading-tight">
                <span className="block text-[1.75rem] font-semibold tabular-nums">{formatInteger(counts[kind])}</span>
                <span className="text-small text-muted">{VEHICLE_LABELS[kind].toLowerCase()}</span>
              </p>
            </div>
          ))
        : null}
    </div>
  );
}
