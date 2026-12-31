import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Palette } from "./palette";

/*
 * The pool round the Tugu Adipura, after the city's CCTV picture of December 2026:
 * chequered pavement, a ring of flowers, a red and gold rim, and water up to the
 * platform with the elephants. Water runs off the platform and springs from the rim.
 */
const RIM = 4.55;
const PLATFORM = 3.3;
const WATER = 0.62;
const TOP = 1.27;

function drawn(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** Streaks that run along v; scrolled, they read as falling water. */
const streaks = () => drawn(128, 128, (g) => {
  g.fillStyle = "rgb(255 255 255 / 0.5)";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) {
    const [x, y, l] = [(i * 53) % 128, (i * 37) % 128, 18 + ((i * 29) % 40)];
    g.fillStyle = i % 3 ? "rgb(255 255 255 / 0.95)" : "rgb(120 190 220 / 0.75)";
    // Twice, so a streak over the edge goes on at the other side.
    for (const dy of [0, -128]) g.fillRect(x, y + dy, 2 + (i % 3), l);
  }
});

const ripples = () => drawn(256, 256, (g) => {
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 256, 256);
  g.lineWidth = 5;
  for (let i = 0; i < 46; i++) {
    const [x, y, r] = [(i * 97) % 256, (i * 61) % 256, 10 + ((i * 17) % 22)];
    g.strokeStyle = i % 2 ? "rgb(120 170 200 / 0.55)" : "rgb(200 235 250 / 0.9)";
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
      g.beginPath();
      g.ellipse(x + dx, y + dy, r, r * 0.5, i, 0, 4);
      g.stroke();
    }
  }
});

const tiles = () => {
  const t = drawn(64, 64, (g) => {
    g.fillStyle = "#f0ebe6";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#4b4446";
    g.fillRect(0, 0, 32, 32);
    g.fillRect(32, 32, 32, 32);
  });
  t.repeat.set(15, 15);
  return t;
};

const polar = (a: number, r: number, y: number) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);

/** Low jets from the rim that arch in, and a tall one between each two elephants. */
function jets() {
  const arch = (from: THREE.Vector3, to: THREE.Vector3, height: number, r: number) => {
    const line = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      const p = from.clone().lerp(to, t);
      p.y += height * 4 * t * (1 - t);
      return p;
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 14, r, 6);
  };
  const low = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    return arch(polar(a, RIM - 0.2, 0.85), polar(a, PLATFORM + 0.25, WATER), 1.15, 0.035);
  });
  const tall = TALL.flatMap(([a, r]) => [-0.16, 0, 0.16].map((s) => arch(polar(a, r, WATER), polar(a + s * 0.8, r + (s ? 0.05 : 0.3), WATER), 2.7 - Math.abs(s) * 4, 0.06)));
  const g = mergeGeometries([...low, ...tall])!;
  // A tube's u runs along it; the streaks run along v.
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.25, uv.getX(i) * -2);
  return g;
}
const TALL: [number, number][] = [0, 1, 2, 3].map((i) => [(i * Math.PI) / 2, 3.95]);

const DROPS = 144;
const FLOWERS = 84;
const dummy = new THREE.Object3D();
const tint = new THREE.Color();

export function Fountain({ palette, dark }: { palette: Palette; dark: boolean }) {
  const group = useRef<THREE.Group>(null);
  const drops = useRef<THREE.InstancedMesh>(null);
  const flowers = useRef<THREE.InstancedMesh>(null);
  const parts = useMemo(() => {
    const [fall, jet] = [streaks(), streaks()];
    fall.repeat.set(10, 0.5);
    const pool = ripples();
    pool.repeat.set(3, 3);
    return { fall, jet, pool, tiles: tiles(), jets: jets() };
  }, []);

  useLayoutEffect(() => {
    const mesh = flowers.current!;
    for (let i = 0; i < FLOWERS; i++) {
      const a = (i / FLOWERS) * Math.PI * 2;
      const h = 0.24 + ((i * 7) % 5) * 0.03;
      dummy.position.set(Math.cos(a) * 4.8, 0.5 + h / 2, Math.sin(a) * 4.8);
      dummy.rotation.set(0, i, 0);
      dummy.scale.set(0.3, h, 0.3);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.set(i % 4 === 0 ? palette.pink : i % 7 === 0 ? palette.white : i % 2 ? palette.leaf : palette.leaf2));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }, [palette]);

  useFrame(({ clock }) => {
    // Another place is on screen.
    if (!group.current?.parent?.visible || !drops.current) return;
    const t = clock.elapsedTime;
    parts.fall.offset.y = (t * 0.9) % 1;
    parts.jet.offset.y = (t * 1.6) % 1;
    parts.pool.offset.set((t * 0.02) % 1, Math.sin(t * 0.4) * 0.03);
    for (let i = 0; i < DROPS; i++) {
      const [a, r] = TALL[i % TALL.length];
      // Each drop goes up with its jet, spreads, and falls back into the pool.
      const k = (t * 0.75 + i * 0.6180339) % 1;
      const way = i * 2.39996;
      const out = (0.1 + ((i * 31) % 10) * 0.045) * k;
      const p = 0.62 + ((i * 13) % 9) * 0.05;
      dummy.position.set(Math.cos(a) * r + Math.cos(way) * out, WATER + 2.9 * p * 4 * k * (1 - k), Math.sin(a) * r + Math.sin(way) * out);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.035 + ((i * 7) % 5) * 0.008);
      dummy.updateMatrix();
      drops.current.setMatrixAt(i, dummy.matrix);
    }
    drops.current.instanceMatrix.needsUpdate = true;
  });

  // Lit from the pool at night, as on the real one.
  const spray = dark ? "#7fd6f2" : "#eefaff";
  const water = { transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false } as const;
  return (
    <group ref={group}>
      <mesh position={[0, 0.51, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[4.6, 5.78, 64]} />
        <meshLambertMaterial map={parts.tiles} color={dark ? "#8d8284" : "#ffffff"} />
      </mesh>
      <instancedMesh ref={flowers} args={[undefined, undefined, FLOWERS]}>
        <icosahedronGeometry args={[0.6, 0]} />
        <meshLambertMaterial />
      </instancedMesh>
      {/* Rim: red outside, gold on top. */}
      <mesh position={[0, 0.66, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[RIM, RIM + 0.05, 0.36, 56, 1, true]} />
        <meshLambertMaterial color={palette.red} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.84, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[RIM - 0.06, 0.09, 6, 64]} />
        <meshLambertMaterial color={palette.gold} />
      </mesh>
      <mesh position={[0, WATER, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[RIM, 56]} />
        <meshLambertMaterial map={parts.pool} color={dark ? "#3f9fc0" : "#58b9da"} emissive={dark ? "#0f4a63" : "#000000"} />
      </mesh>
      {/* Off the edge of the platform into the pool. */}
      <mesh position={[0, (TOP + WATER) / 2, 0]} renderOrder={4}>
        <cylinderGeometry args={[PLATFORM + 0.06, PLATFORM + 0.2, TOP - WATER + 0.04, 56, 1, true]} />
        <meshBasicMaterial map={parts.fall} color={spray} opacity={0.85} {...water} />
      </mesh>
      <mesh position={[0, WATER + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
        <ringGeometry args={[PLATFORM, PLATFORM + 0.42, 56]} />
        <meshBasicMaterial color={spray} opacity={0.5} {...water} />
      </mesh>
      <mesh geometry={parts.jets} renderOrder={5}>
        <meshBasicMaterial map={parts.jet} color={spray} opacity={0.8} {...water} />
      </mesh>
      <instancedMesh ref={drops} args={[undefined, undefined, DROPS]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={spray} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
