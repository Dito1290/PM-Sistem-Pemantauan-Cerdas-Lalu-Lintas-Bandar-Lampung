const PHOTO = {
  src: "/brand/panorama-1920.webp",
  srcSet: "/brand/panorama-960.webp 960w, /brand/panorama-1920.webp 1920w",
  sizes: "100vw",
  width: 1920,
  height: 1080,
  loading: "lazy",
  decoding: "async",
} as const;

// Both copies share size and crop (cover, top), so the masked copy lines up with the one below.
const PHOTO_CLASS = "h-[clamp(340px,56vw,780px)] w-full object-cover object-top [filter:saturate(1.22)_contrast(1.05)_brightness(1.08)]";

/**
 * The city from Bukit Randu, edge to edge, its name standing behind the hills
 * and towers: the same photo is drawn again on top, masked to the foreground.
 * Below the first screen, so loaded lazily.
 */
export function Panorama() {
  return (
    <section aria-labelledby="panorama-judul" className="panorama relative overflow-hidden bg-deep">
      <img
        {...PHOTO}
        alt="Kota Bandar Lampung dilihat dari Bukit Randu: atap rumah, masjid, gedung tinggi, dan Teluk Lampung di kejauhan"
        className={PHOTO_CLASS}
      />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(30,10,8,.28),transparent_45%)]" aria-hidden="true" />
      <h2
        id="panorama-judul"
        className="panorama-title absolute inset-x-0 bottom-[256px] m-0 text-center text-[12.6vw] leading-none whitespace-nowrap tracking-[-0.045em] text-accent-ink min-[608px]:inset-x-auto min-[608px]:right-[1.6vw] min-[608px]:bottom-auto min-[608px]:top-[7.4vw] min-[608px]:text-right min-[608px]:text-[9.2vw]"
      >
        Bandar Lampung
      </h2>
      <img
        {...PHOTO}
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 ${PHOTO_CLASS} [mask:url(/brand/panorama-depan.svg)_top/cover_no-repeat] [-webkit-mask:url(/brand/panorama-depan.svg)_top/cover_no-repeat]`}
      />
      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(214,120,48,.55),rgba(236,160,84,.35)_38%,rgba(120,40,20,.12))] mix-blend-soft-light"
        aria-hidden="true"
      />
      <p className="absolute bottom-0 left-0 m-0 bg-deep px-3 py-1.5 text-small text-deep-ink">
        Bandar Lampung dari Bukit Randu. Foto: Firzafp, CC BY-SA 4.0, warna disesuaikan
      </p>
    </section>
  );
}
