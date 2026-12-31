/**
 * The three places as flat data: roads as sampled paths, the scan zone and where
 * the CCTV pole stands. Each site has its centre at the origin and runs past the
 * edges of the screen. Units are arbitrary (a car is 2.3 long). Traffic keeps left.
 */
import { LANES, m, type Flat } from "./unilaPlan";

/** Traffic comes and goes this far from the centre, just outside the picture. */
export const HALF = 56;
/** Ground and roads go on to here, where the haze has swallowed them. */
export const EDGE = 100;
const STEP = 0.25;

export type Path = {
  /** x, y, z for every STEP along the way. */
  points: Float32Array;
  length: number;
  /** Share of the traffic that takes this path. */
  weight: number;
  /** Sideways positions a vehicle may keep; positive = towards the kerb (left). */
  lanes: { wide: number[]; motorcycle: number[] };
  /** Roundabout only: distance at which to give way, and the ring angle where the path joins. */
  yieldAt?: number;
  joinAngle?: number;
  /** Bend taken slowly: from and to this distance. */
  slow?: [number, number];
  /** Joins another road: distance of the line to wait at, and the point where the ways meet. */
  merge?: { at: number; x: number; z: number };
  /** Too tight for the others. */
  only?: ("car" | "motorcycle")[];
};

export type Zone = { cx: number; cz: number; length: number; width: number; axis: "x" | "z"; /** Turned about its middle, in radians. */ turn?: number };

/** One CCTV: the stretch of road it scans, where its pole stands and what it looks at. */
export type Cctv = {
  zone: Zone;
  pole: [number, number];
  aim: [number, number, number];
  /** Heading along the zone's axis that counts as IN: towards the middle of the place, or towards town on a plain road. */
  inward: 1 | -1;
  /** Heading of all traffic on a one-way road. */
  oneWay?: 1 | -1;
};

export type Site = {
  id: number;
  paths: Path[];
  /** One per stretch of road. */
  cameras: Cctv[];
  height: (x: number, z: number) => number;
};

type P3 = [number, number, number];

function toPath(points: P3[], rest: Omit<Path, "points" | "length" | "yieldAt">, yieldIndex?: number): Path {
  const at = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    at.push(at[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const length = at[at.length - 1];
  const n = Math.floor(length / STEP) + 1;
  const out = new Float32Array(n * 3);
  let j = 1;
  for (let i = 0; i < n; i++) {
    const s = i * STEP;
    while (j < points.length - 1 && at[j] < s) j++;
    const t = (s - at[j - 1]) / (at[j] - at[j - 1]);
    for (let k = 0; k < 3; k++) out[i * 3 + k] = points[j - 1][k] + (points[j][k] - points[j - 1][k]) * t;
  }
  return { points: out, length: (n - 1) * STEP, ...rest, yieldAt: yieldIndex === undefined ? undefined : at[yieldIndex] };
}

export type Sample = { x: number; y: number; z: number; hx: number; hy: number; hz: number };

/** Position and direction at distance s, moved sideways by `offset` (positive = left). */
export function samplePath(path: Path, s: number, offset: number, out: Sample) {
  const p = path.points;
  const last = p.length / 3 - 1;
  const f = Math.min(Math.max(s / STEP, 0), last - 0.001);
  const i = Math.floor(f);
  const t = f - i;
  // Direction over a wider span, so a turn looks smooth.
  const a = Math.max(0, i - 1) * 3;
  const b = Math.min(last, i + 2) * 3;
  const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
  const len = Math.hypot(dx, dy, dz) || 1;
  out.hx = dx / len;
  out.hy = dy / len;
  out.hz = dz / len;
  const k = i * 3;
  const flat = Math.hypot(out.hx, out.hz) || 1;
  out.x = p[k] + (p[k + 3] - p[k]) * t + (out.hz / flat) * offset;
  out.y = p[k + 1] + (p[k + 4] - p[k + 1]) * t;
  out.z = p[k + 2] + (p[k + 5] - p[k + 2]) * t - (out.hx / flat) * offset;
}

const TWO_LANES = { wide: [-1.15, 1.15], motorcycle: [-2, 0, 1.7, 2.2] };

/** Both directions of a road along x; heading +x drives on the far (−z) side. */
function straight(offset: number, weight: number): Path[] {
  const xs = Array.from({ length: HALF * 2 + 1 }, (_, i) => i - HALF);
  return [
    toPath(xs.map((x) => [x, 0, -offset]), { weight, lanes: TWO_LANES }),
    toPath([...xs].reverse().map((x) => [x, 0, offset]), { weight, lanes: TWO_LANES }),
  ];
}

const flat = () => 0;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** The cutting of the Underpass Unila (plan in unilaPlan.ts), not as deep as the real 7 m so the traffic stays in sight. */
export const UNDERPASS_DEPTH = 3;
/** Half its width, half the length of its roof, and where the ramps end. */
export const CUTTING = { half: 3.15, roof: 8.7, end: 64 };
/** Middle of the one-way roads on either side: distance from the axis. */
export const SIDE_ROAD = 6.1;
export const underpassHeight = (x: number) => -UNDERPASS_DEPTH * smooth(Math.min(1, Math.max(0, (CUTTING.end - Math.abs(x)) / 50)));

export const RING = { inner: 6.3, middle: 9, outer: 11.8 };

function roundabout(): Path[] {
  const lane = 3.1;
  const join = 0.62; // rad between an arm and the point where its traffic joins the ring
  const paths: Path[] = [];
  const arms = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2);
  const ring = (a: number): [number, number] => [Math.cos(a) * RING.middle, Math.sin(a) * RING.middle];
  const curve = (a: [number, number], ta: [number, number], tb: [number, number], b: [number, number]): P3[] =>
    Array.from({ length: 12 }, (_, i) => {
      const t = (i + 1) / 12;
      const u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      return [
        w[0] * a[0] + w[1] * ta[0] + w[2] * tb[0] + w[3] * b[0],
        0,
        w[0] * a[1] + w[1] * ta[1] + w[2] * tb[1] + w[3] * b[1],
      ];
    });
  for (const from of arms) {
    for (const turns of [1, 2, 3]) {
      const to = from + (turns * Math.PI) / 2;
      const [ux, uz] = [Math.cos(from), Math.sin(from)];
      const [vx, vz] = [Math.cos(to), Math.sin(to)];
      // Left of the inbound heading (−u) is (−uz, ux); left of the outbound heading (v) is (vz, −vx).
      const inbound = (r: number): [number, number] => [ux * r - uz * lane, uz * r + ux * lane];
      const outbound = (r: number): [number, number] => [vx * r + vz * lane, vz * r - vx * lane];
      const enter = from + join;
      const leave = to - join;
      const points: P3[] = [HALF, 15].map((r) => [inbound(r)[0], 0, inbound(r)[1]]);
      const pull = 2.6;
      const e = ring(enter);
      const l = ring(leave);
      // Clockwise from above = growing angle, so the ring's direction is (−sin, cos).
      points.push(...curve(inbound(15), inbound(12), [e[0] + Math.sin(enter) * pull, e[1] - Math.cos(enter) * pull], e));
      // Wait clear of the ring, a little after the arm ends.
      const yieldIndex = points.length - 10;
      const n = Math.max(2, Math.ceil((leave - enter) / 0.08));
      for (let i = 1; i <= n; i++) {
        const [x, z] = ring(enter + ((leave - enter) * i) / n);
        points.push([x, 0, z]);
      }
      points.push(...curve(l, [l[0] - Math.sin(leave) * pull, l[1] + Math.cos(leave) * pull], outbound(12), outbound(15)));
      const end = outbound(HALF);
      points.push([end[0], 0, end[1]]);
      paths.push(toPath(points, { joinAngle: enter, weight: turns === 2 ? 2 : 1, lanes: { wide: [-1, 1.1], motorcycle: [-1.7, 0, 1.6] } }, yieldIndex));
    }
  }
  return paths;
}

function underpassPaths(): Path[] {
  const xs = Array.from({ length: HALF * 2 + 1 }, (_, i) => i - HALF);
  const single = { wide: [0], motorcycle: [-0.5, 0.5] };
  const way = (line: Flat[], weight: number, rest: Partial<Path> = {}, slow?: [Flat, Flat], merge?: [Flat, Flat]): Path => {
    // Start at the edge of the model, where the haze is.
    const inside = line.filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) <= HALF);
    const cutAt = (a: Flat, b: Flat): Flat => {
      const k = Math.max(Math.abs(a[0]), Math.abs(a[1])) === Math.abs(a[0]) ? 0 : 1;
      const t = (Math.sign(a[k]) * HALF - b[k]) / (a[k] - b[k]);
      return [b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t];
    };
    const [first, last] = [line.indexOf(inside[0]), line.indexOf(inside[inside.length - 1])];
    if (first > 0) inside.unshift(cutAt(line[first - 1], line[first]));
    if (last < line.length - 1) inside.push(cutAt(line[last + 1], line[last]));
    const path = toPath(inside.map(([x, z]): P3 => [x, 0, z]), { weight, lanes: single, ...rest });
    const near = ([u, v]: Flat) => {
      const [x, z] = m(u, v);
      let best = 0;
      const far = (i: number) => Math.hypot(path.points[i * 3] - x, path.points[i * 3 + 2] - z);
      for (let i = 1; i < path.points.length / 3; i++) if (far(i) < far(best)) best = i;
      return best * STEP;
    };
    if (slow) path.slow = [near(slow[0]), near(slow[1])];
    if (merge) path.merge = { at: near(merge[0]), x: m(...merge[1])[0], z: m(...merge[1])[1] };
    return path;
  };
  return [
    toPath(xs.map((x): P3 => [x, underpassHeight(x), -1.55]), { weight: 1.5, lanes: single }),
    toPath([...xs].reverse().map((x): P3 => [x, underpassHeight(x), 1.55]), { weight: 1.5, lanes: single }),
    way(LANES.toCampus, 0.6, {}, [[-16, 9.7], [-2.6, 25]]),
    way(LANES.turnBack, 0.45, { only: ["car", "motorcycle"] }, [[-5, 6.2], [-3, -10.6]], [[4.4, -8], [-3, -10.6]]),
    way(LANES.overRoof, 0.6, {}, [[34, -10.6], [16, 0]]),
    // Straight on past the houses: middle lane or kerb lane.
    way(LANES.toRajabasa, 0.8, { lanes: { wide: [-1.05, 1.05], motorcycle: [-1.5, 0, 1.6] } }),
    way(LANES.toCity, 0.7, { lanes: { wide: [0], motorcycle: [-0.7, 0.7] } }, [[14.6, 22], [30, 8]]),
    way(LANES.outOfKopi, 0.1, { only: ["motorcycle"], lanes: { wide: [0], motorcycle: [0] } }, [[34.5, -24], [27, -14.2]], [[34.2, -18], [29, -14.2]]),
    way(LANES.intoKopi, 0.1, { only: ["motorcycle"], lanes: { wide: [0], motorcycle: [0] } }, [[43, -14.2], [36.5, -24]]),
  ];
}

/** The same camera on each arm of the roundabout, a quarter turn apart. */
const arms = [0, 1, 2, 3].map((i): Cctv => {
  const spin = ([x, z]: [number, number]): [number, number] => [[x, z], [z, -x], [-x, -z], [-z, x]][i] as [number, number];
  const [cx, cz] = spin([0, 18.6]);
  const aim = spin([0, 10]);
  const inward = (i % 2 ? cx : cz) > 0 ? -1 : 1;
  return { inward, zone: { cx, cz, length: 9, width: 11.6, axis: i % 2 ? "x" : "z" }, pole: spin([8.2, 24]), aim: [aim[0], 2.6, aim[1]] };
});

/** Same ids as CAMERAS in landing/data/cameras.ts. */
export const SITES: Site[] = [
  {
    id: 1,
    paths: straight(3.3, 1),
    cameras: [
      { inward: 1, zone: { cx: 3, cz: 0, length: 11, width: 12, axis: "x" }, pole: [10.5, 8.2], aim: [-1, 1.5, -2.5] },
      { inward: 1, zone: { cx: -17.5, cz: 0, length: 11, width: 12, axis: "x" }, pole: [-25, 8.2], aim: [-13.5, 1.5, -2.5] },
    ],
    height: flat,
  },
  {
    id: 2,
    paths: underpassPaths(),
    cameras: [
      { inward: 1, zone: { cx: -21, cz: 0, length: 10, width: 6, axis: "x" }, pole: [-13.4, 3.6], aim: [-25, -1, -1.4] },
      { inward: -1, zone: { cx: 21, cz: 0, length: 10, width: 6, axis: "x" }, pole: [13.4, 3.6], aim: [25, -1, -1.4] },
      // Both lanes to the campus and the lane out of it, on the slant of the road.
      { inward: 1, zone: { cx: m(5.6, 36)[0], cz: m(5.6, 36)[1], length: 8, width: 14, axis: "z", turn: 0.16 }, pole: m(-10.5, 47), aim: [m(8, 26)[0], 0.5, m(8, 26)[1]] },
      { inward: 1, oneWay: 1, zone: { cx: -19.5, cz: -SIDE_ROAD, length: 8, width: 4.4, axis: "x" }, pole: [-26.5, -9.4], aim: [-14, 0.5, -5] },
      { inward: 1, oneWay: -1, zone: { cx: -19.5, cz: SIDE_ROAD, length: 8, width: 4.4, axis: "x" }, pole: [-12, 9.2], aim: [-23, 0.5, 5] },
      // Where the city's own camera stands: over the island, looking at the loop and the mural behind it.
      { inward: -1, oneWay: 1, zone: { cx: m(6, 0)[0], cz: m(6, -2.4)[1], length: 5.2, width: 3.2, axis: "z" }, pole: m(25, 1.6), aim: [-12, -0.6, 0.6] },
    ],
    height: (x, z) => (Math.abs(z) < CUTTING.half ? underpassHeight(x) : 0),
  },
  {
    id: 3,
    paths: roundabout(),
    cameras: arms,
    height: flat,
  },
];
