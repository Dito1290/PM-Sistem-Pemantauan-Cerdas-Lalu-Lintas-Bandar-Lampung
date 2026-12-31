import type { VehicleCounts } from "../../landing/data/cameras";
import { RING, samplePath, type Path, type Sample, type Site } from "./sites";

export type Kind = keyof VehicleCounts;
export const KINDS: Kind[] = ["car", "motorcycle", "bus", "truck"];

export type Direction = "in" | "out";
export type Flow = Record<Direction, number>;

/** Length, width, height and cruising speed per kind. */
export const SPEC: Record<Kind, { l: number; w: number; h: number; speed: number }> = {
  car: { l: 2.3, w: 1.08, h: 0.86, speed: 5.4 },
  motorcycle: { l: 1.15, w: 0.44, h: 1, speed: 5.9 },
  bus: { l: 5.2, w: 1.34, h: 1.72, speed: 4.2 },
  truck: { l: 3.9, w: 1.3, h: 1.62, speed: 4.1 },
};

export type Vehicle = Sample & {
  kind: Kind;
  path: Path;
  s: number;
  offset: number;
  speed: number;
  cruise: number;
  tint: number;
  /** 0 to 1: grows in at the model's edge and shrinks out at the other. */
  scale: number;
  /** Locked by the camera whose zone it is in. */
  scanned: boolean;
  /** Way it was going at the last scan. */
  direction: Direction;
  /** Already in the total: a vehicle passing two cameras is still one vehicle. */
  counted: boolean;
  /** Opacity-like strength of the detection frame. */
  frame: number;
  stuck: number;
};

/** Seconds for the scan line to cross the zone and return. */
const SWEEP_SECONDS = 2.4;
const MIN_GAP = 0.45;

/** Real counts times `spread`, fitted into what the scene can hold; at least one of every kind seen. */
export function fitCounts(counts: VehicleCounts, spread: number, limit: number): VehicleCounts {
  const total = KINDS.reduce((sum, k) => sum + counts[k], 0);
  const share = Math.min(spread, limit / Math.max(1, total));
  return Object.fromEntries(KINDS.map((k) => [k, counts[k] ? Math.max(1, Math.round(counts[k] * share)) : 0])) as VehicleCounts;
}

export class Traffic {
  vehicles: Vehicle[] = [];
  /** Scan line along each zone's axis, −1 to 1. */
  sweep = -1;
  scannedTotal = 0;
  /** Zebra crossing, if there is one; while `holding`, traffic stops before it. */
  zebra: { x: number; half: number } | null = null;
  holding = false;
  /** Vehicles each camera saw going in and out. */
  readonly flows: Flow[];
  /** The vehicle a visitor sits in, and what their foot does: 1 gas, −1 brake. */
  rider: { vehicle: Vehicle; pedal: number } | null = null;
  private clock = 0;
  private target: VehicleCounts = { car: 0, motorcycle: 0, bus: 0, truck: 0 };
  readonly site: Site;

  constructor(site: Site) {
    this.site = site;
    this.flows = site.cameras.map(() => ({ in: 0, out: 0 }));
  }

  setTarget(target: VehicleCounts) {
    const first = this.vehicles.length === 0;
    this.target = target;
    // First numbers: start with the road already full. Later changes arrive and leave at the edges.
    if (!first) return;
    for (const kind of ["bus", "truck", "car", "motorcycle"] as Kind[]) {
      for (let i = 0; i < target[kind]; i++) {
        for (let tries = 0; tries < 30 && !this.spawn(kind, true); tries++);
      }
    }
  }

  private spawn(kind: Kind, anywhere: boolean): boolean {
    const paths = this.site.paths.filter((p) => !p.only || (p.only as Kind[]).includes(kind));
    let pick = Math.random() * paths.reduce((sum, p) => sum + p.weight, 0);
    const path = paths.find((p) => (pick -= p.weight) <= 0) ?? paths[0];
    const lanes = kind === "motorcycle" ? path.lanes.motorcycle : path.lanes.wide;
    const heavy = kind === "bus" || kind === "truck";
    const offset = heavy ? lanes[lanes.length - 1] : lanes[Math.floor(Math.random() * lanes.length)];
    const cruise = SPEC[kind].speed * (0.85 + Math.random() * 0.3);
    const v: Vehicle = {
      kind, path, offset, cruise, speed: cruise * 0.8,
      s: anywhere ? Math.random() * path.length : 0,
      tint: Math.floor(Math.random() * 1000),
      scale: anywhere ? 1 : 0,
      scanned: false, direction: "in", counted: false, frame: 0, stuck: 0,
      x: 0, y: 0, z: 0, hx: 1, hy: 0, hz: 0,
    };
    samplePath(path, v.s, offset, v);
    const l = SPEC[kind].l;
    const blocked = this.vehicles.some(
      (o) => Math.abs(o.y - v.y) < 2 && Math.hypot(o.x - v.x, o.z - v.z) < (o.offset === offset ? (l + SPEC[o.kind].l) / 2 + 0.6 : 1.7),
    );
    if (blocked) return false;
    this.vehicles.push(v);
    return true;
  }

  /** A vehicle for a visitor to sit in, near the start of its way; not the one they came from. */
  board(kind: Kind, from: Vehicle | null): Vehicle | null {
    const fit = this.vehicles.filter((v) => v.kind === kind && v !== from && v.scale === 1 && v.s < v.path.length * 0.3);
    if (fit.length) return fit[Math.floor(Math.random() * fit.length)];
    // None about: one more joins the road, as soon as there is room at its start.
    return this.spawn(kind, false) ? this.vehicles[this.vehicles.length - 1] : null;
  }

  /** Free road ahead of v, up to `look`. */
  private gapAhead(v: Vehicle, look: number): number {
    let gap = look;
    const a = SPEC[v.kind];
    for (const o of this.vehicles) {
      if (o === v) continue;
      const dx = o.x - v.x, dz = o.z - v.z;
      const forward = dx * v.hx + dz * v.hz;
      if (forward <= 0 || forward > look + 4) continue;
      const b = SPEC[o.kind];
      const side = Math.abs(dx * v.hz - dz * v.hx);
      if (side > (a.w + b.w) / 2 + 0.12) continue;
      if (Math.abs(o.y - v.y) > 2 || o.hx * v.hx + o.hz * v.hz < -0.2) continue;
      gap = Math.min(gap, forward - (a.l + b.l) / 2);
    }
    return gap;
  }

  /** Give way: is something on the ring about to pass the point where v joins? */
  private ringBusy(v: Vehicle): boolean {
    const angle = v.path.joinAngle!;
    return this.vehicles.some((o) => {
      if (o === v || o.path.yieldAt === undefined || o.s < o.path.yieldAt) return false;
      if (Math.hypot(o.x, o.z) > RING.outer) return false;
      const turn = Math.PI * 2;
      const behind = ((((angle - Math.atan2(o.z, o.x) + Math.PI) % turn) + turn) % turn) - Math.PI;
      // Room for one more length before the join is enough; slower traffic and the other lane need less.
      return behind > -0.1 && behind < 0.16 + o.speed * 0.055 && Math.abs(o.offset - v.offset) < 1.6;
    });
  }

  /** Give way: will someone on the other road reach the meeting point first? */
  private mergeBusy(v: Vehicle, { x, z }: { x: number; z: number }): boolean {
    return this.vehicles.some((o) => {
      if (o === v || o.path === v.path) return false;
      const [dx, dz] = [x - o.x, z - o.z];
      const ahead = dx * o.hx + dz * o.hz;
      return ahead > -SPEC[o.kind].l && ahead < 1.5 + o.speed * 1.5 && Math.abs(dx * o.hz - dz * o.hx) < (SPEC[o.kind].w + SPEC[v.kind].w) / 2 + 0.25;
    });
  }

  /** The camera whose zone the vehicle is in and its place along it, −1 to 1; null outside every zone. */
  private inZone(v: Vehicle): { camera: number; at: number } | null {
    for (const [camera, { zone }] of this.site.cameras.entries()) {
      const { cx, cz, length, width, axis, turn = 0 } = zone;
      const [c, k] = [Math.cos(turn), Math.sin(turn)];
      const [x, z] = [(v.x - cx) * c - (v.z - cz) * k, (v.x - cx) * k + (v.z - cz) * c];
      const [along, across] = axis === "x" ? [x, z] : [z, x];
      if (Math.abs(along) <= length / 2 && Math.abs(across) <= width / 2) return { camera, at: along / (length / 2) };
    }
    return null;
  }

  step(dt: number) {
    this.clock += dt;
    const before = this.sweep;
    this.sweep = -Math.cos((this.clock / SWEEP_SECONDS) * Math.PI * 2);

    for (const v of this.vehicles) {
      const look = 5;
      let gap = this.gapAhead(v, look);
      const join = v.path.yieldAt;
      if (join !== undefined && v.s < join) {
        const toLine = join - v.s - SPEC[v.kind].l / 2;
        if (toLine > -0.4 && toLine < look && this.ringBusy(v)) gap = Math.min(gap, Math.max(0, toLine));
      }
      if (this.holding && this.zebra && Math.abs(v.hx) > 0.9) {
        const toLine = (this.zebra.x - v.x) * Math.sign(v.hx) - this.zebra.half - 0.6 - SPEC[v.kind].l / 2;
        // Too close to stop: drive on over it.
        if (toLine > -0.4 && toLine < look) gap = Math.min(gap, Math.max(0, toLine + MIN_GAP));
      }
      const { merge, slow } = v.path;
      if (merge && v.s < merge.at) {
        const toLine = merge.at - v.s - SPEC[v.kind].l / 2;
        if (toLine > -0.4 && toLine < look && this.mergeBusy(v, merge)) gap = Math.min(gap, Math.max(0, toLine + MIN_GAP));
      }
      const foot = this.rider?.vehicle === v ? this.rider.pedal : 0;
      let want = v.cruise * (foot > 0 ? 1.7 : 1) * Math.min(1, Math.max(0, (gap - MIN_GAP) / (look - MIN_GAP - 1.5)));
      if (join !== undefined && v.s > join - 4 && v.s < v.path.length - 10) want = Math.min(want, 4.8);
      if (slow && v.s > slow[0] && v.s < slow[1]) want = Math.min(want, 3.3);
      // Two vehicles waiting for each other: after a moment one creeps on.
      v.stuck = v.speed < 0.15 ? v.stuck + dt : Math.max(0, v.stuck - dt * 2);
      if (this.holding) v.stuck = 0;
      if (v.stuck > 2.5) want = Math.max(want, 0.9);
      if (foot < 0) want = 0;
      const rate = want < v.speed ? 14 : 4;
      v.speed += Math.max(-rate * dt, Math.min(rate * dt, want - v.speed));
      v.s += v.speed * dt;
      samplePath(v.path, v.s, v.offset, v);
      const edge = SPEC[v.kind].l / 2;
      v.scale = Math.min(1, Math.max(0.001, (v.s - edge * 0.3) / 1.6), Math.max(0.001, (v.path.length - v.s - edge * 0.3) / 1.6));

      const zone = this.inZone(v);
      const at = zone && zone.at;
      if (zone && at !== null && !v.scanned && (at - before) * (at - this.sweep) <= 0) {
        v.scanned = true;
        const { inward, zone: road } = this.site.cameras[zone.camera];
        v.direction = (road.axis === "x" ? v.hx : v.hz) * inward > 0 ? "in" : "out";
        this.flows[zone.camera][v.direction]++;
        if (!v.counted) this.scannedTotal++;
        v.counted = true;
      }
      const goal = at !== null && v.scanned ? 1 : 0;
      v.frame += (goal - v.frame) * Math.min(1, dt * (goal ? 14 : 5));
      // Faded out behind one camera: the next one may scan it again.
      if (at === null && v.frame < 0.05) v.scanned = false;
    }

    // Replace what drove off, or let it go when the counts dropped.
    this.vehicles = this.vehicles.filter((v) => v.s < v.path.length - 0.05);
    for (const kind of KINDS) {
      const have = this.vehicles.reduce((n, v) => n + (v.kind === kind ? 1 : 0), 0);
      if (have < this.target[kind]) this.spawn(kind, false);
    }
  }
}
