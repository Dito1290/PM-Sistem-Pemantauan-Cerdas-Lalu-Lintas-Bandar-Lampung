import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { query } from "@/lib/api";
import { fmtDateTime, fmtDay, fmtDayOf, fmtHour, fmtNumber, wibDate, wibHourOf } from "@/lib/format";
import type { Camera, DailyStat, Detection, HourlyStat } from "@/lib/types";
import { useFetch } from "@/lib/useFetch";
import { BarChart, type Bar } from "./BarChart";
import { Empty, ErrorNote, PageHeader, Section, Select } from "./ui";

const HOUR = 3_600_000;

export function StatsPage() {
  const [params, setParams] = useSearchParams();
  const cameras = useFetch<Camera[]>("/api/cameras");
  const cameraId = params.get("kamera") ?? (cameras.data?.[0] ? String(cameras.data[0].id) : null);
  const selectCamera = (id: string) => setParams({ kamera: id }, { replace: true });

  return (
    <>
      <PageHeader title="Statistik">
        <div className="w-full sm:w-72">
          <Select
            label="Kamera"
            value={cameraId ?? ""}
            onChange={selectCamera}
            options={(cameras.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
          />
        </div>
      </PageHeader>
      <p className="mt-3 max-w-[60ch] text-muted">
        Angka adalah kendaraan yang <em>terlihat di satu gambar</em> (satu sampel per menit), bukan jumlah kendaraan yang
        lewat. Waktu dalam WIB.
      </p>
      <div className="mt-4">
        <ErrorNote error={cameras.error} onRetry={cameras.reload} />
      </div>
      {cameras.data && cameras.data.length === 0 ? <Empty>Belum ada kamera terdaftar.</Empty> : null}
      {cameraId ? (
        <>
          <HourlySection cameraId={cameraId} />
          <DailySection cameraId={cameraId} />
          <RecentSection cameraId={cameraId} />
        </>
      ) : null}
    </>
  );
}

function HourlySection({ cameraId }: { cameraId: string }) {
  const [hours, setHours] = useState("24");
  // Fixed when the range is picked, so the request URL does not change every render.
  const range = useMemo(() => {
    const end = Math.ceil(Date.now() / HOUR) * HOUR;
    return { start: end - Number(hours) * HOUR, end };
  }, [hours]);
  const stats = useFetch<HourlyStat[]>(
    `/api/cameras/${cameraId}/stats/hourly${query({ from: new Date(range.start).toISOString(), to: new Date(range.end).toISOString() })}`,
  );

  const bars: Bar[] = useMemo(() => {
    const byHour = new Map((stats.data ?? []).map((s) => [Date.parse(s.hour_bucket), s]));
    const out: Bar[] = [];
    for (let t = range.start; t < range.end; t += HOUR) {
      const s = byHour.get(t);
      const iso = new Date(t).toISOString();
      const when = `${fmtDayOf(iso)} ${fmtHour(iso)}`;
      out.push({
        key: iso,
        label: hours === "24" ? fmtHour(iso) : fmtDayOf(iso),
        showLabel: hours === "24" ? wibHourOf(t) % 3 === 0 : wibHourOf(t) === 0,
        value: s ? s.avg_vehicle : null,
        detail: s
          ? `${when}: rata-rata ${fmtNumber(s.avg_vehicle)}, maksimal ${s.max_vehicle} kendaraan (${s.total_detections} sampel)`
          : `${when}: tidak ada data`,
      });
    }
    return out;
  }, [stats.data, range, hours]);

  return (
    <Section
      title="Per jam"
      action={
        <div className="w-44">
          <Select
            label="Rentang"
            value={hours}
            onChange={setHours}
            options={[
              { value: "24", label: "24 jam terakhir" },
              { value: "168", label: "7 hari terakhir" },
            ]}
          />
        </div>
      }
    >
      <ErrorNote error={stats.error} onRetry={stats.reload} />
      {stats.data && stats.data.length === 0 ? (
        <Empty>Belum ada statistik per jam. Statistik dirangkum Celery Beat setiap jam.</Empty>
      ) : null}
      {stats.data && stats.data.length > 0 ? (
        <>
          <BarChart title="Rata-rata kendaraan per gambar, per jam" bars={bars} />
          <TableView
            head={["Jam", "Rata-rata", "Maksimal", "Sampel"]}
            rows={stats.data.map((s) => [`${fmtDayOf(s.hour_bucket)} ${fmtHour(s.hour_bucket)}`, fmtNumber(s.avg_vehicle), s.max_vehicle, s.total_detections])}
          />
        </>
      ) : null}
    </Section>
  );
}

function DailySection({ cameraId }: { cameraId: string }) {
  const [days, setDays] = useState("7");
  const range = useMemo(() => ({ from: wibDate(Number(days) - 1), to: wibDate(0) }), [days]);
  const stats = useFetch<DailyStat[]>(`/api/cameras/${cameraId}/stats/daily${query(range)}`);

  const bars: Bar[] = useMemo(() => {
    const byDate = new Map((stats.data ?? []).map((s) => [s.date, s]));
    return Array.from({ length: Number(days) }, (_, i) => {
      const date = wibDate(Number(days) - 1 - i);
      const s = byDate.get(date);
      return {
        key: date,
        label: fmtDay(date),
        showLabel: days === "7" || i % 5 === 0,
        value: s ? s.avg_vehicle : null,
        detail: s
          ? `${fmtDay(date)}: rata-rata ${fmtNumber(s.avg_vehicle)}, maksimal ${s.max_vehicle} kendaraan (${s.hours_with_data} jam berdata)`
          : `${fmtDay(date)}: tidak ada data`,
      };
    });
  }, [stats.data, days]);

  return (
    <Section
      title="Per hari"
      action={
        <div className="w-44">
          <Select
            label="Rentang"
            value={days}
            onChange={setDays}
            options={[
              { value: "7", label: "7 hari terakhir" },
              { value: "30", label: "30 hari terakhir" },
            ]}
          />
        </div>
      }
    >
      <ErrorNote error={stats.error} onRetry={stats.reload} />
      {stats.data && stats.data.length === 0 ? <Empty>Belum ada statistik harian pada rentang ini.</Empty> : null}
      {stats.data && stats.data.length > 0 ? (
        <>
          <BarChart title="Rata-rata kendaraan per gambar, per hari" bars={bars} />
          <TableView
            head={["Tanggal", "Rata-rata", "Maksimal", "Jam berdata"]}
            rows={stats.data.map((s) => [fmtDay(s.date), fmtNumber(s.avg_vehicle), s.max_vehicle, s.hours_with_data])}
          />
        </>
      ) : null}
    </Section>
  );
}

function RecentSection({ cameraId }: { cameraId: string }) {
  const rows = useFetch<Detection[]>(`/api/cameras/${cameraId}/detections?per_page=60`, { refreshMs: 60_000 });
  return (
    <Section title="Sampel 1 jam terakhir">
      <ErrorNote error={rows.error} onRetry={rows.reload} />
      {rows.data && rows.data.length === 0 ? <Empty>Tidak ada sampel tersimpan dalam 1 jam terakhir.</Empty> : null}
      {rows.data && rows.data.length > 0 ? (
        <div className="max-h-[28rem] overflow-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Waktu</th>
                <th scope="col" className="num">Mobil</th>
                <th scope="col" className="num">Motor</th>
                <th scope="col" className="num">Bus</th>
                <th scope="col" className="num">Truk</th>
                <th scope="col" className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.data.map((d) => (
                <tr key={d.id}>
                  <td>{fmtDateTime(d.timestamp)}</td>
                  <td className="num">{d.car_count}</td>
                  <td className="num">{d.motorcycle_count}</td>
                  <td className="num">{d.bus_count}</td>
                  <td className="num">{d.truck_count}</td>
                  <td className="num font-medium">{d.total_vehicle}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Section>
  );
}

/** The chart's numbers as a table, for screen readers and exact reading. */
function TableView({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-6">
      <summary className="cursor-pointer text-small underline underline-offset-4">Lihat sebagai tabel</summary>
      <div className="mt-3 max-h-[24rem] overflow-auto">
        <table className="data-table">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={i > 0 ? "num" : undefined}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row[0])}>
                {row.map((cell, i) => (
                  <td key={i} className={i > 0 ? "num" : undefined}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
