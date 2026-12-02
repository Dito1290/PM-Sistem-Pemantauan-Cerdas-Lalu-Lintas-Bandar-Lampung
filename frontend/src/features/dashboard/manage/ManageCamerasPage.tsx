import { motion } from "motion/react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Dialog } from "@/components/ui/Dialog";
import { RequireRole } from "@/features/auth/RequireAuth";
import { api, ApiError, type Camera, type CameraInput } from "@/lib/api";
import { Loading, LoadError } from "../components/QueryState";
import { StreamStatus } from "../components/StatusLabel";
import { useCameras, useRefreshCameras } from "../queries";
import { CameraForm } from "./CameraForm";

const MAX_ACTIVE = 3;

const enter = (order: number) => ({
  initial: { opacity: 0, y: 22 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.65, ease: [0.22, 1, 0.36, 1] as const, delay: 0.1 + order * 0.08 },
});

type Editing = { mode: "create" } | { mode: "edit"; camera: Camera } | null;

export function ManageCamerasPage() {
  return (
    <RequireRole role="admin">
      <ManageCameras />
    </RequireRole>
  );
}

function ManageCameras() {
  const cameras = useCameras();
  const refresh = useRefreshCameras();
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<Camera | null>(null);
  const [notice, setNotice] = useState<{ tone: "done" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const report = (failure: unknown) =>
    setNotice({ tone: "error", text: failure instanceof ApiError ? failure.message : "Perubahan tidak dapat disimpan." });

  const save = async (input: CameraInput) => {
    if (editing?.mode === "edit") {
      await api.updateCamera(editing.camera.id, input);
      refresh(editing.camera.id);
      setNotice({ tone: "done", text: `Kamera ${input.name} disimpan.` });
    } else {
      await api.createCamera(input);
      refresh();
      setNotice({ tone: "done", text: `Kamera ${input.name} ditambahkan.` });
    }
    setEditing(null);
  };

  const toggle = async (camera: Camera) => {
    setBusyId(camera.id);
    setNotice(null);
    const status = camera.status === "active" ? "inactive" : "active";
    try {
      await api.updateCamera(camera.id, { status });
      refresh(camera.id);
      setNotice({ tone: "done", text: `${camera.name} ${status === "active" ? "diaktifkan" : "dinonaktifkan"}.` });
    } catch (failure) {
      report(failure);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (camera: Camera) => {
    setBusyId(camera.id);
    try {
      await api.deleteCamera(camera.id);
      refresh(camera.id);
      setNotice({ tone: "done", text: `${camera.name} dihapus dari daftar.` });
      setDeleting(null);
    } catch (failure) {
      report(failure);
      setDeleting(null);
    } finally {
      setBusyId(null);
    }
  };

  // The three row actions, shared by the phone list and the desktop table.
  const actionsFor = (camera: Camera) => (
    <>
      <button type="button" className="btn-text" onClick={() => { setNotice(null); setEditing({ mode: "edit", camera }); }}>
        Ubah
      </button>
      <button type="button" className="btn-text" disabled={busyId === camera.id} onClick={() => void toggle(camera)}>
        {camera.status === "active" ? "Nonaktifkan" : "Aktifkan"}
      </button>
      <button type="button" className="btn-text" onClick={() => { setNotice(null); setDeleting(camera); }}>
        Hapus
      </button>
    </>
  );

  const list = cameras.data ?? [];
  const active = list.filter((c) => c.status === "active").length;

  return (
    <>
      <section aria-labelledby="kelola-title" className="flex flex-wrap items-end justify-between gap-6 pt-10 pb-8 lg:pt-14">
        <div>
          <h1 id="kelola-title" className="text-head">
            Kelola kamera
          </h1>
          <p className="mt-4 max-w-[60ch]">
            {cameras.isSuccess ? `${active} dari ${MAX_ACTIVE} kamera aktif. ` : ""}
            Kamera aktif langsung dibaca model. Kamera yang dihapus disembunyikan, riwayat deteksinya tetap tersimpan.
          </p>
        </div>
        <button type="button" className="btn btn-primary siger-cut" onClick={() => { setNotice(null); setEditing({ mode: "create" }); }}>
          Tambah kamera
        </button>
      </section>

      {notice ? (
        <p role={notice.tone === "error" ? "alert" : "status"} className={`mb-4 px-4 py-3 ${notice.tone === "error" ? "bg-deep text-deep-ink" : "bg-surface-2"}`}>
          {notice.text}
        </p>
      ) : null}

      {cameras.isPending ? (
        <Loading>Memuat kamera…</Loading>
      ) : cameras.isError ? (
        <LoadError error={cameras.error} onRetry={() => cameras.refetch()} />
      ) : list.length === 0 ? (
        <p className="bg-surface p-6">Belum ada kamera. Tambahkan kamera pertama dengan tombol di atas.</p>
      ) : (
        <>
        <motion.ul {...enter(1)} className="m-0 flex list-none flex-col gap-0.5 p-0 md:hidden">
          {list.map((camera) => (
            <li key={camera.id} className="bg-surface p-5">
              <Link to={`/dasbor/kamera/${camera.id}`} className="text-lead tracking-[-0.03em]">
                {camera.name}
              </Link>
              <p className="mt-1">{camera.location}</p>
              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>{camera.status === "active" ? "Aktif" : "Nonaktif"}</span>
                <StreamStatus state={camera.status === "inactive" ? "stopped" : camera.stream?.state} />
              </p>
              <div className="mt-3 -ml-2">
                {actionsFor(camera)}
              </div>
            </li>
          ))}
        </motion.ul>
        <motion.div {...enter(1)} data-ui className="hidden bg-surface px-5 py-2 md:block lg:px-6">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Kamera</th>
                <th scope="col">Status</th>
                <th scope="col">Stream</th>
                <th scope="col">Koordinat</th>
                <th scope="col" className="num">Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {list.map((camera) => (
                <tr key={camera.id}>
                  <td>
                    <Link to={`/dasbor/kamera/${camera.id}`} className="font-medium underline-offset-4 hover:underline">
                      {camera.name}
                    </Link>
                    <span className="block text-small">{camera.location}</span>
                  </td>
                  <td>{camera.status === "active" ? "Aktif" : "Nonaktif"}</td>
                  <td>
                    <StreamStatus state={camera.status === "inactive" ? "stopped" : camera.stream?.state} />
                  </td>
                  <td className="text-small">
                    {camera.latitude !== null && camera.longitude !== null ? `${camera.latitude}, ${camera.longitude}` : "Belum diisi"}
                  </td>
                  <td className="num whitespace-nowrap">
                    {actionsFor(camera)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </motion.div>
        </>
      )}

      <Dialog
        open={editing !== null}
        title={editing?.mode === "edit" ? `Ubah ${editing.camera.name}` : "Tambah kamera"}
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <CameraForm
            key={editing.mode === "edit" ? editing.camera.id : "new"}
            camera={editing.mode === "edit" ? editing.camera : undefined}
            onSubmit={save}
            onCancel={() => setEditing(null)}
          />
        ) : null}
      </Dialog>

      <Dialog open={deleting !== null} title={`Hapus ${deleting?.name ?? "kamera"}?`} onClose={() => setDeleting(null)}>
        <p>Kamera berhenti dipantau dan hilang dari daftar. Riwayat deteksi dan statistiknya tetap tersimpan di basis data.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-quiet" onClick={() => setDeleting(null)}>
            Batal
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={deleting !== null && busyId === deleting.id}
            onClick={() => deleting && void remove(deleting)}
          >
            Hapus kamera
          </button>
        </div>
      </Dialog>
    </>
  );
}
