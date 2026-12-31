import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef } from "react";
import * as THREE from "three";
import type { People } from "./people";

const HIP = 0.46;
const SHOULDER = 0.82;
// Limbs hang from their joint, so turning them swings them.
const torso = new THREE.CapsuleGeometry(0.115, 0.22, 3, 8).scale(0.85, 1, 1.15).translate(0, 0.65, 0);
const head = new THREE.SphereGeometry(0.095, 10, 8).translate(0.012, 0.99, 0);
const cover = new THREE.SphereGeometry(0.108, 10, 8).translate(-0.022, 1.01, 0);
const leg = new THREE.BoxGeometry(0.11, HIP, 0.1).translate(0, -HIP / 2, 0);
const arm = new THREE.BoxGeometry(0.07, 0.34, 0.065).translate(0, -0.17, 0);

const colors = (list: string[]) => list.map((c) => new THREE.Color(c));
const SHIRTS = colors(["#e8e2da", "#b3302c", "#2f6f86", "#d9a53a", "#4d7a55", "#6b4a7d", "#2f3a4a", "#d98a6a", "#8fb3c4"]);
const BOTTOMS = colors(["#2b3140", "#3f3a38", "#54606e", "#6d5a48", "#1f2126"]);
// Hair, and headscarves.
const COVERS = colors(["#1c1614", "#2b1f1a", "#1c1614", "#7d3b4a", "#d8cbb8", "#38566b"]);
const SCARF_FROM = 3;
const SKIN = "#b98263";
// Primary school uniform: white shirt, red trousers or skirt.
const WHITE = new THREE.Color("#f6f3ef");
const RED = new THREE.Color("#b3141f");

const base = new THREE.Object3D();
const limb = new THREE.Object3D();
const matrix = new THREE.Matrix4();

export const Pedestrians = memo(function Pedestrians({ people }: { people: People }) {
  const n = people.list.length;
  const bodies = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const covers = useRef<THREE.InstancedMesh>(null);
  const legs = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const painted = useRef<THREE.InstancedMesh>(null);

  const looks = useMemo(() => people.list.map((p) => ({
    shirt: p.pupil ? WHITE : SHIRTS[p.look % SHIRTS.length],
    bottom: p.pupil ? RED : BOTTOMS[p.look % BOTTOMS.length],
    cover: COVERS[p.look % COVERS.length],
    scarf: p.look % COVERS.length >= SCARF_FROM,
    size: p.pupil ? 0.8 : 1 + (p.look % 7) * 0.02,
  })), [people]);

  useFrame(() => {
    const [body, face, hair, thigh, sleeve] = [bodies.current!, heads.current!, covers.current!, legs.current!, arms.current!];
    if (painted.current !== body) {
      painted.current = body;
      looks.forEach((l, i) => {
        body.setColorAt(i, l.shirt);
        hair.setColorAt(i, l.cover);
        for (const k of [0, 1]) {
          thigh.setColorAt(i * 2 + k, l.bottom);
          sleeve.setColorAt(i * 2 + k, l.shirt);
        }
      });
      for (const m of [body, hair, thigh, sleeve]) m.instanceColor!.needsUpdate = true;
    }
    people.list.forEach((p, i) => {
      const look = looks[i];
      const beat = Math.sin(p.step) * p.swing;
      base.position.set(p.x, p.y + Math.abs(beat) * 0.025, p.z);
      base.rotation.set(0, p.angle, 0);
      base.scale.setScalar(look.size);
      base.updateMatrix();
      body.setMatrixAt(i, base.matrix);
      face.setMatrixAt(i, base.matrix);
      // A headscarf reaches the shoulders; hair does not.
      limb.position.set(0, look.scarf ? -0.42 : 0, 0);
      limb.rotation.set(0, 0, 0);
      limb.scale.set(1.05, look.scarf ? 1.4 : 1, 1.05);
      limb.updateMatrix();
      hair.setMatrixAt(i, matrix.multiplyMatrices(base.matrix, limb.matrix));
      limb.scale.setScalar(1);
      for (const k of [0, 1]) {
        const side = k ? 1 : -1;
        limb.position.set(0, HIP, side * 0.065);
        limb.rotation.set(0, 0, side * beat * 0.6);
        limb.updateMatrix();
        thigh.setMatrixAt(i * 2 + k, matrix.multiplyMatrices(base.matrix, limb.matrix));
        limb.position.set(0, SHOULDER, side * 0.165);
        limb.rotation.set(side * -0.08, 0, -side * beat * 0.55);
        limb.updateMatrix();
        sleeve.setMatrixAt(i * 2 + k, matrix.multiplyMatrices(base.matrix, limb.matrix));
      }
    });
    for (const m of [body, face, hair, thigh, sleeve]) m.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={bodies} args={[torso, undefined, n]} frustumCulled={false} castShadow><meshLambertMaterial /></instancedMesh>
      <instancedMesh ref={heads} args={[head, undefined, n]} frustumCulled={false}><meshLambertMaterial color={SKIN} /></instancedMesh>
      <instancedMesh ref={covers} args={[cover, undefined, n]} frustumCulled={false}><meshLambertMaterial /></instancedMesh>
      <instancedMesh ref={legs} args={[leg, undefined, n * 2]} frustumCulled={false} castShadow><meshLambertMaterial /></instancedMesh>
      <instancedMesh ref={arms} args={[arm, undefined, n * 2]} frustumCulled={false}><meshLambertMaterial /></instancedMesh>
    </>
  );
});
