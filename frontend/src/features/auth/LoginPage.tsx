import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Siger } from "@/components/siger/Siger";
import { TextField } from "@/components/ui/Field";
import { ApiError, DEMO_MODE } from "@/lib/api";
import { useAuth } from "./AuthProvider";

const CAMERA_NAMES = ["Depan SD 2 Rajabasa", "Underpass Unila", "Tugu Adipura"];

const EASE = [0.22, 1, 0.36, 1] as const;
const rise = (order: number) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, ease: EASE, delay: 0.1 + order * 0.08 },
});

/** Where to go after signing in: ?next= (same-site paths only), ?kamera=, or the overview. */
function destination(params: URLSearchParams): string {
  const next = params.get("next");
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  const camera = Number(params.get("kamera"));
  return Number.isInteger(camera) && camera > 0 ? `/dasbor/kamera/${camera}` : "/dasbor";
}

function messageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return "Terjadi kesalahan. Coba lagi.";
  if (error.status === 429) {
    return error.retryAfter
      ? `Terlalu banyak percobaan masuk. Coba lagi dalam ${error.retryAfter} detik.`
      : error.message;
  }
  return error.message;
}

export function LoginPage() {
  const { status, reason, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [username, setUsername] = useState(params.get("u") ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = destination(params);

  if (status === "signed-in") return <Navigate to={target} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError("Isi nama pengguna dan kata sandi.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await login(username.trim(), password);
      navigate(target, { replace: true });
    } catch (failure) {
      setError(messageFor(failure));
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-svh bg-ground lg:grid-cols-2">
      <main className="page-x flex flex-col py-6 lg:py-8">
        <Link to="/" className="flex items-center gap-2.5 self-center text-lead font-medium tracking-[-0.04em]">
          <Siger className="h-auto w-9" />
          CitySight
        </Link>

        <div className="mx-auto my-auto w-full max-w-[440px] py-12">
          <motion.div {...rise(0)} className="text-center">
            <h1 className="text-head">Masuk ke dasbor</h1>
            <p className="mt-4 text-muted">Pantau tiga titik CCTV Kota Bandar Lampung secara langsung.</p>
          </motion.div>

          {reason ? (
            <p role="status" className="mt-8 border-l-4 border-ink bg-surface px-4 py-3">
              {reason === "expired"
                ? "Sesi Anda sudah berakhir. Silakan masuk kembali."
                : "Sesi Anda tidak berlaku lagi. Silakan masuk kembali."}
            </p>
          ) : null}

          <motion.form {...rise(1)} className="mt-8 flex flex-col gap-5 bg-surface p-6 lg:p-8" onSubmit={submit} noValidate>
            {DEMO_MODE ? (
              <p className="m-0 bg-surface-2 px-4 py-3 text-small">
                Mode demo: masuk sebagai <strong className="font-medium">admin</strong> atau{" "}
                <strong className="font-medium">operator</strong>, kata sandi <strong className="font-medium">citysight</strong>.
              </p>
            ) : null}

            <TextField
              label="Nama pengguna atau email"
              name="username"
              autoComplete="username"
              className="bg-ground"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus={!username}
            />
            <div>
              <TextField
                label="Kata sandi"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                className="bg-ground"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus={Boolean(username)}
              />
              <div className="mt-1 flex justify-end">
                <button type="button" className="btn-text -mr-2 text-small" aria-pressed={showPassword} onClick={() => setShowPassword((v) => !v)}>
                  {showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                </button>
              </div>
            </div>

            {error ? (
              <p role="alert" className="m-0 bg-deep px-4 py-3 text-deep-ink">
                {error}
              </p>
            ) : null}

            <button type="submit" className="btn btn-primary siger-cut w-full" disabled={submitting}>
              {submitting ? "Memeriksa…" : "Masuk"}
            </button>
            <p className="m-0 text-center text-small text-muted">Akun dibuat oleh admin Diskominfo Kota Bandar Lampung.</p>
          </motion.form>
        </div>

        <Link to="/" className="self-center underline underline-offset-4">
          Kembali ke beranda
        </Link>
      </main>

      {/* The city itself, in its own colours, with the three monitored points over it. */}
      <aside aria-hidden="true" className="relative hidden overflow-hidden bg-deep text-deep-ink lg:block">
        <motion.img
          src="/media/skyline-of-bandar-lampung-from-bukit-randu.jpg"
          alt=""
          width={1920}
          height={1080}
          className="absolute inset-0 h-full w-full object-cover"
          initial={{ scale: 1.08 }}
          animate={{ scale: 1 }}
          transition={{ duration: 2.4, ease: EASE }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-deep/90 via-deep/25 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-10 xl:p-14">
          <motion.p {...rise(1)} className="m-0 max-w-[18ch] text-head">
            Jalan kota, terhitung.
          </motion.p>
          <ul className="m-0 mt-8 flex list-none flex-wrap gap-2 p-0">
            {CAMERA_NAMES.map((name, i) => (
              <motion.li key={name} {...rise(2 + i)} className="flex items-center gap-2 bg-ground/15 px-3 py-1.5 backdrop-blur-sm">
                <span className="size-2 rounded-full bg-[#4caf50]" />
                {name}
              </motion.li>
            ))}
          </ul>
          <p className="mt-6 text-small opacity-80">Bandar Lampung dari Bukit Randu · Diskominfo Kota Bandar Lampung</p>
        </div>
      </aside>
    </div>
  );
}
