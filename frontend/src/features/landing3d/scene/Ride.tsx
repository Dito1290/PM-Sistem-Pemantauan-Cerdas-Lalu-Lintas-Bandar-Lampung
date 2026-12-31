import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { outside } from "./Scanner";
import { samplePath, type Sample } from "./sites";
import type { Direction, Traffic, Vehicle } from "./traffic";

export type RideKind = "car" | "motorcycle";
/** `turn` counts the rides taken, so asking for another vehicle is a new ride. */
export type RideChoice = { kind: RideKind; turn: number };

/** Speed, and the way a camera has just counted this vehicle, if one has. */
export type RideReport = (kmh: number, scanned: Direction | null) => void;

/** Driver's eye in the vehicle (x ahead, z to the right: Indonesian cars are driven from the right). */
const EYE: Record<RideKind, { at: [number, number, number]; pitch: number }> = {
  car: { at: [-0.16, 0.73, 0.2], pitch: -0.06 },
  motorcycle: { at: [-0.04, 1.03, 0], pitch: -0.15 },
};
const FOV = 68;
const FADE_SECONDS = 0.45;
/** The model is 0.6 units to the metre. */
const KMH = 3.6 / 0.6;

const forward: Sample = { x: 0, y: 0, z: 0, hx: 1, hy: 0, hz: 0 };
const offset = new THREE.Vector3();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Sits in one of the vehicles on the road and looks ahead; at the end of the road, changes to the next one. */
export function Ride({ ride, traffic, look, pedal, onSpeed }: {
  ride: RideChoice;
  traffic: Traffic;
  /** Turn of the head in radians, from dragging. */
  look: RefObject<number>;
  /** 1 accelerates, −1 brakes, 0 goes with the traffic. */
  pedal: RefObject<number>;
  onSpeed: RideReport;
}) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const seat = useRef<Vehicle | null>(null);
  const cockpit = useRef<THREE.Group>(null);
  const wheel = useRef<THREE.Group>(null);
  const haze = useRef(1);
  const lean = useRef(0);

  useEffect(() => {
    const before = { fov: camera.fov, near: camera.near, far: camera.far };
    Object.assign(camera, { fov: FOV, near: 0.05, far: 260 });
    camera.updateProjectionMatrix();
    return () => {
      Object.assign(camera, before);
      camera.rotation.order = "XYZ";
      camera.updateProjectionMatrix();
    };
  }, [camera]);

  useEffect(() => {
    haze.current = 1;
    return () => {
      seat.current = null;
      traffic.rider = null;
    };
  }, [ride, traffic]);

  // After the traffic has moved (0), before the picture is drawn (1).
  useFrame(({ scene }, delta) => {
    const dt = Math.min(delta, 0.1);
    let v = seat.current;
    const leaving = v !== null && v.s > v.path.length - 9;
    haze.current = Math.min(1, Math.max(0, haze.current + (leaving ? dt : -dt) / FADE_SECONDS));
    if (!v || (leaving && haze.current === 1) || !traffic.vehicles.includes(v)) {
      v = traffic.board(ride.kind, v);
      seat.current = v;
      haze.current = 1;
      lean.current = 0;
    }
    if (cockpit.current) cockpit.current.visible = v !== null;
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near = THREE.MathUtils.lerp(38, 0, haze.current);
      fog.far = THREE.MathUtils.lerp(92, 0.4, haze.current);
    }
    if (!v) return;
    traffic.rider = { vehicle: v, pedal: pedal.current };
    onSpeed(v.speed * KMH, v.scanned ? v.direction : null);

    const yaw = Math.atan2(-v.hz, v.hx);
    // How sharply the road bends just ahead: turns the wheel and leans the motorcycle.
    samplePath(v.path, v.s + 1.6, v.offset, forward);
    const bend = wrap(Math.atan2(-forward.hz, forward.hx) - yaw);
    lean.current += (bend - lean.current) * Math.min(1, dt * 5);
    const roll = ride.kind === "motorcycle" ? -lean.current * 0.45 * Math.min(1, v.speed / 3) : 0;

    const g = cockpit.current;
    if (g) {
      g.position.set(v.x, v.y + 0.07, v.z);
      g.rotation.set(roll, yaw, Math.asin(THREE.MathUtils.clamp(v.hy, -1, 1)), "YZX");
      g.updateMatrixWorld();
      offset.set(...EYE[ride.kind].at);
      camera.position.copy(g.localToWorld(offset));
      // A camera looks along −z, a vehicle along +x.
      camera.rotation.set(g.rotation.z + EYE[ride.kind].pitch, yaw - Math.PI / 2 + look.current, -roll * Math.cos(look.current), "YXZ");
      camera.updateMatrixWorld();
    }
    if (wheel.current) wheel.current.rotation.x = ride.kind === "car" ? -lean.current * 2.2 : 0;
    if (wheel.current && ride.kind === "motorcycle") wheel.current.rotation.y = lean.current * 0.5;
  }, 0.5);

  return (
    <group ref={cockpit} visible={false}>
      <group ref={outside} key={ride.kind}>{ride.kind === "car" ? <Dashboard wheel={wheel} /> : <Handlebar bar={wheel} />}</group>
    </group>
  );
}

type PartProps = { at: [number, number, number]; size: [number, number, number]; color: string; tilt?: number; turn?: number };
const Part = ({ at, size, color, tilt = 0, turn = 0 }: PartProps) => (
  <mesh position={at} rotation={[0, turn, tilt]}>
    <boxGeometry args={size} />
    <meshLambertMaterial color={color} />
  </mesh>
);
const TRIM = "#2b2729";
const BLACK = "#171416";

function Dashboard({ wheel }: { wheel: RefObject<THREE.Group | null> }) {
  return (
    <>
      <Part at={[0.33, 0.585, 0]} size={[0.24, 0.12, 0.96]} color={TRIM} />
      <Part at={[0.235, 0.625, 0.2]} size={[0.08, 0.05, 0.24]} color={BLACK} />
      <mesh position={[0.193, 0.625, 0.2]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.18, 0.03]} />
        <meshBasicMaterial color="#ffc247" toneMapped={false} />
      </mesh>
      {[-1, 1].map((s) => <Part key={s} at={[0.26, 0.765, s * 0.475]} size={[0.62, 0.02, 0.016]} color={TRIM} tilt={-0.72} />)}
      <Part at={[0.3, 0.797, -0.04]} size={[0.02, 0.035, 0.15]} color={BLACK} />
      {/* Over the painted body: seats and floor. */}
      <Part at={[-0.2, 0.612, 0]} size={[1.1, 0.012, 1.04]} color="#3a3437" />
      {/* Steering wheel, tipped towards the driver. */}
      <group position={[0.13, 0.6, 0.2]} rotation={[0, 0, 0.45]}>
        <group ref={wheel}>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.1, 0.011, 8, 28]} />
            <meshLambertMaterial color={BLACK} />
          </mesh>
          <Part at={[0, 0, 0]} size={[0.014, 0.022, 0.19]} color={BLACK} />
          <Part at={[0, -0.045, 0]} size={[0.014, 0.09, 0.022]} color={BLACK} />
          <Part at={[-0.004, 0, 0]} size={[0.02, 0.05, 0.06]} color={TRIM} />
        </group>
      </group>
    </>
  );
}

function Handlebar({ bar }: { bar: RefObject<THREE.Group | null> }) {
  return (
    <group position={[0.3, 0.78, 0]}>
      <group ref={bar}>
        <Part at={[0.03, 0, 0]} size={[0.035, 0.035, 0.42]} color={BLACK} />
        <Part at={[0.07, 0.02, 0]} size={[0.12, 0.08, 0.2]} color={TRIM} tilt={0.5} />
        <mesh position={[0.045, 0.068, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[0.13, 0.05]} />
          <meshBasicMaterial color="#ffc247" toneMapped={false} />
        </mesh>
        {[-1, 1].map((s) => (
          <group key={s}>
            <Part at={[0, 0, s * 0.25]} size={[0.045, 0.045, 0.13]} color={BLACK} turn={s * 0.2} />
            <Part at={[0.005, 0.012, s * 0.25]} size={[0.075, 0.06, 0.09]} color="#5c4a42" turn={s * 0.2} />
            <Part at={[-0.1, -0.05, s * 0.225]} size={[0.2, 0.06, 0.07]} color="#6f747c" tilt={0.45} turn={s * -0.25} />
            <Part at={[0.05, 0.08, s * 0.2]} size={[0.012, 0.15, 0.012]} color={BLACK} />
            <Part at={[0.05, 0.165, s * 0.225]} size={[0.02, 0.055, 0.1]} color={BLACK} />
            <mesh position={[0.038, 0.165, s * 0.225]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[0.085, 0.042]} />
              <meshBasicMaterial color="#a9bcc4" />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
