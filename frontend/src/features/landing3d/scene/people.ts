import { SPEC, type Traffic } from "./traffic";
import { KOPI, WALKS } from "./unilaPlan";

/*
 * People on foot. They live outside Traffic.vehicles, which is all the cameras
 * look at, so they are never scanned or counted.
 */
type Route = {
  points: [number, number, number][];
  weight: number;
  /** Both ends lie out of sight; otherwise people pause there before turning back. */
  through: boolean;
  /** Index of the point where a zebra crossing starts; it ends at the next point. */
  crossing?: number;
  pupils?: boolean;
};

const FAR = 50;
const PAVE = 0.18;

/** Along one arm's pavement, round the corner, and off along the next. */
function corner(inner: number, radius: number, y: number): Route["points"] {
  const start = Math.asin(inner / radius);
  const bend = Array.from({ length: 9 }, (_, i): [number, number, number] => {
    const a = start + ((Math.PI / 2 - 2 * start) * i) / 8;
    return [Math.sin(a) * radius, 0.06, Math.cos(a) * radius];
  });
  return [[inner, y, FAR], ...bend, [FAR, y, inner]];
}
const turns = (points: Route["points"]): Route[] =>
  [0, 1, 2, 3].map((q) => ({
    weight: 1,
    through: true,
    points: points.map(([x, y, z]): [number, number, number] => (q === 0 ? [x, y, z] : q === 1 ? [z, y, -x] : q === 2 ? [-x, y, -z] : [-z, y, x])),
  }));

const walk = (line: [number, number][]): Route["points"] => line.map(([x, z]) => [x, PAVE, z]);

const ROUTES: Record<number, Route[]> = {
  1: [
    { weight: 2, through: true, points: [[-FAR, PAVE, 7.2], [FAR, PAVE, 7.2]] },
    { weight: 2, through: true, points: [[-FAR, PAVE, -7.2], [FAR, PAVE, -7.2]] },
    // To school over the zebra crossing.
    { weight: 2, through: false, pupils: true, crossing: 1, points: [[-34, PAVE, 7.3], [-6, PAVE, 7], [-6, PAVE, -7], [-6, 0.1, -10.5], [-3, 0.14, -13], [2, 0.14, -16]] },
    { weight: 1.5, through: false, pupils: true, crossing: 1, points: [[20, PAVE, 7.3], [-6, PAVE, 7], [-6, PAVE, -7], [-6, 0.1, -10.5], [-8, 0.14, -15]] },
    { weight: 1, through: false, pupils: true, points: [[-9, 0.14, -12], [0, 0.14, -12.5], [1, 0.14, -16.5], [-8, 0.14, -16.5]] },
  ],
  2: [
    // Round the two campus corners, and past the houses up to Jalan Kopi.
    { weight: 2, through: true, points: walk(WALKS.west) },
    { weight: 2, through: true, points: walk(WALKS.east) },
    { weight: 2, through: false, points: [[-FAR, PAVE, 9.1], [KOPI - 2, PAVE, 9.1]] },
    { weight: 1, through: false, points: [[FAR, PAVE, 9.1], [KOPI + 2, PAVE, 9.1]] },
  ],
  3: turns(corner(7.3, 13.4, 0.04)),
};

/** The zebra crossing in front of the school (drawn in decor.ts): its middle and half its width. */
export const ZEBRA: Record<number, { x: number; half: number }> = { 1: { x: -6, half: 1.3 } };

export type Person = {
  route: Route;
  /** Distance of every route point from its start. */
  marks: number[];
  s: number;
  way: 1 | -1;
  pace: number;
  side: number;
  pause: number;
  waiting: number;
  /** Step cycle in radians, and how far the limbs swing (0 standing, 1 walking). */
  step: number;
  swing: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  pupil: boolean;
  look: number;
};

const CROSSING_PACE = 2;

export class People {
  readonly list: Person[] = [];
  private held = 0;
  private holdFor = 0;
  private rest = 4;
  private readonly traffic: Traffic;

  constructor(traffic: Traffic, count: number) {
    this.traffic = traffic;
    const routes = ROUTES[traffic.site.id];
    const all = routes.reduce((sum, r) => sum + r.weight, 0);
    for (let i = 0; i < count; i++) {
      let pick = ((i + 0.5) / count) * all;
      const route = routes.find((r) => (pick -= r.weight) <= 0) ?? routes[0];
      const marks = [0];
      route.points.forEach((p, k) => {
        if (k) marks.push(marks[k - 1] + Math.hypot(p[0] - route.points[k - 1][0], p[2] - route.points[k - 1][2]));
      });
      const person: Person = {
        route, marks,
        s: Math.random() * marks[marks.length - 1],
        way: Math.random() < 0.5 ? 1 : -1,
        pace: 0.8 + Math.random() * 0.45,
        side: (Math.random() - 0.5) * (route.pupils ? 1.1 : 0.5),
        pause: 0, waiting: 0, step: Math.random() * 6, swing: 1,
        x: 0, y: 0, z: 0, angle: 0,
        pupil: Boolean(route.pupils) && Math.random() < 0.8,
        look: Math.floor(Math.random() * 1000),
      };
      // Nobody starts in the middle of the road.
      if (this.crossingOf(person, person.s)) person.s = 0;
      this.place(person, 1);
      this.list.push(person);
    }
  }

  private crossingOf(p: Person, s: number): boolean {
    const c = p.route.crossing;
    return c !== undefined && s > p.marks[c] && s < p.marks[c + 1];
  }

  private place(p: Person, blend: number) {
    let i = 1;
    while (i < p.marks.length - 1 && p.marks[i] < p.s) i++;
    const [a, b] = [p.route.points[i - 1], p.route.points[i]];
    const t = (p.s - p.marks[i - 1]) / (p.marks[i] - p.marks[i - 1]);
    const len = p.marks[i] - p.marks[i - 1];
    const [dx, dz] = [((b[0] - a[0]) / len) * p.way, ((b[2] - a[2]) / len) * p.way];
    // On the road surface while crossing, not at pavement height.
    p.y = this.crossingOf(p, p.s) ? 0.08 : a[1] + (b[1] - a[1]) * t;
    const goal = Math.atan2(-dz, dx);
    const turn = Math.atan2(Math.sin(goal - p.angle), Math.cos(goal - p.angle));
    p.angle += turn * blend;
    // Sideways from the direction faced, so a corner is rounded instead of jumped.
    p.x = a[0] + (b[0] - a[0]) * t - Math.sin(p.angle) * p.side;
    p.z = a[2] + (b[2] - a[2]) * t - Math.cos(p.angle) * p.side;
  }

  /** Cars stop when someone has waited a moment, and go on when the last person is across. */
  private crossing(dt: number): boolean {
    const zebra = this.traffic.zebra;
    if (!zebra) return false;
    const crossing = this.list.some((p) => this.crossingOf(p, p.s));
    if (!this.traffic.holding) {
      this.rest -= dt;
      if (this.rest <= 0 && this.list.some((p) => p.waiting > 1.5)) {
        this.traffic.holding = true;
        this.held = this.holdFor = 0;
      }
      return false;
    }
    // Nobody on the crossing, not even standing in a queue, and nobody still rolling towards it.
    const clear = !this.traffic.vehicles.some((v) => {
      const away = Math.abs(v.x - zebra.x) - zebra.half - SPEC[v.kind].l / 2;
      return away < 0.3 || (away < 2.8 && v.speed > 0.4);
    });
    // People may start for 3.5 seconds from when the road is free; give up if a queue never clears.
    if (clear) this.held += dt;
    this.holdFor += dt;
    if (!crossing && (this.held > 3.5 || this.holdFor > 14)) {
      this.traffic.holding = false;
      this.rest = 26;
    }
    // Latecomers wait for the next turn.
    return clear && this.held < 3.5;
  }

  step(dt: number) {
    const go = this.crossing(dt);
    for (const p of this.list) {
      const end = p.marks[p.marks.length - 1];
      const onRoad = this.crossingOf(p, p.s);
      let pace = onRoad ? CROSSING_PACE : p.pace;
      if (p.pause > 0) {
        p.pause -= dt;
        pace = 0;
      }
      const next = p.s + p.way * pace * dt;
      if (!onRoad && this.crossingOf(p, next) && !go) {
        p.waiting += dt;
        pace = 0;
      } else if (pace > 0) {
        p.waiting = 0;
        p.s = next;
        if (p.s <= 0 || p.s >= end) {
          p.s = Math.min(end, Math.max(0, p.s));
          p.way = p.way === 1 ? -1 : 1;
          if (!p.route.through) p.pause = 1 + Math.random() * 4;
        }
      }
      p.swing += ((pace > 0 ? 1 : 0) - p.swing) * Math.min(1, dt * 8);
      p.step += pace * dt * (p.pupil ? 8.5 : 6.5);
      this.place(p, Math.min(1, dt * 6));
    }
  }
}
