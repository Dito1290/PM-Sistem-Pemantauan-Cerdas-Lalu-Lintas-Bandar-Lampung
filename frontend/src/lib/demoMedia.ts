/** Real Bandar Lampung street photos standing in for camera frames in demo mode (credited in the footer). */
const FRAMES = [
  "/media/jalan-raden-intan-bandar-lampung.jpg",
  "/media/jalan-pangeran-antasari-bandar-lampung-2.jpg",
  "/media/bundaran-tugu-adipura-bandar-lampung.jpg",
];

export const demoFrame = (cameraId: number) => FRAMES[(Math.max(1, cameraId) - 1) % FRAMES.length];
