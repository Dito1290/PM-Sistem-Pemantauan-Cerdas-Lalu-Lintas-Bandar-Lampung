import { useMemo } from "react";
import * as THREE from "three";
import { PALETTES, type Palette } from "./palette";
import { CUTTING, UNDERPASS_DEPTH, underpassHeight } from "./sites";
import { ASPHALT, ISLANDS, LAWNS, PYRAMID, WALKS, type Flat } from "./unilaPlan";

/** Underwater scene, as painted on the real walls: water lit from above, fish, weed and coral. */
const mural = (() => {
  const [w, h] = [2048, 224];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  const water = g.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, "#8fd8e6");
  water.addColorStop(0.45, "#2f9fc4");
  water.addColorStop(1, "#155a86");
  g.fillStyle = water;
  g.fillRect(0, 0, w, h);
  // Fixed sequence: the wall is painted once.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = "rgb(255 255 255 / 0.13)";
  for (let i = 0; i < 26; i++) {
    const x = rnd() * w;
    g.beginPath();
    for (const [px, py] of [[x, 0], [x + 26, 0], [x - 30, h], [x - 100, h]]) g.lineTo(px, py);
    g.fill();
  }
  for (let i = 0; i < 90; i++) {
    const x = rnd() * w;
    const tall = 24 + rnd() * 62;
    g.strokeStyle = ["#2f8f5b", "#e2725b", "#f0a840", "#b85a92", "#56b37a"][Math.floor(rnd() * 5)];
    g.lineWidth = 7 + rnd() * 7;
    g.lineCap = "round";
    for (const lean of [-16, 0, 16]) {
      g.beginPath();
      g.moveTo(x, h);
      g.quadraticCurveTo(x, h - tall * 0.6, x + lean, h - tall * (lean ? 0.8 : 1));
      g.stroke();
    }
  }
  for (let i = 0; i < 64; i++) {
    const [x, y, size, way] = [rnd() * w, 26 + rnd() * 120, 11 + rnd() * 17, rnd() < 0.5 ? -1 : 1];
    g.fillStyle = ["#ffb03a", "#ff7a4d", "#ffe27a", "#f4f7f8", "#ef5d78"][Math.floor(rnd() * 5)];
    g.beginPath();
    g.ellipse(x, y, size, size * 0.52, 0, 0, Math.PI * 2);
    g.moveTo(x - way * size * 0.75, y);
    g.lineTo(x - way * size * 1.6, y - size * 0.55);
    g.lineTo(x - way * size * 1.6, y + size * 0.55);
    g.fill();
    g.fillStyle = "#12334a";
    g.beginPath();
    g.arc(x + way * size * 0.55, y - size * 0.1, size * 0.12, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.MirroredRepeatWrapping;
  return texture;
})();

/** The mural on both walls of both ramps, from the road up to the edge of the cutting. */
function Mural({ dark }: { dark: boolean }) {
  const geometry = useMemo(() => {
    const [position, uv, index]: number[][] = [[], [], []];
    const { half, roof, end } = CUTTING;
    const steps = 32;
    for (const side of [-1, 1]) for (const way of [-1, 1]) {
      const first = position.length / 3;
      for (let i = 0; i <= steps; i++) {
        const x = way * (roof + ((end - 6 - roof) * i) / steps);
        for (const y of [underpassHeight(x), 0.2]) {
          position.push(x, y, side * (half - 0.02));
          uv.push((i / steps) * 1.8, (y + UNDERPASS_DEPTH) / (UNDERPASS_DEPTH + 0.2));
        }
        if (i < steps) {
          const k = first + i * 2;
          index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
  }, []);
  // Lit by the lamps of the cutting, also at night.
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial map={mural} side={THREE.DoubleSide} color={dark ? "#a9a9b4" : "#ffffff"} toneMapped={false} />
    </mesh>
  );
}

/** Flat shapes on the ground, up to height y; `thick` gives them an edge. */
function Ground({ shapes, y, color, thick = 0 }: { shapes: Flat[][]; y: number; color: string; thick?: number }) {
  const geometry = useMemo(() => {
    const flat = shapes.map((p) => new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, -z))));
    const g = thick ? new THREE.ExtrudeGeometry(flat, { depth: thick, bevelEnabled: false }) : new THREE.ShapeGeometry(flat);
    return g.rotateX(-Math.PI / 2).translate(0, y - thick, 0);
  }, [shapes, y, thick]);
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshLambertMaterial color={color} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** A strip of the given width along a line. */
function strip(line: Flat[], width: number): Flat[] {
  const edge = (side: number) => line.map(([x, z], i): Flat => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const k = (side * width) / 2 / Math.hypot(dx, dz);
    return [x - dz * k, z + dx * k];
  });
  return [...edge(1), ...edge(-1).reverse()];
}
const PAVEMENTS = [strip(WALKS.west, 1.3), strip(WALKS.east, 1.3)];

/** What only this place has: the junction on the roof, its islands, and the painted walls. */
export function Unila({ palette }: { palette: Palette }) {
  return (
    <>
      <Ground shapes={LAWNS} y={0.03} color={palette.lawn} />
      <Ground shapes={ASPHALT} y={0.075} color={palette.road} />
      <Ground shapes={PAVEMENTS} y={0.18} thick={0.18} color={palette.pave} />
      <Ground shapes={ISLANDS} y={0.24} thick={0.24} color={palette.lawn} />
      <mesh position={[PYRAMID[0], 1.05, PYRAMID[1]]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.95, 1.7, 4]} />
        <meshLambertMaterial color={palette.white} flatShading />
      </mesh>
      <Mural dark={palette === PALETTES.dark} />
    </>
  );
}
