import { useEffect, useId, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, apiBlob, ApiError, query } from "@/lib/api";
import { fmtDateTime, fmtDuration, fmtNumber } from "@/lib/format";
import { ANOMALY_LABELS, type Anomaly, type AnomalyType, type Camera, type ReviewSummaryRow } from "@/lib/types";
import { useFetch } from "@/lib/useFetch";
import { useLive } from "./live";
import { Badge, button, buttonQuiet, Empty, ErrorNote, PageHeader, Section, Select } from "./ui";

const PER_PAGE = 20;

export function AnomaliesPage() {
  const { anomalyVersion } = useLive();
  const [params, setParams] = useSearchParams();
  const filters = {
    status: params.get("status") ?? "",
    camera_id: params.get("kamera") ?? "",
    type: params.get("jenis") ?? "",
    review: params.get("tinjauan") ?? "",
  };
  const page = Number(params.get("hal") ?? 1);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("hal"); // a new filter starts at page 1
    setParams(next, { replace: true });
  };
  const setPage = (n: number) => {
    const next = new URLSearchParams(params);
    next.set("hal", String(n));
    setParams(next);
  };

  const cameras = useFetch<Camera[]>("/api/cameras");
  const list = useFetch<Anomaly[]>(`/api/anomalies${query({ ...filters, page, per_page: PER_PAGE })}`, {
    version: anomalyVersion,
  });
  const [items, setItems] = useState<Anomaly[]>([]);
  useEffect(() => setItems(list.data ?? []), [list.data]);
  const pages = Number(list.meta?.pages ?? 1);
  const total = Number(list.meta?.total ?? 0);

  return (
    <>
      <PageHeader title="Anomali" />
      <p className="mt-3 max-w-[60ch] text-muted">
        Setiap peringatan adalah <em>indikasi</em>, bukan kejadian pasti. Periksa fotonya, lalu tandai benar atau salah.
        Tinjauan ini dipakai untuk mengukur ketepatan aturan deteksi.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label="Status"
          value={filters.status}
          onChange={(v) => setFilter("status", v)}
          options={[
            { value: "", label: "Semua" },
            { value: "active", label: "Aktif" },
            { value: "ended", label: "Selesai" },
          ]}
        />
        <Select
          label="Kamera"
          value={filters.camera_id}
          onChange={(v) => setFilter("kamera", v)}
          options={[{ value: "", label: "Semua kamera" }, ...(cameras.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]}
        />
        <Select
          label="Jenis"
          value={filters.type}
          onChange={(v) => setFilter("jenis", v)}
          options={[
            { value: "", label: "Semua jenis" },
            ...(Object.keys(ANOMALY_LABELS) as AnomalyType[]).map((t) => ({ value: t, label: ANOMALY_LABELS[t] })),
          ]}
        />
        <Select
          label="Tinjauan"
          value={filters.review}
          onChange={(v) => setFilter("tinjauan", v)}
          options={[
            { value: "", label: "Semua" },
            { value: "pending", label: "Belum ditinjau" },
            { value: "true", label: "Ditandai benar" },
            { value: "false", label: "Ditandai salah" },
          ]}
        />
      </div>

      <div className="mt-8 grid gap-4">
        <ErrorNote error={list.error} onRetry={list.reload} />
        {list.data && items.length === 0 ? <Empty>Tidak ada anomali yang cocok dengan filter.</Empty> : null}
        <ul className="m-0 grid list-none gap-4 p-0">
          {items.map((a) => (
            <AnomalyCard key={a.id} anomaly={a} onChange={(next) => setItems((all) => all.map((x) => (x.id === next.id ? next : x)))} />
          ))}
        </ul>
        {pages > 1 ? (
          <nav aria-label="Halaman" className="flex items-center gap-4">
            <button type="button" className={buttonQuiet} disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Sebelumnya
            </button>
            <span className="text-small">
              Halaman {page} dari {pages} · {fmtNumber(total)} anomali
            </span>
            <button type="button" className={buttonQuiet} disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Berikutnya
            </button>
          </nav>
        ) : null}
      </div>

      <ReviewSummary version={anomalyVersion} />
    </>
  );
}

function AnomalyCard({ anomaly: a, onChange }: { anomaly: Anomaly; onChange: (a: Anomaly) => void }) {
  return (
    <li className="grid gap-5 bg-surface p-4 lg:grid-cols-[minmax(0,420px)_1fr] lg:p-5">
      <AnomalyPhoto anomaly={a} />
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-2 text-lead tracking-[-0.03em]">{ANOMALY_LABELS[a.type] ?? a.type}</h2>
          {a.status === "active" ? <Badge tone="bg-field text-field-ink">Aktif</Badge> : <Badge tone="bg-surface-2 text-ink">Selesai</Badge>}
        </div>
        <p className="m-0 text-small text-muted">
          {a.camera_name ?? `Kamera ${a.camera_id}`} · mulai {fmtDateTime(a.started_at)}
          {a.ended_at ? `, selesai ${fmtDateTime(a.ended_at)}` : ""} · {fmtDuration(a.started_at, a.ended_at)}
        </p>
        <p className="m-0 max-w-[70ch]">{a.message}</p>
        <ReviewForm anomaly={a} onChange={onChange} />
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
    apiBlob(anomaly.photo_url)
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
  if (!src) return <div className="aspect-video animate-pulse bg-surface-2" aria-label="Memuat foto" />;
  return (
    <a href={src} target="_blank" rel="noreferrer" title="Buka foto ukuran penuh">
      <img
        src={src}
        alt={`Foto saat peringatan dimulai. Kotak merah menandai ${a11yTarget(anomaly.type)}.`}
        className="aspect-video w-full bg-surface-2 object-cover"
      />
    </a>
  );
}

const a11yTarget = (type: AnomalyType) =>
  type === "people_on_road" ? "orang di badan jalan" : type === "stopped_vehicle" ? "kendaraan yang diam" : "objek yang dihitung";

function ReviewForm({ anomaly, onChange }: { anomaly: Anomaly; onChange: (a: Anomaly) => void }) {
  const [editing, setEditing] = useState(anomaly.review === null);
  const [note, setNote] = useState(anomaly.review?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const noteId = useId();

  const submit = async (verdict: "true" | "false") => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await api<Anomaly>(`/api/anomalies/${anomaly.id}/review`, {
        method: "POST",
        json: { verdict, note: note.trim() || null },
      });
      onChange(data);
      setEditing(false);
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setBusy(false);
    }
  };

  const review = anomaly.review;
  if (review && !editing) {
    return (
      <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-surface-2 pt-3">
        <Badge tone={review.verdict === "true" ? "bg-ink text-accent-ink" : "bg-surface-2 text-ink"}>
          {review.verdict === "true" ? "✓ Benar" : "✕ Salah"}
        </Badge>
        <span className="text-small text-muted">
          oleh {review.by}, {fmtDateTime(review.at)}
          {review.note ? ` · “${review.note}”` : ""}
        </span>
        <button type="button" onClick={() => setEditing(true)} className="text-small underline underline-offset-4">
          Ubah penilaian
        </button>
      </div>
    );
  }

  return (
    <div className="mt-auto grid gap-3 border-t border-surface-2 pt-3">
      <label htmlFor={noteId} className="text-small">
        Catatan (opsional)
      </label>
      <input
        id={noteId}
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
        placeholder="mis. parkir nongkrong, mobil mogok"
        className="field"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => submit("true")} className={button}>
          ✓ Benar, perlu perhatian
        </button>
        <button type="button" disabled={busy} onClick={() => submit("false")} className={buttonQuiet}>
          ✕ Salah, peringatan palsu
        </button>
        {review ? (
          <button type="button" onClick={() => setEditing(false)} className="px-2 text-small underline underline-offset-4">
            Batal
          </button>
        ) : null}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

function ReviewSummary({ version }: { version: number }) {
  const summary = useFetch<ReviewSummaryRow[]>("/api/anomalies/review-summary", { version });
  return (
    <Section title="Ketepatan peringatan, 30 hari terakhir">
      <ErrorNote error={summary.error} onRetry={summary.reload} />
      {summary.data && summary.data.length === 0 ? <Empty>Belum ada peringatan dalam 30 hari terakhir.</Empty> : null}
      {summary.data && summary.data.length > 0 ? (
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
              {summary.data.map((row) => (
                <tr key={`${row.camera_id}-${row.type}`}>
                  <td>{row.camera_name}</td>
                  <td>{ANOMALY_LABELS[row.type] ?? row.type}</td>
                  <td className="num">{row.alerts}</td>
                  <td className="num">{row.reviewed}</td>
                  <td className="num">{row.correct}</td>
                  <td className="num">{row.precision === null ? "–" : `${fmtNumber(row.precision * 100)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="mt-3 text-small text-muted">Ketepatan = peringatan yang ditandai benar ÷ peringatan yang sudah ditinjau.</p>
    </Section>
  );
}
