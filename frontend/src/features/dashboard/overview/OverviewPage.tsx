import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { useAuth } from "@/features/auth/AuthProvider";
import type { FrameCounts, SummaryCamera } from "@/lib/api";
import { formatAgo, formatClock, formatDayTime, formatDecimal, formatInteger } from "@/lib/format";
import { isFresh } from "@/lib/fresh";
import { useNow } from "@/lib/useNow";
import { ANOMALY_LABELS } from "../anomaly/labels";
import { CameraFeed } from "../components/CameraFeed";
import { LiveBoard } from "../components/LiveBoard";
import { Loading, LoadError } from "../components/QueryState";
import { StreamStatus } from "../components/StatusLabel";
import { Sparkline } from "../components/Sparkline";
import { isCrowded, useLive, type Point } from "../live/LiveProvider";
import { AlertPanel } from "./AlertPanel";
import { useAnomalies, useSummary } from "../queries";
import { OverviewMap } from "./OverviewMap";
import { streetName } from "@/features/landing/data/cameras";

type Latest = FrameCounts & { timestamp: string };

const EMPTY: FrameCounts = { car_count: 0, motorcycle_count: 0, bus_count: 0, truck_count: 0, total_vehicle: 0 };
const ANOMALY_LIMIT = 3;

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
  const lastOf = (camera: SummaryCamera): Latest | null => live[camera.id] ?? camera.latest_detection;
  // Only a frame from the last 2 minutes counts as "now"; an older one is shown as last seen.
  const latestOf = (camera: SummaryCamera): Latest | null => {
    const frame = lastOf(camera);
    return frame && isFresh(frame.timestamp, now) ? frame : null;
  };
  const fresh = per_camera.map(latestOf).filter((f): f is Latest => f !== null);
  const total = fresh.reduce((sum, frame) => add(sum, frame), EMPTY);
  const crowded = (camera: SummaryCamera) => camera.status === "active" && isCrowded(latestOf(camera)?.total_vehicle, alert);
  const crowdedCount = per_camera.filter(crowded).length;

  return (
    <>
      <LiveBoard
        title="Ringkasan lalu lintas"
        subtitle={
          <>
            <p className="m-0">
              {cameras.online} dari {cameras.total} kamera online · {cameras.active} aktif, batas {cameras.max_active}
            </p>
            <HourLine cameras={per_camera} lastEventAt={lastEventAt} now={now} />
          </>
        }
        counts={fresh.length ? total : null}
        totalLabel="kendaraan terlihat saat ini di semua kamera"
      />

      <ActiveAnomalies />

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
              "Minta admin CitySight menambahkan kamera."
            )}
          </p>
        </section>
      ) : (
        <>
          <section aria-labelledby="kamera-title" className="mt-10">
            <h2 id="kamera-title" className="text-lead tracking-[-0.03em]">
              Kamera
            </h2>
            <ul className="m-0 mt-4 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {per_camera.map((camera) => (
                <li key={camera.id}>
                  <CameraCard
                    camera={camera}
                    latest={latestOf(camera)}
                    lastSeen={lastOf(camera)?.timestamp ?? null}
                    points={camera.status === "active" ? history[camera.id] : undefined}
                    threshold={alert.threshold}
                    crowded={crowded(camera)}
                    onFocus={() => setHighlight(camera.id)}
                    onBlur={() => setHighlight(null)}
                  />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="peta-title" className="mt-10">
            <h2 id="peta-title" className="text-lead tracking-[-0.03em]">
              Peta kamera
            </h2>
            <div className="mt-4">
              <OverviewMap cameras={per_camera} highlight={highlight} />
            </div>
          </section>

          <div className="mt-10">
            <AlertPanel crowdedCount={crowdedCount} />
          </div>
        </>
      )}
    </>
  );
}

/** The past hour across all cameras, from the summary's per-camera aggregates. */
function HourLine({ cameras, lastEventAt, now }: { cameras: SummaryCamera[]; lastEventAt: number | null; now: number }) {
  const hours = cameras.map((c) => c.last_hour).filter((h): h is NonNullable<typeof h> => h !== null);
  const average = hours.reduce((sum, h) => sum + h.avg_vehicle, 0);
  const peak = Math.max(0, ...hours.map((h) => h.max_vehicle));
  return (
    <p className="mt-1 mb-0 text-small text-muted">
      Data live masuk {formatAgo(lastEventAt, now)} ·{" "}
      {hours.length
        ? `satu jam terakhir: rata-rata ${formatDecimal(average)} kendaraan per frame gabungan, tertinggi ${formatInteger(peak)} di satu kamera`
        : "statistik satu jam terakhir belum tersedia"}
    </p>
  );
}

/** At most three active alerts; the rest are one link away. */
function ActiveAnomalies() {
  const active = useAnomalies({ status: "active", page: 1, per_page: ANOMALY_LIMIT });
  const items = active.data?.data ?? [];
  const total = active.data?.meta.total ?? 0;

  return (
    <section aria-labelledby="anomali-title" className="mt-10">
      <h2 id="anomali-title" className="text-lead tracking-[-0.03em]">
        Anomali aktif
      </h2>
      {active.isPending ? (
        <Loading>Memuat anomali…</Loading>
      ) : active.isError ? (
        <LoadError error={active.error} onRetry={() => void active.refetch()} />
      ) : items.length === 0 ? (
        <p className="mt-3 mb-0">Tidak ada anomali aktif.</p>
      ) : (
        <>
          <ul className="m-0 mt-4 grid list-none gap-0.5 p-0">
            {items.map((a) => (
              <li key={a.id}>
                <Link
                  to={`/dasbor/anomali?status=active&kamera=${a.camera_id}`}
                  className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-l-4 border-accent bg-surface px-4 py-3 hover:underline"
                >
                  <span className="font-medium">{ANOMALY_LABELS[a.type] ?? a.type}</span>
                  <span>{a.camera_name ? streetName(a.camera_name) : `Kamera ${a.camera_id}`}</span>
                  <span className="text-small text-muted">sejak {formatClock(a.started_at)} WIB</span>
                </Link>
              </li>
            ))}
          </ul>
          {total > ANOMALY_LIMIT ? (
            <p className="mt-3 mb-0">
              <Link to="/dasbor/anomali?status=active" className="underline underline-offset-4">
                Lihat semua {formatInteger(total)} anomali aktif
              </Link>
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

type CameraCardProps = {
  camera: SummaryCamera;
  latest: Latest | null;
  lastSeen: string | null;
  points: Point[] | undefined;
  threshold: number | null;
  crowded: boolean;
  onFocus: () => void;
  onBlur: () => void;
};

/*
 * The whole card links to the camera; hovering or focusing it lights the
 * camera's pin on the map. Hover changes only the border, never the
 * background: the red sparkline needs the plain surface for contrast.
 */
function CameraCard({ camera, latest, lastSeen, points, threshold, crowded, onFocus, onBlur }: CameraCardProps) {
  const counts = latest
    ? `${latest.car_count} mobil · ${latest.motorcycle_count} motor · ${latest.bus_count} bus · ${latest.truck_count} truk`
    : lastSeen
      ? `Terakhir terlihat ${formatDayTime(lastSeen)} WIB`
      : "Belum ada frame";

  return (
    <Link
      to={`/dasbor/kamera/${camera.id}`}
      className="group flex h-full flex-col gap-3 border-2 border-transparent bg-surface p-3 transition-colors duration-200 hover:border-accent focus-visible:border-accent"
      onPointerEnter={onFocus}
      onPointerLeave={onBlur}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <CameraFeed cameraId={camera.id} name={streetName(camera.name)} active={camera.status === "active"} stale={!latest} />
      <div className="flex items-start justify-between gap-4 px-1">
        <div className="min-w-0">
          <h3 className="text-lead tracking-[-0.03em]">
            {streetName(camera.name)}
            {streetName(camera.name) !== camera.name ? <span className="ml-3 align-middle text-small font-normal tracking-normal opacity-70">{camera.name}</span> : null}
          </h3>
          <p className="mt-1 mb-0 text-small text-muted">{camera.location}</p>
        </div>
        <p className="m-0 shrink-0 text-right">
          <span className="block text-head leading-[0.9] font-medium tracking-[-0.04em]" style={{ fontVariantNumeric: "tabular-nums" }}>
            {latest ? <AnimatedNumber value={latest.total_vehicle} from={0} /> : "–"}
          </span>
          <span className="text-small">kendaraan</span>
        </p>
      </div>
      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 px-1">
        <StreamStatus state={camera.status === "inactive" ? "stopped" : camera.stream_state} />
        {crowded ? <span className="bg-deep px-2 py-0.5 text-small font-medium text-deep-ink">Padat</span> : null}
      </p>
      <p className="m-0 px-1 text-small">{counts}</p>
      {camera.status === "active" ? (
        <div className="mt-auto px-1 text-accent">
          <Sparkline points={points} threshold={threshold} height={36} label={`Kendaraan per frame di ${streetName(camera.name)}, 60 detik terakhir`} />
        </div>
      ) : null}
    </Link>
  );
}
