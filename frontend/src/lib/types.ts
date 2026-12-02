/** Shapes returned by the backend (see backend/citysight/services/serializers.py). */

export type Counts = {
  car_count: number;
  motorcycle_count: number;
  bus_count: number;
  truck_count: number;
  total_vehicle: number;
};

export type Detection = Counts & { id: number; camera_id: number; timestamp: string };

/** SSE `event: detection`. `stored` is false for frames shown live but not saved. */
export type DetectionEvent = Counts & { camera_id: number; timestamp: string; stored: boolean };

export type StreamState = "connecting" | "online" | "reconnecting" | "offline" | "stopped" | "unknown";

export type Camera = {
  id: number;
  name: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  status: "active" | "inactive";
  added_at: string;
  updated_at: string;
  stream_url?: string; // admins only
  stream?: { state: StreamState; last_frame_at: string | null; last_error: string | null };
};

export type Aggregate = { avg_vehicle: number; max_vehicle: number; total_detections: number };

export type Summary = {
  generated_at: string;
  cameras: { total: number; active: number; inactive: number; online: number; max_active: number };
  current_vehicles: Counts;
  per_camera: {
    id: number;
    name: string;
    location: string;
    status: "active" | "inactive";
    stream_state: StreamState;
    latest_detection: (Counts & { timestamp: string }) | null;
    last_hour: Aggregate | null;
    last_24h: Aggregate | null;
  }[];
};

export type HourlyStat = Aggregate & { camera_id: number; hour_bucket: string };
export type DailyStat = Aggregate & { date: string; hours_with_data: number };

export type AnomalyType = "high_density" | "camera_offline" | "stopped_vehicle" | "people_on_road";

export type Review = { verdict: "true" | "false"; note: string | null; by: string; at: string };

export type Anomaly = {
  id: number;
  camera_id: number;
  camera_name: string | null;
  type: AnomalyType;
  status: "active" | "ended";
  started_at: string;
  ended_at: string | null;
  message: string;
  details: Record<string, unknown>;
  photo_url: string | null;
  review: Review | null;
};

export type AnomalyEvent = Anomaly & { change: "started" | "ended" };

export type ReviewSummaryRow = {
  camera_id: number;
  camera_name: string;
  type: AnomalyType;
  alerts: number;
  reviewed: number;
  correct: number;
  precision: number | null;
};

export const ANOMALY_LABELS: Record<AnomalyType, string> = {
  high_density: "Kepadatan tidak wajar",
  camera_offline: "Kamera tidak mengirim gambar",
  stopped_vehicle: "Kendaraan berhenti tidak wajar",
  people_on_road: "Orang di badan jalan",
};

export const STREAM_LABELS: Record<StreamState, string> = {
  online: "Online",
  connecting: "Menyambung",
  reconnecting: "Menyambung ulang",
  offline: "Offline",
  stopped: "Berhenti",
  unknown: "Tidak diketahui",
};

export const VEHICLES = [
  { key: "car_count", label: "Mobil" },
  { key: "motorcycle_count", label: "Motor" },
  { key: "bus_count", label: "Bus" },
  { key: "truck_count", label: "Truk" },
] as const;
