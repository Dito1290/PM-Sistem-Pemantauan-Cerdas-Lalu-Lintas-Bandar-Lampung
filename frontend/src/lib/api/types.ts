/**
 * Shapes returned by the CitySight backend (backend/citysight). Field names
 * mirror the JSON exactly; see services/serializers.py and api/*.py there.
 */

export type Role = "admin" | "operator";

export type User = {
  id: number;
  username: string;
  email: string;
  role: Role;
  created_at: string;
};

export type LoginResult = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  user: User;
};

export type CameraStatus = "active" | "inactive";

export type StreamStateName = "connecting" | "online" | "reconnecting" | "stopped" | "offline" | "unknown";

export type StreamState = {
  state: StreamStateName;
  last_frame_at: string | null;
  last_connected_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  last_inference_error: string | null;
};

export type Camera = {
  id: number;
  name: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  status: CameraStatus;
  added_at: string;
  updated_at: string;
  /** Only sent to admins: stream URLs may embed access tokens. */
  stream_url?: string;
  stream?: StreamState;
};

export type CameraInput = {
  name: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  stream_url: string;
  status: CameraStatus;
};

/** Counts of one frame. The backend counts per frame, not unique vehicles. */
export type FrameCounts = {
  car_count: number;
  motorcycle_count: number;
  bus_count: number;
  truck_count: number;
  total_vehicle: number;
};

export type Detection = FrameCounts & { id: number; camera_id: number; timestamp: string };

/** Payload of each `detection` event on GET /api/stream/detections. */
export type DetectionEvent = FrameCounts & { camera_id: number; timestamp: string };

export type Aggregate = { avg_vehicle: number; max_vehicle: number; total_detections: number };

export type SummaryCamera = {
  id: number;
  name: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  status: CameraStatus;
  stream_state: StreamStateName;
  latest_detection: (FrameCounts & { timestamp: string }) | null;
  last_hour: Aggregate | null;
  last_24h: Aggregate | null;
};

export type Summary = {
  generated_at: string;
  cameras: { total: number; active: number; inactive: number; online: number; max_active: number };
  current_vehicles: FrameCounts;
  per_camera: SummaryCamera[];
};

export type HourlyStat = {
  camera_id: number;
  hour_bucket: string;
  avg_vehicle: number;
  max_vehicle: number;
  total_detections: number;
};

export type DailyStat = {
  date: string;
  avg_vehicle: number;
  max_vehicle: number;
  total_detections: number;
  hours_with_data: number;
};

/** GET /api/cameras/:id/stats/volume: vehicles that crossed a counting line, each counted once per line. */
export type VolumeRow = {
  hour_bucket: string;
  line: string;
  direction: "in" | "out";
  car: number;
  motorcycle: number;
  bus: number;
  truck: number;
  total: number;
};

export type Volume = { lines: { name: string; line_ids: string[] }[]; hourly: VolumeRow[] };

export type AnomalyType = "high_density" | "camera_offline" | "stopped_vehicle" | "people_on_road";

export type Verdict = "true" | "false";

export type AnomalyReview = { verdict: Verdict; note: string | null; by: string; at: string };

/** GET /api/anomalies. Every alert is an indication for an operator to check, not a confirmed event. */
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
  /** Needs the login header, so fetch it with api.anomalyPhoto(). */
  photo_url: string | null;
  review: AnomalyReview | null;
};

export type AnomalyFilter = {
  status?: "active" | "ended";
  camera_id?: number;
  type?: AnomalyType;
  review?: "pending" | Verdict;
  page: number;
  per_page: number;
};

export type PageMeta = { page: number; per_page: number; total: number; pages: number };

/** GET /api/anomalies/review-summary: operator verdicts per camera and type, last 30 days. */
export type ReviewSummaryRow = {
  camera_id: number;
  camera_name: string;
  type: AnomalyType;
  alerts: number;
  reviewed: number;
  correct: number;
  precision: number | null;
};

/** Payload of each `anomaly` event on the live feed. */
export type AnomalyEvent = Anomaly & { change: "started" | "ended" | "reviewed" };

export type FieldError = { field: string | null; message: string };

export type StreamConnection = "connecting" | "open" | "reconnecting" | "closed";

export type StreamHandlers = {
  onEvent: (event: DetectionEvent) => void;
  onConnection: (state: StreamConnection) => void;
  onAnomaly?: (event: AnomalyEvent) => void;
};

/** Everything the screens need from the server. Implemented by the real client and the demo. */
export type Api = {
  login(username: string, password: string): Promise<LoginResult>;
  logout(): Promise<void>;
  me(): Promise<User>;
  summary(): Promise<Summary>;
  cameras(): Promise<Camera[]>;
  camera(id: number): Promise<Camera>;
  createCamera(input: CameraInput): Promise<Camera>;
  updateCamera(id: number, patch: Partial<CameraInput>): Promise<Camera>;
  deleteCamera(id: number): Promise<void>;
  hourly(id: number, from: Date, to: Date): Promise<HourlyStat[]>;
  daily(id: number, from: string, to: string): Promise<DailyStat[]>;
  volume(id: number, from: Date, to: Date): Promise<Volume>;
  detections(id: number, perPage: number): Promise<Detection[]>;
  anomalies(filter: AnomalyFilter): Promise<{ data: Anomaly[]; meta: PageMeta }>;
  reviewAnomaly(id: number, verdict: Verdict, note: string | null): Promise<Anomaly>;
  reviewSummary(): Promise<ReviewSummaryRow[]>;
  anomalyPhoto(path: string): Promise<Blob>;
  /** Opens the live feed; returns a function that closes it. */
  openDetectionStream(token: string, handlers: StreamHandlers): () => void;
};
