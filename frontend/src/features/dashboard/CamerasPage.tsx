import { useId, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { api, ApiError } from "@/lib/api";
import type { Camera } from "@/lib/types";
import { useFetch } from "@/lib/useFetch";
import { button, buttonQuiet, Empty, ErrorNote, PageHeader, Section, StreamBadge } from "./ui";

type Draft = { name: string; location: string; latitude: string; longitude: string; stream_url: string; status: "active" | "inactive" };

const EMPTY: Draft = { name: "", location: "", latitude: "", longitude: "", stream_url: "", status: "active" };

const toDraft = (c: Camera): Draft => ({
  name: c.name,
  location: c.location,
  latitude: c.latitude?.toString() ?? "",
  longitude: c.longitude?.toString() ?? "",
  stream_url: c.stream_url ?? "",
  status: c.status,
});

const toBody = (d: Draft) => ({
  name: d.name.trim(),
  location: d.location.trim(),
  // The API wants both coordinates or neither.
  latitude: d.latitude.trim() ? Number(d.latitude) : null,
  longitude: d.longitude.trim() ? Number(d.longitude) : null,
  stream_url: d.stream_url.trim(),
  status: d.status,
});

/** Admin only (the route and the API both check the role). */
export function CamerasPage() {
  const cameras = useFetch<Camera[]>("/api/cameras", { refreshMs: 15_000 });
  const [editing, setEditing] = useState<Camera | "new" | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const maxActive = Number(cameras.meta?.max_active ?? 3);
  const activeCount = (cameras.data ?? []).filter((c) => c.status === "active").length;

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      cameras.reload();
    } catch (err) {
      setError(err as ApiError);
    }
  };

  const toggle = (c: Camera) =>
    run(() => api(`/api/cameras/${c.id}`, { method: "PUT", json: { status: c.status === "active" ? "inactive" : "active" } }));

  const remove = (c: Camera) => {
    if (!window.confirm(`Hapus kamera "${c.name}"? Kamera berhenti dipantau. Riwayat deteksinya tetap tersimpan.`)) return;
    run(() => api(`/api/cameras/${c.id}`, { method: "DELETE" }));
  };

  return (
    <>
      <PageHeader title="Kamera">
        <button type="button" className={button} onClick={() => setEditing("new")}>
          Tambah kamera
        </button>
      </PageHeader>
      <p className="mt-3 text-muted">
        {activeCount} dari {maxActive} kamera aktif. Kamera aktif langsung dibaca layanan ingest dalam beberapa detik.
      </p>

      <div className="mt-6 grid gap-3">
        <ErrorNote error={cameras.error} onRetry={cameras.reload} />
        <ErrorNote error={error} />
      </div>

      {editing ? (
        <CameraForm
          key={editing === "new" ? "new" : editing.id}
          camera={editing === "new" ? null : editing}
          onDone={() => {
            setEditing(null);
            cameras.reload();
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}

      <Section title="Daftar kamera">
        {cameras.data && cameras.data.length === 0 ? <Empty>Belum ada kamera. Tambahkan kamera pertama.</Empty> : null}
        {cameras.data && cameras.data.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Lokasi</th>
                  <th scope="col">Status</th>
                  <th scope="col">Koneksi</th>
                  <th scope="col">
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cameras.data.map((c) => (
                  <tr key={c.id}>
                    <td className="font-medium">{c.name}</td>
                    <td>{c.location}</td>
                    <td>{c.status === "active" ? "Aktif" : "Nonaktif"}</td>
                    <td>
                      {c.status === "active" ? <StreamBadge state={c.stream?.state ?? "unknown"} /> : "–"}
                      {c.stream?.last_error && c.stream.state !== "online" ? (
                        <span className="mt-1 block max-w-[28ch] text-small text-muted">{c.stream.last_error}</span>
                      ) : null}
                    </td>
                    <td>
                      <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" className={buttonQuiet} onClick={() => setEditing(c)}>
                          Ubah
                        </button>
                        <button
                          type="button"
                          className={buttonQuiet}
                          disabled={c.status === "inactive" && activeCount >= maxActive}
                          title={c.status === "inactive" && activeCount >= maxActive ? `Maksimal ${maxActive} kamera aktif` : undefined}
                          onClick={() => toggle(c)}
                        >
                          {c.status === "active" ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button type="button" className={buttonQuiet} onClick={() => remove(c)}>
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Section>
    </>
  );
}

function CameraForm({ camera, onDone, onCancel }: { camera: Camera | null; onDone: () => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(camera ? toDraft(camera) : EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const set = (key: keyof Draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(camera ? `/api/cameras/${camera.id}` : "/api/cameras", { method: camera ? "PUT" : "POST", json: toBody(draft) });
      onDone();
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setBusy(false);
    }
  };

  const fieldError = (name: string) => error?.fieldErrors.find((f) => f.field === name)?.message;
  const formErrors = error?.fieldErrors.filter((f) => !f.field || !(f.field in EMPTY)) ?? [];

  return (
    <Section title={camera ? `Ubah ${camera.name}` : "Tambah kamera"}>
      <form onSubmit={submit} className="grid gap-5 bg-surface p-5 lg:grid-cols-2" noValidate>
        <Field label="Nama" value={draft.name} onChange={set("name")} error={fieldError("name")} required maxLength={120} hint="mis. CAM-04" />
        <Field label="Lokasi" value={draft.location} onChange={set("location")} error={fieldError("location")} required maxLength={255} />
        <Field label="Latitude" value={draft.latitude} onChange={set("latitude")} error={fieldError("latitude")} inputMode="decimal" hint="mis. -5.3673, kosongkan bila belum tahu" />
        <Field label="Longitude" value={draft.longitude} onChange={set("longitude")} error={fieldError("longitude")} inputMode="decimal" hint="mis. 105.2325" />
        <div className="lg:col-span-2">
          <Field
            label="Alamat stream"
            value={draft.stream_url}
            onChange={set("stream_url")}
            error={fieldError("stream_url")}
            required
            hint="Seribu Wajah: https://seribuwajah.bandarlampungkota.go.id/list?cctv=<id>"
          />
        </div>
        <fieldset className="m-0 flex gap-6 border-0 p-0">
          <legend className="mb-2">Status</legend>
          {(["active", "inactive"] as const).map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input type="radio" name="status" checked={draft.status === s} onChange={() => set("status")(s)} />
              {s === "active" ? "Aktif" : "Nonaktif"}
            </label>
          ))}
        </fieldset>

        <div className="grid gap-3 lg:col-span-2">
          {error && error.fieldErrors.length === 0 ? <ErrorNote error={error} /> : null}
          {formErrors.map((f) => (
            <p key={f.message} role="alert" className="m-0 bg-deep px-4 py-3 text-deep-ink">
              {f.message}
            </p>
          ))}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={button}>
              {busy ? "Menyimpan…" : "Simpan"}
            </button>
            <button type="button" onClick={onCancel} className={buttonQuiet}>
              Batal
            </button>
          </div>
        </div>
      </form>
    </Section>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  hint,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const id = useId();
  return (
    <div className="grid content-start gap-1">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-note`}
        className="field"
        {...rest}
      />
      <span id={`${id}-note`} className={`text-small ${error ? "font-medium" : "text-muted"}`}>
        {error ?? hint}
      </span>
    </div>
  );
}
