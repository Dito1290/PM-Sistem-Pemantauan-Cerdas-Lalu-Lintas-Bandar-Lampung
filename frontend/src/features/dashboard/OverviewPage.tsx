import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { fmtDateTime, fmtNumber, fmtTime } from "@/lib/format";
import { ANOMALY_LABELS, VEHICLES, type Anomaly, type Counts, type Summary } from "@/lib/types";
import { useFetch } from "@/lib/useFetch";
import { useLive } from "./live";
import { Empty, ErrorNote, PageHeader, Section, StreamBadge } from "./ui";

const SUMMARY_REFRESH_MS = 30_000;
// Each live image is about 1 MB; every 5 s keeps the view fresh without
// flooding the operator's connection.
const FRAME_REFRESH_MS = 5_000;

export function OverviewPage() {
  const { latest, anomalyVersion } = useLive();
  const summary = useFetch<Summary>("/api/stats/summary", { refreshMs: SUMMARY_REFRESH_MS });
  const active = useFetch<Anomaly[]>("/api/anomalies?status=active&per_page=5", { version: anomalyVersion });
  const cameras = summary.data?.per_camera ?? [];

  // Live counts (SSE) win over the last stored row from the summary.
  const current = (id: number, stored: (Counts & { timestamp: string }) | null) => {
    const live = latest[id];
    return live && (!stored || live.timestamp >= stored.timestamp) ? live : stored;
  };
  const totals = cameras.reduce(
    (sum, c) => {
      const counts = current(c.id, c.latest_detection);
      if (counts) for (const v of VEHICLES) sum[v.key] += counts[v.key];
      return sum;
    },
    { car_count: 0, motorcycle_count: 0, bus_count: 0, truck_count: 0 },
  );
  const total = VEHICLES.reduce((n, v) => n + totals[v.key], 0);

  return (
    <>
      <PageHeader title="Ringkasan">
        {summary.data ? (
          <p className="m-0 text-small text-muted">
            {summary.data.cameras.active} dari {summary.data.cameras.max_active} kamera aktif · {summary.data.cameras.online} online
          </p>
        ) : null}
      </PageHeader>

      <div className="mt-6">
        <ErrorNote error={summary.error} onRetry={summary.reload} />
      </div>

      <section aria-label="Kendaraan terlihat sekarang" className="mt-6 grid gap-6 bg-field p-6 text-field-ink lg:grid-cols-[auto_1fr] lg:items-end lg:gap-12">
        <p className="m-0">
          <AnimatedNumber value={total} className="block text-[4.5rem] leading-none font-medium tracking-[-0.05em] lg:text-[6rem]" />
          <span>kendaraan terlihat di gambar terakhir semua kamera</span>
        </p>
        <dl className="m-0 flex flex-wrap gap-x-10 gap-y-3">
          {VEHICLES.map((v) => (
            <div key={v.key}>
              <dt className="text-small">{v.label}</dt>
              <dd className="m-0 text-lead font-medium">
                <AnimatedNumber value={totals[v.key]} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <Section
        title="Anomali aktif"
        action={
          <Link to="/dasbor/anomali?status=active" className="text-small underline underline-offset-4">
            Lihat semua
          </Link>
        }
      >
        <ErrorNote error={active.error} onRetry={active.reload} />
        {active.data && active.data.length === 0 ? <Empty>Tidak ada indikasi anomali yang aktif.</Empty> : null}
        <ul className="m-0 grid list-none gap-2 p-0">
          {active.data?.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 bg-surface px-4 py-3">
              <strong className="font-medium">{ANOMALY_LABELS[a.type]}</strong>
              <span>{a.camera_name ?? `Kamera ${a.camera_id}`}</span>
              <span className="text-small text-muted">sejak {fmtDateTime(a.started_at)}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Kamera">
        {summary.data && cameras.length === 0 ? <Empty>Belum ada kamera terdaftar.</Empty> : null}
        <ul className="m-0 grid list-none gap-4 p-0 lg:grid-cols-3">
          {cameras.map((camera) => {
            const counts = current(camera.id, camera.latest_detection);
            return (
              <li key={camera.id} className="flex flex-col bg-surface">
                <LiveFrame cameraId={camera.id} name={camera.name} active={camera.status === "active"} />
                <div className="flex flex-1 flex-col gap-4 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lead tracking-[-0.03em]">{camera.name}</h3>
                      <p className="m-0 mt-1 text-small text-muted">{camera.location}</p>
                    </div>
                    {camera.status === "active" ? <StreamBadge state={camera.stream_state} /> : <StreamBadge state="stopped" />}
                  </div>

                  {counts ? (
                    <div>
                      <p className="m-0 flex items-baseline gap-2">
                        <AnimatedNumber value={counts.total_vehicle} className="text-head leading-none font-medium tracking-[-0.04em]" />
                        <span>kendaraan</span>
                      </p>
                      <dl className="m-0 mt-2 flex flex-wrap gap-x-5 text-small">
                        {VEHICLES.map((v) => (
                          <div key={v.key} className="flex gap-1">
                            <dd className="m-0 font-medium">{counts[v.key]}</dd>
                            <dt>{v.label.toLowerCase()}</dt>
                          </div>
                        ))}
                      </dl>
                      <p className="m-0 mt-2 text-small text-muted">Gambar pukul {fmtTime(counts.timestamp)}</p>
                    </div>
                  ) : (
                    <p className="m-0 text-muted">Belum ada hasil deteksi.</p>
                  )}

                  <dl className="m-0 mt-auto grid grid-cols-2 gap-2 text-small">
                    <div>
                      <dt className="text-muted">Rata-rata 1 jam</dt>
                      <dd className="m-0 font-medium">{camera.last_hour ? fmtNumber(camera.last_hour.avg_vehicle) : "–"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Rata-rata 24 jam</dt>
                      <dd className="m-0 font-medium">{camera.last_24h ? fmtNumber(camera.last_24h.avg_vehicle) : "–"}</dd>
                    </div>
                  </dl>
                  <Link to={`/dasbor/statistik?kamera=${camera.id}`} className="self-start text-small underline underline-offset-4">
                    Statistik kamera ini
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}

/** The worker's newest frame with its boxes drawn (public endpoint, no login needed). */
function LiveFrame({ cameraId, name, active }: { cameraId: number; name: string; active: boolean }) {
  const [tick, setTick] = useState(0);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => document.visibilityState === "visible" && setTick((t) => t + 1), FRAME_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [active]);
  useEffect(() => setBroken(false), [tick]); // a failed frame is retried with the next one

  if (!active || broken) {
    return (
      <div className="grid aspect-video place-items-center bg-surface-2 px-4 text-center text-small text-muted">
        {active ? "Menunggu gambar dari kamera…" : "Kamera nonaktif"}
      </div>
    );
  }
  return (
    <img
      src={`/api/public/cameras/${cameraId}/frame.jpg?t=${tick}`}
      alt={`Gambar terbaru ${name} dengan kotak deteksi`}
      onError={() => setBroken(true)}
      className="aspect-video w-full bg-surface-2 object-cover"
    />
  );
}
