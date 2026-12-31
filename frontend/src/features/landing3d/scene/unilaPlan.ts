/*
 * Plan of the Underpass Unila, measured in metres on satellite imagery and
 * OpenStreetMap: u along the underpass towards the city centre, v towards the campus.
 * There is no crossroads and no traffic light. Through traffic uses the cutting; on
 * the surface you can only turn back (loop at the west mouth), take the slanting lane
 * over the roof to the campus, or leave the campus towards the city.
 */
export type Flat = [number, number];
const SCALE = 0.6;
/** Metres to the model's x, z; its origin is the middle of the roof. */
export const m = (u: number, v: number): Flat => [(u - 13.5) * SCALE, -(v + 2.25) * SCALE];
const all = (points: Flat[]) => points.map(([u, v]) => m(u, v));

/** Rounds the corners of a line; the ends stay. */
export function soft(points: Flat[], rounds = 3): Flat[] {
  let p = points;
  for (let k = 0; k < rounds; k++) {
    const next: Flat[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [[ax, ay], [bx, by]] = [p[i], p[i + 1]];
      if (i > 0) next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
      if (i < p.length - 2) next.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    next.push(p[p.length - 1]);
    p = next;
  }
  return p;
}
const curve = (points: Flat[]) => soft(all(points));

/** Middle of the lanes, in driving direction. */
export const LANES = {
  toCampus: curve([[-110, 9.7], [-19, 9.7], [-8, 12.5], [-2.8, 21], [-2.4, 33], [-6.6, 60], [-15.5, 98]]),
  turnBack: curve([[-110, 6.2], [-6, 6.2], [1, 5.8], [5, 3], [6.2, -2.5], [5, -8], [-1, -10.6], [-9, -10.6], [-110, -10.6]]),
  overRoof: curve([[110, -10.6], [36, -10.6], [27, -10.8], [21, -6.2], [7.2, 11.2], [3.4, 21], [2, 33], [-2.7, 60], [-11.5, 98]]),
  toRajabasa: curve([[110, -12.4], [13.5, -12.4], [-110, -12.4]]),
  toCity: curve([[-3.6, 98], [6, 60], [12.2, 33], [14.6, 21], [19.5, 12], [30, 7.9], [110, 7.9]]),
  outOfKopi: curve([[34.5, -100], [34.5, -21], [33.5, -15], [27, -14.2], [18, -14.2], [-110, -14.2]]),
  intoKopi: curve([[110, -14.2], [43, -14.2], [37.4, -15.5], [36.5, -22], [36.5, -100]]),
};

/** Asphalt beyond the two straight side roads. */
export const ASPHALT: Flat[][] = [
  // The open space at the west mouth, the way over the roof and the lanes to the campus.
  all([[-26, 4], [-26, 11.6], [-17, 12.6], [-10, 16], [-6.4, 22], [-6.2, 33], [-10.4, 60], [-19.5, 98], [-8.5, 98], [0, 60], [5, 33], [8.5, 21], [12, 10], [28, -8], [28, -14], [-1, -14], [-1, 4]]),
  // Out of the campus.
  all([[27, 3.6], [46, 3.6], [46, 11.6], [33, 11.6], [25, 13.6], [19.4, 20], [16.6, 33], [9.8, 60], [0.2, 98], [-7, 98], [1.6, 60], [7, 33], [9, 21], [17, 7]]),
];

/** Planted islands with black and white kerbs. */
export const ISLANDS: Flat[][] = [
  // Shrubs at the west mouth, which the loop goes round.
  all([[-0.7, 4], [0.7, 3.6], [2, 1.2], [2.6, -2.4], [2, -5.8], [0.6, -8.2], [-0.7, -8.6]]),
  // Triangle between the loop and the way to the campus.
  all([[-0.2, 13.6], [-1.6, 10.4], [3, 8.4], [7.4, 4.6], [9.4, 0], [9.8, -4.5], [9.3, -8.6], [17.4, -8.6]]),
  // East mouth, running on as the median of the campus road.
  all([[27.6, 3.4], [21, 5.6], [16, 9.4], [12.6, 14.5], [11, 21], [8, 33], [2.4, 60], [-6.6, 98], [-8.6, 98], [0.2, 60], [5, 33], [7.2, 21], [10.6, 12.6], [26.6, -8.2], [27.6, -8.2]]),
];
/** White pyramid on the triangle, and the bed of red shrubs on the island opposite. */
export const PYRAMID = m(12, -4.4);
export const RED_BED: Flat[] = all([[25.6, -1.5], [20.8, -1], [24, 3.2]]);

/** Grass of the museum grounds and of the plot across the campus road. */
export const LAWNS: Flat[][] = [
  all([[-150, 14], [-19, 14.6], [-11.4, 18], [-8.4, 24], [-8.4, 33], [-12.6, 60], [-21.6, 98], [-150, 98]]),
  all([[51, 14], [150, 14], [150, 98], [51, 98]]),
];

/** Pavements round the two campus corners. */
export const WALKS = {
  west: curve([[-110, 12.9], [-19, 12.9], [-9.4, 17], [-7.4, 24], [-7.4, 33], [-11.5, 60], [-20.6, 98]]),
  east: curve([[110, 12.9], [34, 12.9], [26.4, 14.8], [20.6, 21], [17.8, 33], [11, 60], [1.4, 98]]),
};

export const KOPI = m(35.5, 0)[0];

/** Buildings read off the satellite image: extent in metres, roof colour and shape. */
type Roof = "roof" | "roof2" | "roof3" | "roof4" | "silver" | "concrete";
export const BUILDINGS: { u: Flat; v: Flat; h: number; roof: Roof; shape: "gable" | "hip" | "flat" }[] = [
  { u: [-52, -35], v: [20, 37], h: 3, roof: "roof", shape: "hip" },
  { u: [-48, -31], v: [33, 44], h: 3, roof: "roof", shape: "hip" },
  { u: [33, 50], v: [12, 35], h: 8, roof: "concrete", shape: "flat" },
  { u: [35, 45], v: [38, 46], h: 4, roof: "silver", shape: "flat" },
  { u: [20.5, 31], v: [45, 60], h: 3, roof: "roof2", shape: "gable" },
  { u: [32, 45], v: [48, 60], h: 3, roof: "roof2", shape: "hip" },
  { u: [-73, -58], v: [-38, -21], h: 2.2, roof: "roof3", shape: "gable" },
  { u: [-56, -33], v: [-35, -21], h: 2, roof: "roof4", shape: "gable" },
  { u: [-22, 0], v: [-34, -20], h: 2.2, roof: "silver", shape: "gable" },
  { u: [0.8, 15], v: [-32, -20], h: 2.2, roof: "roof3", shape: "hip" },
  { u: [16, 32.6], v: [-32, -20], h: 2.2, roof: "roof2", shape: "gable" },
  { u: [1.5, 19], v: [-42, -33], h: 2.6, roof: "roof2", shape: "hip" },
  { u: [21, 32.6], v: [-50, -33], h: 3, roof: "silver", shape: "gable" },
  { u: [41, 53], v: [-34, -20], h: 2.8, roof: "concrete", shape: "flat" },
  { u: [40, 53], v: [-55, -39], h: 2.4, roof: "roof2", shape: "hip" },
  { u: [55, 69], v: [-58, -20], h: 2.8, roof: "silver", shape: "gable" },
  { u: [70, 86], v: [-27, -18], h: 2.4, roof: "roof4", shape: "gable" },
  { u: [70, 86], v: [-39, -28], h: 2.4, roof: "roof", shape: "gable" },
  { u: [-41, -26], v: [-60, -43], h: 2.6, roof: "roof2", shape: "hip" },
  { u: [-80, -58], v: [-56, -40], h: 2.4, roof: "roof2", shape: "gable" },
  { u: [5, 27], v: [-60, -52], h: 2.4, roof: "roof2", shape: "gable" },
];
/** Large trees, with their size. */
export const TREES: [number, number, number][] = [
  [-46, 15.5, 1.1], [-38, 16, 1.2], [-31, 16.5, 1.2], [-24, 17, 1.3], [-17, 18, 1.4], [-13, 25, 1.5], [-15, 34, 1.4], [-13, 41, 1.3], [-20, 27, 1.2], [-17, 52, 1.6],
  [25, 24, 1.9], [23.5, 31, 1.5], [29, 28, 1.6], [28, 19.5, 1.2], [6.8, 31, 0.75], [4.6, 40, 0.8], [2.9, 48, 0.8], [1, 57, 0.8],
  [56, 18, 1.3], [62, 25, 1.7], [70, 18, 1.4], [58, 36, 1.8], [68, 40, 1.9], [78, 30, 1.8], [84, 18, 1.4], [92, 28, 1.7], [60, 52, 1.9], [75, 55, 1.8], [90, 48, 1.8],
  [-70, 45, 1.6], [-75, 30, 1.5], [-62, 58, 1.7], [-8, -42, 1.4], [-6, -52, 1.6], [-15, -56, 1.3], [-47, -52, 1.3],
];
