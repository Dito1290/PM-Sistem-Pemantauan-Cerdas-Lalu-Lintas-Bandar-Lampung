import { motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { SigerPhoto } from "@/components/siger/SigerPhoto";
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
    <div className="grid min-h-svh lg:grid-cols-2">
      <main className="page-x flex flex-col py-6 lg:py-8">
        <Link to="/" className="self-center text-lead font-medium tracking-[-0.04em]">
          CitySight
        </Link>

        <div className="mx-auto my-auto w-full max-w-[480px] py-16">
          <motion.div {...rise(0)}>
            <h1 className="text-head">Masuk ke dasbor</h1>
            <p className="mt-4">Akun dibuat oleh admin Diskominfo Kota Bandar Lampung.</p>
          </motion.div>

          {reason ? (
            <p role="status" className="mt-6 bg-surface px-4 py-3">
              {reason === "expired"
                ? "Sesi Anda sudah berakhir. Silakan masuk kembali."
                : "Sesi Anda tidak berlaku lagi. Silakan masuk kembali."}
            </p>
          ) : null}

          {DEMO_MODE ? (
            <p className="mt-6 bg-surface-2 px-4 py-3">
              Mode demo: masuk sebagai <strong className="font-medium">admin</strong> atau{" "}
              <strong className="font-medium">operator</strong>, kata sandi <strong className="font-medium">citysight</strong>.
            </p>
          ) : null}

          <motion.form {...rise(2)} className="mt-8 flex flex-col gap-6" onSubmit={submit} noValidate>
            <TextField
              label="Nama pengguna atau email"
              name="username"
              autoComplete="username"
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus={Boolean(username)}
              />
              <button type="button" className="btn-text mt-1 -ml-2" onClick={() => setShowPassword((v) => !v)}>
                {showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
              </button>
            </div>

            {error ? (
              <p role="alert" className="bg-deep px-4 py-3 text-deep-ink">
                {error}
              </p>
            ) : null}

            <button type="submit" className="btn btn-primary siger-cut w-full" disabled={submitting}>
              {submitting ? "Memeriksa…" : "Masuk"}
            </button>
          </motion.form>
        </div>

        <Link to="/" className="self-center underline underline-offset-4">
          Kembali ke beranda
        </Link>
      </main>

      {/* The landing page's Siger, holding the city, as the second half of the screen. */}
      <aside aria-hidden="true" className="hidden flex-col items-center justify-center gap-12 bg-field p-12 text-field-ink lg:flex">
        <motion.div
          className="w-full max-w-[560px]"
          initial={{ y: "14%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          transition={{ duration: 1.3, ease: EASE, delay: 0.15 }}
        >
          <SigerPhoto src="/media/skyline-of-bandar-lampung-from-bukit-randu.jpg" width={1920} height={1080} className="!bg-deep" />
        </motion.div>
        <ul className="m-0 flex list-none flex-col items-center gap-1 p-0 text-center">
          {CAMERA_NAMES.map((name, i) => (
            <motion.li key={name} className="text-lead tracking-[-0.03em]" {...rise(1 + i)}>
              {name}
            </motion.li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
