import { useEffect, useRef, useState } from "react";
import { formatInteger } from "@/lib/format";
import { VEHICLE_LABELS, type VehicleCounts } from "../data/cameras";
import { SAMPLE_DETECTIONS } from "../data/detections";
import { VehicleIcon } from "./icons";

const STEPS = [
  { title: "Kamera melihat jalan", text: "Gambar dari kamera jalan dibaca terus-menerus." },
  { title: "Model mengenali kendaraan", text: "Setiap kendaraan ditandai dan dibedakan jenisnya." },
  { title: "Angka masuk laporan", text: "Jumlah tiap jenis dicatat dan disusun jadi laporan per jam." },
];

const KINDS: (keyof VehicleCounts)[] = ["motorcycle", "car", "bus", "truck"];
const label = (kind: keyof VehicleCounts) => VEHICLE_LABELS[kind].toLowerCase();

// Counted from the boxes, so the numbers always match what the model found.
const COUNTS = Object.fromEntries(KINDS.map((k) => [k, SAMPLE_DETECTIONS.filter((d) => d.kind === k).length])) as VehicleCounts;
const SUMMARY = `${SAMPLE_DETECTIONS.length} kendaraan ditandai: ${KINDS.map((k) => `${COUNTS[k]} ${label(k)}`).join(", ")}.`;

/** Which step the section's centre points to, as a share of the screen height. */
const stepAt = (centre: number) => (centre > 0.68 ? 0 : centre >= 0.45 ? 1 : 2);

/**
 * Three lines on the left; hovering, focusing or clicking one changes what the photo on the right shows.
 * Scrolling also moves through the steps, until the visitor clicks one: their choice holds until the section leaves the screen.
 */
export function HowItWorks() {
  const [active, setActive] = useState(0);
  const section = useRef<HTMLElement>(null);
  const chosen = useRef(false);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let last = -1;
    const update = () => {
      frame = 0;
      const box = section.current?.getBoundingClientRect();
      if (!box) return;
      if (box.bottom < 0 || box.top > innerHeight) {
        chosen.current = false;
        return;
      }
      const step = stepAt((box.top + box.height / 2) / innerHeight);
      // Only when the step changes, so hovering another line is not undone by every scroll.
      if (step === last || chosen.current) return;
      last = step;
      setActive(step);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule);
    return () => {
      removeEventListener("scroll", schedule);
      removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <section ref={section} id="cara-kerja" aria-labelledby="cara-kerja-judul" className="grid scroll-mt-[112px] lg:grid-cols-[5fr_7fr]">
        <div className="page-x flex flex-col justify-center bg-deep py-12 text-deep-ink lg:py-16">
          <h2 id="cara-kerja-judul" className="sr-only">
            Cara kerja
          </h2>
          <ol className="m-0 flex list-none flex-col gap-1 p-0">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <button
                  type="button"
                  aria-pressed={active === i}
                  aria-controls="langkah-gambar"
                  onClick={() => {
                    chosen.current = true;
                    setActive(i);
                  }}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  className={`border-l-4 py-1.5 pl-4 text-left text-[clamp(1.6rem,1.1rem+1.6vw,2.5rem)] leading-tight font-semibold tracking-[-0.03em] transition-opacity ${
                    active === i ? "border-gold opacity-100" : "border-transparent opacity-60 hover:opacity-90"
                  }`}
                >
                  {step.title}
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-[44ch] pl-5" aria-live="polite">
            {STEPS[active].text}
          </p>
        </div>

        {/* 3:2 like the photo, never cropped, so the percent boxes stay on their vehicles. */}
        <figure id="langkah-gambar" className="@container relative m-0 aspect-[3/2] w-full self-center overflow-hidden bg-deep">
          <img
            src="/brand/jalan-cctv-1280.webp"
            srcSet="/brand/jalan-cctv-640.webp 640w, /brand/jalan-cctv-1280.webp 1280w"
            sizes="(min-width: 1024px) 58vw, 100vw"
            width={1280}
            height={853}
            loading="lazy"
            decoding="async"
            alt="Jalan raya dilihat dari atas seperti kamera CCTV, ramai mobil dan sepeda motor"
            className="absolute inset-0 h-full w-full"
          />

          {active === 1 ? (
            <div key="kotak" className="fade-in absolute inset-0" aria-hidden="true">
              {SAMPLE_DETECTIONS.map((d, i) => (
                <div
                  key={i}
                  className="absolute border-2 border-gold"
                  style={{ left: `${d.x}%`, top: `${d.y}%`, width: `${d.w}%`, height: `${d.h}%` }}
                >
                  {d.label ? (
                    <span
                      className={`absolute -left-0.5 bg-gold px-1 text-[clamp(10px,1.6cqw,13px)] leading-[1.4] font-semibold text-deep ${
                        d.label === "above" ? "bottom-full" : "-top-0.5"
                      }`}
                    >
                      {label(d.kind)}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          {active === 1 ? <p className="sr-only">{SUMMARY}</p> : null}

          {active === 2 ? (
            <div key="angka" className="fade-in absolute inset-0 grid grid-cols-2 bg-black/65 pt-8">
              {KINDS.map((kind) => (
                <div key={kind} className="flex items-center justify-center gap-[3cqw] border-white/15 text-white odd:border-r [&:nth-child(-n+2)]:border-b">
                  <VehicleIcon kind={kind} className="size-[12cqw] shrink-0 text-gold" />
                  <p className="m-0 leading-none">
                    <span className="block text-[clamp(1.75rem,7cqw,4rem)] font-semibold tabular-nums">{formatInteger(COUNTS[kind])}</span>
                    <span className="text-[clamp(0.875rem,2.4cqw,1.125rem)]">{label(kind)}</span>
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          <figcaption className="absolute top-0 left-0 bg-deep px-2 py-1 text-[12px] text-deep-ink sm:text-small">
            Foto contoh: Jl. Ahmad Yani, Surabaya. Nuril Ahsan, Unsplash
          </figcaption>
        </figure>
      </section>
    </>
  );
}
