import { motion } from "motion/react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "@/lib/api";
import { formatAgo, formatClock, formatInteger } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { CameraFeed } from "../components/CameraFeed";
import { LiveBoard } from "../components/LiveBoard";
import { Loading, LoadError } from "../components/QueryState";
import { StreamStatus } from "../components/StatusLabel";
import { Sparkline } from "../components/Sparkline";
import { isCrowded, useLive } from "../live/LiveProvider";
import { useCamera, useDaily, useDetections, useHourly } from "../queries";
import { ChartSection } from "./ChartSection";
import { ReportSection } from "./ReportSection";
import { VolumeSection } from "./VolumeSection";
import { dailyColumns, hourlyColumns } from "./columns";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Sections below the board come in one after another. */
function Enter({ order, className, children }: { order: number; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.65, ease: EASE, delay: 0.3 + order * 0.09 }}
    >
      {children}
    </motion.div>
  );
}

const backLink = (
  <nav aria-label="Kembali" className="pt-6 pb-4">
    <Link to="/dasbor" className="group inline-flex items-center gap-2 underline-offset-4 hover:underline">
      <span aria-hidden="true" className="transition-transform duration-300 group-hover:-translate-x-1">
        ←
      </span>
      Ringkasan
    </Link>
  </nav>
);

export function CameraPage() {
  const id = Number(useParams().cameraId);
  const camera = useCamera(id);
  const hourly = useHourly(id);
  const daily = useDaily(id);
  const detections = useDetections(id);
  const { latest, history, alert } = useLive();
  const now = useNow();

  const valid = Number.isInteger(id) && id > 0;
  if (!valid || (camera.isError && camera.error instanceof ApiError && camera.error.status === 404)) {
    return (
      <>
        {backLink}
        <section className="py-12">
          <h1 className="text-head">Kamera tidak ditemukan</h1>
          <p className="mt-4 max-w-[48ch]">Kamera ini mungkin sudah dihapus, atau alamatnya salah.</p>
        </section>
      </>
    );
  }
  if (camera.isPending) return <>{backLink}<Loading>Memuat kamera…</Loading></>;
  if (camera.isError) return <>{backLink}<LoadError error={camera.error} onRetry={() => camera.refetch()} /></>;

  const info = camera.data;
  // The live feed wins; until it speaks, the newest stored frame stands in.
  const frame = latest[id] ?? detections.data?.[0] ?? null;

  return (
    <>
      {backLink}

      <LiveBoard
        title={info.name}
        subtitle={
          <>
            <p className="m-0">{info.location}</p>
            <p className="mt-2 mb-0 flex flex-wrap items-center gap-x-4 gap-y-1">
              <StreamStatus state={info.status === "inactive" ? "stopped" : info.stream?.state} />
              <span>{info.status === "active" ? "Aktif" : "Nonaktif"}</span>
            </p>
          </>
        }
        counts={frame}
        totalLabel="kendaraan di frame terakhir"
        media={<CameraFeed cameraId={info.id} name={info.name} active={info.status === "active"} />}
        aside={
          <>
            <p className="m-0">{frame ? `Frame pukul ${formatClock(frame.timestamp)} WIB` : "Belum ada frame"}</p>
            {info.stream?.last_frame_at ? <p className="m-0">Frame masuk {formatAgo(info.stream.last_frame_at, now)}</p> : null}
            {info.status === "active" ? (
              <div className="mt-4 max-w-[560px] text-accent">
                <p className="m-0 mb-2 flex flex-wrap items-center gap-x-3 text-small text-muted">
                  60 detik terakhir
                  {isCrowded(frame?.total_vehicle, alert) ? (
                    <span className="bg-deep px-2 py-0.5 font-medium text-deep-ink">Padat, batas {alert.threshold}</span>
                  ) : null}
                </p>
                <Sparkline points={history[id]} threshold={alert.threshold} height={56} label={`Kendaraan per frame di ${info.name}, 60 detik terakhir`} />
              </div>
            ) : null}
          </>
        }
      />

      <Enter order={0} className="mt-10">
        <VolumeSection cameraId={id} now={now} />
      </Enter>

      <Enter order={1} className="mt-0.5">
        <ChartSection
          title="Kepadatan 24 jam terakhir"
          description="Rata-rata kendaraan per frame, tiap jam."
          query={hourly}
          columns={hourlyColumns(hourly.data, now)}
          tickEvery={2}
          height={300}
        />
      </Enter>

      <div className="mt-0.5 grid grid-cols-1 gap-0.5 lg:grid-cols-2">
        <Enter order={2}>
          <ChartSection
            title="Kepadatan 7 hari terakhir"
            description="Rata-rata kendaraan per frame, tiap hari."
            query={daily}
            columns={dailyColumns(daily.data)}
            tickEvery={1}
          />
        </Enter>

        <Enter order={3}>
          <section aria-labelledby="frame-title" className="h-full bg-surface p-5 lg:p-6">
            <h2 id="frame-title" className="text-lead tracking-[-0.03em]">
              Frame terbaru
            </h2>
            <p className="mt-1">20 frame terakhir yang dibaca model, diperbarui tiap 10 detik.</p>
            <div className="mt-6">
              {detections.isPending ? (
                <Loading>Memuat frame…</Loading>
              ) : detections.isError ? (
                <LoadError error={detections.error} onRetry={() => detections.refetch()} />
              ) : detections.data.length === 0 ? (
                <p className="py-4">Belum ada frame dalam satu jam terakhir.</p>
              ) : (
                <div data-ui className="max-h-[300px] overflow-auto">
                  <table className="data-table min-w-[400px]">
                    <thead className="sticky top-0 bg-surface">
                      <tr>
                        <th scope="col">Waktu (WIB)</th>
                        <th scope="col" className="num">Mobil</th>
                        <th scope="col" className="num">Motor</th>
                        <th scope="col" className="num">Bus</th>
                        <th scope="col" className="num">Truk</th>
                        <th scope="col" className="num">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detections.data.map((row) => (
                        <tr key={row.id}>
                          <td>{formatClock(row.timestamp)}</td>
                          <td className="num">{formatInteger(row.car_count)}</td>
                          <td className="num">{formatInteger(row.motorcycle_count)}</td>
                          <td className="num">{formatInteger(row.bus_count)}</td>
                          <td className="num">{formatInteger(row.truck_count)}</td>
                          <td className="num font-medium">{formatInteger(row.total_vehicle)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </Enter>
      </div>

      <Enter order={4} className="mt-0.5">
        <ReportSection cameraId={id} cameraName={info.name} />
      </Enter>
    </>
  );
}
