import { memo, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { DECOR, type Block, type Tree } from "./decor";
import { CUTTING, EDGE, underpassHeight } from "./sites";
import { Fountain } from "./Fountain";
import { PALETTES, type Palette } from "./palette";
import { Unila } from "./Unila";

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

const unitBox = new THREE.BoxGeometry(1, 1, 1);
type V = [number, number, number];
/** Faces with four (or three) corners; u runs along the ridge and v up the slope, for the tile texture. */
function faces(list: V[][]) {
  const position: number[] = [];
  const uv: number[] = [];
  for (const [a, b, c, d] of list) {
    const quad: [V, number, number][] = d
      ? [[a, 0, 0], [b, 1, 0], [c, 1, 1], [a, 0, 0], [c, 1, 1], [d, 0, 1]]
      : [[a, 0, 0], [b, 1, 0], [c, 0.5, 1]];
    for (const [p, u, v] of quad) {
      position.push(...p);
      uv.push(u, v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Two tiled slopes with some thickness, open at the ends. */
const gableShell = (() => {
  const t = 0.13;
  const list: V[][] = [];
  for (const s of [-0.5, 0.5]) {
    list.push(
      [[-0.5, 0, s], [0.5, 0, s], [0.5, 1, 0], [-0.5, 1, 0]],
      [[-0.5, -t, s], [0.5, -t, s], [0.5, 1 - t, 0], [-0.5, 1 - t, 0]],
      [[-0.5, -t, s], [0.5, -t, s], [0.5, 0, s], [-0.5, 0, s]],
    );
    for (const x of [-0.5, 0.5]) list.push([[x, -t, s], [x, 0, s], [x, 1, 0], [x, 1 - t, 0]]);
  }
  return faces(list);
})();
/** Four tiled slopes to a short ridge, with a board around the eaves. */
const hip = (() => {
  const [a, b, c, d]: V[] = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]];
  const [e, f]: V[] = [[-0.2, 1, 0], [0.2, 1, 0]];
  const low = ([x, , z]: V): V => [x, -0.12, z];
  const board = [[a, b], [b, c], [c, d], [d, a]].map(([p, q]): V[] => [low(p), low(q), q, p]);
  return faces([[a, b, f, e], [c, d, e, f], [b, c, f], [d, a, e], ...board, [low(a), low(b), low(c), low(d)]]);
})();
/** The triangle of wall under a two-slope roof. */
const gableWall = (() => {
  const ends = [-0.5, 0.5].map((x): V[] => [[x, 0, 0.5], [x, 0, -0.5], [x, 1, 0]]);
  return faces(ends);
})();
const tankShape = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);

/** Rows of roof tiles in greys, multiplied with each roof's colour. */
const tiles = (() => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 64, 64);
  const shade = g.createLinearGradient(0, 0, 0, 64);
  shade.addColorStop(0, "rgb(0 0 0 / 0)");
  shade.addColorStop(0.75, "rgb(0 0 0 / 0.08)");
  shade.addColorStop(1, "rgb(0 0 0 / 0.42)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "rgb(0 0 0 / 0.16)";
  g.fillRect(0, 0, 7, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(12, 7);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
})();
const crown = new THREE.IcosahedronGeometry(1, 1);
const stem = new THREE.CylinderGeometry(0.12, 0.17, 1, 6);

function Blocks({ items, palette, geometry = unitBox, glow = false, small = false, tiled = false }: {
  items: Block[];
  palette: Palette;
  geometry?: THREE.BufferGeometry;
  /** Lit from inside: no shading. */
  glow?: boolean;
  /** Too small for its shadow to matter. */
  small?: boolean;
  tiled?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    items.forEach((b, i) => {
      dummy.position.set(...b.at);
      dummy.rotation.set(0, b.turn ?? 0, b.tilt ?? 0);
      dummy.scale.set(...b.size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.set(palette[b.color]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, palette]);
  if (items.length === 0) return null;
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, items.length]} castShadow={!glow && !small} receiveShadow={!glow}>
      {glow ? <meshBasicMaterial toneMapped={false} /> : <meshLambertMaterial map={tiled ? tiles : null} side={geometry === unitBox ? THREE.FrontSide : THREE.DoubleSide} />}
    </instancedMesh>
  );
}

function Trees({ items, palette }: { items: Tree[]; palette: Palette }) {
  const crowns = useRef<THREE.InstancedMesh>(null);
  const stems = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    items.forEach((t, i) => {
      dummy.rotation.set(0, i * 1.7, 0);
      dummy.position.set(t.at[0], t.size * 2.1, t.at[1]);
      dummy.scale.set(t.size, t.size * 1.15, t.size);
      dummy.updateMatrix();
      crowns.current!.setMatrixAt(i, dummy.matrix);
      crowns.current!.setColorAt(i, tint.set(palette[t.color]));
      dummy.position.y = t.size * 0.7;
      dummy.scale.set(t.size, t.size * 1.4, t.size);
      dummy.updateMatrix();
      stems.current!.setMatrixAt(i, dummy.matrix);
    });
    for (const mesh of [crowns.current!, stems.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    if (crowns.current!.instanceColor) crowns.current!.instanceColor.needsUpdate = true;
  }, [items, palette]);
  return (
    <>
      <instancedMesh ref={crowns} args={[crown, undefined, items.length]} castShadow receiveShadow>
        <meshLambertMaterial flatShading />
      </instancedMesh>
      <instancedMesh ref={stems} args={[stem, undefined, items.length]} castShadow>
        <meshLambertMaterial color={palette.trunk} />
      </instancedMesh>
    </>
  );
}

/** The dipping road as one solid: its top follows the road, its foot is the model's foot. */
function DippingRoad({ palette }: { palette: Palette }) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-EDGE, -5.4);
    shape.lineTo(-EDGE, 0.03);
    for (let x = -CUTTING.end; x <= CUTTING.end; x += 0.5) shape.lineTo(x, underpassHeight(x) + 0.03);
    shape.lineTo(EDGE, 0.03);
    shape.lineTo(EDGE, -5.4);
    return new THREE.ExtrudeGeometry(shape, { depth: CUTTING.half * 2, bevelEnabled: false }).translate(0, 0, -CUTTING.half);
  }, []);
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshLambertMaterial color={palette.road} />
    </mesh>
  );
}

/** Tugu Adipura after the photo in public/media: elephants, yellow tower with the silver medal, three tiered umbrellas. */
function Monument({ palette }: { palette: Palette }) {
  const umbrella = useMemo(() => {
    const curve = Array.from({ length: 9 }, (_, i) => new THREE.Vector2(Math.sin((i / 8) * 1.45), Math.cos((i / 8) * 1.45) * 0.62));
    return new THREE.LatheGeometry(curve, 16);
  }, []);
  return (
    <group>
      <Cylinder r={[5.8, 5.8]} h={0.5} y={0.25} color={palette.kerb} />
      <Cylinder r={[3.3, 3.3]} h={0.85} y={0.845} color={palette.wall} />
      <Slab at={[0, 2.6, 0]} size={[1.5, 3, 1.5]} color={palette.silver} />
      <Cylinder r={[1.7, 1.5]} h={0.25} y={4.2} color={palette.wall3} />
      <Slab at={[0, 5.5, 0]} size={[1.9, 2.4, 1.3]} color={palette.dark} />
      <Slab at={[0, 5.5, 0]} size={[1.4, 2.3, 1.36]} color={palette.silver} />
      <Slab at={[0, 8.2, 0]} size={[1.9, 3.1, 1.3]} color={palette.gold} />
      {[0, Math.PI].map((turn) => (
        <mesh key={turn} rotation={[Math.PI / 2, 0, 0]} position={[0, 8.3, turn ? -0.68 : 0.68]} castShadow>
          <cylinderGeometry args={[0.75, 0.75, 0.12, 24]} />
          <meshLambertMaterial color={palette.silver} />
        </mesh>
      ))}
      <Cylinder r={[0.09, 0.09]} h={5.6} y={12.4} color={palette.red} />
      {[
        { y: 10.5, r: 1.75, color: palette.pink },
        { y: 12.6, r: 1.45, color: palette.gold },
        { y: 14.6, r: 1.1, color: palette.white },
      ].map((u) => (
        <mesh key={u.y} geometry={umbrella} position={[0, u.y, 0]} scale={u.r} castShadow>
          <meshLambertMaterial color={u.color} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <mesh position={[0, 15.6, 0]}>
        <coneGeometry args={[0.16, 0.7, 8]} />
        <meshLambertMaterial color={palette.white} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <group key={i} rotation={[0, (i * Math.PI) / 2 + Math.PI / 4, 0]}>
          <Elephant color={palette.metal} tusk={palette.white} />
        </group>
      ))}
    </group>
  );
}

function Elephant({ color, tusk }: { color: string; tusk: string }) {
  return (
    <group position={[2.5, 1.27, 0]} scale={0.9}>
      <mesh position={[0, 0.95, 0]} scale={[0.85, 0.6, 0.55]} castShadow>
        <sphereGeometry args={[1, 12, 9]} />
        <meshLambertMaterial color={color} />
      </mesh>
      <mesh position={[0.85, 1.35, 0]} scale={0.42} castShadow>
        <sphereGeometry args={[1, 10, 8]} />
        <meshLambertMaterial color={color} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[0.68, 1.35, s * 0.42]} rotation={[0, s * 0.5, 0]} scale={[0.32, 0.42, 0.07]}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshLambertMaterial color={color} />
          </mesh>
          <Slab at={[0.45, 0.28, s * 0.28]} size={[0.28, 0.6, 0.26]} color={color} />
          <Slab at={[-0.45, 0.28, s * 0.28]} size={[0.28, 0.6, 0.26]} color={color} />
          <mesh position={[1.2, 1.18, s * 0.18]} rotation={[0, 0, -1.2]}>
            <coneGeometry args={[0.05, 0.45, 6]} />
            <meshLambertMaterial color={tusk} />
          </mesh>
        </group>
      ))}
      <mesh position={[1.28, 1.72, 0]} rotation={[0, 0, -1.9]} castShadow>
        <torusGeometry args={[0.42, 0.1, 6, 12, 3.4]} />
        <meshLambertMaterial color={color} />
      </mesh>
    </group>
  );
}

function Slab({ at, size, color }: { at: [number, number, number]; size: [number, number, number]; color: string }) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshLambertMaterial color={color} />
    </mesh>
  );
}

function Cylinder({ r, h, y, color }: { r: [number, number]; h: number; y: number; color: string }) {
  return (
    <mesh position={[0, y, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[r[0], r[1], h, 40]} />
      <meshLambertMaterial color={color} />
    </mesh>
  );
}

// memo: new counts arrive every second or so; what stands still must not be rebuilt for them.
export const Scenery = memo(function Scenery({ id, palette }: { id: number; palette: Palette }) {
  const decor = useMemo(() => DECOR[id](), [id]);
  return (
    <>
      <Blocks items={decor.blocks} palette={palette} />
      <Blocks items={decor.details} palette={palette} small />
      <Blocks items={decor.roofs} palette={palette} geometry={gableShell} tiled />
      <Blocks items={decor.hips} palette={palette} geometry={hip} tiled />
      <Blocks items={decor.gables} palette={palette} geometry={gableWall} small />
      <Blocks items={decor.tanks} palette={palette} geometry={tankShape} />
      <Blocks items={decor.windows} palette={palette} glow />
      <Trees items={decor.trees} palette={palette} />
      {decor.discs.map((d) => <Cylinder key={d.r} r={[d.r, d.r]} h={d.h} y={d.y} color={palette[d.color]} />)}
      {id === 2 ? (
        <>
          <DippingRoad palette={palette} />
          <Unila palette={palette} />
        </>
      ) : null}
      {id === 3 ? (
        <>
          <Monument palette={palette} />
          <Fountain palette={palette} dark={palette === PALETTES.dark} />
        </>
      ) : null}
    </>
  );
});
