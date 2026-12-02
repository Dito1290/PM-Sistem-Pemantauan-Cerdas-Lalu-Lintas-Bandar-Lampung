import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { Siger } from "@/components/siger/Siger";
import { SigerPhoto } from "@/components/siger/SigerPhoto";
import type { SummaryCamera } from "@/lib/api";
import { formatClock, formatLongDate } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { LoadError, Loading } from "../components/QueryState";
import { Sparkline } from "../components/Sparkline";
import { VehicleBars } from "../components/VehicleBars";
import { isCrowded, useLive } from "../live/LiveProvider";
import { useSummary } from "../queries";

const EASE = [0.22, 1, 0.36, 1] as const;
const INTERVALS = [10, 15, 30, 60];

/*
 * The wall screen of the control room: one camera at a time, large enough to
 * read across the room, turning to the next active camera on a timer. Drawn
 * over the whole page (header included) through a portal, so a transformed
 * ancestor cannot pin it to the content area.
 */
export function ControlRoomPage() {
  const summary = useSummary();
  const { latest, history, alert } = useLive();
  const now = useNow();
  const [index, setIndex] = useState(0);
  const [seconds, setSeconds] = useState(15);
  const [paused, setPaused] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [turnStartedAt, setTurnStartedAt] = useState(() => Date.now());

  const cameras = (summary.data?.per_camera ?? []).filter((c) => c.status === "active");
  const count = cameras.length;
  const current: SummaryCamera | undefined = cameras[index % Math.max(1, count)];

  const go = (step: number) => {
    setIndex((i) => (i + step + count) % Math.max(1, count));
    setTurnStartedAt(Date.now());
  };

  // Turn to the next camera when its time is up.
  useEffect(() => {
    if (paused || count < 2) return;
    const id = window.setTimeout(() => go(1), Math.max(0, turnStartedAt + seconds * 1000 - Date.now()));
    return () => window.clearTimeout(id);
  }, [paused, count, seconds, turnStartedAt]);

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };

  // Keyboard for a wall screen driven from a laptop: arrows turn, space pauses, F fills the screen.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("input, select, textarea")) return;
      if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
      // Space on a focused button already presses that button.
      else if (event.key === " " && !target?.closest("button, a")) {
        event.preventDefault();
        setPaused((p) => !p);
        setTurnStartedAt(Date.now());
      } else if (event.key.toLowerCase() === "f") toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

  const frame = current ? (latest[current.id] ?? current.latest_detection) : null;
  const crowded = current ? isCrowded(frame?.total_vehicle, alert) : false;
  const progress = paused || count < 2 ? 0 : Math.min(1, (now - turnStartedAt) / (seconds * 1000));

  const screen = (
    <div className="fixed inset-0 z-50 flex flex-col overflow-auto bg-field text-field-ink">
      {/* Controls */}
      <div className="page-x flex flex-wrap items-center gap-x-6 gap-y-2 bg-deep py-3 text-deep-ink">
        <Link to="/dasbor" className="flex items-center gap-2.5 text-lead font-medium tracking-[-0.04em]">
          <Siger className="h-auto w-8" />
          CitySight
        </Link>
        <span className="opacity-75">Ruang kendali</span>
        <div className="ml-auto flex flex-wrap items-center gap-x-2">
          <button type="button" className="btn-text" onClick={() => go(-1)} disabled={count < 2} aria-label="Kamera sebelumnya">
            ← Sebelumnya
          </button>
          <button
            type="button"
            className="btn-text"
            aria-pressed={paused}
            onClick={() => {
              setPaused((p) => !p);
              setTurnStartedAt(Date.now());
            }}
            disabled={count < 2}
          >
            {paused ? "Lanjutkan" : "Jeda"}
          </button>
          <button type="button" className="btn-text" onClick={() => go(1)} disabled={count < 2} aria-label="Kamera berikutnya">
            Berikutnya →
          </button>
          <label className="ml-2 flex items-center gap-2">
            <span className="text-small">Ganti tiap</span>
            <select
              className="bg-deep py-2 text-deep-ink underline underline-offset-4"
              value={seconds}
              onChange={(e) => {
                setSeconds(Number(e.target.value));
                setTurnStartedAt(Date.now());
              }}
            >
              {INTERVALS.map((s) => (
                <option key={s} value={s}>
                  {s} detik
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn-text" onClick={toggleFullscreen}>
            {fullscreen ? "Keluar layar penuh" : "Layar penuh"}
          </button>
          <Link to="/dasbor" className="btn-text inline-flex items-center">
            Tutup
          </Link>
        </div>
      </div>
      <div className="h-1 bg-deep" aria-hidden="true">
        <div className="h-full bg-field-ink" style={{ width: `${progress * 100}%`, transition: progress === 0 ? "none" : "width 1s linear" }} />
      </div>

      {summary.isPending ? (
        <div className="page-x">
          <Loading>Memuat kamera…</Loading>
        </div>
      ) : summary.isError ? (
        <div className="page-x py-10 text-ink">
          <LoadError error={summary.error} onRetry={() => summary.refetch()} />
        </div>
      ) : !current ? (
        <div className="page-x flex flex-1 items-center">
          <p className="text-head">Belum ada kamera aktif.</p>
        </div>
      ) : (
        <div className="page-x grid flex-1 grid-cols-1 content-center gap-x-12 gap-y-10 py-10 lg:grid-cols-2">
          <AnimatePresence mode="wait">
            <motion.section
              key={current.id}
              aria-live="polite"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <p className="m-0 text-lead opacity-80">
                Kamera {index % count + 1} dari {count}
              </p>
              <h1 className="mt-3 text-[clamp(2.5rem,5vw,5.5rem)]">{current.name}</h1>
              <p className="mt-3 text-lead">{current.location}</p>
              {crowded ? (
                <p className="mt-6 inline-block bg-deep px-4 py-2 text-lead font-medium text-deep-ink">
                  Padat · batas {alert.threshold} kendaraan per frame
                </p>
              ) : null}
              <div className="mt-10 hidden w-full max-w-[520px] lg:block" aria-hidden="true">
                <SigerPhoto src="/media/skyline-of-bandar-lampung-from-bukit-randu.jpg" width={1920} height={1080} className="!bg-deep" />
              </div>
            </motion.section>
          </AnimatePresence>

          <div className="flex flex-col justify-center gap-8">
            <p className="m-0 flex items-baseline gap-5">
              <span className="text-[clamp(7rem,16vw,20rem)] leading-[0.8] font-medium tracking-[-0.05em]" style={{ fontVariantNumeric: "tabular-nums" }}>
                {frame ? <AnimatedNumber value={frame.total_vehicle} /> : "–"}
              </span>
              <span className="max-w-[10ch] text-lead leading-tight">kendaraan di frame terakhir</span>
            </p>
            <VehicleBars counts={frame} />
            <div>
              <p className="m-0 mb-2 text-small">60 detik terakhir</p>
              <Sparkline points={history[current.id]} threshold={alert.threshold} height={72} label={`Kendaraan per frame di ${current.name}, 60 detik terakhir`} />
            </div>
          </div>
        </div>
      )}

      {/* Every active camera at a glance; the one on screen is marked. */}
      <div className="page-x grid grid-cols-1 gap-0.5 bg-deep py-0.5 sm:grid-cols-3">
        {cameras.map((camera, i) => {
          const total = (latest[camera.id] ?? camera.latest_detection)?.total_vehicle;
          const on = camera.id === current?.id;
          return (
            <button
              key={camera.id}
              type="button"
              onClick={() => {
                setIndex(i);
                setTurnStartedAt(Date.now());
              }}
              aria-current={on}
              className={`flex items-baseline justify-between gap-4 px-4 py-3 text-left transition-colors ${on ? "bg-field-ink text-ink" : "bg-deep text-deep-ink hover:bg-field"}`}
            >
              <span className="truncate">
                {camera.name}
                {isCrowded(total, alert) ? <span className="ml-2 text-small font-medium">· Padat</span> : null}
              </span>
              <span className="text-lead font-medium" style={{ fontVariantNumeric: "tabular-nums" }}>
                {total ?? "–"}
              </span>
            </button>
          );
        })}
      </div>

      <p className="page-x m-0 flex flex-wrap justify-between gap-x-6 bg-deep py-3 text-deep-ink">
        <span className="text-lead font-medium" style={{ fontVariantNumeric: "tabular-nums" }}>
          {formatClock(now)} WIB
        </span>
        <span>{formatLongDate(now)}</span>
        <span className="hidden text-small opacity-75 md:inline">Tombol: ← → ganti kamera · Spasi jeda · F layar penuh</span>
      </p>
    </div>
  );

  return createPortal(screen, document.body);
}
