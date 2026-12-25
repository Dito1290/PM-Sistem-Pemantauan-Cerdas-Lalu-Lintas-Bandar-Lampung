import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Siger } from "@/components/siger/Siger";
import { TextField } from "@/components/ui/Field";
import { ApiError, DEMO_MODE } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { useAuth } from "./AuthProvider";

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
  const { theme } = useTheme();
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
    <div data-theme={theme} className="flex min-h-svh flex-col bg-surface text-ink lg:grid lg:grid-cols-[minmax(0,5fr)_44px_minmax(0,7fr)]">
      <main className="page-x flex flex-1 flex-col py-6 lg:order-1 lg:py-8">
        <Link to="/" className="flex items-center gap-2.5 self-start text-lead font-semibold tracking-[-0.03em]">
          <Siger className="h-auto w-9 text-accent" />
          CitySight
        </Link>

        <div className="mx-auto my-auto w-full max-w-[400px] py-10">
          <h1 className="text-[clamp(2rem,1.5rem+1.6vw,2.75rem)]">Masuk ke dasbor</h1>
          <p className="mt-3 text-muted">Pantau tiga titik jalan Bandar Lampung.</p>

          {reason ? (
            <p role="status" className="mt-6 border-l-4 border-ink bg-surface-2 px-4 py-3">
              {reason === "expired"
                ? "Sesi Anda sudah berakhir. Silakan masuk kembali."
                : "Sesi Anda tidak berlaku lagi. Silakan masuk kembali."}
            </p>
          ) : null}

          <form className="mt-6 flex flex-col gap-5" onSubmit={submit} noValidate>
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
              className="border border-muted bg-surface"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus={!username}
            />
            <TextField
              label="Kata sandi"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              className="border border-muted bg-surface"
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
              <p role="alert" className="m-0 bg-deep px-4 py-3 text-deep-ink">
                {error}
              </p>
            ) : null}

            <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
              {submitting ? "Memeriksa…" : "Masuk"}
            </button>
            <p className="m-0 text-small text-muted">Belum punya akun? Hubungi admin CitySight.</p>
          </form>
        </div>

        <Link to="/" className="self-start underline underline-offset-4">
          Kembali ke beranda
        </Link>
      </main>

      <div className="tapis-y hidden lg:order-2 lg:block" aria-hidden="true" />

      {/* Phone: a 160px strip above the form. Desktop: the right column. */}
      <figure className="relative order-first m-0 h-40 overflow-hidden bg-deep lg:order-3 lg:h-auto">
        <img
          src="/brand/flyover-1280.webp"
          srcSet="/brand/flyover-640.webp 640w, /brand/flyover-1280.webp 1280w"
          sizes="(min-width: 1024px) 58vw, 100vw"
          width={1280}
          height={2276}
          alt="Flyover Antasari–Gajah Mada, Bandar Lampung, dengan lampu jalan bermahkota siger"
          className="absolute inset-0 h-full w-full object-cover object-[50%_70%]"
        />
        <figcaption className="absolute bottom-0 left-0 bg-deep px-3 py-1.5 text-small text-deep-ink">
          <span className="max-sm:hidden">Flyover Antasari–Gajah Mada. </span>Foto: Firzafp, CC BY-SA 4.0
        </figcaption>
      </figure>
    </div>
  );
}
