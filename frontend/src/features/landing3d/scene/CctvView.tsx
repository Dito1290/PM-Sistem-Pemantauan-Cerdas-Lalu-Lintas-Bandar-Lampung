import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { FLOW_COLORS } from "./palette";
import { OUTSIDE_LAYER } from "./Scanner";
import type { Flow } from "./traffic";

const WIDTH = 640;
const HEIGHT = 360;
/** A CCTV picture does not need every frame, and the page stays light. */
const FPS = 15;

const stamp = (d: Date) => {
  const n = (v: number) => String(v).padStart(2, "0");
  return `${n(d.getDate())}-${n(d.getMonth() + 1)}-${d.getFullYear()} ${n(d.getHours())}:${n(d.getMinutes())}:${n(d.getSeconds())}`;
};

export type Head = RefObject<THREE.Group | null>;

/**
 * Draws the page's picture, and before it the same moment seen from a camera on
 * its pole, copied into that camera's part of the monitor (a 2D canvas in the
 * card). One scene and one simulation, so all of them show the same vehicles.
 * One camera per frame, in turn: six cameras cost no more than one.
 */
export function CctvView({ heads, flows, focus, screen, name, still }: {
  heads: Head[];
  /** IN and OUT per camera, in the order of heads. */
  flows: Flow[];
  /** Index of the camera shown alone; null = all of them, side by side. */
  focus: number | null;
  screen: HTMLCanvasElement | null;
  name: string;
  still: boolean;
}) {
  const eye = useMemo(() => {
    const camera = new THREE.PerspectiveCamera(58, WIDTH / HEIGHT, 0.5, 260);
    camera.layers.set(0);
    return camera;
  }, []);
  const next = useRef(0);
  const last = useRef(-1);
  const frame = useRef(0);

  // A positive priority hands drawing over to us (React Three Fiber stops drawing by itself).
  useFrame(({ gl, scene, camera, clock }) => {
    camera.layers.enable(OUTSIDE_LAYER);
    // Shadows are the dearest part: drawn for every other page frame, never for the monitor.
    gl.shadowMap.autoUpdate = false;
    const views = focus === null ? heads.map((_, i) => i) : [focus];
    const now = clock.elapsedTime;
    if (screen && (still || last.current < 0 || now - last.current >= 1 / (FPS * views.length) - 0.004)) {
      last.current = now;
      if (screen.width !== WIDTH) [screen.width, screen.height] = [WIDTH, HEIGHT];
      const fog = scene.fog as THREE.Fog | null;
      const [near, far] = [fog?.near ?? 0, fog?.far ?? 0];
      // Haze for the street-level view; during a change of place the page's own haze stays.
      if (fog && near > 60) [fog.near, fog.far] = [45, 120];
      gl.setScissorTest(true);
      // A still page draws once, so every camera at once.
      for (let k = 0; k < (still ? views.length : 1); k++) {
        const place = next.current++ % views.length;
        view(gl, scene, heads[views[place]], place, views);
      }
      const ratio = gl.getPixelRatio();
      gl.setScissorTest(false);
      gl.setViewport(0, 0, gl.domElement.width / ratio, gl.domElement.height / ratio);
      if (fog) [fog.near, fog.far] = [near, far];
    }
    gl.shadowMap.needsUpdate = still || frame.current++ % 2 === 0;
    gl.render(scene, camera);
  }, 1);

  function view(gl: THREE.WebGLRenderer, scene: THREE.Scene, head: Head, place: number, views: number[]) {
    const g = screen?.getContext("2d");
    if (!g || !head.current) return;
    head.current.updateWorldMatrix(true, false);
    head.current.getWorldPosition(eye.position);
    // Objects look along +z, cameras along −z.
    head.current.getWorldQuaternion(eye.quaternion);
    eye.rotateY(Math.PI);

    // Its part of the monitor: whole, half, quarter or sixth.
    const [cols, rows] = views.length === 1 ? [1, 1] : views.length === 2 ? [2, 1] : views.length <= 4 ? [2, 2] : [3, 2];
    const [tw, th] = [WIDTH / cols, HEIGHT / rows];
    const [x, y] = [(place % cols) * tw, Math.floor(place / cols) * th];
    eye.aspect = tw / th;
    eye.updateProjectionMatrix();

    const ratio = gl.getPixelRatio();
    const fit = Math.min(1, gl.domElement.width / tw, gl.domElement.height / th);
    const [w, h] = [Math.floor(tw * fit), Math.floor(th * fit)];
    gl.setScissor(0, 0, w / ratio, h / ratio);
    gl.setViewport(0, 0, w / ratio, h / ratio);
    gl.render(scene, eye);
    // Same frame, before the browser clears the WebGL picture.
    g.drawImage(gl.domElement, 0, gl.domElement.height - h, w, h, x, y, tw, th);

    g.fillStyle = "#0d0606";
    if (x > 0) g.fillRect(x - 2, y, 4, th);
    if (y > 0) g.fillRect(x, y - 2, tw, 4);
    // Text where a CCTV recorder puts it.
    g.font = "600 21px ui-monospace, Menlo, monospace";
    g.lineWidth = 4;
    g.strokeStyle = "rgb(0 0 0 / 0.65)";
    g.fillStyle = "#ffffff";
    const write = (text: string, tx: number, ty: number, align: CanvasTextAlign) => {
      g.textAlign = align;
      g.strokeText(text, tx, ty);
      g.fillText(text, tx, ty);
    };
    if (place === 0) write(cols > 2 ? stamp(new Date()).slice(11) : stamp(new Date()), 14, 30, "left");
    if (place === cols - 1) write("SIMULASI", WIDTH - 14, 30, "right");
    const alone = views.length === 1;
    write(`${cols > 2 ? "KAM" : "KAMERA"} ${views[place] + 1}${alone ? ` ${name}` : ""}`, x + 14, y + th - 14, "left");
    // Counts on the right, OUT below IN.
    const flow = flows[views[place]];
    g.fillStyle = FLOW_COLORS.in;
    write(`IN ${flow.in}`, x + tw - 14, y + th - 40, "right");
    g.fillStyle = FLOW_COLORS.out;
    write(`OUT ${flow.out}`, x + tw - 14, y + th - 14, "right");
  }

  return null;
}
