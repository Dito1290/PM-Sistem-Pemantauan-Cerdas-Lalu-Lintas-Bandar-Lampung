import { useId, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "@/lib/api";
import { useAuth } from "./auth";

/** POST /api/auth/login. Accepts a username or an email. */
export function LoginPage() {
  const { session, login } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [username, setUsername] = useState(params.get("u") ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const userId = useId();
  const passId = useId();

  const target = (location.state as { from?: string } | null)?.from ?? "/dasbor";
  if (session) return <Navigate to={target} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
      navigate(target, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal masuk. Coba lagi.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page-x flex min-h-svh flex-col justify-center py-12">
      <Link to="/" className="text-lead font-medium tracking-[-0.04em]">
        CitySight
      </Link>
      <h1 className="mt-10 text-head">Masuk ke dasbor</h1>
      <p className="mt-4 max-w-[40ch] text-muted">Untuk operator dan admin pemantauan lalu lintas Bandar Lampung.</p>

      <form onSubmit={submit} className="mt-10 grid w-full max-w-[400px] gap-5" noValidate>
        <div className="grid gap-2">
          <label htmlFor={userId}>Nama pengguna atau email</label>
          <input
            id={userId}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
            autoFocus={!username}
            className="field"
          />
        </div>
        <div className="grid gap-2">
          <label htmlFor={passId}>Kata sandi</label>
          <input
            id={passId}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            autoFocus={Boolean(username)}
            className="field"
          />
        </div>
        {error ? (
          <p role="alert" className="m-0 bg-deep px-4 py-3 text-deep-ink">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy || !username.trim() || !password}
          className="siger-cut justify-self-start bg-accent px-7 pb-3 text-accent-ink disabled:opacity-60"
        >
          {busy ? "Memeriksa…" : "Masuk"}
        </button>
      </form>

      <Link to="/" className="mt-12 self-start underline underline-offset-4">
        Kembali ke beranda
      </Link>
    </main>
  );
}
