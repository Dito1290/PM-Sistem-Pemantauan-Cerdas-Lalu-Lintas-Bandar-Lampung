import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { FLOW_COLORS, type Palette } from "./palette";
import type { Cctv } from "./sites";
import type { Direction, Flow, Traffic } from "./traffic";

const HEAD = 7.6;
const COLUMNS = 16;

/** CCTV pole, the area it watches, and the light sheet that sweeps across it. */
/** Pole and light beam: seen by the visitor, not by the CCTV itself. */
export const OUTSIDE_LAYER = 1;
export const outside = (o: THREE.Object3D | null) => {
  o?.traverse((child) => child.layers.set(OUTSIDE_LAYER));
};

function canvasTexture(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, g: canvas.getContext("2d")! };
}

const FONT = "'Hanken Grotesk', system-ui, sans-serif";

/** Board on the pole: the camera's number (same as in the monitor) and its IN and OUT counts. */
function drawBoard({ texture, g }: ReturnType<typeof canvasTexture>, number: number, flow: Flow) {
  g.fillStyle = "#2a0709";
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#ffc247";
  g.fillRect(0, 0, 80, 128);
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillStyle = "#2a0709";
  g.font = `600 84px ${FONT}`;
  g.fillText(String(number), 40, 69);
  g.font = `600 46px ${FONT}`;
  for (const [way, y] of [["in", 36], ["out", 94]] as const) {
    g.fillStyle = FLOW_COLORS[way];
    g.textAlign = "left";
    g.fillText(way.toUpperCase(), 92, y);
    g.textAlign = "right";
    g.fillText(String(flow[way]), 246, y);
  }
  texture.needsUpdate = true;
}

/** Paint on the asphalt: an arrow the way the traffic goes, or the word IN / OUT. */
function roadPaint(way: Direction, what: "arrow" | "word") {
  const { texture, g } = canvasTexture(160, 80);
  g.fillStyle = FLOW_COLORS[way];
  if (what === "word") {
    g.font = `600 76px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(way.toUpperCase(), 80, 44);
  } else {
    g.beginPath();
    for (const [x, y] of [[10, 30], [88, 30], [88, 8], [150, 40], [88, 72], [88, 50], [10, 50]]) g.lineTo(x, y);
    g.fill();
  }
  return texture;
}
const flatPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

type ScannerProps = {
  traffic: Traffic;
  cctv: Cctv;
  /** From 1. */
  number: number;
  palette: Palette;
  dark: boolean;
  head: RefObject<THREE.Group | null>;
};

export const Scanner = memo(function Scanner({ traffic, cctv, number, palette, dark, head }: ScannerProps) {
  const { height } = traffic.site;
  const { zone, pole, aim, inward, oneWay } = cctv;
  const flow = traffic.flows[number - 1];
  const board = useMemo(() => canvasTexture(256, 128), []);
  const shown = useRef("");

  /** Arrow and word per direction, each on its own side of the road (traffic keeps left). */
  const paint = useMemo(() => (["in", "out"] as const).flatMap((way) => {
    const heading = way === "in" ? inward : -inward;
    if (oneWay && heading !== oneWay) return [];
    const across = oneWay ? 0 : (zone.axis === "x" ? -heading : heading) * (zone.width / 4);
    return (["arrow", "word"] as const).map((what) => {
      const along = heading * (what === "arrow" ? 1.6 : -1.5);
      const [lx, lz] = zone.axis === "x" ? [along, across] : [across, along];
      const lean = zone.turn ?? 0;
      const [x, z] = [zone.cx + lx * Math.cos(lean) + lz * Math.sin(lean), zone.cz - lx * Math.sin(lean) + lz * Math.cos(lean)];
      // Lies on the slope of the underpass; the arrow points ahead, the word faces the visitor.
      const slope = zone.axis === "x" ? Math.atan(height(x + 0.5, z) - height(x - 0.5, z)) : 0;
      const turn = what === "word" ? lean : lean + (zone.axis === "x" ? (heading > 0 ? 0 : Math.PI) : (-heading * Math.PI) / 2);
      return { key: way + what, map: roadPaint(way, what), at: [x, height(x, z) + 0.16, z] as const, slope, turn };
    });
  }), [zone, inward, oneWay, height]);
  const paintSize = Math.min(1, (oneWay ? zone.width : zone.width / 2) / 2.8);
  const lean = zone.turn ?? 0;
  const sheet = useRef<THREE.BufferGeometry>(null);
  const line = useRef<THREE.Group>(null);

  const g = useMemo(() => {
    const at = (along: number, across: number): [number, number, number] => {
      const lx = (zone.axis === "x" ? along * zone.length : across * zone.width) / 2;
      const lz = (zone.axis === "x" ? across * zone.width : along * zone.length) / 2;
      const [c, s] = [Math.cos(zone.turn ?? 0), Math.sin(zone.turn ?? 0)];
      const [x, z] = [zone.cx + lx * c + lz * s, zone.cz - lx * s + lz * c];
      return [x, height(x, z * 0.98) + 0.13, z];
    };
    // Camera head hangs from the arm, over the kerb and turned to the zone.
    const target = new THREE.Vector3(...at(0, 0));
    const dir = target.clone().sub(new THREE.Vector3(pole[0], 0, pole[1])).setY(0).normalize();
    const head = new THREE.Vector3(pole[0], HEAD, pole[1]).addScaledVector(dir, 1.5);

    const floor: number[] = [];
    const beam: number[] = [];
    for (let i = 0; i < COLUMNS; i++) {
      const [a, b] = [-1 + (2 * i) / COLUMNS, -1 + (2 * (i + 1)) / COLUMNS];
      floor.push(...at(a, -1), ...at(b, -1), ...at(b, 1), ...at(a, -1), ...at(b, 1), ...at(a, 1));
      beam.push(...head, ...at(a, -1), ...at(b, -1), ...head, ...at(a, 1), ...at(b, 1));
    }
    beam.push(...head, ...at(-1, -1), ...at(-1, 1), ...head, ...at(1, -1), ...at(1, 1));
    const geometry = (points: number[]) => new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3));

    // Corner brackets of the zone, as on a viewfinder.
    const corners = [-1, 1].flatMap((a) => [-1, 1].map((b) => ({ at: at(a, b), a, b })));
    return { at, head, dir, floor: geometry(floor), beam: geometry(beam), sheet: new Float32Array(9), corners };
  }, [zone, pole, height]);

  const beam = useRef<THREE.Mesh>(null);
  const look = useRef(new THREE.Vector3());
  useFrame(({ clock }) => {
    // Driving through the light would tint the whole picture; the sweeping sheet stays.
    if (beam.current) beam.current.visible = traffic.rider === null;
    const counts = `${flow.in}/${flow.out}`;
    if (shown.current !== counts) {
      shown.current = counts;
      drawBoard(board, number, flow);
    }

    // The camera pans slowly from side to side; its picture in the card pans with it.
    const pan = Math.sin(clock.elapsedTime * 0.45 + number * 1.7) * 0.13;
    const [dx, dz] = [aim[0] - g.head.x, aim[2] - g.head.z];
    look.current.set(g.head.x + dx * Math.cos(pan) - dz * Math.sin(pan), aim[1], g.head.z + dx * Math.sin(pan) + dz * Math.cos(pan));
    head.current?.lookAt(look.current);

    const a = g.at(traffic.sweep, -1);
    const b = g.at(traffic.sweep, 1);
    g.sheet.set([...g.head, ...a, ...b]);
    const position = sheet.current?.attributes.position;
    if (position) position.needsUpdate = true;
    line.current?.position.set((a[0] + b[0]) / 2, a[1] + 0.03, (a[2] + b[2]) / 2);
  });

  const blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
  const glow = { color: "#ffc247", transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending };
  const across = zone.axis === "x";

  return (
    <group>
      <mesh ref={outside} position={[pole[0], HEAD / 2, pole[1]]} castShadow>
        <cylinderGeometry args={[0.12, 0.18, HEAD, 8]} />
        <meshLambertMaterial color={palette.metal} />
      </mesh>
      <mesh ref={outside} position={[pole[0] + g.dir.x * 0.7, HEAD + 0.25, pole[1] + g.dir.z * 0.7]} rotation={[0, Math.atan2(-g.dir.z, g.dir.x), 0]}>
        <boxGeometry args={[1.7, 0.12, 0.12]} />
        <meshLambertMaterial color={palette.metal} />
      </mesh>
      <sprite ref={outside} position={[pole[0], HEAD * 0.55, pole[1]]} scale={[4, 2, 1]} renderOrder={11}>
        <spriteMaterial map={board.texture} depthTest={false} toneMapped={false} />
      </sprite>
      <group position={g.head} ref={head}>
        <mesh ref={outside} castShadow>
          <boxGeometry args={[0.6, 0.55, 1.2]} />
          <meshLambertMaterial color={palette.white} />
        </mesh>
        <mesh ref={outside} position={[0, 0, 0.62]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.1, 14]} />
          <meshBasicMaterial color="#ffc247" toneMapped={false} />
        </mesh>
      </group>

      {paint.map((p) => (
        <group key={p.key} position={p.at} rotation={[0, 0, p.slope]}>
          <mesh geometry={flatPlane} rotation={[0, p.turn, 0]} scale={[2.6 * paintSize, 1, 1.3 * paintSize]} renderOrder={2}>
            <meshBasicMaterial map={p.map} transparent depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh geometry={g.floor} renderOrder={1}>
        <meshBasicMaterial {...glow} opacity={dark ? 0.12 : 0.14} />
      </mesh>
      <mesh ref={(o) => { outside(o); beam.current = o; }} geometry={g.beam} renderOrder={2}>
        <meshBasicMaterial {...glow} opacity={dark ? 0.045 : 0.07} />
      </mesh>
      <mesh ref={outside} frustumCulled={false} renderOrder={3}>
        <bufferGeometry ref={sheet}>
          <bufferAttribute attach="attributes-position" args={[g.sheet, 3]} />
        </bufferGeometry>
        <meshBasicMaterial {...glow} opacity={dark ? 0.2 : 0.3} />
      </mesh>
      <group ref={line} rotation={[0, lean, 0]}>
        <mesh>
          <boxGeometry args={across ? [0.16, 0.04, zone.width] : [zone.width, 0.04, 0.16]} />
          <meshBasicMaterial color="#ffd98a" toneMapped={false} />
        </mesh>
      </group>
      {g.corners.map(({ at, a, b }) => {
        const [sx, sz] = across ? [a, b] : [b, a];
        return (
          <group key={`${a}${b}`} position={at} rotation={[0, lean, 0]}>
            <mesh position={[-sx * 0.7, 0.03, 0]}>
              <boxGeometry args={[1.4, 0.05, 0.16]} />
              <meshBasicMaterial color="#ffc247" toneMapped={false} />
            </mesh>
            <mesh position={[0, 0.03, -sz * 0.7]}>
              <boxGeometry args={[0.16, 0.05, 1.4]} />
              <meshBasicMaterial color="#ffc247" toneMapped={false} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
});
