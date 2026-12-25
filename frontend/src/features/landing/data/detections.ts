import type { VehicleCounts } from "./cameras";

/**
 * Vehicles found in public/brand/jalan-cctv-*.webp by this project's YOLO model
 * (backend detector and settings, run once on the brightened photo, 2026-12-25).
 * Percent of the photo: left, top, width, height. Not edited by hand: missed
 * vehicles stay missed. Label placement checked for a 360 px wide photo.
 */
export type DetectionBox = {
  kind: keyof VehicleCounts;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where the text tag fits without covering another vehicle; none for small or crowded boxes. */
  label?: "above" | "inside";
};

export const SAMPLE_DETECTIONS: DetectionBox[] = [
  { kind: "car", x: 43.5, y: 86.1, w: 17.4, h: 13.9, label: "above" },
  { kind: "car", x: 66.2, y: 56.0, w: 12.4, h: 16.9, label: "above" },
  { kind: "car", x: 43.5, y: 32.7, w: 8.1, h: 11.0 },
  { kind: "car", x: 59.3, y: 37.0, w: 8.4, h: 10.6, label: "inside" },
  { kind: "car", x: 32.1, y: 35.3, w: 7.9, h: 12.6, label: "inside" },
  { kind: "car", x: 56.0, y: 26.2, w: 6.1, h: 8.6 },
  { kind: "motorcycle", x: 45.9, y: 51.0, w: 3.3, h: 6.9 },
  { kind: "motorcycle", x: 36.8, y: 61.2, w: 3.0, h: 7.1, label: "inside" },
  { kind: "motorcycle", x: 37.2, y: 51.9, w: 2.6, h: 4.8 },
  { kind: "truck", x: 49.3, y: 50.6, w: 9.9, h: 18.1, label: "inside" },
  { kind: "motorcycle", x: 41.4, y: 46.7, w: 2.8, h: 6.6 },
  { kind: "motorcycle", x: 55.0, y: 40.7, w: 2.5, h: 5.4 },
  { kind: "car", x: 48.5, y: 19.5, w: 4.4, h: 5.4 },
  { kind: "motorcycle", x: 33.4, y: 72.6, w: 3.9, h: 10.2, label: "inside" },
  { kind: "car", x: 6.5, y: 7.2, w: 3.2, h: 3.5 },
  { kind: "motorcycle", x: 68.6, y: 92.0, w: 4.4, h: 8.0 },
  { kind: "car", x: 47.5, y: 28.9, w: 5.9, h: 8.7 },
  { kind: "car", x: 55.6, y: 20.1, w: 5.2, h: 6.8 },
  { kind: "motorcycle", x: 40.0, y: 27.1, w: 2.4, h: 4.3 },
  { kind: "motorcycle", x: 60.2, y: 63.3, w: 5.7, h: 13.0 },
  { kind: "car", x: 9.8, y: 6.1, w: 2.3, h: 3.2 },
  { kind: "motorcycle", x: 67.8, y: 84.8, w: 6.1, h: 15.1, label: "above" },
  { kind: "car", x: 47.9, y: 17.6, w: 3.7, h: 4.9 },
  { kind: "motorcycle", x: 61.6, y: 55.7, w: 4.2, h: 5.9 },
  { kind: "car", x: 56.9, y: 23.9, w: 5.1, h: 3.6 },
  { kind: "motorcycle", x: 45.0, y: 22.9, w: 2.4, h: 4.7 },
];
