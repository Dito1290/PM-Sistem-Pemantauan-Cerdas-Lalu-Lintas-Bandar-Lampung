import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, ApiError, type Anomaly, type AnomalyFilter, type AnomalyType, type Verdict } from "@/lib/api";
import { formatInteger } from "@/lib/format";
import { Loading, LoadError } from "../components/QueryState";
import { useCameras } from "../queries";
import { ANOMALY_LABELS } from "./labels";
import { streetName } from "@/features/landing/data/cameras";

const PER_PAGE = 20;
/** The backend raises and closes alerts on its own; this keeps the list current without a reload. */
const REFRESH_MS = 30_000;

const dateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const formatDateTime = (iso: string) => `${dateTime.format(new Date(iso))} WIB`;

function formatDuration(from: string, to: string | null) {
  const minutes = Math.max(0, Math.round(((to ? new Date(to).getTime() : Date.now()) - new Date(from).getTime()) / 60_000));
  const text = minutes < 60 ? `${minutes} menit` : `${Math.floor(minutes / 60)} jam ${minutes % 60} menit`;
  return to ? `berlangsung ${text}` : `sudah ${text}`;
}

export function AnomaliesPage() {
  const [params, setParams] = useSearchParams();
  const filter: AnomalyFilter = {
    status: (params.get("status") || undefined) as AnomalyFilter["status"],
    camera_id: Number(params.get("kamera")) || undefined,
    type: (params.get("jenis") || undefined) as AnomalyType | undefined,
    review: (params.get("tinjauan") || undefined) as AnomalyFilter["review"],
    page: Math.max(1, Number(params.get("hal")) || 1),
    per_page: PER_PAGE,
  };

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "hal") next.delete("hal"); // a new filter starts at page 1
    setParams(next, { replace: key !== "hal" });
  };

  const cameras = useCameras();
  const list = useQuery({
    queryKey: ["anomalies", filter],
    queryFn: () => api.anomalies(filter),
    refetchInterval: REFRESH_MS,
    placeholderData: keepPreviousData,
  });
  const items = list.data?.data ?? [];
  const meta = list.data?.meta;

  return (
    <>
      <header className="pt-10">
        <h1 className="text-head">Anomali</h1>
        <p className="mt-4 max-w-[60ch]">
          Setiap peringatan adalah <em>indikasi</em>, bukan kejadian pasti. Periksa fotonya, lalu tandai benar atau salah.
          Tinjauan ini dipakai untuk mengukur ketepatan aturan deteksi.
        </p>
      </header>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="Status" value={params.get("status") ?? ""} onChange={(v) => setParam("status", v)}
          options={[["", "Semua"], ["active", "Aktif"], ["ended", "Selesai"]]} />
        <Select label="Kamera" value={params.get("kamera") ?? ""} onChange={(v) => setParam("kamera", v)}
          options={[["", "Semua kamera"], ...(cameras.data ?? []).map((c) => [String(c.id), streetName(c.name)] as [string, string])]} />
        <Select label="Jenis" value={params.get("jenis") ?? ""} onChange={(v) => setParam("jenis", v)}
          options={[["", "Semua jenis"], ...(Object.entries(ANOMALY_LABELS) as [string, string][])]} />
        <Select label="Tinjauan" value={params.get("tinjauan") ?? ""} onChange={(v) => setParam("tinjauan", v)}
          options={[["", "Semua"], ["pending", "Belum ditinjau"], ["true", "Ditandai benar"], ["false", "Ditandai salah"]]} />
      </div>

      <div className="mt-8 grid gap-4">
        {list.isPending ? <Loading>Memuat anomali…</Loading> : null}
        {list.isError ? <LoadError error={list.error} onRetry={() => void list.refetch()} /> : null}
        {list.isSuccess && items.length === 0 ? (
          <p className="bg-surface px-5 py-6">Tidak ada anomali yang cocok dengan filter.</p>
        ) : null}
        <ul className="m-0 grid list-none gap-4 p-0">
          {items.map((a) => (
            <AnomalyCard key={a.id} anomaly={a} />
          ))}
        </ul>
        {meta && meta.pages > 1 ? (
          <nav aria-label="Halaman" className="flex flex-wrap items-center gap-4">
            <button type="button" className="btn btn-quiet" disabled={filter.page <= 1} onClick={() => setParam("hal", String(filter.page - 1))}>
              Sebelumnya
            </button>
            <span>
              Halaman {filter.page} dari {meta.pages} · {formatInteger(meta.total)} anomali
            </span>
            <button type="button" className="btn btn-quiet" disabled={filter.page >= meta.pages} onClick={() => setParam("hal", String(filter.page + 1))}>
              Berikutnya
            </button>
          </nav>
        ) : null}
      </div>

      <ReviewSummary />
    </>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-medium">
        {label}
      </label>
      <select id={id} className="field-input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Closed: a thumbnail and the facts. Opened: the large photo, the message and the review form. */
function AnomalyCard({ anomaly: a }: { anomaly: Anomaly }) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const review = a.review;

  return (
    <li className={`grid gap-4 bg-surface p-4 ${open ? "lg:grid-cols-[minmax(0,420px)_1fr] lg:p-5" : "grid-cols-[7rem_1fr] items-center sm:grid-cols-[9rem_1fr]"}`}>
      <AnomalyPhoto anomaly={a} />
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-lead tracking-[-0.03em]">{ANOMALY_LABELS[a.type] ?? a.type}</h2>
          <span className={`px-2 py-0.5 text-small font-medium ${a.status === "active" ? "bg-field text-field-ink" : "bg-surface-2"}`}>
            {a.status === "active" ? "Aktif" : "Selesai"}
          </span>
          <span className="text-small text-muted">
            {review ? (review.verdict === "true" ? "✓ Ditandai benar" : "✕ Ditandai salah") : "Belum ditinjau"}
          </span>
        </div>
        <p className="m-0 text-small text-muted">
          {a.camera_name ? streetName(a.camera_name) : `Kamera ${a.camera_id}`} · mulai {formatDateTime(a.started_at)}
          {a.ended_at ? `, selesai ${formatDateTime(a.ended_at)}` : ""} · {formatDuration(a.started_at, a.ended_at)}
        </p>
        {open ? (
          <div id={detailId} className="mt-1 flex flex-1 flex-col gap-3">
            <p className="m-0 max-w-[70ch]">{a.message}</p>
            <ReviewForm anomaly={a} />
          </div>
        ) : null}
        <button
          type="button"
          className="btn-text -ml-2 self-start"
          aria-expanded={open}
          aria-controls={open ? detailId : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Tutup rincian" : review ? "Lihat rincian" : "Buka dan tinjau"}
        </button>
      </div>
    </li>
  );
}

/** The photo needs the login header, so it is fetched and shown as a blob: URL. */
function AnomalyPhoto({ anomaly }: { anomaly: Anomaly }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!anomaly.photo_url) return;
    let url: string | null = null;
    let cancelled = false;
    api
      .anomalyPhoto(anomaly.photo_url)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [anomaly.photo_url]);

  if (!anomaly.photo_url || failed) {
    return (
      <div className="grid aspect-video place-items-center bg-surface-2 px-4 text-center text-small text-muted">
        {anomaly.type === "camera_offline" ? "Kamera mati, tidak ada foto." : "Foto tidak tersedia."}
      </div>
    );
  }
  if (!src) return <div className="aspect-video animate-pulse bg-surface-2" role="status" aria-label="Memuat foto" />;
  return (
    <a href={src} target="_blank" rel="noreferrer" title="Buka foto ukuran penuh">
      <img src={src} alt={`Foto saat peringatan dimulai. Kotak merah menandai ${photoTarget(anomaly.type)}.`} className="aspect-video w-full bg-surface-2 object-cover" />
    </a>
  );
}

const photoTarget = (type: AnomalyType) =>
  type === "people_on_road" ? "orang di badan jalan" : type === "stopped_vehicle" ? "kendaraan yang diam" : "objek yang dihitung";

function ReviewForm({ anomaly }: { anomaly: Anomaly }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(anomaly.review === null);
  const [note, setNote] = useState(anomaly.review?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noteId = useId();

  const submit = async (verdict: Verdict) => {
    setBusy(true);
    setError(null);
    try {
      await api.reviewAnomaly(anomaly.id, verdict, note.trim() || null);
      await queryClient.invalidateQueries({ queryKey: ["anomalies"] });
      await queryClient.invalidateQueries({ queryKey: ["review-summary"] });
      setEditing(false);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Penilaian tidak dapat disimpan.");
    } finally {
      setBusy(false);
    }
  };

  const review = anomaly.review;
  if (review && !editing) {
    return (
      <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-surface-2 pt-3">
        <span className={`px-2 py-0.5 text-small font-medium ${review.verdict === "true" ? "bg-deep text-deep-ink" : "bg-surface-2"}`}>
          {review.verdict === "true" ? "✓ Benar" : "✕ Salah"}
        </span>
        <span className="text-small text-muted">
          oleh {review.by}, {formatDateTime(review.at)}
          {review.note ? ` · “${review.note}”` : ""}
        </span>
        <button type="button" className="btn-text text-small" onClick={() => setEditing(true)}>
          Ubah penilaian
        </button>
      </div>
    );
  }

  return (
    <div className="mt-auto grid gap-3 border-t border-surface-2 pt-3">
      <label htmlFor={noteId} className="font-medium">
        Catatan (opsional)
      </label>
      <input id={noteId} className="field-input bg-ground" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)}
        placeholder="mis. parkir nongkrong, mobil mogok" />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submit("true")}>
          ✓ Benar, perlu perhatian
        </button>
        <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void submit("false")}>
          ✕ Salah, peringatan palsu
        </button>
        {review ? (
          <button type="button" className="btn-text" onClick={() => setEditing(false)}>
            Batal
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" className="m-0 bg-deep px-4 py-3 text-deep-ink">{error}</p> : null}
    </div>
  );
}

function ReviewSummary() {
  const summary = useQuery({ queryKey: ["review-summary"], queryFn: api.reviewSummary, refetchInterval: REFRESH_MS });
  const rows = summary.data ?? [];
  return (
    <section className="mt-14">
      <h2 className="text-lead tracking-[-0.03em]">Ketepatan peringatan, 30 hari terakhir</h2>
      <div className="mt-4">
        {summary.isPending ? <Loading>Memuat ringkasan…</Loading> : null}
        {summary.isError ? <LoadError error={summary.error} onRetry={() => void summary.refetch()} /> : null}
        {summary.isSuccess && rows.length === 0 ? <p className="bg-surface px-5 py-6">Belum ada peringatan dalam 30 hari terakhir.</p> : null}
        {rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Kamera</th>
                  <th scope="col">Jenis</th>
                  <th scope="col" className="num">Peringatan</th>
                  <th scope="col" className="num">Ditinjau</th>
                  <th scope="col" className="num">Benar</th>
                  <th scope="col" className="num">Ketepatan</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.camera_id}-${row.type}`}>
                    <td>{streetName(row.camera_name)}</td>
                    <td>{ANOMALY_LABELS[row.type] ?? row.type}</td>
                    <td className="num">{formatInteger(row.alerts)}</td>
                    <td className="num">{formatInteger(row.reviewed)}</td>
                    <td className="num">{formatInteger(row.correct)}</td>
                    <td className="num">{row.precision === null ? "–" : `${Math.round(row.precision * 100)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <p className="mt-3 text-small text-muted">Ketepatan = peringatan yang ditandai benar ÷ peringatan yang sudah ditinjau.</p>
      </div>
    </section>
  );
}
