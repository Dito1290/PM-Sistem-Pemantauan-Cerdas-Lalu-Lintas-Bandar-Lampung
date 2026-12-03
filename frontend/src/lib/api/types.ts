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

export type AnomalyType = "high_density" | "camera_offline" | "stopped_vehicle" | "people_on_road";

export type Verdict = "true" | "false";

/** An indication for the operator, not a certain event (GET /api/anomalies, docs/API_ANOMALI.md). */
export type Anomaly = {
  id: number;
  camera_id: number;
  camera_name: string | null;
  type: AnomalyType;
  status: "active" | "ended";
  started_at: string;
  ended_at: string | null;
  message: string;
  details: Record<string, unknown> | null;
  photo_url: string | null;
  review: { verdict: Verdict; note: string | null; by: string; at: string } | null;
};

/** Payload of each `anomaly` event on the live feed. */
export type AnomalyEvent = Anomaly & { change: "started" | "ended" | "reviewed" };

export type AnomalyQuery = {
  status?: "active" | "ended";
  review?: "pending" | Verdict;
  type?: AnomalyType;
  camera_id?: number;
};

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
  detections(id: number, perPage: number): Promise<Detection[]>;
  anomalies(query: AnomalyQuery): Promise<Anomaly[]>;
  reviewAnomaly(id: number, verdict: Verdict, note: string | null): Promise<Anomaly>;
  /** The JPEG taken when the indication started; needs the login header, so it comes back as a Blob. */
  anomalyPhoto(id: number): Promise<Blob>;
  /** Opens the live feed; returns a function that closes it. */
  openDetectionStream(token: string, handlers: StreamHandlers): () => void;
};
