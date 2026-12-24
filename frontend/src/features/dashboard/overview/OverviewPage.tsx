import { motion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { useAuth } from "@/features/auth/AuthProvider";
import type { FrameCounts, SummaryCamera } from "@/lib/api";
import { formatAgo, formatClock, formatDecimal, formatInteger } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { CameraFeed } from "../components/CameraFeed";
import { LiveBoard } from "../components/LiveBoard";
import { Loading, LoadError } from "../components/QueryState";
import { StreamStatus } from "../components/StatusLabel";
import { Sparkline } from "../components/Sparkline";
import { isCrowded, useLive, type Point } from "../live/LiveProvider";
import { AlertPanel } from "./AlertPanel";
import { useSummary } from "../queries";
import { OverviewMap } from "./OverviewMap";

type Latest = FrameCounts & { timestamp: string };

const EMPTY: FrameCounts = { car_count: 0, motorcycle_count: 0, bus_count: 0, truck_count: 0, total_vehicle: 0 };
const EASE = [0.22, 1, 0.36, 1] as const;

function add(a: FrameCounts, b: FrameCounts): FrameCounts {
  return {
    car_count: a.car_count + b.car_count,
    motorcycle_count: a.motorcycle_count + b.motorcycle_count,
    bus_count: a.bus_count + b.bus_count,
    truck_count: a.truck_count + b.truck_count,
    total_vehicle: a.total_vehicle + b.total_vehicle,
  };
}

export function OverviewPage() {
  const summary = useSummary();
  const { latest: live, lastEventAt, history, alert } = useLive();
  const now = useNow();
  const { user } = useAuth();
  const [highlight, setHighlight] = useState<number | null>(null);

  if (summary.isPending) return <Loading>Memuat ringkasan…</Loading>;
  if (summary.isError) {
    return (
      <div className="pt-10">
        <LoadError error={summary.error} onRetry={() => summary.refetch()} />
      </div>
    );
  }

  const { cameras, per_camera } = summary.data;
  // A live event is newer than the summary; until one arrives, the summary's last frame stands in.
  const latestOf = (camera: SummaryCamera): Latest | null => live[camera.id] ?? camera.latest_detection;
  const total = per_camera.reduce((sum, camera) => add(sum, latestOf(camera) ?? EMPTY), EMPTY);
  const crowded = (camera: SummaryCamera) => camera.status === "active" && isCrowded(latestOf(camera)?.total_vehicle, alert);
  const crowdedCount = per_camera.filter(crowded).length;

  return (
    <>
      <LiveBoard
        title="Ringkasan lalu lintas"
        subtitle={
          <p className="m-0">
            {cameras.online} dari {cameras.total} kamera online · {cameras.active} aktif, batas {cameras.max_active}
          </p>
        }
        counts={per_camera.length ? total : null}
        totalLabel="kendaraan di frame terakhir semua kamera"
        aside={<HourAside cameras={per_camera} lastEventAt={lastEventAt} now={now} />}
      />

      {per_camera.length === 0 ? (
        <section className="mt-10 bg-surface p-6">
          <h2 className="text-lead">Belum ada kamera</h2>
          <p className="mt-3">
            {user?.role === "admin" ? (
              <>
                Tambahkan kamera di{" "}
                <Link to="/dasbor/kelola" className="underline underline-offset-4">
                  Kelola kamera
                </Link>
                .
              </>
            ) : (
              "Minta admin Diskominfo menambahkan kamera."
            )}
          </p>
        </section>
      ) : (
        <>
        <section aria-labelledby="feed-title" className="mt-10">
          <h2 id="feed-title" className="text-lead tracking-[-0.03em]">
            Kamera langsung
          </h2>
          <ul className="m-0 mt-4 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {per_camera.map((camera) => (
              <li key={camera.id}>
                <Link to={`/dasbor/kamera/${camera.id}`} className="group block bg-surface p-3 transition-colors hover:bg-surface-2">
                  <CameraFeed cameraId={camera.id} name={camera.name} active={camera.status === "active"} />
                  <p className="m-0 mt-3 flex items-baseline justify-between gap-3">
                    <span className="font-medium">{camera.name}</span>
                    <span className="text-small">
                      {crowded(camera) ? <span className="mr-2 bg-deep px-2 py-0.5 font-medium text-deep-ink">Padat</span> : null}
                      {latestOf(camera)?.total_vehicle ?? "–"} kendaraan
                    </span>
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-10">
          <AlertPanel crowdedCount={crowdedCount} />
        </div>
        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2">
          <section aria-labelledby="peta-title" className="flex flex-col">
            <h2 id="peta-title" className="text-lead tracking-[-0.03em]">
              Peta kamera
            </h2>
            <motion.div
              className="mt-4 flex flex-1 flex-col"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.3 }}
            >
              <OverviewMap cameras={per_camera} highlight={highlight} />
            </motion.div>
          </section>

          <section aria-labelledby="kamera-title">
            <h2 id="kamera-title" className="text-lead tracking-[-0.03em]">
              Titik pantau
            </h2>
            <ul className="m-0 mt-4 flex list-none flex-col gap-0.5 p-0">
              {per_camera.map((camera, i) => (
                <motion.li
                  key={camera.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, ease: EASE, delay: 0.38 + i * 0.08 }}
                >
                  <CameraRow
                    camera={camera}
                    latest={latestOf(camera)}
                    points={camera.status === "active" ? history[camera.id] : undefined}
                    threshold={alert.threshold}
                    crowded={crowded(camera)}
                    onFocus={() => setHighlight(camera.id)}
                    onBlur={() => setHighlight(null)}
                  />
                </motion.li>
              ))}
            </ul>
          </section>
        </div>
        </>
      )}
    </>
  );
}

/** The past hour across all cameras, from the summary's per-camera aggregates. */
function HourAside({ cameras, lastEventAt, now }: { cameras: SummaryCamera[]; lastEventAt: number | null; now: number }) {
  const hours = cameras.map((c) => c.last_hour).filter((h): h is NonNullable<typeof h> => h !== null);
  const average = hours.reduce((sum, h) => sum + h.avg_vehicle, 0);
  const peak = Math.max(0, ...hours.map((h) => h.max_vehicle));
  return (
    <>
      <p className="m-0">Data live masuk {formatAgo(lastEventAt, now)}</p>
      {hours.length ? (
        <p className="m-0">
          Satu jam terakhir: rata-rata {formatDecimal(average)} kendaraan per frame gabungan, tertinggi{" "}
          {formatInteger(peak)} di satu kamera
        </p>
      ) : (
        <p className="m-0">Statistik satu jam terakhir belum tersedia.</p>
      )}
    </>
  );
}

type CameraRowProps = {
  camera: SummaryCamera;
  latest: Latest | null;
  points: Point[] | undefined;
  threshold: number | null;
  crowded: boolean;
  onFocus: () => void;
  onBlur: () => void;
};

/** The whole row is the link to the camera; hovering it lights the camera's pin on the map. */
function CameraRow({ camera, latest, points, threshold, crowded, onFocus, onBlur }: CameraRowProps) {
  const counts = latest
    ? `${latest.car_count} mobil · ${latest.motorcycle_count} motor · ${latest.bus_count} bus · ${latest.truck_count} truk`
    : "Belum ada frame";

  return (
    <Link
      to={`/dasbor/kamera/${camera.id}`}
      className="group grid grid-cols-[1fr_auto] gap-x-6 gap-y-3 bg-surface p-5 transition-colors duration-200 hover:bg-surface-2 focus-visible:bg-surface-2 lg:p-6"
      onPointerEnter={onFocus}
      onPointerLeave={onBlur}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <div>
        <h3 className="text-lead tracking-[-0.03em]">{camera.name}</h3>
        <p className="mt-1">{camera.location}</p>
      </div>
      <p className="m-0 text-right">
        <span className="block text-head leading-[0.9] font-medium tracking-[-0.04em]">
          {latest ? <AnimatedNumber value={latest.total_vehicle} from={0} /> : "–"}
        </span>
        <span className="text-small">kendaraan</span>
      </p>

      <p className="col-span-2 m-0 flex flex-wrap items-center gap-x-4 gap-y-1">
        <StreamStatus state={camera.status === "inactive" ? "stopped" : camera.stream_state} />
        {crowded ? <span className="bg-deep px-2 py-0.5 text-small font-medium text-deep-ink">Padat</span> : null}
        <span>{counts}</span>
      </p>
      {camera.status === "active" ? (
        <div className="col-span-2 text-accent">
          <Sparkline points={points} threshold={threshold} height={36} label={`Kendaraan per frame di ${camera.name}, 60 detik terakhir`} />
        </div>
      ) : null}
      <p className="col-span-2 m-0 flex items-center justify-between gap-4 text-small">
        <span>
          {latest ? `Frame ${formatClock(latest.timestamp)} WIB` : ""}
          {camera.last_hour
            ? ` · 1 jam: rata-rata ${formatDecimal(camera.last_hour.avg_vehicle)}, tertinggi ${formatInteger(camera.last_hour.max_vehicle)}`
            : ""}
        </span>
        <span aria-hidden="true" className="text-lead transition-transform duration-300 ease-[var(--ease-out-quint)] group-hover:translate-x-1.5">
          →
        </span>
      </p>
    </Link>
  );
}
