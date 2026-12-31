import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { VEHICLE_LABELS } from "../../landing/data/cameras";
import { FLOW_COLORS } from "./palette";
import { KINDS, SPEC, type Direction, type Kind, type Traffic } from "./traffic";
import { PAINTS, vehicleGeometry } from "./vehicleGeometry";

const MAX = 96; // per kind
const LABELS = 24;
const dummy = new THREE.Object3D();
dummy.rotation.order = "YXZ";
const color = new THREE.Color();
const PAINT_COLORS = Object.fromEntries(KINDS.map((k) => [k, PAINTS[k].map((c) => new THREE.Color(c))])) as Record<Kind, THREE.Color[]>;

const WAYS: Direction[] = ["in", "out"];
const WAY_COLORS = { in: new THREE.Color(FLOW_COLORS.in), out: new THREE.Color(FLOW_COLORS.out) };

/** Name tag: kind and direction, dark text on the direction's colour. */
function tag(kind: Kind, way: Direction) {
  const canvas = document.createElement("canvas");
  canvas.width = 272;
  canvas.height = 72;
  const g = canvas.getContext("2d")!;
  g.fillStyle = FLOW_COLORS[way];
  g.fillRect(0, 0, 272, 72);
  g.fillStyle = "#2a0709";
  g.font = "600 46px 'Hanken Grotesk', system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(`${VEHICLE_LABELS[kind].toLowerCase()} ${way.toUpperCase()}`, 136, 39);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Draws whatever the simulation holds; the only code that touches the GPU buffers each frame. */
export const Vehicles = memo(function Vehicles({ traffic }: { traffic: Traffic }) {
  const parts = useMemo(() => {
    const bodyMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const frameMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
    const meshes = KINDS.map((kind) => {
      const g = vehicleGeometry(kind);
      const make = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
        const mesh = new THREE.InstancedMesh(geometry, material, MAX);
        mesh.count = 0;
        // Instances move every frame; a stale bounding sphere would hide them.
        mesh.frustumCulled = false;
        return mesh;
      };
      const body = make(g.body, bodyMaterial);
      body.castShadow = true;
      body.receiveShadow = true;
      body.setColorAt(0, color.set("#fff"));
      const frame = make(g.frame, frameMaterial);
      frame.setColorAt(0, color);
      return { kind, body, lights: make(g.lights, lightMaterial), frame };
    });
    const textures = Object.fromEntries(KINDS.map((k) => [k, { in: tag(k, "in"), out: tag(k, "out") }])) as Record<Kind, Record<Direction, THREE.CanvasTexture>>;
    const labels = Array.from({ length: LABELS }, () => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures.car.in, depthTest: false, toneMapped: false }));
      sprite.scale.set(3.1, 0.82, 1);
      sprite.renderOrder = 10;
      sprite.visible = false;
      return sprite;
    });
    const group = new THREE.Group();
    for (const m of meshes) group.add(m.body, m.lights, m.frame);
    group.add(...labels);
    const dispose = () => {
      for (const m of meshes) for (const mesh of [m.body, m.lights, m.frame]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      for (const m of [bodyMaterial, lightMaterial, frameMaterial, ...labels.map((l) => l.material)]) m.dispose();
      for (const t of Object.values(textures)) for (const way of WAYS) t[way].dispose();
    };
    return { meshes, textures, labels, group, dispose };
  }, []);

  // Freed a moment after unmount; StrictMode's immediate remount cancels it.
  const freeing = useRef<number>(undefined);
  useEffect(() => {
    window.clearTimeout(freeing.current);
    return () => {
      freeing.current = window.setTimeout(parts.dispose, 100);
    };
  }, [parts]);

  useFrame(({ camera }) => {
    let tagged = 0;
    for (const { kind, body, lights, frame } of parts.meshes) {
      let n = 0;
      let f = 0;
      for (const v of traffic.vehicles) {
        if (v.kind !== kind || n >= MAX) continue;
        dummy.position.set(v.x, v.y + 0.07, v.z);
        dummy.rotation.set(0, Math.atan2(-v.hz, v.hx), Math.asin(Math.max(-1, Math.min(1, v.hy))));
        dummy.scale.setScalar(v.scale);
        dummy.updateMatrix();
        body.setMatrixAt(n, dummy.matrix);
        lights.setMatrixAt(n, dummy.matrix);
        const paints = PAINT_COLORS[kind];
        body.setColorAt(n, paints[v.tint % paints.length]);
        n++;
        // From the driver's seat its own frame would bar the view.
        if (v.frame > 0.03 && traffic.rider?.vehicle !== v) {
          // The frame closes in on the vehicle as it locks.
          dummy.scale.setScalar(v.scale * (v.scanned && v.frame > 0.5 ? 1 + (1 - v.frame) * 0.5 : v.frame * 2));
          dummy.updateMatrix();
          frame.setColorAt(f, WAY_COLORS[v.direction]);
          frame.setMatrixAt(f++, dummy.matrix);
        }
        // Tags that would cover each other are left out; the frame stays.
        const crowded = () => parts.labels.slice(0, tagged).some((l) => Math.hypot(l.position.x - v.x, l.position.z - v.z) < 2.6);
        if (v.frame > 0.6 && tagged < LABELS && !crowded()) {
          const sprite = parts.labels[tagged++];
          sprite.visible = true;
          sprite.material.map = parts.textures[kind][v.direction];
          // Smaller close to a rider, who would otherwise see little else.
          const size = traffic.rider ? Math.min(1, 0.12 + Math.hypot(camera.position.x - v.x, camera.position.z - v.z) / 22) : 1;
          sprite.scale.set(3.1 * size, 0.82 * size, 1);
          sprite.position.set(v.x, v.y + SPEC[kind].h + 0.35 + 0.5 * size, v.z);
        }
      }
      body.count = lights.count = n;
      frame.count = f;
      body.instanceMatrix.needsUpdate = lights.instanceMatrix.needsUpdate = frame.instanceMatrix.needsUpdate = true;
      body.instanceColor!.needsUpdate = frame.instanceColor!.needsUpdate = true;
    }
    for (let i = tagged; i < LABELS; i++) parts.labels[i].visible = false;
  });

  return <primitive object={parts.group} />;
});
