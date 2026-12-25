import { Link } from "react-router-dom";

const QUESTIONS = [
  {
    q: "Apakah rekaman jalan disimpan?",
    a: "Tidak. Gambar hanya dibaca sebentar lalu hilang. Yang disimpan hanya jumlah kendaraan, ditambah satu foto saat ada peringatan.",
  },
  { q: "Kendaraan apa saja yang dihitung?", a: "Mobil, motor, bus, dan truk. Masing-masing dihitung terpisah." },
  { q: "Dari mana gambar kameranya?", a: "Dari CCTV Seribu Wajah milik Pemerintah Kota Bandar Lampung, di tiga titik jalan." },
  { q: "Siapa yang bisa membuka dasbor?", a: "Admin dan operator. Akunnya dibuat oleh admin CitySight." },
];

export function Faq() {
  return (
    <section id="tanya-jawab" aria-labelledby="tanya-jawab-judul" className="page-x grid scroll-mt-[68px] gap-10 bg-surface py-16 lg:grid-cols-[5fr_7fr] lg:gap-16 lg:py-24">
      <div>
        <h2 id="tanya-jawab-judul" className="text-[clamp(2rem,1.5rem+1.6vw,3rem)]">
          Yang sering ditanyakan
        </h2>
        <p className="mt-5 max-w-[34ch] text-muted">Belum punya akun? Hubungi admin CitySight.</p>
        <Link to="/masuk" className="btn btn-primary mt-6">
          Masuk ke dasbor
        </Link>
      </div>

      <div className="border-t border-surface-2">
        {QUESTIONS.map(({ q, a }) => (
          <details key={q} className="group border-b border-surface-2">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lead font-semibold [&::-webkit-details-marker]:hidden">
              {q}
              <span aria-hidden="true" className="text-muted group-open:hidden">+</span>
              <span aria-hidden="true" className="hidden text-muted group-open:inline">–</span>
            </summary>
            <p className="m-0 max-w-[62ch] pb-5 text-muted">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
