import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import type { Theme } from "@/lib/theme";
import type { VehicleCounts } from "../../landing/data/cameras";
import { CctvView, type Head } from "./CctvView";
import { PALETTES } from "./palette";
import { Pedestrians } from "./Pedestrians";
import { People, ZEBRA } from "./people";
import { Ride, type RideChoice, type RideReport } from "./Ride";
import { Scanner } from "./Scanner";
import { Scenery } from "./Scenery";
import { SITES } from "./sites";
import { fitCounts, Traffic } from "./traffic";
import { Vehicles } from "./Vehicles";

/** Seconds to rise into the haze, and again to come down at the next place. */
const RISE_SECONDS = 0.75;
const HOME_ANGLE = 0.62;
const TILT = 0.8;
const FOV = 26;
/** The road is longer than the picture is wide: this many times the count puts about the real number in view. */
const OFFSCREEN = 1.6;
const ease = (t: number) => t * t * (3 - 2 * t);

export type SceneProps = {
  activeId: number;
  /** Vehicles to show per camera; the simulation follows them. */
  counts: Map<number, VehicleCounts>;
  theme: Theme;
  /** Parts of the canvas under the panel, in px: the place is centred in the rest. */
  coveredLeft: number;
  coveredBottom: number;
  /** Off-screen: stop drawing. */
  paused: boolean;
  still: boolean;
  /** Phones: fewer vehicles, no shadows. */
  light: boolean;
  onScanned: (total: number) => void;
  /** Canvas in the camera card that shows the view from the pole; null when the real camera is shown. */
  cctv: HTMLCanvasElement | null;
  cctvName: string;
  /** Camera shown alone in the card; null = all. */
  cctvFocus: number | null;
  /** Seen from a vehicle on the road instead of from above. */
  ride: RideChoice | null;
  pedal: RefObject<number>;
  onSpeed: RideReport;
};

export default function TrafficScene(props: SceneProps) {
  const { theme, paused, still, light, ride } = props;
  const palette = PALETTES[theme];
  const turn = useRef(0);
  /** Turn of the head while riding; springs back when let go. */
  const look = useRef(0);
  /** The place on screen; follows activeId once the haze hides the change. */
  const [shownId, setShownId] = useState(props.activeId);
  const heads = useMemo(() => new Map(SITES.map((s) => [s.id, s.cameras.map((): Head => ({ current: null }))])), []);
  const [traffics] = useState(() => new Map(SITES.map((s) => [s.id, new Traffic(s)])));
  const drag = useRef<{ id: number; x: number; from: number } | null>(null);

  return (
    <Canvas
      shadows={light ? false : "percentage"}
      flat
      dpr={[1, 1.5]}
      frameloop={paused ? "never" : still ? "demand" : "always"}
      camera={{ fov: FOV, near: 10, far: 420 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      // Vertical swipes still scroll the page.
      style={{ touchAction: "pan-y", cursor: "grab" }}
      onPointerDown={(e) => {
        drag.current = { id: e.pointerId, x: e.clientX, from: ride ? look.current : turn.current };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        if (ride) look.current = THREE.MathUtils.clamp(d.from + (e.clientX - d.x) * 0.005, -2.4, 2.4);
        else turn.current = THREE.MathUtils.clamp(d.from - (e.clientX - d.x) * 0.004, -0.9, 0.7);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <color attach="background" args={[palette.sky]} />
      <fog attach="fog" args={[palette.sky, 100, 140]} />
      <hemisphereLight args={theme === "dark" ? ["#c9b4c4", "#5a3034", 2.3] : ["#ffffff", "#d9c0b2", 1.7]} />
      <Sun dark={theme === "dark"} />
      <Rig {...props} shownId={shownId} onShow={setShownId} turn={turn} riding={ride !== null} />
      {SITES.map((site) => (
        <SiteModel key={site.id} siteId={site.id} shown={site.id === shownId} heads={heads.get(site.id)!} traffic={traffics.get(site.id)!} {...props} />
      ))}
      {ride && shownId === props.activeId ? <Ride ride={ride} traffic={traffics.get(shownId)!} look={look} pedal={props.pedal} onSpeed={props.onSpeed} /> : null}
      <LookAhead look={look} drag={drag} />
      <Quality />
      <CctvView heads={heads.get(shownId)!} flows={traffics.get(shownId)!.flows} focus={shownId === props.activeId ? props.cctvFocus : null} screen={props.cctv} name={props.cctvName} still={still} />
    </Canvas>
  );
}

/** Eyes back on the road once the pointer is let go. */
function LookAhead({ look, drag }: { look: RefObject<number>; drag: RefObject<object | null> }) {
  useFrame((_, delta) => {
    if (!drag.current) look.current *= Math.max(0, 1 - delta * 3);
  });
  return null;
}

/** Lowers the sharpness a step whenever two seconds in a row run below 30 frames; never raises it again, so it cannot flicker. */
function Quality() {
  const setDpr = useThree((s) => s.setDpr);
  const seen = useRef({ frames: 0, time: 0, slow: 0 });
  useFrame(({ viewport }, delta) => {
    // A long gap is a hidden tab or loading, not a slow computer.
    if (delta > 0.5) return;
    const s = seen.current;
    s.frames++;
    s.time += delta;
    if (s.time < 1) return;
    s.slow = s.frames / s.time < 30 ? s.slow + 1 : 0;
    s.frames = s.time = 0;
    if (s.slow < 2 || viewport.dpr <= 0.75) return;
    s.slow = 0;
    setDpr(Math.max(0.75, viewport.dpr - 0.25));
  });
  return null;
}

function Sun({ dark }: { dark: boolean }) {
  return (
    <directionalLight
      position={[-34, 60, 31]}
      color={dark ? "#ffb98a" : "#ffe6c8"}
      intensity={dark ? 1.5 : 1.9}
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0006}
      shadow-normalBias={0.05}
    >
      <orthographicCamera attach="shadow-camera" args={[-58, 58, 58, -58, 1, 170]} />
    </directionalLight>
  );
}

type RigProps = Pick<SceneProps, "activeId" | "coveredLeft" | "coveredBottom" | "still"> & {
  shownId: number;
  onShow: (id: number) => void;
  turn: RefObject<number>;
  /** The view is a rider's: wait in the haze, and come down out of it afterwards. */
  riding: boolean;
};

/** Camera and haze: to change place, rise until the haze covers the city, swap, come down again. */
function Rig({ activeId, shownId, onShow, coveredLeft, coveredBottom, still, turn, riding }: RigProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const cover = useRef(1); // starts in the haze, so the first view opens the same way
  const angle = useRef(0);

  useEffect(() => {
    if (still) onShow(activeId);
    invalidate();
  }, [activeId, shownId, still, onShow, invalidate]);

  useEffect(() => {
    // Shifts the picture so the place's centre lands in the middle of the free area.
    const left = Math.min(coveredLeft, size.width * 0.6);
    const bottom = Math.min(coveredBottom, size.height * 0.6);
    camera.setViewOffset(size.width, size.height, -left / 2, bottom / 2, size.width, size.height);
    invalidate();
    return () => camera.clearViewOffset();
  }, [camera, size, coveredLeft, coveredBottom, invalidate]);

  useFrame(({ clock, scene }, delta) => {
    const step = Math.min(delta, 0.25) / RISE_SECONDS;
    if (riding && shownId === activeId) {
      cover.current = 1;
      return;
    }
    if (still) cover.current = 0;
    else if (shownId !== activeId) {
      cover.current = Math.min(1, cover.current + step);
      if (cover.current === 1) onShow(activeId);
    } else cover.current = Math.max(0, cover.current - step);
    const c = ease(cover.current);

    angle.current += (turn.current - angle.current) * Math.min(1, delta * 8);
    const a = HOME_ANGLE + angle.current + c * 0.25 + (still ? 0 : Math.sin(clock.elapsedTime * 0.12) * 0.05);
    // At least 30 units of road across the free width, also on a narrow phone.
    const perUnit = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const free = Math.max(200, size.width - coveredLeft) / size.height;
    const near = Math.max(100, 36 / (perUnit * free));
    const distance = near * (1 + c * 0.45);
    const flat = Math.cos(TILT) * distance;
    camera.position.set(Math.sin(a) * flat, Math.sin(TILT) * distance, Math.cos(a) * flat);
    camera.lookAt(0, 0, 0);
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near = THREE.MathUtils.lerp(near * 1.2, 0, c);
      fog.far = THREE.MathUtils.lerp(near * 1.8, 12, c);
    }
  }, -1);

  return null;
}

function SiteModel({ siteId, shown, counts, theme, light, still, onScanned, heads, traffic }: SceneProps & { siteId: number; shown: boolean; heads: Head[]; traffic: Traffic }) {
  const site = SITES.find((s) => s.id === siteId)!;
  const palette = PALETTES[theme];
  const target = counts.get(siteId);
  const limit = light ? 44 : 84;
  const fitted = useMemo(() => (target ? fitCounts(target, OFFSCREEN, limit) : null), [target, limit]);
  // Built once: a phone turned sideways keeps the people it started with.
  const [people] = useState(() => {
    traffic.zebra = ZEBRA[siteId] ?? null;
    return new People(traffic, light ? 22 : 44);
  });
  const reported = useRef(-1);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (!fitted) return;
    const first = traffic.vehicles.length === 0;
    traffic.setTarget(fitted);
    // Let the queues settle before anyone looks.
    if (first) for (let i = 0; i < 240; i++) traffic.step(1 / 30);
    invalidate();
  }, [traffic, fitted, invalidate]);

  useFrame((_, delta) => {
    // The other places are hidden and cost nothing.
    if (!shown) {
      reported.current = -1;
      return;
    }
    if (!still) {
      traffic.step(Math.min(delta, 0.05));
      people.step(Math.min(delta, 0.05));
    }
    if (reported.current !== traffic.scannedTotal) {
      reported.current = traffic.scannedTotal;
      onScanned(traffic.scannedTotal);
    }
  });

  return (
    <group visible={shown}>
      <Scenery id={siteId} palette={palette} />
      <Vehicles traffic={traffic} />
      <Pedestrians people={people} />
      {site.cameras.map((cctv, i) => (
        <Scanner key={i} traffic={traffic} cctv={cctv} number={i + 1} palette={palette} dark={theme === "dark"} head={heads[i]} />
      ))}
    </group>
  );
}
