import { AnimatePresence, motion } from "motion/react";
import { NavLink, useLocation, useOutlet } from "react-router-dom";
import { Siger } from "@/components/siger/Siger";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { useAuth } from "@/features/auth/AuthProvider";
import { DEMO_MODE } from "@/lib/api";
import { formatAgo } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { ConnectionStatus } from "./components/StatusLabel";
import { LiveProvider, useLive } from "./live/LiveProvider";
import { useTheme } from "./theme";
import { ANOMALY_LABELS } from "./anomaly/labels";
import { useAnomalies } from "./queries";

const EASE = [0.22, 1, 0.36, 1] as const;

export function DashboardLayout() {
  return (
    <RequireAuth>
      <LiveProvider>
        <Shell />
      </LiveProvider>
    </RequireAuth>
  );
}

const ROLE_LABEL = { admin: "Admin", operator: "Operator" } as const;

/** A nav link whose underline slides from the old page to the new one. */
function NavItem({ to, end, badge, children }: { to: string; end?: boolean; badge?: number; children: string }) {
  return (
    <NavLink to={to} end={end} className="relative py-2">
      {({ isActive }) => (
        <>
          <span className={isActive ? "font-medium" : "opacity-80 transition-opacity hover:opacity-100"}>{children}</span>
          {badge ? (
            <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-small font-medium text-accent-ink">
              {badge}
              <span className="sr-only"> sedang terjadi</span>
            </span>
          ) : null}
          {isActive ? (
            <motion.span
              layoutId="nav-underline"
              className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-current"
              transition={{ duration: 0.35, ease: EASE }}
            />
          ) : null}
        </>
      )}
    </NavLink>
  );
}

function Shell() {
  const { user, logout } = useAuth();
  const { connection, lastEventAt, newAnomaly, dismissAnomaly } = useLive();
  const activeAnomalies = useAnomalies({ status: "active", page: 1, per_page: 1 }).data?.meta.total ?? 0;
  const now = useNow();
  const location = useLocation();
  const outlet = useOutlet();
  const { theme, toggle } = useTheme();

  return (
    <div data-theme={theme} className="min-h-svh bg-ground text-ink">
      {DEMO_MODE ? (
        <p className="page-x bg-surface-2 py-2 text-small">
          Mode demo. Semua angka di layar ini dibuat di browser, bukan dari kamera atau backend.
        </p>
      ) : null}

      {/*
        Phone: wordmark and sign-out on the first row, navigation and the live
        status on the second. Desktop: one row.
      */}
      <header className="page-x flex flex-wrap items-center gap-x-8 gap-y-2 bg-deep py-3 text-deep-ink lg:py-4">
        <NavLink to="/dasbor" end className="order-1 flex items-center gap-2.5 text-lead font-medium tracking-[-0.04em]">
          <Siger className="h-auto w-8" />
          CitySight
        </NavLink>
        <nav aria-label="Dasbor" className="order-3 flex basis-full flex-wrap gap-x-6 sm:basis-auto lg:order-2">
          <NavItem to="/dasbor" end>
            Ringkasan
          </NavItem>
          <NavItem to="/dasbor/anomali" badge={activeAnomalies}>
            Anomali
          </NavItem>
          <NavItem to="/dasbor/ruang-kendali">Ruang kendali</NavItem>
          {user?.role === "admin" ? <NavItem to="/dasbor/kelola">Kelola kamera</NavItem> : null}
        </nav>
        {/* Only the connection word is announced; the ticking "x detik lalu" is not. */}
        <p className="order-4 m-0 flex items-center gap-2 lg:order-3 lg:ml-auto">
          <span aria-live="polite">
            <ConnectionStatus connection={connection} beat={lastEventAt} />
          </span>
          {lastEventAt ? <span className="opacity-75">· {formatAgo(lastEventAt, now)}</span> : null}
        </p>
        <div className="order-2 ml-auto flex items-center gap-5 lg:order-4 lg:ml-0">
          <p className="m-0 hidden sm:block">
            {user?.username} <span className="opacity-75">· {user ? ROLE_LABEL[user.role] : ""}</span>
          </p>
          <button type="button" className="btn-text" aria-pressed={theme === "dark"} onClick={toggle}>
            {theme === "dark" ? "Mode terang" : "Mode gelap"}
          </button>
          <button type="button" className="btn-text" onClick={() => void logout()}>
            Keluar
          </button>
        </div>
      </header>

      {newAnomaly ? (
        <div role="alert" className="page-x flex flex-wrap items-center gap-x-4 gap-y-1 bg-accent py-3 text-accent-ink">
          <span className="font-medium">
            Peringatan baru: {ANOMALY_LABELS[newAnomaly.type]} di {newAnomaly.camera_name ?? `Kamera ${newAnomaly.camera_id}`}
          </span>
          <span className="hidden text-small opacity-90 md:inline">{newAnomaly.message}</span>
          <span className="ml-auto flex gap-2">
            <NavLink to="/dasbor/anomali" onClick={dismissAnomaly} className="btn-text inline-flex items-center font-medium">
              Lihat
            </NavLink>
            <button type="button" className="btn-text" onClick={dismissAnomaly}>
              Tutup
            </button>
          </span>
        </div>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={location.pathname}
          className="page-x pb-24"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          {outlet}
        </motion.main>
      </AnimatePresence>
    </div>
  );
}
