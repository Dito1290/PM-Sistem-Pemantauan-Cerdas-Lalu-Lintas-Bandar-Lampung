import { CUTTING, EDGE, RING, SIDE_ROAD, UNDERPASS_DEPTH, underpassHeight } from "./sites";
import type { ColorName } from "./palette";
import { BUILDINGS, ISLANDS, KOPI, m, RED_BED, TREES, type Flat } from "./unilaPlan";

/** Everything that stands still, as lists: each list becomes one instanced draw. */
export type Block = { at: [number, number, number]; size: [number, number, number]; color: ColorName; turn?: number; tilt?: number };
export type Tree = { at: [number, number]; size: number; color: "leaf" | "leaf2" };
export type Decor = {
  blocks: Block[];
  /** Small parts (frames, doors, fences) that throw no shadow worth drawing. */
  details: Block[];
  /** Tiled roofs: two slopes with open ends, or four slopes; ridge along the block's x. */
  roofs: Block[];
  hips: Block[];
  /** The wall under the open ends of a two-slope roof. */
  gables: Block[];
  windows: Block[];
  trees: Tree[];
  tanks: Block[];
  discs: { r: number; y: number; h: number; color: ColorName }[];
};

/** Same numbers on every visit, so the city does not rearrange itself. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BASE = 5.4;
const empty = (): Decor => ({ blocks: [], details: [], roofs: [], hips: [], gables: [], windows: [], trees: [], tanks: [], discs: [] });

/** Ground, thick enough to show as the wall of a cutting. Its top is y = 0. */
const slab = (d: Decor, x: number, z: number, w: number, l: number) =>
  d.blocks.push({ at: [x, -BASE / 2, z], size: [w, BASE, l], color: "ground" });
const FULL = EDGE * 2;
/** Buildings stop here. */
const TOWN = 64;

type Pick = <T>(list: readonly T[]) => T;
const picker = (rnd: () => number): Pick => (list) => list[Math.floor(rnd() * list.length)];

/** Two-slope roof on walls of w × l whose top is y. `across` turns the ridge from x to z. */
function gableRoof(d: Decor, x: number, y: number, z: number, w: number, l: number, rise: number, roof: ColorName, wall: ColorName, across = false, eave = 0.45) {
  const [along, depth] = across ? [l, w] : [w, l];
  const turn = across ? Math.PI / 2 : 0;
  const full = depth + eave * 2;
  // The slope passes through the top of the wall, so the eaves hang a little lower.
  const foot = y - (rise * eave * 2) / full + 0.1;
  d.roofs.push({ at: [x, foot, z], size: [along + eave * 1.6, rise, full], color: roof, turn });
  d.gables.push({ at: [x, y - 0.02, z], size: [along, (rise * depth) / full - 0.05, depth], color: wall, turn });
  d.details.push({ at: [x, foot + rise, z], size: across ? [0.2, 0.12, along + eave * 1.6] : [along + eave * 1.6, 0.12, 0.2], color: "roof2" });
}

function hipRoof(d: Decor, x: number, y: number, z: number, w: number, l: number, rise: number, roof: ColorName, eave = 0.5) {
  const across = l > w;
  d.hips.push({ at: [x, y - 0.08, z], size: across ? [l + eave * 2, rise, w + eave * 2] : [w + eave * 2, rise, l + eave * 2], color: roof, turn: across ? Math.PI / 2 : 0 });
}

/** Framed window on a wall facing the viewer: "z" = front (+z), "x" = right side (+x). */
function framed(d: Decor, rnd: () => number, side: "x" | "z", x: number, y: number, z: number, w = 0.8, h = 0.85) {
  const color = rnd() < 0.7 ? "glass" : "glass2";
  const at = (out: number): [number, number, number] => (side === "z" ? [x, y, z + out] : [x + out, y, z]);
  const size = (width: number, height: number, thick: number): [number, number, number] => (side === "z" ? [width, height, thick] : [thick, height, width]);
  d.details.push({ at: at(0.03), size: size(w + 0.2, h + 0.2, 0.07), color: "trim" });
  d.windows.push({ at: at(0.06), size: size(w, h, 0.07), color });
  d.details.push({ at: at(0.09), size: size(0.06, h, 0.06), color: "trim" });
}

/** A family house on its own plot: porch, door, framed windows, tiled roof, fence and garden. */
function house(d: Decor, rnd: () => number, x: number, z: number, plotW: number, plotL: number) {
  const pick = picker(rnd);
  const wall = pick(["wall", "wall2", "wall4", "wall5", "wall6", "white"] as const);
  const roof = pick(["roof", "roof", "roof4", "roof4", "roof2", "roof3"] as const);
  const w = Math.min(plotW - 1.6, 4.2 + rnd() * 0.9);
  const l = Math.min(plotL - 2.6, 3.4 + rnd() * 0.6);
  const two = rnd() < 0.22;
  const h = two ? 4 : 2.3;
  const cz = z - plotL / 2 + 0.5 + l / 2; // at the back of the plot, garden in front
  const front = cz + l / 2;
  const right = x + w / 2;

  d.details.push({ at: [x, 0.04, z], size: [plotW - 0.5, 0.08, plotL - 0.4], color: "lawn" });
  d.blocks.push({ at: [x, h / 2 + 0.12, cz], size: [w, h, l], color: wall });
  d.details.push({ at: [x, 0.2, cz], size: [w + 0.14, 0.4, l + 0.14], color: "wall3" });
  if (two) d.details.push({ at: [x, 2.3, cz], size: [w + 0.12, 0.14, l + 0.12], color: "trim" });
  const top = h + 0.12;
  const style = rnd();
  if (style < 0.42) hipRoof(d, x, top, cz, w, l, 1.45, roof);
  else gableRoof(d, x, top, cz, w, l, 1.5, roof, wall, style > 0.72);

  // Porch on one side of the front, with its own small roof on two posts.
  const s = rnd() < 0.5 ? -1 : 1;
  const px = x + s * (w / 2 - 1.05);
  d.details.push({ at: [px, 0.16, front + 0.65], size: [2.1, 0.32, 1.3], color: "pave" });
  for (const k of [-0.9, 0.9]) d.details.push({ at: [px + k, 1.05, front + 1.15], size: [0.13, 1.8, 0.13], color: "trim" });
  gableRoof(d, px, 1.95, front + 0.6, 2, 1.3, 0.75, roof, wall, true, 0.18);
  d.details.push({ at: [px, 1.02, front + 0.04], size: [0.78, 1.5, 0.08], color: "trim" }, { at: [px, 0.98, front + 0.08], size: [0.6, 1.4, 0.08], color: "wood" });

  framed(d, rnd, "z", x - s * (w / 2 - 1.15), 1.35, front, 1.15, 0.95);
  for (const k of [-0.24, 0.24]) framed(d, rnd, "x", right, 1.35, cz + k * l, 0.8, 0.9);
  if (two) {
    for (const k of [-0.27, 0.27]) framed(d, rnd, "z", x + k * w, 3.2, front, 0.95, 0.9);
    for (const k of [-0.24, 0.24]) framed(d, rnd, "x", right, 3.2, cz + k * l, 0.8, 0.9);
  }

  // Path, fence with a gate, and what grows in front.
  const street = z + plotL / 2 - 0.35;
  d.details.push({ at: [px, 0.07, (front + 1.3 + street) / 2], size: [0.9, 0.1, Math.max(0.2, street - front - 1.3)], color: "pave" });
  const [x0, x1] = [x - plotW / 2 + 0.35, x + plotW / 2 - 0.35];
  for (const [a, b] of [[x0, px - 0.6], [px + 0.6, x1]]) if (b - a > 0.3) {
    d.details.push({ at: [(a + b) / 2, 0.3, street], size: [b - a, 0.45, 0.12], color: wall }, { at: [(a + b) / 2, 0.56, street], size: [b - a, 0.08, 0.2], color: "trim" });
  }
  for (const k of [-0.6, 0.6]) d.details.push({ at: [px + k, 0.45, street], size: [0.22, 0.8, 0.22], color: "trim" });
  d.trees.push({ at: [x - s * (plotW / 2 - 1), street - 0.8], size: 0.42 + rnd() * 0.28, color: rnd() < 0.5 ? "leaf" : "leaf2" });
  if (rnd() < 0.35) tank(d, x - s * (w / 2 + 0.45), cz - l * 0.3, 0, 2.6);
}

/** The orange water tank on its stand, seen on so many Indonesian roofs. */
function tank(d: Decor, x: number, z: number, y: number, stand = 0.3) {
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) d.details.push({ at: [x + a * 0.28, y + stand / 2, z + b * 0.28], size: [0.08, stand, 0.08], color: "metal" });
  d.details.push({ at: [x, y + stand, z], size: [0.8, 0.08, 0.8], color: "metal" });
  d.tanks.push({ at: [x, y + stand + 0.5, z], size: [0.72, 0.95, 0.72], color: "tank" });
}

/** A row of narrow shops (ruko): shutters and awnings below, homes above, each front its own colour. */
function shops(d: Decor, rnd: () => number, x: number, z: number, w: number, l: number, floors: number) {
  const pick = picker(rnd);
  const n = Math.max(2, Math.round(w / 2.4));
  const unit = w / n;
  const front = z + l / 2;
  for (let i = 0; i < n; i++) {
    const cx = x - w / 2 + unit * (i + 0.5);
    const wall = pick(["wall", "wall2", "wall4", "wall5", "wall6", "white"] as const);
    const accent = pick(["red", "teal", "gold", "leaf", "roof4"] as const);
    const h = floors * 1.75 + 0.35 + (rnd() < 0.3 ? 0.35 : 0);
    d.blocks.push({ at: [cx, h / 2, z], size: [unit - 0.04, h, l], color: wall });
    // Shop front, awning and sign without writing.
    d.details.push({ at: [cx, 0.72, front + 0.03], size: [unit - 0.35, 1.3, 0.08], color: rnd() < 0.5 ? "silver" : "wood" });
    d.windows.push({ at: [cx + unit * 0.18, 0.78, front + 0.07], size: [unit * 0.34, 0.95, 0.06], color: rnd() < 0.8 ? "glass" : "glass2" });
    d.details.push({ at: [cx, 1.5, front + 0.42], size: [unit - 0.12, 0.1, 0.9], color: accent }, { at: [cx, 1.42, front + 0.86], size: [unit - 0.12, 0.2, 0.05], color: "trim" });
    d.details.push({ at: [cx, 1.86, front + 0.06], size: [unit - 0.3, 0.42, 0.1], color: accent });
    for (let f = 1; f < floors; f++) {
      const y = f * 1.75 + 1.1;
      framed(d, rnd, "z", cx, y, front, unit * 0.55, 0.85);
      d.details.push({ at: [cx, y - 0.62, front + 0.16], size: [unit * 0.72, 0.09, 0.34], color: "trim" });
      if (rnd() < 0.4) d.details.push({ at: [cx + unit * 0.38, y - 0.3, front + 0.14], size: [0.3, 0.26, 0.24], color: "silver" });
    }
    d.details.push({ at: [cx, h + 0.1, front - 0.1], size: [unit, 0.34, 0.24], color: accent }, { at: [cx, h + 0.04, z], size: [unit, 0.08, l], color: "wall3" });
    if (rnd() < 0.45) tank(d, cx, z - l * 0.2, h);
  }
  // The open side wall at the right end.
  for (let f = 0; f < floors; f++) for (const k of [-0.26, 0.26]) framed(d, rnd, "x", x + w / 2, f * 1.75 + 1.1, z + k * l, 0.75, 0.8);
}

/** Office or flats: base, storeys marked by slabs, corner piers and a set-back top. */
function tower(d: Decor, rnd: () => number, x: number, z: number, w: number, l: number, h: number) {
  const pick = picker(rnd);
  const wall = pick(["wall", "wall2", "wall6", "white", "wall5"] as const);
  const trim = wall === "white" ? "wall3" : "trim";
  const step = 1.6;
  const floors = Math.max(3, Math.floor((h - 1.4) / step));
  const top = 1.4 + floors * step;
  d.blocks.push({ at: [x, 0.7, z], size: [w + 0.5, 1.4, l + 0.5], color: "wall3" }, { at: [x, 1.4 + (floors * step) / 2, z], size: [w, floors * step, l], color: wall });
  d.details.push({ at: [x, 1.45, z], size: [w + 0.8, 0.14, l + 0.8], color: trim });
  d.windows.push({ at: [x, 0.7, z + l / 2 + 0.27], size: [w * 0.7, 0.85, 0.06], color: "glass" }, { at: [x + w / 2 + 0.27, 0.7, z], size: [0.06, 0.85, l * 0.7], color: "glass" });
  const cols = Math.max(2, Math.floor(w / 1.35));
  const rows = Math.max(2, Math.floor(l / 1.35));
  for (let f = 0; f < floors; f++) {
    const y = 1.4 + f * step + 0.88;
    d.details.push({ at: [x, y + 0.72, z], size: [w + 0.18, 0.12, l + 0.18], color: trim });
    const shade = () => (rnd() < 0.68 ? "glass" : "glass2");
    for (let i = 0; i < cols; i++) d.windows.push({ at: [x - w / 2 + ((i + 0.5) * w) / cols, y, z + l / 2 + 0.03], size: [(w / cols) * 0.62, 0.92, 0.07], color: shade() });
    for (let i = 0; i < rows; i++) d.windows.push({ at: [x + w / 2 + 0.03, y, z - l / 2 + ((i + 0.5) * l) / rows], size: [0.07, 0.92, (l / rows) * 0.62], color: shade() });
  }
  for (const [a, b] of [[-1, 1], [1, 1], [1, -1]]) d.details.push({ at: [x + (a * w) / 2, 1.4 + (floors * step) / 2, z + (b * l) / 2], size: [0.3, floors * step, 0.3], color: trim });
  d.details.push({ at: [x, top + 0.2, z], size: [w + 0.36, 0.4, l + 0.36], color: trim }, { at: [x, top + 0.42, z], size: [w - 0.1, 0.06, l - 0.1], color: "wall3" });
  d.blocks.push({ at: [x - w * 0.12, top + 0.95, z - l * 0.12], size: [w * 0.42, 1.1, l * 0.42], color: wall });
  tank(d, x + w * 0.28, z - l * 0.25, top + 0.4);
}

/** Fills a rectangle with buildings; taller at the back left, away from the viewer. */
function block(d: Decor, rnd: () => number, x0: number, x1: number, z0: number, z1: number, tall: number) {
  const nx = Math.max(1, Math.round((x1 - x0) / 7));
  const nz = Math.max(1, Math.round((z1 - z0) / 7));
  const [cw, cl] = [(x1 - x0) / nx, (z1 - z0) / nz];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const [x, z] = [x0 + cw * (i + 0.5), z0 + cl * (j + 0.5)];
      if (rnd() < 0.12) {
        for (let k = 0; k < 3; k++) d.trees.push({ at: [x + (rnd() - 0.5) * cw * 0.7, z + (rnd() - 0.5) * cl * 0.7], size: 0.9 + rnd() * 0.5, color: k % 2 ? "leaf" : "leaf2" });
        continue;
      }
      const back = Math.min(1, (52 - x - z) / 104);
      const h = 2.2 + rnd() * 1.4 + tall * Math.max(0, back - 0.3) * (0.5 + rnd());
      if (h < 4) house(d, rnd, x, z, cw, cl);
      else if (h < 7) shops(d, rnd, x, z, cw - 0.9, cl - 2, h < 5.4 ? 2 : 3);
      else tower(d, rnd, x, z, cw - 1.9 - rnd() * 0.6, cl - 1.9 - rnd() * 0.6, h);
    }
  }
}

const dashes = (d: Decor, from: number, to: number, z: number, y: (x: number) => number, along: "x" | "z" = "x") => {
  for (let x = from; x <= to; x += 2.6) {
    const tilt = Math.atan2(y(x + 0.6) - y(x - 0.6), 1.2);
    d.blocks.push(along === "x"
      ? { at: [x, y(x) + 0.07, z], size: [1.2, 0.03, 0.13], color: "line", tilt }
      : { at: [z, 0.07, x], size: [0.13, 0.03, 1.2], color: "line" });
  }
};

const flat = () => 0;

function treeRow(d: Decor, rnd: () => number, z: number, skip: (x: number) => boolean = () => false) {
  for (let x = -TOWN; x < TOWN; x += 4.4) if (!skip(x)) d.trees.push({ at: [x, z], size: 0.8 + rnd() * 0.35, color: rnd() < 0.5 ? "leaf" : "leaf2" });
}

/** SD 2 Rajabasa: a straight two-way road with a school on the far side. */
function school(): Decor {
  const d = empty();
  const rnd = random(11);
  slab(d, 0, 0, FULL, FULL);
  d.blocks.push({ at: [0, 0.03, 0], size: [FULL, 0.06, 13], color: "road" });
  // The median opens where the zebra crossing passes.
  for (const [a, b] of [[-EDGE, -7.5], [-4.5, EDGE]]) d.blocks.push({ at: [(a + b) / 2, 0.16, 0], size: [b - a, 0.32, 0.8], color: "kerb" });
  for (const z of [-7.6, 7.6]) d.blocks.push({ at: [0, 0.09, z], size: [FULL, 0.18, 2.2], color: "pave" });
  dashes(d, -TOWN, TOWN, -3.3, flat);
  dashes(d, -TOWN, TOWN, 3.3, flat);
  // Zebra crossing at the school gate.
  for (let z = -6; z <= 6; z += 1.1) if (Math.abs(z) > 0.6) d.blocks.push({ at: [-6, 0.075, z], size: [2.6, 0.03, 0.55], color: "line" });
  // School: a long wing and a side wing around a yard with the flag.
  for (const [x, z, w, l] of [[-6, -21.5, 22, 5], [-14.5, -15.5, 5, 7]] as const) {
    d.blocks.push({ at: [x, 1.7, z], size: [w, 3.4, l], color: "wall" }, { at: [x, 0.35, z], size: [w + 0.1, 0.7, l + 0.1], color: "red" });
    gableRoof(d, x, 3.4, z, w, l, 2.1, "roof", "wall", l > w, 0.55);
  }
  for (let x = -10; x < 4.5; x += 1.9) d.windows.push({ at: [x, 1.9, -18.98], size: [1, 1.1, 0.06], color: "glass" });
  for (let z = -18; z < -12.5; z += 1.8) d.windows.push({ at: [-11.98, 1.9, z], size: [0.06, 1.1, 1], color: "glass" });
  d.blocks.push(
    { at: [-4, 0.06, -14], size: [14, 0.12, 8], color: "pave" },
    { at: [-4, 3, -14.5], size: [0.12, 6, 0.12], color: "silver" },
    { at: [-3.1, 5.7, -14.5], size: [1.7, 0.5, 0.05], color: "red" },
    { at: [-3.1, 5.2, -14.5], size: [1.7, 0.5, 0.05], color: "white" },
  );
  for (let x = -16; x <= 6; x += 1) if (Math.abs(x + 6) > 1.6) d.blocks.push({ at: [x, 0.65, -9.6], size: [0.14, 1.1, 0.14], color: "white" });
  d.blocks.push({ at: [-12, 0.9, -9.6], size: [8.6, 0.1, 0.08], color: "white" }, { at: [1, 0.9, -9.6], size: [10.6, 0.1, 0.08], color: "white" });
  block(d, rnd, 8, TOWN, -25.5, -10, 9);
  block(d, rnd, -TOWN, -18.5, -25.5, -10, 9);
  block(d, rnd, -TOWN, TOWN, -TOWN, -27.5, 9);
  block(d, rnd, -TOWN, TOWN, 11.5, 40, 0);
  treeRow(d, rnd, 8.6, (x) => (x > -4 && x < 13) || (x > -31 && x < -14));
  treeRow(d, rnd, -8.4, (x) => x > -13 && x < 14);
  return d;
}

/** Crown of the Siger as flat golden blades, facing the viewer. */
function siger(d: Decor, x: number, y: number, z: number, size: number) {
  for (let i = -3; i <= 3; i++) {
    const h = size * (1 - Math.abs(i) * 0.16);
    const lean = -i * 0.2;
    d.details.push({ at: [x - Math.sin(lean) * h * 0.5 + i * size * 0.07, y + Math.cos(lean) * h * 0.5, z], size: [size * 0.17, h, 0.1], color: "gold", tilt: lean });
  }
}

/** Street lamp with a small Siger, its arm over the side road. */
function lamp(d: Decor, x: number, z: number) {
  const out = Math.sign(z);
  d.details.push(
    { at: [x, 2.4, z], size: [0.13, 4.8, 0.13], color: "metal" },
    { at: [x, 4.75, z + out * 0.7], size: [0.09, 0.09, 1.5], color: "metal" },
  );
  d.windows.push({ at: [x, 4.66, z + out * 1.35], size: [0.24, 0.1, 0.5], color: "gold" });
  siger(d, x, 3.5, z + 0.1, 0.75);
}

/** Black and white kerb stones along x; y follows the road beside them. */
function kerbStones(d: Decor, from: number, to: number, z: number, y: (x: number) => number) {
  for (let x = from + 0.4, i = 0; x < to; x += 0.8, i++)
    d.details.push({ at: [x, y(x) + 0.16, z], size: [0.82, 0.24, 0.24], color: i % 2 ? "white" : "dark", tilt: Math.atan(y(x + 0.5) - y(x - 0.5)) });
}

const inside = (shape: Flat[], x: number, z: number) =>
  shape.reduce((odd, [ax, az], i) => {
    const [bx, bz] = shape[(i + 1) % shape.length];
    return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !odd : odd;
  }, false);

/** Kerb stones round an island, and shrubs on it. */
function island(d: Decor, rnd: () => number, shape: Flat[]) {
  let n = 0;
  shape.forEach(([ax, az], i) => {
    const [bx, bz] = shape[(i + 1) % shape.length];
    const length = Math.hypot(bx - ax, bz - az);
    const count = Math.max(1, Math.round(length / 0.7));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      const at: Block["at"] = [ax + (bx - ax) * t, 0.18, az + (bz - az) * t];
      if (Math.abs(at[2]) < TOWN) d.details.push({ at, size: [length / count, 0.26, 0.2], color: n++ % 2 ? "white" : "dark", turn: Math.atan2(az - bz, bx - ax) });
    }
  });
  const [xs, zs] = [shape.map((p) => p[0]), shape.map((p) => p[1])];
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.62) for (let z = Math.max(-TOWN, Math.min(...zs)); z < Math.max(...zs); z += 0.62) {
    const [px, pz] = [x + rnd() * 0.25, z + rnd() * 0.25];
    if (![[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]].every(([a, b]) => inside(shape, px + a, pz + b))) continue;
    const h = 0.3 + rnd() * 0.35;
    const red = inside(RED_BED, px, pz);
    d.details.push({ at: [px, 0.2 + h / 2, pz], size: [0.62, h, 0.62], color: red ? "brick" : rnd() < 0.08 ? "gold" : rnd() < 0.5 ? "leaf" : "leaf2", turn: (rnd() - 0.5) * 0.5 });
  }
}

/** Underpass Unila after the plan in unilaPlan.ts. Asphalt, islands and mural are in Unila.tsx. */
function underpass(): Decor {
  const d = empty();
  const rnd = random(29);
  const { half, roof } = CUTTING;
  const S = SIDE_ROAD;
  const [inner, outer] = [S - 2.2, S + 2.2];
  const side = EDGE - half;
  slab(d, 0, half + side / 2, FULL, side);
  slab(d, 0, -half - side / 2, FULL, side);

  for (const s of [-1, 1]) {
    // One-way side road; the campus side opens to the junction in the middle.
    const pieces = s < 0 ? [[-EDGE, -23], [19, EDGE]] : [[-EDGE, EDGE]];
    for (const [a, b] of pieces) d.blocks.push({ at: [(a + b) / 2, 0.03, s * S], size: [b - a, 0.06, outer - inner], color: "road" });
    dashes(d, -TOWN, -26, s * S, flat);
    if (s > 0) dashes(d, -24, TOWN, s * S, flat);
    for (const e of [-1, 1]) {
      const [a, b] = e < 0 ? [-EDGE, -roof] : [roof, EDGE];
      const mid = (a + b) / 2;
      const [from, to] = e < 0 ? [-TOWN, -roof] : [roof, TOWN];
      // Concrete wall of the cutting with its broad parapet; kerb stones on both sides, fence on top.
      d.blocks.push({ at: [mid, -UNDERPASS_DEPTH / 2, s * (half + 0.15)], size: [b - a, UNDERPASS_DEPTH + 0.7, 0.3], color: "concrete" });
      d.blocks.push({ at: [mid, 0.12, s * (half + 0.5)], size: [b - a, 0.24, 0.45], color: "kerb" });
      kerbStones(d, from, to, s * (inner - 0.05), flat);
      kerbStones(d, from, to, s * (half - 0.16), underpassHeight);
      for (let x = from; x <= to + 0.1; x += 2.25) d.details.push({ at: [x, 0.8, s * (half + 0.15)], size: [0.07, 0.95, 0.07], color: "metal" });
      for (const y of [0.75, 1.25]) d.details.push({ at: [mid, y, s * (half + 0.15)], size: [b - a, 0.035, 0.035], color: "metal" });
      for (const x of [16, 27, 38, 49]) lamp(d, e * x, s * (half + 0.5));
    }
  }
  // Pavement past the houses, open at Jalan Kopi.
  for (const [a, b] of [[-EDGE, KOPI - 1.4], [KOPI + 1.4, EDGE]]) d.blocks.push({ at: [(a + b) / 2, 0.09, outer + 0.75], size: [b - a, 0.18, 1.5], color: "pave" });
  // Low white divider between the two directions.
  for (let x = -TOWN + 0.5; x < TOWN; x += 1) d.details.push({ at: [x, underpassHeight(x) + 0.13, 0], size: [1.04, 0.2, 0.22], color: "line", tilt: Math.atan(underpassHeight(x + 0.5) - underpassHeight(x - 0.5)) });

  // Roof, and above each mouth the brick wall with its tall wire fence.
  d.blocks.push({ at: [0, -0.2, 0], size: [roof * 2, 0.5, half * 2 + 0.7], color: "road" });
  for (const e of [-1, 1]) {
    d.blocks.push({ at: [e * roof, 0.05, 0], size: [0.35, 1.1, half * 2 + 0.6], color: "brick" });
    for (let z = -half; z <= half + 0.1; z += half / 3) d.details.push({ at: [e * roof, 1.45, z], size: [0.07, 1.8, 0.07], color: "metal" });
    for (const y of [0.95, 1.65, 2.35]) d.details.push({ at: [e * roof, y, 0], size: [0.035, 0.035, half * 2], color: "metal" });
  }
  for (const shape of ISLANDS) island(d, rnd, shape);
  // Small post at the head of the campus median.
  const [px, pz] = m(8.8, 22.5);
  d.blocks.push({ at: [px, 0.75, pz], size: [1, 1.3, 1], color: "white" }, { at: [px, 1.5, pz], size: [1.5, 0.16, 1.5], color: "silver" });

  // Jalan Kopi, a narrow street between the houses.
  const depth = EDGE - outer;
  d.blocks.push({ at: [KOPI, 0.025, outer + depth / 2], size: [2.5, 0.05, depth], color: "road" });

  const pick = picker(rnd);
  for (const { u, v, h, roof: color, shape } of BUILDINGS) {
    const [[x0, z1], [x1, z0]] = [m(u[0], v[0]), m(u[1], v[1])];
    const [x, z, w, l] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    const wall = pick(["wall", "wall2", "wall5", "white"] as const);
    d.blocks.push({ at: [x, h / 2, z], size: [w - 0.4, h, l - 0.4], color: wall });
    if (shape === "hip") hipRoof(d, x, h, z, w - 0.4, l - 0.4, 1.3, color, 0.2);
    else if (shape === "gable") gableRoof(d, x, h, z, w - 0.4, l - 0.4, 1.1, color, wall, l > w, 0.2);
    else {
      d.details.push({ at: [x, h + 0.06, z], size: [w - 0.2, 0.3, l - 0.2], color: "trim" }, { at: [x, h + 0.2, z], size: [w - 0.8, 0.06, l - 0.8], color });
      tank(d, x + w * 0.2, z - l * 0.2, h + 0.2);
    }
    for (let y = 1.15; y < h; y += 1.75) {
      for (let i = 0, n = Math.max(2, Math.floor(w / 2)); i < n; i++) framed(d, rnd, "z", x - w / 2 + ((i + 0.5) * w) / n, y, z + l / 2 - 0.2, 0.95, 0.85);
      for (let i = 0, n = Math.max(2, Math.floor(l / 2.2)); i < n; i++) framed(d, rnd, "x", x + w / 2 - 0.2, y, z - l / 2 + ((i + 0.5) * l) / n, 0.9, 0.85);
    }
  }
  for (const [u, v, size] of TREES) d.trees.push({ at: m(u, v), size, color: rnd() < 0.5 ? "leaf" : "leaf2" });
  // Beyond what the picture shows: more of the same.
  block(d, rnd, m(-140, 0)[0], m(-82, 0)[0], outer + 2.2, 40, 0);
  block(d, rnd, m(88, 0)[0], TOWN, outer + 2.2, 40, 0);
  block(d, rnd, m(-82, 0)[0], m(33, 0)[0], m(0, -63)[1], 58, 0);
  block(d, rnd, m(38, 0)[0], m(88, 0)[0], m(0, -61)[1], 58, 0);
  block(d, rnd, m(22, 0)[0], m(50, 0)[0], -TOWN, m(0, 63)[1], 6);
  return d;
}

/** Bundaran Tugu Adipura: four arms around the monument (built in Monument). */
function adipura(): Decor {
  const d = empty();
  const rnd = random(47);
  slab(d, 0, 0, FULL, FULL);
  d.blocks.push({ at: [0, 0.025, 0], size: [FULL, 0.05, 12.4], color: "road" }, { at: [0, 0.02, 0], size: [12.4, 0.04, FULL], color: "road" });
  d.discs.push({ r: 14.2, y: 0.01, h: 0.02, color: "pave" }, { r: RING.outer + 0.5, y: 0.035, h: 0.07, color: "road" });
  for (const s of [-1, 1]) {
    const [mid, run] = [(EDGE + 14.4) / 2, EDGE - 14.4];
    d.blocks.push({ at: [s * mid, 0.16, 0], size: [run, 0.32, 0.8], color: "kerb" }, { at: [0, 0.16, s * mid], size: [0.8, 0.32, run], color: "kerb" });
    for (const z of [-3.1, 3.1]) {
      dashes(d, s > 0 ? 15 : -TOWN, s > 0 ? TOWN : -15, z, flat);
      dashes(d, s > 0 ? 15 : -TOWN, s > 0 ? TOWN : -15, z, flat, "z");
    }
  }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    // The island's black and white kerb.
    d.blocks.push({ at: [Math.cos(a) * 5.9, 0.28, Math.sin(a) * 5.9], size: [0.3, 0.5, 0.93], color: i % 2 ? "white" : "dark", turn: -a });
  }
  const [a, b] = [10.5, TOWN];
  block(d, rnd, -b, -a, -b, -a, 13);
  block(d, rnd, a, b, -b, -a, 9);
  block(d, rnd, -b, -a, a, 40, 7);
  block(d, rnd, 27, b, a, 40, 0);
  block(d, rnd, a, 27, 27, 41, 0);
  // Front right corner stays low: a small park, so the monument is not hidden.
  d.blocks.push({ at: [18, 0.08, 18], size: [14, 0.16, 14], color: "pave" });
  for (const [x, z] of [[14, 14], [18, 13.5], [22.5, 14], [22.5, 18.5], [14, 20], [18.5, 22.5], [23, 23]] as const)
    d.trees.push({ at: [x, z], size: 0.9 + rnd() * 0.3, color: rnd() < 0.5 ? "leaf" : "leaf2" });
  // Corners of the blocks reach into the round pavement: drop what would stand on the road.
  const clear = (x: number, z: number, r: number) => Math.hypot(x, z) > r;
  d.trees = d.trees.filter((t) => clear(t.at[0], t.at[1], 14));
  return d;
}

export const DECOR: Record<number, () => Decor> = { 1: school, 2: underpass, 3: adipura };
