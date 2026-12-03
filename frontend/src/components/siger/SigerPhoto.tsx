import { motion } from "motion/react";
import { SIGER_CLIP_ID } from "./SigerClip";

const EASE = [0.22, 1, 0.36, 1] as const;

type SigerPhotoProps = {
  src: string;
  width: number;
  height: number;
  className?: string;
};

/** A photograph inside the Siger, in its own colours. Needs <SigerClipDefs /> once on the page. */
export function SigerPhoto({ src, width, height, className = "" }: SigerPhotoProps) {
  return (
    <div
      className={`relative aspect-[1000/600] w-full overflow-hidden bg-surface-2 ${className}`}
      style={{ clipPath: `url(#${SIGER_CLIP_ID})` }}
    >
      <motion.img
        src={src}
        alt=""
        width={width}
        height={height}
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover"
        initial={{ scale: 1.12 }}
        animate={{ scale: 1 }}
        transition={{ duration: 2.4, ease: EASE }}
      />
    </div>
  );
}
