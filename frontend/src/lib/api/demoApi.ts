import { demoFrame } from "../demoMedia";
import { ApiError, currentToken, notifyUnauthorized } from "./client";
import type {
  Aggregate,
  Anomaly,
  AnomalyEvent,
  AnomalyType,
  Api,
  Camera,
  CameraInput,
  DailyStat,
  Detection,
  FrameCounts,
  HourlyStat,
  Summary,
  User,
  Volume,
} from "./types";

/*
 * Demo mode (`npm run dev:demo`): the same Api, answered in the browser with
 * generated numbers, so the dashboard can be tried without Postgres, Redis or
 * the detector. Every screen shows a banner while it is on. Nothing here is
 * real data.
 */

const PASSWORD = "citysight";
const SESSION_SECONDS = 60 * 60;
const FRAMES_PER_HOUR = 5 * 3600;
const TZ_OFFSET_HOURS = 7; // Asia/Jakarta, no daylight saving

const USERS: User[] = [
  { id: 1, username: "admin", email: "admin@citysight.local", role: "admin", created_at: "2026-10-01T08:00:00+07:00" },
  { id: 2, username: "operator", email: "operator@citysight.local", role: "operator", created_at: "2026-10-01T08:00:00+07:00" },
];

type Mix = { car: number; motorcycle: number; bus: number; truck: number };

// Same three sites as the landing page (features/landing/data/cameras.ts).
const MIX: Record<number, Mix> = {
  1: { car: 12, motorcycle: 34, bus: 2, truck: 2 },
  2: { car: 18, motorcycle: 41, bus: 1, truck: 3 },
  3: { car: 14, motorcycle: 38, bus: 1, truck: 2 },
};
// Line names as in the backend's zones file; the direction is the usual way of the road.
const LINES: Record<number, [name: string, direction: "in" | "out"][]> = {
  1: [["Kiri", "in"], ["Kanan", "out"]],
  2: [["Masuk Unila", "in"], ["Keluar Unila", "out"]],
  3: [["Sisi Kanan", "in"], ["Sisi Kiri", "out"]],
};
const DEFAULT_MIX: Mix = { car: 10, motorcycle: 26, bus: 1, truck: 2 };

const created = "2026-10-20T09:00:00+07:00";
let cameras: (Camera & { stream_url: string })[] = [
  {
    id: 1, name: "Depan SD 2 Rajabasa", location: "Jl. Z.A. Pagar Alam, Rajabasa", latitude: -5.3673, longitude: 105.2325,
    status: "active", added_at: created, updated_at: created, stream_url: "https://stream.example/cctv_1/index.m3u8",
  },
  {
    id: 2, name: "Underpass Unila", location: "Jl. Z.A. Pagar Alam, Labuhan Ratu", latitude: -5.37176, longitude: 105.23925,
    status: "active", added_at: created, updated_at: created, stream_url: "https://stream.example/cctv_2/index.m3u8",
  },
  {
    id: 3, name: "Tugu Adipura", location: "Bundaran Gajah, Enggal", latitude: -5.42229, longitude: 105.2582,
    status: "active", added_at: created, updated_at: created, stream_url: "https://stream.example/cctv_3/index.m3u8",
  },
];
let nextId = 4;

const wait = (ms = 220 + Math.random() * 160) => new Promise((resolve) => setTimeout(resolve, ms));

/** Deterministic noise in [0, 1), so a chart does not change on every refetch. */
function noise(...seed: number[]): number {
  let h = 2166136261;
  for (const n of seed) h = Math.imul(h ^ Math.floor(n), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const wibHour = (date: Date) => (date.getUTCHours() + TZ_OFFSET_HOURS) % 24;
const bell = (x: number, mid: number, width: number) => Math.exp(-(((x - mid) / width) ** 2));

/** Share of peak traffic at a WIB hour: morning and evening rush, a softer midday. */
function trafficShare(hour: number): number {
  return 0.18 + 0.82 * Math.max(bell(hour, 7.2, 1.6), bell(hour, 17.2, 1.9), 0.62 * bell(hour, 12.5, 2.6));
}

function frame(cameraId: number, at: Date, jitter: number): FrameCounts {
  const mix = MIX[cameraId] ?? DEFAULT_MIX;
  const share = trafficShare(wibHour(at) + at.getUTCMinutes() / 60);
  const vary = (n: number, salt: number) => Math.max(0, Math.round(n * share * (0.72 + 0.56 * noise(cameraId, jitter, salt))));
  const counts = { car_count: vary(mix.car, 1), motorcycle_count: vary(mix.motorcycle, 2), bus_count: vary(mix.bus, 3), truck_count: vary(mix.truck, 4) };
  return { ...counts, total_vehicle: counts.car_count + counts.motorcycle_count + counts.bus_count + counts.truck_count };
}

const mixTotal = (id: number) => Object.values(MIX[id] ?? DEFAULT_MIX).reduce((a, b) => a + b, 0);

function hourAggregate(cameraId: number, hourStart: Date, frames: number): Aggregate {
  const avg = mixTotal(cameraId) * trafficShare(wibHour(hourStart)) * (0.88 + 0.24 * noise(cameraId, hourStart.getTime() / 36e5));
  return { avg_vehicle: Math.round(avg * 100) / 100, max_vehicle: Math.round(avg * 1.7 + 2), total_detections: frames };
}

const floorHour = (date: Date) => new Date(Math.floor(date.getTime() / 36e5) * 36e5);

function requireSession(): User {
  const token = currentToken();
  const [, username, expires] = token?.split(":") ?? [];
  const user = USERS.find((u) => u.username === username);
  if (!user) {
    notifyUnauthorized("invalid_token");
    throw new ApiError(401, "invalid_token", "Token tidak valid.");
  }
  if (Number(expires) * 1000 < Date.now()) {
    notifyUnauthorized("token_expired");
    throw new ApiError(401, "token_expired", "Sesi telah berakhir. Silakan masuk kembali.");
  }
  return user;
}

function requireAdmin() {
  if (requireSession().role !== "admin") {
    throw new ApiError(403, "forbidden", "Anda tidak memiliki hak akses untuk tindakan ini.");
  }
}

function findCamera(id: number) {
  const camera = cameras.find((c) => c.id === id);
  if (!camera) throw new ApiError(404, "not_found", `Kamera dengan id ${id} tidak ditemukan.`);
  return camera;
}

function view(camera: Camera & { stream_url: string }, admin: boolean): Camera {
  const { stream_url, ...rest } = camera;
  const now = new Date().toISOString();
  const state = camera.status === "active" ? "online" : "stopped";
  return {
    ...rest,
    ...(admin ? { stream_url } : {}),
    stream: { state, last_frame_at: state === "online" ? now : null, last_connected_at: created, last_error: null, last_error_at: null, last_inference_error: null },
  };
}

function validate(input: Partial<CameraInput>, ownId?: number) {
  const fields: { field: string; message: string }[] = [];
  if (input.name !== undefined && !input.name.trim()) fields.push({ field: "name", message: "Nama wajib diisi." });
  if (input.location !== undefined && !input.location.trim()) fields.push({ field: "location", message: "Lokasi wajib diisi." });
  if (input.stream_url !== undefined && !/^(rtsps?|https?):\/\/\S+$/i.test(input.stream_url)) {
    fields.push({ field: "stream_url", message: "Gunakan URL rtsp, rtsps, http, atau https." });
  }
  if (fields.length) throw new ApiError(422, "validation_error", "Input tidak valid.", fields);
  if (input.name && cameras.some((c) => c.id !== ownId && c.name.toLowerCase() === input.name!.trim().toLowerCase())) {
    throw new ApiError(409, "duplicate_name", "Nama kamera sudah digunakan.");
  }
  const activeOthers = cameras.filter((c) => c.status === "active" && c.id !== ownId).length;
  const wasActive = ownId !== undefined && findCamera(ownId).status === "active";
  if (input.status === "active" && !wasActive && activeOthers >= 3) {
    throw new ApiError(409, "active_camera_limit", "Maksimal 3 kamera aktif. Nonaktifkan kamera lain terlebih dahulu.");
  }
}

// Anomalies: a few seeded indications, and a new one now and then on the live feed.
const ANOMALY_TEXT: Record<AnomalyType, (camera: string) => string> = {
  high_density: (c) => `Kepadatan tidak wajar di ${c}: 3 menit berturut-turut jauh di atas kebiasaan jam ini.`,
  camera_offline: (c) => `Kamera ${c} tidak mengirim gambar selama 5 menit.`,
  stopped_vehicle: (c) => `Kendaraan berhenti tidak wajar di ${c}: 1 mobil diam sekitar 2 menit di lajur sementara lalu lintas bergerak.`,
  people_on_road: (c) => `Orang di badan jalan di ${c}: 4 orang berada di lajur jalan selama sekitar 35 detik.`,
};
let nextAnomalyId = 105;
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
function makeAnomaly(id: number, cameraId: number, type: AnomalyType, startedMin: number, endedMin: number | null): Anomaly {
  const name = cameras.find((c) => c.id === cameraId)?.name ?? `Kamera ${cameraId}`;
  return {
    id, camera_id: cameraId, camera_name: name, type,
    status: endedMin === null ? "active" : "ended",
    started_at: ago(startedMin), ended_at: endedMin === null ? null : ago(endedMin),
    message: ANOMALY_TEXT[type](name), details: {},
    photo_url: type === "camera_offline" ? null : `/api/anomalies/${id}/photo`, review: null,
  };
}
let anomalies: Anomaly[] = [
  makeAnomaly(104, 2, "people_on_road", 3, null),
  makeAnomaly(103, 1, "stopped_vehicle", 9, null),
  { ...makeAnomaly(102, 3, "high_density", 95, 70), review: { verdict: "true", note: "Antrean lampu merah", by: "operator", at: ago(68) } },
  makeAnomaly(101, 1, "camera_offline", 240, 225),
];
let anomalyListener: ((event: AnomalyEvent) => void) | null = null;

export const demoApi: Api = {
  async login(username, password) {
    await wait(420);
    const user = USERS.find((u) => u.username === username.trim().toLowerCase() || u.email === username.trim().toLowerCase());
    if (!user || password !== PASSWORD) throw new ApiError(401, "invalid_credentials", "Nama pengguna atau kata sandi salah.");
    const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
    return { access_token: `demo:${user.username}:${expires}`, token_type: "Bearer", expires_in: SESSION_SECONDS, user };
  },
  async logout() {
    await wait(120);
  },
  async me() {
    await wait(120);
    return requireSession();
  },

  async summary(): Promise<Summary> {
    await wait();
    requireSession();
    const now = new Date();
    const perCamera = cameras.map((camera) => {
      const active = camera.status === "active";
      const latest = active ? { ...frame(camera.id, now, now.getTime() / 1000), timestamp: now.toISOString() } : null;
      return {
        id: camera.id, name: camera.name, location: camera.location, latitude: camera.latitude, longitude: camera.longitude,
        status: camera.status, stream_state: active ? ("online" as const) : ("stopped" as const),
        latest_detection: latest,
        last_hour: active ? hourAggregate(camera.id, floorHour(now), FRAMES_PER_HOUR) : null,
        last_24h: active ? { ...hourAggregate(camera.id, new Date(now.getTime() - 12 * 36e5), FRAMES_PER_HOUR * 24) } : null,
      };
    });
    const sum = (key: keyof FrameCounts) => perCamera.reduce((total, c) => total + (c.latest_detection?.[key] ?? 0), 0);
    const active = cameras.filter((c) => c.status === "active").length;
    return {
      generated_at: now.toISOString(),
      cameras: { total: cameras.length, active, inactive: cameras.length - active, online: active, max_active: 3 },
      current_vehicles: {
        car_count: sum("car_count"), motorcycle_count: sum("motorcycle_count"), bus_count: sum("bus_count"),
        truck_count: sum("truck_count"), total_vehicle: sum("total_vehicle"),
      },
      per_camera: perCamera,
    };
  },

  async cameras() {
    await wait();
    const admin = requireSession().role === "admin";
    return cameras.map((c) => view(c, admin));
  },
  async camera(id) {
    await wait();
    const admin = requireSession().role === "admin";
    return view(findCamera(id), admin);
  },
  async createCamera(input) {
    await wait();
    requireAdmin();
    validate(input);
    const stamp = new Date().toISOString();
    const camera = { ...input, name: input.name.trim(), location: input.location.trim(), id: nextId++, added_at: stamp, updated_at: stamp };
    cameras = [...cameras, camera];
    return view(camera, true);
  },
  async updateCamera(id, patch) {
    await wait();
    requireAdmin();
    validate(patch, id);
    const updated = { ...findCamera(id), ...patch, updated_at: new Date().toISOString() };
    cameras = cameras.map((c) => (c.id === id ? updated : c));
    return view(updated, true);
  },
  async deleteCamera(id) {
    await wait();
    requireAdmin();
    findCamera(id);
    cameras = cameras.filter((c) => c.id !== id);
  },

  async hourly(id, from, to): Promise<HourlyStat[]> {
    await wait();
    requireSession();
    findCamera(id);
    const rows: HourlyStat[] = [];
    // No rows for hours that have not started yet, as on the real backend.
    for (let t = floorHour(from).getTime(); t <= Math.min(to.getTime(), Date.now()); t += 36e5) {
      const start = new Date(t);
      // The newest hour is still filling up.
      const frames = t + 36e5 > Date.now() ? Math.round(((Date.now() - t) / 36e5) * FRAMES_PER_HOUR) : FRAMES_PER_HOUR;
      rows.push({ camera_id: id, hour_bucket: start.toISOString(), ...hourAggregate(id, start, frames) });
    }
    return rows;
  },
  async daily(id, from, to): Promise<DailyStat[]> {
    await wait();
    requireSession();
    findCamera(id);
    const rows: DailyStat[] = [];
    const today = new Date(Date.now() + TZ_OFFSET_HOURS * 36e5).toISOString().slice(0, 10);
    for (let day = new Date(`${from}T00:00:00Z`); day.toISOString().slice(0, 10) <= to; day = new Date(day.getTime() + 864e5)) {
      const date = day.toISOString().slice(0, 10);
      const hours = date === today ? wibHour(new Date()) + 1 : 24;
      let sum = 0;
      for (let h = 0; h < hours; h++) sum += trafficShare(h);
      const scale = mixTotal(id) * (0.9 + 0.2 * noise(id, day.getTime() / 864e5));
      rows.push({
        date,
        avg_vehicle: Math.round((scale * sum * 100) / hours) / 100,
        max_vehicle: Math.round(scale * 1.75 + 3),
        total_detections: hours * FRAMES_PER_HOUR,
        hours_with_data: hours,
      });
    }
    return rows;
  },
  async volume(id, from, to): Promise<Volume> {
    await wait();
    requireSession();
    findCamera(id);
    const lines = LINES[id] ?? [];
    const volume: Volume = { lines: lines.map(([name]) => ({ name, line_ids: [name] })), hourly: [] };
    for (let t = floorHour(from).getTime(); t <= Math.min(to.getTime(), Date.now()); t += 36e5) {
      const elapsed = Math.min(1, (Date.now() - t) / 36e5);
      lines.forEach(([line, direction], i) => {
        const scale = trafficShare(wibHour(new Date(t))) * (0.85 + 0.3 * noise(id + i, t / 36e5)) * 22 * elapsed;
        const mix = MIX[id] ?? DEFAULT_MIX;
        const row = {
          car: Math.round(mix.car * scale), motorcycle: Math.round(mix.motorcycle * scale),
          bus: Math.round(mix.bus * scale), truck: Math.round(mix.truck * scale),
        };
        volume.hourly.push({
          hour_bucket: new Date(t).toISOString(), line, direction, ...row,
          total: row.car + row.motorcycle + row.bus + row.truck,
        });
      });
    }
    return volume;
  },
  async detections(id, perPage): Promise<Detection[]> {
    await wait();
    requireSession();
    if (findCamera(id).status !== "active") return [];
    const now = Date.now();
    return Array.from({ length: perPage }, (_, i) => {
      const at = new Date(now - i * 200);
      return { id: now - i, camera_id: id, timestamp: at.toISOString(), ...frame(id, at, at.getTime() / 200) };
    });
  },

  async anomalies(filter) {
    await wait();
    requireSession();
    const rows = anomalies.filter(
      (a) =>
        (!filter.status || a.status === filter.status) &&
        (!filter.camera_id || a.camera_id === filter.camera_id) &&
        (!filter.type || a.type === filter.type) &&
        (!filter.review || (filter.review === "pending" ? a.review === null : a.review?.verdict === filter.review)),
    );
    const start = (filter.page - 1) * filter.per_page;
    return {
      data: rows.slice(start, start + filter.per_page),
      meta: { page: filter.page, per_page: filter.per_page, total: rows.length, pages: Math.ceil(rows.length / filter.per_page) },
    };
  },
  async reviewAnomaly(id, verdict, note) {
    await wait();
    const user = requireSession();
    const found = anomalies.find((a) => a.id === id);
    if (!found) throw new ApiError(404, "not_found", "Anomali tidak ditemukan.");
    const updated: Anomaly = { ...found, review: { verdict, note: note || null, by: user.username, at: new Date().toISOString() } };
    anomalies = anomalies.map((a) => (a.id === id ? updated : a));
    anomalyListener?.({ ...updated, change: "reviewed" });
    return updated;
  },
  async reviewSummary() {
    await wait();
    requireSession();
    return cameras.flatMap((camera) => {
      const mine = anomalies.filter((a) => a.camera_id === camera.id);
      const types = [...new Set(mine.map((a) => a.type))];
      return types.map((type) => {
        const alerts = mine.filter((a) => a.type === type);
        const reviewed = alerts.filter((a) => a.review).length;
        const correct = alerts.filter((a) => a.review?.verdict === "true").length;
        return { camera_id: camera.id, camera_name: camera.name, type, alerts: alerts.length, reviewed, correct, precision: reviewed ? correct / reviewed : null };
      });
    });
  },
  async anomalyPhoto(path) {
    await wait();
    requireSession();
    const found = anomalies.find((a) => a.photo_url === path);
    if (!found) throw new ApiError(404, "not_found", "Foto anomali tidak tersedia.");
    return (await fetch(demoFrame(found.camera_id))).blob();
  },


  openDetectionStream(_token, { onEvent, onConnection, onAnomaly }) {
    anomalyListener = onAnomaly ?? null;
    // A new indication every 75 seconds, so the alert flow can be seen in a demo.
    const raise = setInterval(() => {
      const active = cameras.filter((c) => c.status === "active");
      if (!active.length) return;
      const camera = active[Math.floor(Math.random() * active.length)];
      const types: AnomalyType[] = ["high_density", "stopped_vehicle", "people_on_road"];
      const fresh = makeAnomaly(nextAnomalyId++, camera.id, types[Math.floor(Math.random() * types.length)], 0, null);
      anomalies = [fresh, ...anomalies];
      onAnomaly?.({ ...fresh, change: "started" });
    }, 75_000);
    onConnection("connecting");
    const ready = setTimeout(() => onConnection("open"), 400);
    const tick = setInterval(() => {
      const now = new Date();
      for (const camera of cameras) {
        if (camera.status !== "active") continue;
        onEvent({ camera_id: camera.id, timestamp: now.toISOString(), ...frame(camera.id, now, now.getTime() / 1000) });
      }
    }, 1000);
    return () => {
      clearTimeout(ready);
      clearInterval(tick);
      clearInterval(raise);
      anomalyListener = null;
    };
  },
};
