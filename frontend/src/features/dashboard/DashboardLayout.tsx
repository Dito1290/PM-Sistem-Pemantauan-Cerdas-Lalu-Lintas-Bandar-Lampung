import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { ANOMALY_LABELS } from "@/lib/types";
import { useAuth } from "../auth/auth";
import { LiveProvider, useLive } from "./live";

const LINKS = [
  { to: "/dasbor", label: "Ringkasan", end: true },
  { to: "/dasbor/anomali", label: "Anomali" },
  { to: "/dasbor/statistik", label: "Statistik" },
];

export function DashboardLayout() {
  return (
    <LiveProvider>
      <Shell />
    </LiveProvider>
  );
}

function Shell() {
  const { session, logout } = useAuth();
  const { connected } = useLive();
  const user = session!.user; // RequireAuth guarantees a session
  const links = user.role === "admin" ? [...LINKS, { to: "/dasbor/kamera", label: "Kamera" }] : LINKS;

  return (
    <div className="min-h-svh">
      <header className="page-x flex flex-wrap items-center gap-x-8 gap-y-3 bg-surface py-4">
        <Link to="/" className="text-lead font-medium tracking-[-0.04em]">
          CitySight
        </Link>
        <nav aria-label="Dasbor" className="flex flex-wrap gap-x-6 gap-y-1">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `py-1 ${isActive ? "font-medium underline decoration-2 underline-offset-8" : "text-muted hover:text-ink"}`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 text-small">
          <span className="flex items-center gap-2" aria-live="polite">
            <span aria-hidden="true" className={`size-2.5 rounded-full ${connected ? "bg-ink" : "bg-surface-2"}`} />
            {connected ? "Data langsung tersambung" : "Menyambung data langsung…"}
          </span>
          <span>
            {user.username} · {user.role === "admin" ? "Admin" : "Operator"}
          </span>
          <button type="button" onClick={logout} className="underline underline-offset-4">
            Keluar
          </button>
        </div>
      </header>
      <AnomalyBanner />
      <main className="page-x pt-8 pb-20">
        <Outlet />
      </main>
    </div>
  );
}

/** Announces each anomaly that starts while the dashboard is open. */
function AnomalyBanner() {
  const { lastAnomaly } = useLive();
  const [dismissed, setDismissed] = useState<number | null>(null);
  useEffect(() => setDismissed(null), [lastAnomaly]);

  if (!lastAnomaly || lastAnomaly.change !== "started" || dismissed === lastAnomaly.id) return null;
  return (
    <div role="alert" className="page-x flex flex-wrap items-center gap-x-5 gap-y-2 bg-field py-3 text-field-ink">
      <strong className="font-medium">
        Peringatan baru: {ANOMALY_LABELS[lastAnomaly.type]} · {lastAnomaly.camera_name ?? `Kamera ${lastAnomaly.camera_id}`}
      </strong>
      <Link to="/dasbor/anomali?status=active" className="underline underline-offset-4">
        Tinjau
      </Link>
      <button type="button" onClick={() => setDismissed(lastAnomaly.id)} className="ml-auto underline underline-offset-4">
        Tutup
      </button>
    </div>
  );
}
