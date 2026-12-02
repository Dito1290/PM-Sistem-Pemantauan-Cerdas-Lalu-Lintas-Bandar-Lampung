import { useId, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { downloadText, toCsv } from "@/lib/csv";
import { formatHourMinute, wibDateOf, wibDay } from "@/lib/format";

type Mode = "hourly" | "daily";

// The backend's own limits (backend/citysight/schemas.py: TimeRange, DailyQuery).
const MAX_DAYS: Record<Mode, number> = { hourly: 31, daily: 366 };

const dayCount = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5) + 1;

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Statistics of one camera over a chosen range, downloaded as a CSV for reports. */
export function ReportSection({ cameraId, cameraName }: { cameraId: number; cameraName: string }) {
  const ids = useId();
  const [mode, setMode] = useState<Mode>("daily");
  const [from, setFrom] = useState(() => wibDay(-6));
  const [to, setTo] = useState(() => wibDay(0));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "done" | "error"; text: string } | null>(null);
  const today = wibDay(0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (!from || !to || from > to) return setMessage({ tone: "error", text: "Tanggal mulai harus sebelum atau sama dengan tanggal akhir." });
    if (dayCount(from, to) > MAX_DAYS[mode]) {
      return setMessage({ tone: "error", text: `Rentang ${mode === "hourly" ? "per jam" : "per hari"} paling panjang ${MAX_DAYS[mode]} hari.` });
    }

    setBusy(true);
    try {
      let csv: string;
      let rows: number;
      if (mode === "hourly") {
        const stats = await api.hourly(cameraId, new Date(`${from}T00:00:00+07:00`), new Date(`${to}T23:59:59+07:00`));
        rows = stats.length;
        csv = toCsv(
          ["Tanggal (WIB)", "Jam (WIB)", "Rata-rata kendaraan per frame", "Tertinggi dalam satu frame", "Jumlah frame dibaca"],
          stats.map((s) => [wibDateOf(s.hour_bucket), formatHourMinute(s.hour_bucket), s.avg_vehicle, s.max_vehicle, s.total_detections]),
        );
      } else {
        const stats = await api.daily(cameraId, from, to);
        rows = stats.length;
        csv = toCsv(
          ["Tanggal (WIB)", "Rata-rata kendaraan per frame", "Tertinggi dalam satu frame", "Jumlah frame dibaca", "Jam berisi data"],
          stats.map((s) => [s.date, s.avg_vehicle, s.max_vehicle, s.total_detections, s.hours_with_data]),
        );
      }
      if (rows === 0) {
        setMessage({ tone: "error", text: "Tidak ada statistik pada rentang ini, jadi tidak ada file yang diunduh." });
        return;
      }
      downloadText(`citysight_${slug(cameraName)}_${mode === "hourly" ? "per-jam" : "per-hari"}_${from}_${to}.csv`, csv);
      setMessage({ tone: "done", text: `${rows} baris diunduh.` });
    } catch (failure) {
      setMessage({ tone: "error", text: failure instanceof ApiError ? failure.message : "Laporan tidak dapat dibuat." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={`${ids}-title`} className="bg-surface p-5 lg:p-6">
      <h2 id={`${ids}-title`} className="text-lead tracking-[-0.03em]">
        Unduh laporan
      </h2>
      <p className="mt-1">Statistik kamera ini sebagai file CSV, bisa dibuka di Excel atau Google Sheets.</p>

      <form onSubmit={submit} className="mt-6 grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4" noValidate>
        <div>
          <label htmlFor={`${ids}-mode`} className="mb-2 block font-medium">
            Rincian
          </label>
          <select id={`${ids}-mode`} className="field-input bg-ground" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
            <option value="daily">Per hari (maks. 366 hari)</option>
            <option value="hourly">Per jam (maks. 31 hari)</option>
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-from`} className="mb-2 block font-medium">
            Dari tanggal
          </label>
          <input id={`${ids}-from`} type="date" className="field-input bg-ground" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`${ids}-to`} className="mb-2 block font-medium">
            Sampai tanggal
          </label>
          <input id={`${ids}-to`} type="date" className="field-input bg-ground" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary min-h-[3.25rem]" disabled={busy}>
          {busy ? "Menyiapkan…" : "Unduh CSV"}
        </button>
      </form>

      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} className={`mt-4 px-4 py-3 ${message.tone === "error" ? "bg-deep text-deep-ink" : "bg-surface-2"}`}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
