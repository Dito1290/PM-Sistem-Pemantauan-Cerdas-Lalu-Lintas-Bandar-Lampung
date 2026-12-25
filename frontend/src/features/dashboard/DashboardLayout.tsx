import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { NavLink, useLocation, useOutlet } from "react-router-dom";
import { Siger } from "@/components/siger/Siger";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { RequireAuth } from "@/features/auth/RequireAuth";
import { useAuth } from "@/features/auth/AuthProvider";
import { DEMO_MODE } from "@/lib/api";
import { formatAgo } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { useNow } from "@/lib/useNow";
import { ConnectionStatus } from "./components/StatusLabel";
import { LiveProvider, useLive } from "./live/LiveProvider";
import { ANOMALY_LABELS } from "./anomaly/labels";
import { useAnomalies } from "./queries";
import { streetName } from "@/features/landing/data/cameras";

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

/** Name, role and sign-out. Closes on a click outside, on Escape (focus back on the button) and on a page change. */
function AccountMenu({ username, role, onLogout }: { username: string; role: string; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        className="btn-text flex max-w-[9rem] items-center gap-1.5"
        aria-label={`${username}, menu akun`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
      >
        {/* Under 400px only a person icon fits on the first header row; aria-label carries the name. */}
        <svg viewBox="0 0 24 24" className="size-5 shrink-0 min-[400px]:hidden" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
        <span className="truncate max-[399.98px]:hidden">{username}</span>
        <span aria-hidden="true" className={`text-small transition-transform max-[399.98px]:hidden ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open ? (
        <div id={menuId} className="absolute top-full right-0 z-40 mt-2 w-56 bg-surface p-4 text-ink shadow-lg">
          <p className="m-0 font-medium break-words">{username}</p>
          <p className="m-0 text-small text-muted">{role}</p>
          <button type="button" className="btn btn-quiet mt-4 w-full" onClick={onLogout}>
            Keluar
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Shell() {
  const { user, logout } = useAuth();
  const { connection, lastEventAt, newAnomaly, dismissAnomaly } = useLive();
  const activeAnomalies = useAnomalies({ status: "active", page: 1, per_page: 1 }).data?.meta.total ?? 0;
  const now = useNow();
  const location = useLocation();
  const outlet = useOutlet();
  const { theme, setTheme } = useTheme();

  return (
    <div data-theme={theme} className="min-h-svh bg-ground text-ink">
      {DEMO_MODE ? (
        <p className="page-x bg-surface-2 py-2 text-small">
          Mode demo. Semua angka di layar ini dibuat di browser, bukan dari kamera atau backend.
        </p>
      ) : null}

      {/*
        Phone: wordmark, live dot, theme and account on the first row; the
        navigation scrolls sideways on the second. Desktop: one row.
      */}
      <header className="page-x flex flex-wrap items-center gap-x-3 gap-y-1 bg-deep py-2 text-deep-ink sm:gap-x-6 lg:flex-nowrap lg:gap-x-8 lg:py-3">
        <NavLink to="/dasbor" end className="flex shrink-0 items-center gap-2.5 text-lead font-medium tracking-[-0.04em]">
          <Siger className="h-auto w-8" />
          CitySight
        </NavLink>
        <nav
          aria-label="Dasbor"
          className="order-last -mx-1 flex basis-full gap-x-6 overflow-x-auto px-1 whitespace-nowrap [scrollbar-width:none] lg:order-none lg:mx-0 lg:basis-auto lg:px-0"
        >
          <NavItem to="/dasbor" end>
            Ringkasan
          </NavItem>
          <NavItem to="/dasbor/anomali" badge={activeAnomalies}>
            Anomali
          </NavItem>
          <NavItem to="/dasbor/ruang-kendali">Ruang kendali</NavItem>
          {user?.role === "admin" ? <NavItem to="/dasbor/kelola">Kelola kamera</NavItem> : null}
        </nav>
        {/* Only the connection word is announced; the ticking "x detik lalu" is not. On a phone only the dot shows. */}
        <p className="m-0 ml-auto flex shrink-0 items-center gap-2">
          <span aria-live="polite">
            <ConnectionStatus connection={connection} beat={lastEventAt} labelClassName="max-sm:sr-only" />
          </span>
          {lastEventAt ? <span className="hidden opacity-75 xl:inline">· {formatAgo(lastEventAt, now)}</span> : null}
        </p>
        <ThemeToggle theme={theme} onChange={setTheme} />
        {user ? <AccountMenu username={user.username} role={ROLE_LABEL[user.role]} onLogout={() => void logout()} /> : null}
      </header>

      {newAnomaly ? (
        <div role="alert" className="page-x flex flex-wrap items-center gap-x-4 gap-y-1 bg-accent py-3 text-accent-ink">
          <span className="font-medium">
            Peringatan baru: {ANOMALY_LABELS[newAnomaly.type]} di {newAnomaly.camera_name ? streetName(newAnomaly.camera_name) : `Kamera ${newAnomaly.camera_id}`}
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
