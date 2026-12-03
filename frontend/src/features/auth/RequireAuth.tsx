import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import type { Role } from "@/lib/api";
import { useAuth } from "./AuthProvider";

/** Sends signed-out visitors to /masuk and brings them back afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "checking") {
    return (
      <main className="page-x flex min-h-svh items-center">
        <p role="status">Memeriksa sesi…</p>
      </main>
    );
  }
  if (status === "signed-out") {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/masuk?next=${next}`} replace />;
  }
  return children;
}

/** Shows a plain notice instead of a page the signed-in role may not use. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { user } = useAuth();
  if (user?.role === role) return children;
  return (
    <section className="py-16">
      <h1 className="text-head">Khusus admin</h1>
      <p className="mt-4 max-w-[48ch]">
        Akun {user?.username} masuk sebagai operator. Pengelolaan kamera hanya bisa dilakukan oleh admin Diskominfo.
      </p>
      <Link to="/dasbor" className="mt-6 inline-block underline underline-offset-4">
        Kembali ke ringkasan
      </Link>
    </section>
  );
}
