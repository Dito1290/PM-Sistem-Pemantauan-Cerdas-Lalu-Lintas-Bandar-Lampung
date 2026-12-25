import { Link } from "react-router-dom";
import { Siger } from "@/components/siger/Siger";
import { CREDITS } from "../data/credits";
import { SECTION_LINKS } from "./SiteHeader";

export function SiteFooter() {
  return (
    <>
      <div className="tapis-x" aria-hidden="true" />
      <footer className="page-x bg-deep py-12 text-deep-ink">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-6">
            <Siger size="large" className="h-auto w-28 shrink-0 text-gold" />
            <div>
              <p className="m-0 text-[2rem] leading-none font-semibold tracking-[-0.03em]">Tabik pun.</p>
              <p className="m-0 mt-2">CitySight, pemantau lalu lintas Kota Bandar Lampung</p>
            </div>
          </div>

          <nav aria-label="Tautan kaki halaman">
            <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">
              {SECTION_LINKS.map(({ href, label }) => (
                <li key={href}>
                  <a href={href} className="underline-offset-4 hover:underline">
                    {label}
                  </a>
                </li>
              ))}
              <li>
                <Link to="/masuk" className="underline-offset-4 hover:underline">
                  Masuk
                </Link>
              </li>
              <li>
                <a href="https://seribuwajah.bandarlampungkota.go.id/map" target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                  Seribu Wajah
                </a>
              </li>
            </ul>
          </nav>
        </div>

        <p className="m-0 mt-10 text-small">
          Proyek Mandiri mahasiswa Politeknik Negeri Lampung. Bukan situs resmi Pemerintah Kota Bandar Lampung.
        </p>

        <details className="mt-6 border-t border-deep-ink/25 pt-4 text-small">
          <summary className="cursor-pointer font-semibold">Kredit foto</summary>
          <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
            {CREDITS.map((credit) => (
              <li key={credit.page}>
                <a href={credit.page} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  “{credit.title}”
                </a>{" "}
                oleh {credit.creator}, {credit.license}, via {credit.via ?? "Wikimedia Commons"} ({credit.usedFor}).
              </li>
            ))}
            <li>Peta © OpenStreetMap contributors.</li>
          </ul>
        </details>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 text-small">
          <p className="m-0">© 2026 CitySight Bandar Lampung</p>
          <p className="m-0">Ragom Gawi</p>
        </div>
      </footer>
    </>
  );
}
