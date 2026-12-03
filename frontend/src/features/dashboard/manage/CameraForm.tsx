import { useState, type FormEvent } from "react";
import { SelectField, TextField } from "@/components/ui/Field";
import { ApiError, type Camera, type CameraInput, type CameraStatus } from "@/lib/api";

type Draft = { name: string; location: string; latitude: string; longitude: string; stream_url: string; status: CameraStatus };
type Errors = Partial<Record<keyof Draft, string>>;

const toDraft = (camera?: Camera): Draft => ({
  name: camera?.name ?? "",
  location: camera?.location ?? "",
  latitude: camera?.latitude?.toString() ?? "",
  longitude: camera?.longitude?.toString() ?? "",
  stream_url: camera?.stream_url ?? "",
  status: camera?.status ?? "inactive",
});

/** The same rules as backend/citysight/schemas.py, checked before the round trip. */
function check(draft: Draft): { input?: CameraInput; errors: Errors } {
  const errors: Errors = {};
  if (!draft.name.trim()) errors.name = "Nama wajib diisi.";
  else if (draft.name.trim().length > 120) errors.name = "Nama paling panjang 120 karakter.";
  if (!draft.location.trim()) errors.location = "Lokasi wajib diisi.";
  if (!draft.stream_url.trim()) errors.stream_url = "URL stream wajib diisi.";

  const lat = draft.latitude.trim() === "" ? null : Number(draft.latitude.replace(",", "."));
  const lng = draft.longitude.trim() === "" ? null : Number(draft.longitude.replace(",", "."));
  if ((lat === null) !== (lng === null)) {
    errors[lat === null ? "latitude" : "longitude"] = "Isi latitude dan longitude bersamaan, atau kosongkan keduanya.";
  }
  if (lat !== null && (Number.isNaN(lat) || lat < -90 || lat > 90)) errors.latitude = "Latitude antara -90 dan 90.";
  if (lng !== null && (Number.isNaN(lng) || lng < -180 || lng > 180)) errors.longitude = "Longitude antara -180 dan 180.";

  if (Object.keys(errors).length) return { errors };
  const round = (n: number | null) => (n === null ? null : Math.round(n * 1e6) / 1e6);
  return {
    errors,
    input: {
      name: draft.name.trim(),
      location: draft.location.trim(),
      latitude: round(lat),
      longitude: round(lng),
      stream_url: draft.stream_url.trim(),
      status: draft.status,
    },
  };
}

type CameraFormProps = {
  camera?: Camera;
  onSubmit: (input: CameraInput) => Promise<unknown>;
  onCancel: () => void;
};

export function CameraForm({ camera, onSubmit, onCancel }: CameraFormProps) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(camera));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (field: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const { input, errors: found } = check(draft);
    setErrors(found);
    setFormError(null);
    if (!input) return;
    setSaving(true);
    try {
      await onSubmit(input);
    } catch (failure) {
      setSaving(false);
      if (failure instanceof ApiError && failure.fields.length) {
        const fromServer: Errors = {};
        for (const { field, message } of failure.fields) {
          if (field && field in draft) fromServer[field as keyof Draft] = message;
        }
        setErrors(fromServer);
        if (Object.keys(fromServer).length === 0) setFormError(failure.message);
      } else {
        setFormError(failure instanceof ApiError ? failure.message : "Kamera tidak dapat disimpan.");
      }
    }
  };

  return (
    <form className="flex flex-col gap-5" onSubmit={submit} noValidate>
      <TextField label="Nama" value={draft.name} onChange={set("name")} error={errors.name} maxLength={120} autoFocus />
      <TextField
        label="Lokasi"
        value={draft.location}
        onChange={set("location")}
        error={errors.location}
        hint="Contoh: Jl. Z.A. Pagar Alam, Rajabasa"
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="Latitude" inputMode="decimal" value={draft.latitude} onChange={set("latitude")} error={errors.latitude} placeholder="-5.3673" />
        <TextField label="Longitude" inputMode="decimal" value={draft.longitude} onChange={set("longitude")} error={errors.longitude} placeholder="105.2325" />
      </div>
      <TextField
        label="URL stream"
        type="url"
        value={draft.stream_url}
        onChange={set("stream_url")}
        error={errors.stream_url}
        hint="rtsp, rtsps, http, atau https. Hanya admin yang dapat melihat URL ini."
        placeholder="https://…/index.m3u8"
      />
      <SelectField
        label="Status"
        value={draft.status}
        onChange={set("status")}
        error={errors.status}
        hint="Kamera aktif langsung dipantau. Maksimal 3 kamera aktif."
      >
        <option value="active">Aktif</option>
        <option value="inactive">Nonaktif</option>
      </SelectField>

      {formError ? (
        <p role="alert" className="bg-deep px-4 py-3 text-deep-ink">
          {formError}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-quiet" onClick={onCancel}>
          Batal
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Menyimpan…" : camera ? "Simpan perubahan" : "Tambah kamera"}
        </button>
      </div>
    </form>
  );
}
