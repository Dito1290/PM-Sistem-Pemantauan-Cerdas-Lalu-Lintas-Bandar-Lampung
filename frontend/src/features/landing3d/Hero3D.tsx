import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { GoogleMapsLink } from "@/components/map/GoogleMapsLink";
import { DEMO_MODE } from "@/lib/api";
import { formatClock, formatDayTime, formatInteger } from "@/lib/format";
import { isFresh } from "@/lib/fresh";
import type { Theme } from "@/lib/theme";
import { useNow } from "@/lib/useNow";
import { CAMERAS, VEHICLE_LABELS, type CameraSample, type VehicleCounts } from "../landing/data/cameras";
import { usePublicCameras } from "../landing/hooks/usePublicCameras";
import { useSampleCounts } from "../landing/hooks/useSampleCounts";
import { CameraCard } from "../landing/sections/CameraHero";
import { VehicleIcon } from "../landing/sections/icons";
import { RideControls, RideStart } from "./RideControls";
import type { RideChoice, RideKind, RideReport } from "./scene/Ride";

// three.js is by far the heaviest part: the panel shows first.
const TrafficScene = lazy(() => import("./scene/TrafficScene"));

const HeroMap = lazy(() => import("../landing/sections/HeroMap"));

const KINDS: (keyof VehicleCounts)[] = ["motorcycle", "car", "bus", "truck"];
const total = (c: VehicleCounts) => c.car + c.motorcycle + c.bus + c.truck;
/** Cameras per place in the 3D scene; the scene itself (scene/sites.ts) loads later. */
const CCTV_COUNT: Record<number, number> = { 1: 2, 2: 6, 3: 4 };
/** A few vehicles when there is no number to follow; the caption says so. */
const QUIET: VehicleCounts = { car: 5, motorcycle: 7, bus: 1, truck: 1 };

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

function hasWebGL() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

/** Without WebGL, or if the scene fails: a still street photo in its place. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? <StillPhoto /> : this.props.children;
  }
}

const StillPhoto = () => <img src="/brand/jalan-cctv-1280.webp" alt="" className="h-full w-full object-cover" />;

export function Hero3D({ theme }: { theme: Theme }) {
  const [activeId, setActiveId] = useState(CAMERAS[CAMERAS.length - 1].id);
  const camera = CAMERAS.find((c) => c.id === activeId) ?? CAMERAS[0];
  const live = usePublicCameras();
  const liveOf = (c: CameraSample) => live?.get(c.code) ?? live?.get(c.name);
  const samples = useSampleCounts(CAMERAS);
  const now = useNow(10_000);
  const activeOf = (c: CameraSample) => DEMO_MODE || isFresh(liveOf(c)?.timestamp, now);
  // Same rule as the 2D page: sample numbers only in demo mode, otherwise fresh numbers or none.
  const countsOf = (c: CameraSample) => (samples ? samples.get(c.id) ?? null : activeOf(c) ? liveOf(c)?.counts ?? null : null);
  const counts = countsOf(camera);
  const real = liveOf(camera);
  const pending = live === null;

  const wide = useMedia("(min-width: 1024px)");
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const [webgl] = useState(hasWebGL);
  // The real camera when it sends pictures; otherwise the view from the pole in the 3D scene.
  const realPicture = !DEMO_MODE && activeOf(camera) && Boolean(real?.hasFrame);
  const [cctv, setCctv] = useState<HTMLCanvasElement | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const choose = (id: number) => {
    setActiveId(id);
    setFocus(null);
    setRide(null);
  };
  const [ride, setRide] = useState<RideChoice | null>(null);
  const pedal = useRef(0);
  const speed = useRef<HTMLSpanElement>(null);
  const seen = useRef<HTMLSpanElement>(null);
  const [showSpeed] = useState(() => ((kmh, way) => {
    const text = String(Math.round(kmh));
    if (speed.current && speed.current.textContent !== text) speed.current.textContent = text;
    const note = way ? `Terpindai CCTV, ${way.toUpperCase()}` : "";
    if (seen.current && seen.current.textContent !== note) seen.current.textContent = note;
  }) satisfies RideReport as RideReport);
  const start = (kind: RideKind) => setRide((r) => ({ kind, turn: (r?.turn ?? 0) + 1 }));
  const views = CCTV_COUNT[activeId];
  // Written straight into the page: several scans a second should not re-render the hero.
  const scanned = useRef<HTMLSpanElement>(null);
  const [showScanned] = useState(() => (n: number) => {
    if (scanned.current) scanned.current.textContent = formatInteger(n);
  });

  // Nothing lies over this map, so nothing to keep clear of.
  const [covers] = useState(() => ({ panel: { current: null }, card: { current: null } }));

  // On a phone the panel lies along the bottom; its real height keeps the place centred above it.
  const panel = useRef<HTMLDivElement>(null);
  const [panelHeight, setPanelHeight] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setPanelHeight(Math.round(entry.borderBoxSize[0].blockSize)));
    observer.observe(panel.current!);
    return () => observer.disconnect();
  }, []);

  const stage = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);

  // While the first answer is on its way the road stays empty instead of showing an invented crowd.
  const shown = new Map(pending ? [] : CAMERAS.map((c) => [c.id, countsOf(c) ?? QUIET]));
  const seenAt = real?.timestamp;
  const status = DEMO_MODE
    ? "Angka contoh"
    : pending
      ? "Memuat data kamera…"
      : !seenAt
        ? "Belum ada data dari kamera ini"
        : activeOf(camera)
          ? `Terlihat pukul ${formatClock(seenAt)} WIB`
          : `Terakhir terlihat ${formatDayTime(seenAt)} WIB`;
  const caption = pending
    ? "Memuat data kamera…"
    : DEMO_MODE
      ? "Visualisasi dari angka contoh"
      : counts
        ? "Visualisasi dari jumlah terbaru, bukan posisi asli"
        : "Ilustrasi. Kamera ini belum mengirim data";

  return (
    <>
    <section aria-labelledby="hero-judul" className="bg-ground">
      {/* The place fills everything under the header; the panel and the camera picture float on it. */}
      <div className="relative">
        <div ref={stage} className="relative h-[calc(100svh-68px)] min-h-[600px] overflow-hidden">
          {webgl ? (
            <SceneBoundary>
              <Suspense fallback={null}>
                <TrafficScene
                  activeId={activeId}
                  counts={shown}
                  theme={theme}
                  coveredLeft={wide && !ride ? 290 : 0}
                  coveredBottom={ride ? (wide ? 0 : 234) : wide ? 90 : panelHeight}
                  paused={!visible}
                  still={still}
                  light={!wide}
                  onScanned={showScanned}
                  cctv={cctv}
                  cctvName={camera.name}
                  cctvFocus={focus}
                  ride={ride}
                  pedal={pedal}
                  onSpeed={showSpeed}
                />
              </Suspense>
            </SceneBoundary>
          ) : (
            <StillPhoto />
          )}
          {webgl ? (
            <div className="pointer-events-none absolute top-3 right-3 left-3 flex flex-col items-end gap-2 lg:top-6 lg:right-6">
            <p className="m-0 text-right text-small">
              <span className="inline-block bg-deep px-3 py-1.5 text-left text-deep-ink">
                {caption}
                <span aria-hidden="true" className="tabular-nums">
                  {" · "}
                  <span ref={scanned} className="text-gold">0</span> terpindai
                </span>
              </span>
            </p>
            {/* A ride is all movement: not offered to those who asked for less of it. */}
            {ride || still || pending ? null : <div className="pointer-events-auto"><RideStart onStart={start} /></div>}
            </div>
          ) : null}

          {ride ? <RideControls ride={ride} place={camera.name} pedal={pedal} speed={speed} seen={seen} onChange={start} onExit={() => setRide(null)} /> : null}

          <div
            ref={panel}
            hidden={ride !== null}
            className="absolute inset-x-0 bottom-0 z-10 bg-surface p-4 lg:inset-x-auto lg:top-6 lg:bottom-auto lg:left-6 lg:w-[352px] lg:border lg:border-surface-2 lg:p-6"
          >
            <h1 id="hero-judul" className="text-[1.5rem] lg:text-[2.25rem]">
              Mau lihat jalan yang mana?
            </h1>

            <fieldset className="mt-3 flex flex-col lg:mt-5">
              <legend className="sr-only">Pilih kamera</legend>
              {CAMERAS.map((c) => {
                const n = countsOf(c);
                return (
                  <label
                    key={c.id}
                    className="flex min-h-12 cursor-pointer items-center gap-3 border-t border-surface-2 px-3 py-1.5 hover:bg-surface-2 has-checked:bg-accent has-checked:text-accent-ink has-focus-visible:outline-3 lg:min-h-[60px]"
                  >
                    <input
                      type="radio"
                      name="kamera"
                      value={c.id}
                      checked={c.id === activeId}
                      onChange={() => choose(c.id)}
                      className="peer sr-only"
                    />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block font-semibold">{c.name}</span>
                      <span className="hidden text-small opacity-80 lg:block">{c.area}</span>
                    </span>
                    <span className="text-[1.5rem] font-semibold tabular-nums" aria-label={n ? `${total(n)} kendaraan` : "belum ada data"}>
                      {n ? formatInteger(total(n)) : "–"}
                    </span>
                  </label>
                );
              })}
            </fieldset>

            <div className="border-t border-surface-2 pt-3 lg:pt-4" aria-live="polite">
              <dl className="m-0 grid grid-cols-4">
                {KINDS.map((kind) => (
                  <div key={kind} className="flex flex-col items-center">
                    <dt className="order-last text-small text-muted">{VEHICLE_LABELS[kind].toLowerCase()}</dt>
                    <dd className="m-0 flex flex-col items-center text-[1.375rem] leading-tight font-semibold tabular-nums">
                      <VehicleIcon kind={kind} className="size-6 text-accent" />
                      {counts ? formatInteger(counts[kind]) : "–"}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 mb-0 text-center text-small text-muted lg:mt-3">{status}</p>
            </div>

            <Link to={`/masuk?kamera=${real?.id ?? camera.id}`} className="btn btn-primary mt-4 w-full max-lg:hidden">
              Masuk untuk memantau
            </Link>
          </div>
        </div>

        <div className="py-4 lg:contents">
          {realPicture || pending || !webgl ? (
            <CameraCard camera={camera} live={real} active={activeOf(camera)} pending={pending} />
          ) : (
            <figure className="page-x relative z-10 m-0 lg:absolute lg:right-6 lg:bottom-6 lg:w-[352px] lg:border lg:border-surface-2 lg:bg-surface lg:p-2">
              <div className="relative">
              <canvas
                ref={setCctv}
                width={640}
                height={360}
                role="img"
                aria-label={`Simulasi pandangan CCTV ${camera.name} dari adegan 3D`}
                className="block aspect-video w-full bg-surface-2"
              />
              {/* Over the picture: one button per camera, or one to go back. */}
              <div className={`absolute inset-0 grid ${focus !== null ? "" : views > 4 ? "grid-cols-3" : "grid-cols-2"}`}>
                {focus === null ? (
                  Array.from({ length: views }, (_, i) => (
                    <button key={i} type="button" aria-label={`Perbesar kamera ${i + 1}`} onClick={() => setFocus(i)} className="cursor-zoom-in hover:outline-2 hover:-outline-offset-2 hover:outline-gold focus-visible:-outline-offset-4 focus-visible:outline-gold" />
                  ))
                ) : (
                  <button type="button" aria-label="Tampilkan semua kamera" onClick={() => setFocus(null)} className="cursor-zoom-out focus-visible:-outline-offset-4 focus-visible:outline-gold" />
                )}
              </div>
              </div>
              <figcaption className="mt-2 text-small">
                <span className="font-semibold">{camera.name}</span>
                <span className="text-muted"> · simulasi {focus === null ? `${views} kamera` : `kamera ${focus + 1}, klik untuk semua`}</span>
                <div>
                  <GoogleMapsLink name={camera.name} lat={camera.lat} lng={camera.lng} />
                </div>
              </figcaption>
            </figure>
          )}
        </div>
      </div>
    </section>

    <section id="peta" aria-labelledby="peta-judul" className="grid scroll-mt-[68px] bg-surface lg:grid-cols-[5fr_7fr]">
      <div className="page-x flex flex-col justify-center py-10 lg:py-16">
        <h2 id="peta-judul" className="text-head">Letak kamera di kota</h2>
        <p className="mt-4 max-w-[40ch] text-lead font-semibold">{camera.name}</p>
        <p className="mt-2 max-w-[44ch] text-muted">{camera.description}</p>
      </div>
      <div className="relative isolate h-[340px] bg-surface-2 lg:h-[480px]">
        <Suspense fallback={null}>
          <HeroMap camera={camera} onSelect={choose} covers={covers} />
        </Suspense>
      </div>
    </section>
    </>
  );
}
