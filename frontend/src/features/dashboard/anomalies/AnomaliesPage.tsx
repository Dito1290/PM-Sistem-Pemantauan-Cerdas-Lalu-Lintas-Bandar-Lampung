import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError, type Anomaly, type AnomalyQuery, type AnomalyType, type Verdict } from "@/lib/api";
import { formatAgo, formatClock, formatLongDate } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { Loading, LoadError } from "../components/QueryState";
import { keys, useAnomalies } from "../queries";
import { ANOMALY_LABEL } from "./labels";

const EASE = [0.22, 1, 0.36, 1] as const;

const VIEWS: { id: string; label: string; query: AnomalyQuery }[] = [
  { id: "active", label: "Sedang terjadi", query: { status: "active" } },
  { id: "pending", label: "Belum ditinjau", query: { review: "pending" } },
  { id: "all", label: "Semua", query: {} },
];

/*
 * The operator's alert desk: every anomaly indication from the backend, newest
 * first, with the photo taken when it started and a verdict the operator gives
 * (right / false alarm). Verdicts feed the backend's precision summary.
 */
export function AnomaliesPage() {
  const [view, setView] = useState(VIEWS[0].id);
  const [type, setType] = useState<AnomalyType | "">("");
  const typeId = useId();
  const base = VIEWS.find((v) => v.id === view)!.query;
  const anomalies = useAnomalies(type ? { ...base, type } : base);

  return (
    <>
      <section aria-labelledby="peringatan-title" className="pt-10 pb-8 lg:pt-14">
        <h1 id="peringatan-title" className="text-head">
          Peringatan
        </h1>
        <p className="mt-4 max-w-[64ch]">
          Indikasi kejadian tidak wajar dari model, bukan kejadian yang pasti. Periksa fotonya, lalu tandai benar atau
          salah supaya ketepatan sistem bisa diukur.
        </p>
      </section>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div role="tablist" aria-label="Tampilan" className="flex flex-wrap gap-x-6">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={view === v.id}
              onClick={() => setView(v.id)}
              className={`py-2 ${view === v.id ? "font-medium underline decoration-2 underline-offset-8" : "opacity-80 hover:opacity-100"}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <label htmlFor={typeId} className="flex items-center gap-3">
          <span className="text-small">Jenis</span>
          <select id={typeId} className="field-input min-h-[2.75rem] w-auto py-2" value={type} onChange={(e) => setType(e.target.value as AnomalyType | "")}>
            <option value="">Semua jenis</option>
            {(Object.keys(ANOMALY_LABEL) as AnomalyType[]).map((t) => (
              <option key={t} value={t}>
                {ANOMALY_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-6">
        {anomalies.isPending ? (
          <Loading>Memuat peringatan…</Loading>
        ) : anomalies.isError ? (
          <LoadError error={anomalies.error} onRetry={() => anomalies.refetch()} />
        ) : anomalies.data.length === 0 ? (
          <p className="bg-surface p-6">
            {view === "active" ? "Tidak ada kejadian tidak wajar saat ini." : "Tidak ada peringatan untuk pilihan ini."}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {anomalies.data.map((anomaly, i) => (
              <motion.li
                key={anomaly.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: EASE, delay: Math.min(i, 6) * 0.05 }}
              >
                <AnomalyCard anomaly={anomaly} />
              </motion.li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function AnomalyCard({ anomaly }: { anomaly: Anomaly }) {
  const now = useNow(10_000);
  const active = anomaly.status === "active";

  return (
    <article
      aria-labelledby={`anomaly-${anomaly.id}`}
      className={`grid grid-cols-1 gap-5 bg-surface p-5 lg:grid-cols-2 lg:p-6 ${active ? "border-l-4 border-ink" : ""}`}
    >
      <AnomalyPhoto anomaly={anomaly} />

      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={`px-2 py-0.5 text-small font-medium ${active ? "bg-deep text-deep-ink" : "bg-surface-2"}`}>
            {active ? "Sedang terjadi" : "Selesai"}
          </span>
          <span className="text-small">
            Mulai {formatClock(anomaly.started_at)} WIB · {formatAgo(anomaly.started_at, now)}
          </span>
        </div>
        <div>
          <h2 id={`anomaly-${anomaly.id}`} className="text-lead tracking-[-0.03em]">
            {ANOMALY_LABEL[anomaly.type] ?? anomaly.type}
          </h2>
          <Link to={`/dasbor/kamera/${anomaly.camera_id}`} className="mt-1 inline-block underline underline-offset-4">
            {anomaly.camera_name ?? `Kamera ${anomaly.camera_id}`}
          </Link>
        </div>
        <p className="m-0">{anomaly.message}</p>
        <p className="m-0 text-small text-muted">
          {formatLongDate(new Date(anomaly.started_at))}
          {anomaly.ended_at ? ` · berakhir ${formatClock(anomaly.ended_at)} WIB` : ""}
        </p>
        <Review anomaly={anomaly} />
      </div>
    </article>
  );
}

/** The photo needs the login header, so it is fetched as a Blob and shown from a blob: URL. */
function AnomalyPhoto({ anomaly }: { anomaly: Anomaly }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!anomaly.photo_url) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    api
      .anomalyPhoto(anomaly.id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [anomaly.id, anomaly.photo_url]);

  return (
    <div className="aspect-video w-full overflow-hidden bg-surface-2">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" title="Buka foto ukuran penuh">
          <img src={url} alt={`Foto saat peringatan dimulai di ${anomaly.camera_name ?? "kamera"}`} className="h-full w-full object-cover" />
        </a>
      ) : (
        <p className="m-0 flex h-full items-center justify-center p-4 text-center text-small text-muted">
          {!anomaly.photo_url || failed ? "Foto tidak tersedia untuk peringatan ini." : "Memuat foto…"}
        </p>
      )}
    </div>
  );
}

/** Right or false alarm, with an optional note; can be changed later, the last verdict counts. */
function Review({ anomaly }: { anomaly: Anomaly }) {
  const queryClient = useQueryClient();
  const noteId = useId();
  const [editing, setEditing] = useState(anomaly.review === null);
  const [note, setNote] = useState(anomaly.review?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setEditing(anomaly.review === null), [anomaly.review]);

  const send = async (verdict: Verdict) => {
    setBusy(true);
    setError(null);
    try {
      await api.reviewAnomaly(anomaly.id, verdict, note.trim() || null);
      await queryClient.invalidateQueries({ queryKey: keys.anomalies });
      setEditing(false);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Penilaian tidak dapat disimpan.");
    } finally {
      setBusy(false);
    }
  };

  if (anomaly.review && !editing) {
    const right = anomaly.review.verdict === "true";
    return (
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 bg-surface-2 px-4 py-3">
        <span className="font-medium">{right ? "Benar, perlu perhatian" : "Salah, peringatan palsu"}</span>
        <span className="text-small">
          oleh {anomaly.review.by} · {formatClock(anomaly.review.at)} WIB{anomaly.review.note ? ` · "${anomaly.review.note}"` : ""}
        </span>
        <button type="button" className="btn-text ml-auto" onClick={() => setEditing(true)}>
          Ubah
        </button>
      </div>
    );
  }

  return (
    <div className="mt-auto flex flex-col gap-3">
      <label htmlFor={noteId} className="sr-only">
        Catatan untuk peringatan ini
      </label>
      <input
        id={noteId}
        className="field-input bg-ground"
        placeholder="Catatan (opsional), misalnya: mobil mogok"
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void send("true")}>
          Benar, perlu perhatian
        </button>
        <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void send("false")}>
          Salah, peringatan palsu
        </button>
      </div>
      {error ? (
        <p role="alert" className="m-0 bg-deep px-4 py-2 text-deep-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
