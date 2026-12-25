import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { Siger } from "@/components/siger/Siger";
import { formatClock, formatDayTime, formatLongDate } from "@/lib/format";
import { isFresh } from "@/lib/fresh";
import { useNow } from "@/lib/useNow";
import { CameraFeed } from "../components/CameraFeed";
import { LoadError, Loading } from "../components/QueryState";
import { Sparkline } from "../components/Sparkline";
import { VehicleBars } from "../components/VehicleBars";
import { isCrowded, useLive } from "../live/LiveProvider";
import { useSummary } from "../queries";
import { streetName } from "@/features/landing/data/cameras";

/*
 * The wall screen of the control room: every active camera side by side.
 * Drawn over the whole page (header included) through a portal, so a
 * transformed ancestor cannot pin it to the content area. Left and right
 * arrows move focus between cameras (one tab stop for the group).
 */
export function ControlRoomPage() {
  const summary = useSummary();
  const { latest, history, alert } = useLive();
  const now = useNow();
  const [fullscreen, setFullscreen] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  const cards = useRef<(HTMLAnchorElement | null)[]>([]);

  const cameras = (summary.data?.per_camera ?? []).filter((c) => c.status === "active");
  const count = cameras.length;
  const tabStop = Math.min(focusIndex, Math.max(0, count - 1));

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };

  // F fills the screen from anywhere but a form field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("input, select, textarea")) return;
      if (event.key.toLowerCase() === "f" && !event.ctrlKey && !event.metaKey && !event.altKey) toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onArrow = (event: ReactKeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step || count < 2) return;
    event.preventDefault();
    const next = (tabStop + step + count) % count;
    setFocusIndex(next);
    cards.current[next]?.focus();
  };

  const screen = (
    <div className="fixed inset-0 z-50 flex flex-col overflow-auto bg-field text-field-ink">
      <div className="page-x flex flex-wrap items-center gap-x-6 gap-y-2 bg-deep py-3 text-deep-ink">
        <Link to="/dasbor" className="flex items-center gap-2.5 text-lead font-medium tracking-[-0.04em]">
          <Siger className="h-auto w-8" />
          CitySight
        </Link>
        <span className="opacity-75">Ruang kendali</span>
        <div className="ml-auto flex flex-wrap items-center gap-x-2">
          <button type="button" className="btn-text" onClick={toggleFullscreen}>
            {fullscreen ? "Keluar layar penuh" : "Layar penuh"}
          </button>
          <Link to="/dasbor" className="btn-text inline-flex items-center">
            Tutup
          </Link>
        </div>
      </div>

      {summary.isPending ? (
        <div className="page-x">
          <Loading>Memuat kamera…</Loading>
        </div>
      ) : summary.isError ? (
        <div className="page-x py-10 text-ink">
          <LoadError error={summary.error} onRetry={() => summary.refetch()} />
        </div>
      ) : count === 0 ? (
        <div className="page-x flex flex-1 items-center">
          <p className="text-head">Belum ada kamera aktif.</p>
        </div>
      ) : (
        <ul
          aria-label="Kamera aktif"
          onKeyDown={onArrow}
          className="page-x m-0 grid flex-1 list-none grid-cols-1 content-start gap-x-8 gap-y-12 py-8 lg:grid-cols-3"
        >
          {cameras.map((camera, i) => {
            const last = latest[camera.id] ?? camera.latest_detection;
            // Older than 2 minutes is not "now": no number, only when it was last seen.
            const frame = last && isFresh(last.timestamp, now) ? last : null;
            const crowded = isCrowded(frame?.total_vehicle, alert);
            return (
              <li key={camera.id}>
                <Link
                  ref={(el) => {
                    cards.current[i] = el;
                  }}
                  to={`/dasbor/kamera/${camera.id}`}
                  tabIndex={i === tabStop ? 0 : -1}
                  onFocus={() => setFocusIndex(i)}
                  aria-label={`${streetName(camera.name)}, ${frame?.total_vehicle ?? "belum ada"} kendaraan terlihat saat ini${crowded ? ", padat" : ""}. Buka detail kamera`}
                  className="flex h-full flex-col gap-5 p-2 outline-offset-4"
                >
                  <div>
                    <h2 className="text-[clamp(1.75rem,2.6vw,2.75rem)] leading-tight">
                      {streetName(camera.name)}
                      {streetName(camera.name) !== camera.name ? <span className="ml-3 align-middle text-small font-normal tracking-normal opacity-70">{camera.name}</span> : null}
                    </h2>
                    <p className="mt-1 mb-0 opacity-80">{camera.location}</p>
                  </div>
                  <CameraFeed cameraId={camera.id} name={streetName(camera.name)} active stale={!frame} />
                  <p className="m-0 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span className="text-[clamp(4rem,7vw,8rem)] leading-[0.8] font-medium tracking-[-0.05em]" style={{ fontVariantNumeric: "tabular-nums" }}>
                      {frame ? <AnimatedNumber value={frame.total_vehicle} /> : "–"}
                    </span>
                    <span className="max-w-[12ch] text-lead leading-tight">kendaraan terlihat saat ini</span>
                  </p>
                  {!frame ? (
                    <p className="m-0 -mt-2">{last ? `Terakhir terlihat ${formatDayTime(last.timestamp)} WIB` : "Belum ada frame"}</p>
                  ) : null}
                  {crowded ? (
                    <p className="m-0 self-start bg-deep px-3 py-1 font-medium text-deep-ink">Padat · batas {alert.threshold} kendaraan per frame</p>
                  ) : null}
                  <VehicleBars counts={frame} />
                  <div className="mt-auto">
                    <p className="m-0 mb-2 text-small">60 detik terakhir</p>
                    <Sparkline points={history[camera.id]} threshold={alert.threshold} height={56} label={`Kendaraan per frame di ${streetName(camera.name)}, 60 detik terakhir`} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className="page-x m-0 flex flex-wrap justify-between gap-x-6 bg-deep py-3 text-deep-ink">
        <span className="text-lead font-medium" style={{ fontVariantNumeric: "tabular-nums" }}>
          {formatClock(now)} WIB
        </span>
        <span>{formatLongDate(now)}</span>
        <span className="hidden text-small opacity-75 md:inline">Tombol: ← → pindah kamera · F layar penuh</span>
      </p>
    </div>
  );

  return createPortal(screen, document.body);
}
