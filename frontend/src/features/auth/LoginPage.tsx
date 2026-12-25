import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Siger } from "@/components/siger/Siger";
import { TextField } from "@/components/ui/Field";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ApiError, DEMO_MODE } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { useAuth } from "./AuthProvider";

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" {...line} aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" {...line} aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

// 54px high, 1.5px border, 4px corners; focus draws a 2px accent ring inside, so nothing moves.
const FIELD = "min-h-[54px] rounded border-[1.5px] border-muted bg-surface focus:border-transparent focus:bg-surface focus:outline-2 focus:-outline-offset-2 focus:outline-accent";

function Eye({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {open ? null : <path d="M4 4l16 16" />}
    </svg>
  );
}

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
  const { theme, setTheme } = useTheme();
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
    <div
      data-theme={theme}
      className="flex min-h-svh flex-col gap-3 bg-ground p-3 text-ink lg:grid lg:h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-4 lg:p-4"
    >
      <main className="flex flex-col px-1 lg:order-1 lg:overflow-y-auto lg:px-6 lg:py-2">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex min-h-11 items-center gap-2 pr-2 hover:underline">
            <svg viewBox="0 0 24 24" className="size-5" {...line} aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
            Beranda
          </Link>
          <ThemeToggle theme={theme} onChange={setTheme} />
        </div>

        <div className="mx-auto my-auto w-full max-w-[400px] py-5 lg:py-8 short:lg:py-3">
          <p className="m-0 flex items-center gap-2.5 text-lead font-semibold tracking-[-0.03em]">
            <Siger className={`h-auto w-11 ${theme === "dark" ? "text-gold" : "text-accent"}`} />
            CitySight
          </p>
          <h1 className="mt-4 text-[clamp(1.9rem,1.5rem+1.2vw,2.5rem)] leading-[1.05] short:lg:mt-2">
            Tabik pun,
            <br />
            selamat datang
          </h1>
          <p className="mt-2 text-muted">Masuk untuk memantau lalu lintas Bandar Lampung.</p>

          {reason ? (
            <p role="status" className="mt-5 border-l-4 border-ink bg-surface-2 px-4 py-3">
              {reason === "expired"
                ? "Sesi Anda sudah berakhir. Silakan masuk kembali."
                : "Sesi Anda tidak berlaku lagi. Silakan masuk kembali."}
            </p>
          ) : null}

          <form className="mt-5 flex flex-col gap-4 short:lg:mt-3 short:lg:gap-3" onSubmit={submit} noValidate>
            <TextField
              label="Nama pengguna atau email"
              name="username"
              autoComplete="username"
              className={FIELD}
              leading={<PersonIcon />}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus={!username}
            />
            <TextField
              label="Kata sandi"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              className={FIELD}
              leading={<LockIcon />}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus={Boolean(username)}
              trailing={
                <button
                  type="button"
                  className="grid size-11 place-items-center text-muted hover:text-ink"
                  aria-label="Tampilkan kata sandi"
                  aria-pressed={showPassword}
                  title={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  <Eye open={!showPassword} />
                </button>
              }
            />

            {error ? (
              <p role="alert" className="m-0 rounded bg-deep px-4 py-3 text-deep-ink">
                {error}
              </p>
            ) : null}

            <button type="submit" className="btn btn-primary min-h-[54px] w-full rounded" disabled={submitting}>
              {submitting ? "Memeriksa…" : "Masuk ke dasbor"}
            </button>
          </form>

          <p className="mt-4 mb-0 text-small text-muted">Belum punya akun? Hubungi admin CitySight.</p>

          {DEMO_MODE ? (
            <p className="mt-3 mb-0 rounded bg-surface-2 px-3 py-2 text-small">
              Akun demo: <strong className="font-medium">admin</strong> atau <strong className="font-medium">operator</strong>, kata sandi{" "}
              <strong className="font-medium">citysight</strong>
            </p>
          ) : null}
        </div>

        <p className="m-0 pt-2 text-small text-muted">CitySight, Proyek Mandiri Politeknik Negeri Lampung</p>
      </main>

      <img
        src="/brand/senja-bandar-lampung.svg"
        alt="Ilustrasi Bandar Lampung saat senja: Tugu Adipura, Teluk Lampung, dan kamera lalu lintas"
        width={900}
        height={1040}
        className="order-first h-[170px] w-full rounded-lg object-cover object-[50%_42%] lg:order-2 lg:h-full lg:object-center"
      />
    </div>
  );
}
