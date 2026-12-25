import { useState } from "react";
import { Link } from "react-router-dom";
import { Siger } from "@/components/siger/Siger";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import type { Theme } from "@/lib/theme";
import { CloseIcon, HelpIcon, MapIcon, MenuIcon, StepsIcon } from "./icons";

export const SECTION_LINKS = [
  { href: "#peta", label: "Peta kamera", Icon: MapIcon },
  { href: "#cara-kerja", label: "Cara kerja", Icon: StepsIcon },
  { href: "#tanya-jawab", label: "Tanya jawab", Icon: HelpIcon },
];

/** Sticky 68px bar. Phone: one row (logo, theme, Masuk, menu); the section links open below it. */
export function SiteHeader({ theme, onTheme }: { theme: Theme; onTheme: (theme: Theme) => void }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-[1100] border-b border-surface-2 bg-surface text-ink">
      <div className="page-x flex h-[68px] items-center gap-1.5 sm:gap-3">
        <Link to="/" className="mr-auto flex min-w-0 items-center gap-2 text-lead font-semibold tracking-[-0.03em] max-[399.98px]:text-body">
          <Siger className="h-auto w-9 shrink-0 text-accent max-[399.98px]:w-8" />
          CitySight
        </Link>

        <nav aria-label="Bagian halaman" className="hidden lg:block">
          <ul className="m-0 flex list-none gap-1 p-0">
            {SECTION_LINKS.map(({ href, label, Icon }) => (
              <li key={href}>
                <a href={href} className="flex h-11 items-center gap-2 px-3 hover:bg-surface-2">
                  <Icon className="size-5" />
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <ThemeToggle theme={theme} onChange={onTheme} />
        <Link to="/masuk" className="btn btn-primary min-h-11 px-4 max-[399.98px]:px-3">
          Masuk
        </Link>
        <button
          type="button"
          className="grid size-11 shrink-0 place-items-center hover:bg-surface-2 lg:hidden max-[399.98px]:size-10"
          aria-expanded={open}
          aria-controls="menu-bagian"
          aria-label={open ? "Tutup menu" : "Buka menu"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <CloseIcon className="size-6" /> : <MenuIcon className="size-6" />}
        </button>
      </div>

      {open ? (
        <nav id="menu-bagian" aria-label="Bagian halaman" className="border-t border-surface-2 lg:hidden">
          <ul className="page-x m-0 flex list-none flex-col py-2">
            {SECTION_LINKS.map(({ href, label, Icon }) => (
              <li key={href}>
                <a href={href} onClick={() => setOpen(false)} className="flex h-12 items-center gap-3 hover:bg-surface-2">
                  <Icon className="size-5" />
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
