/** The city from Bukit Randu, edge to edge, under its name. Below the first screen, so loaded lazily. */
export function Panorama() {
  return (
    <section aria-labelledby="panorama-judul" className="relative overflow-hidden bg-deep">
      <img
        src="/brand/panorama-1920.webp"
        srcSet="/brand/panorama-960.webp 960w, /brand/panorama-1920.webp 1920w"
        sizes="100vw"
        width={1920}
        height={1080}
        loading="lazy"
        decoding="async"
        alt="Kota Bandar Lampung dilihat dari Bukit Randu: atap rumah, masjid, gedung tinggi, dan Teluk Lampung di kejauhan"
        className="h-[clamp(340px,56vw,780px)] w-full object-cover object-top"
      />
      {/* Thinnest flat neutral shade that keeps the white name at 3:1 over the haze; the photo keeps its colour. */}
      <div className="absolute inset-0 bg-black/25" aria-hidden="true" />
      <h2
        id="panorama-judul"
        className="page-x absolute inset-x-0 top-[6%] text-center text-[clamp(3rem,12.5vw,13rem)] leading-[0.9] tracking-[-0.045em] text-accent-ink"
      >
        Bandar Lampung
      </h2>
      <p className="absolute bottom-0 left-0 m-0 bg-deep px-3 py-1.5 text-small text-deep-ink">
        Bandar Lampung dari Bukit Randu. Foto: Firzafp, CC BY-SA 4.0
      </p>
    </section>
  );
}
