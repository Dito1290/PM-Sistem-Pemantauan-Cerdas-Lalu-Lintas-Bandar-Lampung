import { useState, type ReactNode } from "react";
import type { VehicleCounts } from "../data/cameras";
import { VehicleIcon } from "./icons";

const STEPS = [
  { title: "Kamera melihat jalan", text: "Gambar CCTV Seribu Wajah dibaca setiap detik." },
  { title: "Model mengenali kendaraan", text: "Setiap kendaraan ditandai dan dibedakan jenisnya." },
  { title: "Angka masuk laporan", text: "Jumlah per jam tersusun jadi grafik dan laporan untuk petugas." },
];

/** Three big lines on the left; hovering, focusing or clicking one swaps the drawing on the right. */
export function HowItWorks() {
  const [active, setActive] = useState(0);

  return (
    <>
      <div className="tapis-x" aria-hidden="true" />
      <section id="cara-kerja" aria-labelledby="cara-kerja-judul" className="grid scroll-mt-[112px] lg:grid-cols-2">
        <div className="page-x flex flex-col justify-center bg-deep py-14 text-deep-ink lg:py-24">
          <h2 id="cara-kerja-judul" className="sr-only">
            Cara kerja
          </h2>
          <ol className="m-0 flex list-none flex-col items-start p-0">
            {STEPS.map((step, i) => (
              <li key={step.title}>
              <button
                type="button"
                aria-pressed={active === i}
                aria-controls="langkah-gambar"
                onClick={() => setActive(i)}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                className={`py-1.5 text-left text-[clamp(1.75rem,1.2rem+1.8vw,2.75rem)] leading-tight font-semibold tracking-[-0.03em] transition-opacity ${
                  active === i ? "opacity-100" : "opacity-60 hover:opacity-90"
                }`}
              >
                {step.title}
              </button>
              </li>
            ))}
          </ol>
          <p className="mt-8 max-w-[44ch]" aria-live="polite">
            {STEPS[active].text}
          </p>
        </div>

        <div
          id="langkah-gambar"
          className="grid place-items-center bg-field px-6 py-10 text-field-ink lg:px-12"
        >
          <svg key={active} viewBox="0 0 600 360" className="fade-in w-full max-w-[600px]" role="img" aria-label={STEPS[active].title}>
            {DRAWINGS[active]}
          </svg>
        </div>
      </section>
    </>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** A vehicle drawing placed inside the illustration. */
function Vehicle({ kind, x, y, w }: { kind: keyof VehicleCounts; x: number; y: number; w: number }) {
  return <VehicleIcon kind={kind} x={x} y={y} width={w} height={(w * 24) / 40} strokeWidth={1.6} />;
}

function Box({ kind, label, x, y, w }: { kind: keyof VehicleCounts; label: string; x: number; y: number; w: number }) {
  const h = (w * 24) / 40;
  return (
    <g>
      <rect x={x - 8} y={y - 8} width={w + 16} height={h + 16} {...stroke} strokeWidth={2.5} />
      <text x={x - 8} y={y - 16} fill="currentColor" fontSize="22" fontWeight="500">
        {label}
      </text>
      <Vehicle kind={kind} x={x} y={y} w={w} />
    </g>
  );
}

const ROAD = (
  <g {...stroke} strokeWidth={2.5}>
    <path d="M20 230h560M20 340h560" />
    <path d="M40 285h560" strokeDasharray="28 26" />
  </g>
);

const DRAWINGS: ReactNode[] = [
  // 1. A CCTV camera on a pole, looking down at the road.
  <g key="kamera">
    {ROAD}
    <g {...stroke}>
      <path d="M90 340V70M90 80h60" />
      <path d="M150 62h76l14 14v20h-90z" />
      <path d="M226 96l10 20" />
      <path d="M240 90l330 140M200 110l150 120" strokeDasharray="6 10" strokeWidth={2} />
    </g>
    <Vehicle kind="car" x={380} y={240} w={110} />
    <Vehicle kind="motorcycle" x={260} y={296} w={70} />
  </g>,
  // 2. Every vehicle in a labelled box.
  <g key="deteksi">
    {ROAD}
    <Box kind="bus" label="bus" x={60} y={150} w={140} />
    <Box kind="motorcycle" label="motor" x={260} y={186} w={80} />
    <Box kind="car" label="mobil" x={410} y={170} w={120} />
    <Box kind="truck" label="truk" x={140} y={262} w={120} />
    <Box kind="motorcycle" label="motor" x={400} y={282} w={80} />
  </g>,
  // 3. The counts as a bar chart, clearly marked as sample numbers.
  <g key="laporan">
    <g {...stroke} strokeWidth={2.5}>
      <path d="M70 40v270h480" />
    </g>
    {[
      { label: "motor", h: 220 },
      { label: "mobil", h: 130 },
      { label: "bus", h: 40 },
      { label: "truk", h: 60 },
    ].map((bar, i) => (
      <g key={bar.label}>
        <rect x={110 + i * 110} y={310 - bar.h} width={70} height={bar.h} fill="currentColor" />
        <text x={145 + i * 110} y={340} fill="currentColor" fontSize="22" textAnchor="middle">
          {bar.label}
        </text>
      </g>
    ))}
    <text x={550} y={40} fill="currentColor" fontSize="22" textAnchor="end">
      angka contoh
    </text>
  </g>,
];
