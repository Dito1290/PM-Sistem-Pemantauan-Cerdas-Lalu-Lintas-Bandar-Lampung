import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SPEC, type Kind } from "./traffic";

/*
 * Vehicles drawn in code, facing +x with the wheels on y = 0. Vertex colours carry
 * the fixed parts (glass, tyres); white parts take each vehicle's own paint.
 */
const PAINT = "#ffffff";
const GLASS = "#22262b";
const TYRE = "#151314";
const TRIM = "#6d6668";

function paint(geometry: THREE.BufferGeometry, color: string) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute("uv");
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(data, 3));
  return g;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

/** A side view (x, y) pushed out to `width`, with softened edges. */
function profile(points: [number, number][], width: number, color: string, bevel = 0.05) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1,
  });
  return paint(g.translate(0, 0, -(width - bevel * 2) / 2), color);
}

const wheel = (r: number, width: number, x: number, z: number) => [
  paint(new THREE.CylinderGeometry(r, r, width, 14).rotateX(Math.PI / 2).translate(x, r, z), TYRE),
  paint(new THREE.CylinderGeometry(r * 0.5, r * 0.5, width + 0.02, 10).rotateX(Math.PI / 2).translate(x, r, z), TRIM),
];

const wheels = (r: number, xs: number[], z: number, width = 0.16) => xs.flatMap((x) => [...wheel(r, width, x, z), ...wheel(r, width, x, -z)]);

function car() {
  return [
    profile([[-1.08, 0.22], [1.08, 0.2], [1.1, 0.42], [0.98, 0.5], [0.42, 0.56], [-0.95, 0.56], [-1.1, 0.5]], 1.08, PAINT),
    profile([[-0.92, 0.54], [0.5, 0.54], [0.16, 0.82], [-0.72, 0.82]], 0.94, GLASS, 0.03),
    box(0.86, 0.05, 0.86, -0.28, 0.86, 0, PAINT),
    box(0.06, 0.32, 0.93, -0.3, 0.7, 0, PAINT),
    ...wheels(0.21, [-0.68, 0.7], 0.47),
  ];
}

function motorcycle() {
  return [
    ...wheel(0.19, 0.09, -0.4, 0), ...wheel(0.19, 0.09, 0.42, 0),
    profile([[-0.5, 0.36], [-0.3, 0.24], [0.12, 0.22], [0.28, 0.5], [0.4, 0.56], [0.3, 0.62], [0.14, 0.44], [-0.45, 0.5]], 0.2, PAINT, 0.03),
    box(0.06, 0.05, 0.44, 0.28, 0.64, 0, TYRE),
    // Rider: legs, jacket, arms, helmet.
    box(0.34, 0.12, 0.3, 0, 0.48, 0, "#2c3340"),
    paint(new THREE.CapsuleGeometry(0.13, 0.2, 3, 8).rotateZ(-0.2).translate(-0.08, 0.7, 0), "#8b8f96"),
    box(0.3, 0.06, 0.32, 0.12, 0.72, 0, "#8b8f96"),
    paint(new THREE.SphereGeometry(0.13, 12, 9).translate(-0.02, 0.98, 0), PAINT),
  ];
}

function bus() {
  return [
    profile([[-2.55, 0.24], [2.55, 0.24], [2.56, 0.8], [2.42, 1.62], [-2.52, 1.62]], 1.34, PAINT, 0.06),
    box(4.5, 0.5, 1.36, -0.1, 1.15, 0, GLASS),
    box(0.06, 0.62, 1.16, 2.53, 1.14, 0, GLASS),
    ...[-1.6, -0.7, 0.2, 1.1].map((x) => box(0.07, 0.5, 1.38, x, 1.15, 0, PAINT)),
    box(4.9, 0.09, 1.37, 0, 0.62, 0, "#d9a53a"),
    box(1.1, 0.12, 0.8, -0.8, 1.73, 0, TRIM),
    ...wheels(0.27, [-1.6, 1.6], 0.58),
  ];
}

function truck() {
  return [
    profile([[0.85, 0.3], [1.92, 0.3], [1.94, 0.72], [1.7, 1.28], [0.85, 1.28]], 1.22, PAINT, 0.05),
    profile([[1.2, 0.8], [1.9, 0.8], [1.72, 1.2], [1.2, 1.2]], 1.25, GLASS, 0.02),
    box(2.7, 0.14, 1.1, -0.55, 0.38, 0, TRIM),
    box(2.62, 1.1, 1.3, -0.6, 1.04, 0, "#cfc6bd"),
    ...[-1.6, -0.94, -0.26, 0.4].map((x) => box(0.05, 1.12, 1.33, x, 1.04, 0, "#a89d95")),
    ...wheels(0.26, [-1.45, -0.85, 1.35], 0.54),
  ];
}

const build = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;

function lights(kind: Kind) {
  const { l, w } = SPEC[kind];
  const FRONT = "#fff1c9";
  const REAR = "#ff3b30";
  if (kind === "motorcycle") return build([box(0.05, 0.1, 0.12, 0.46, 0.55, 0, FRONT), box(0.05, 0.07, 0.12, -0.54, 0.46, 0, REAR)]);
  const y = kind === "car" ? 0.43 : 0.5;
  const z = w / 2 - 0.2;
  return build([-z, z].flatMap((side) => [box(0.05, 0.1, 0.22, l / 2 - 0.0, y, side, FRONT), box(0.05, 0.1, 0.2, -l / 2 + 0.0, y, side, REAR)]));
}

/** Detection box: thin edges with heavier corners, sized for the kind so the lines keep one width. */
function frame(kind: Kind) {
  const spec = SPEC[kind];
  const pad = 0.14;
  const [l, h, w] = [spec.l + pad * 2, spec.h + pad * 1.6, spec.w + pad * 2];
  const [thin, thick] = [0.028, 0.075];
  const parts: THREE.BufferGeometry[] = [];
  const y0 = 0.03;
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      parts.push(box(l, thin, thin, 0, y0 + (h / 2) * (1 + a), (b * w) / 2, PAINT));
      parts.push(box(thin, h, thin, (a * l) / 2, y0 + h / 2, (b * w) / 2, PAINT));
      parts.push(box(thin, thin, w, (a * l) / 2, y0 + (h / 2) * (1 + b), 0, PAINT));
      for (const c of [-1, 1]) {
        const arm = Math.min(0.42, w * 0.34);
        const [x, y, z] = [(a * l) / 2, y0 + (h / 2) * (1 + c), (b * w) / 2];
        parts.push(box(arm, thick, thick, x - (a * arm) / 2, y, z, PAINT));
        parts.push(box(thick, arm, thick, x, y - (c * arm) / 2, z, PAINT));
        parts.push(box(thick, thick, arm, x, y, z - (b * arm) / 2, PAINT));
      }
    }
  }
  return build(parts);
}

const BODY = { car, motorcycle, bus, truck };

export const vehicleGeometry = (kind: Kind) => ({ body: build(BODY[kind]()), lights: lights(kind), frame: frame(kind) });

/** Common paint colours on Indonesian roads: mostly white, silver and black. */
export const PAINTS: Record<Kind, string[]> = {
  car: ["#f2f0ee", "#f2f0ee", "#c3c6ca", "#8d9299", "#3b3d42", "#a31621", "#2f5a86", "#d8d2c4"],
  motorcycle: ["#b3141f", "#26282c", "#e9e6e3", "#2d5c94", "#5b5f66"],
  bus: ["#f2f0ee", "#4f86a8", "#e6e0d6"],
  truck: ["#c9952e", "#a8322a", "#3d6e8f", "#e6e0d6"],
};
