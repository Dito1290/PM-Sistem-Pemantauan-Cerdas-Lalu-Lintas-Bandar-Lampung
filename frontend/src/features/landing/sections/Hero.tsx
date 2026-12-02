import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { SiteNav } from "@/components/layout/SiteNav";
import { SigerPhoto } from "@/components/siger/SigerPhoto";

const EASE = [0.22, 1, 0.36, 1] as const;

/* Two equal halves: the headline on the left, the Siger holding the city on the right. */
export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const drift = useTransform(scrollYProgress, [0, 1], ["0%", "12%"]);

  return (
    <section ref={ref} className="relative overflow-hidden bg-ground">
      <SiteNav />

      <div className="page-x grid min-h-[100svh] grid-cols-1 content-center gap-12 pt-28 pb-16 lg:grid-cols-2 lg:items-center lg:gap-8 lg:py-28">
        <div>
          <h1 className="text-[11.5vw] lg:text-display">
            {["Jalan kota,", "terhitung."].map((line, i) => (
              <span key={line} className="block overflow-hidden pb-[0.08em]">
                <motion.span
                  className="block"
                  initial={{ y: "105%" }}
                  animate={{ y: "0%" }}
                  transition={{ duration: 0.9, ease: EASE, delay: 0.1 + i * 0.09 }}
                >
                  {line}
                </motion.span>
              </span>
            ))}
          </h1>
          <motion.p
            className="mt-6 max-w-[40ch] lg:mt-8"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.35 }}
          >
            CCTV di depan SD 2 Rajabasa, Underpass Unila, dan Tugu Adipura dibaca model deep learning. Mobil,
            motor, bus, dan truk dihitung lima kali per detik untuk Diskominfo.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE, delay: 0.45 }}
          >
            <a href="#peta" className="siger-cut mt-8 inline-block bg-accent px-7 pb-4 text-accent-ink">
              Lihat peta kamera
            </a>
          </motion.div>
        </div>

        <motion.div role="img" aria-label="Siger berisi panorama Bandar Lampung dan Teluk Lampung" style={{ y: drift }}>
          <motion.div
            initial={{ y: "12%", opacity: 0 }}
            animate={{ y: "0%", opacity: 1 }}
            transition={{ duration: 1.3, ease: EASE, delay: 0.15 }}
          >
            <SigerPhoto src="/media/skyline-of-bandar-lampung-from-bukit-randu.jpg" width={1920} height={1080} />
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
