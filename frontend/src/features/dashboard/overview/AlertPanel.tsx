import { useId, useState, type FormEvent } from "react";
import { useLive } from "../live/LiveProvider";

const canNotify = typeof window !== "undefined" && "Notification" in window;

/** Where the operator sets the crowding threshold and turns browser notifications on. */
export function AlertPanel({ crowdedCount }: { crowdedCount: number }) {
  const { alert, setAlert } = useLive();
  const inputId = useId();
  const [draft, setDraft] = useState(alert.threshold?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(canNotify && Notification.permission === "denied");

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim() === "") {
      setError(null);
      setAlert({ threshold: null, notify: false });
      return;
    }
    const value = Number(draft);
    if (!Number.isInteger(value) || value < 1 || value > 999) {
      setError("Isi bilangan bulat 1 sampai 999.");
      return;
    }
    setError(null);
    setAlert({ ...alert, threshold: value });
  };

  const toggleNotify = async () => {
    if (alert.notify) return setAlert({ ...alert, notify: false });
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    setDenied(permission === "denied");
    if (permission === "granted") setAlert({ ...alert, notify: true });
  };

  return (
    <section aria-labelledby="alert-title" className="bg-surface p-5 lg:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="alert-title" className="text-lead tracking-[-0.03em]">
          Peringatan kepadatan
        </h2>
        <p className="m-0" aria-live="polite">
          {alert.threshold === null
            ? "Mati"
            : crowdedCount > 0
              ? <strong className="bg-deep px-2 py-0.5 font-medium text-deep-ink">{crowdedCount} kamera melewati batas</strong>
              : "Semua kamera di bawah batas"}
        </p>
      </div>

      <form onSubmit={save} className="mt-5 flex flex-wrap items-end gap-3" noValidate>
        <div className="min-w-[14rem] flex-1">
          <label htmlFor={inputId} className="mb-2 block font-medium">
            Batas kendaraan per frame, per kamera
          </label>
          <input
            id={inputId}
            className="field-input bg-ground"
            inputMode="numeric"
            placeholder="Contoh: 40"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${inputId}-help`}
          />
        </div>
        <button type="submit" className="btn btn-primary">
          Simpan
        </button>
        {alert.threshold !== null ? (
          <button type="button" className="btn btn-quiet" onClick={() => { setDraft(""); setError(null); setAlert({ threshold: null, notify: false }); }}>
            Matikan
          </button>
        ) : null}
      </form>
      <p id={`${inputId}-help`} className="mt-2 text-small">
        {error ?? "Kamera yang mencapai batas ditandai “Padat”. Garis putus-putus di grafik live menunjukkan batasnya."}
      </p>

      {canNotify && alert.threshold !== null ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
          <button type="button" className="btn-text -ml-2" aria-pressed={alert.notify} onClick={() => void toggleNotify()}>
            {alert.notify ? "Matikan notifikasi browser" : "Nyalakan notifikasi browser"}
          </button>
          <span className="text-small">
            {denied
              ? "Notifikasi diblokir browser. Izinkan lewat ikon gembok di bilah alamat."
              : alert.notify
                ? "Paling sering satu notifikasi per kamera tiap 5 menit."
                : null}
          </span>
        </div>
      ) : null}
    </section>
  );
}
