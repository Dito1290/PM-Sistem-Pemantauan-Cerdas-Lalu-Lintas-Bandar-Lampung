import { ApiError, currentToken, notifyUnauthorized, request } from "./client";
import type { Anomaly, AnomalyEvent, Api, Camera, DailyStat, Detection, DetectionEvent, HourlyStat, LoginResult, Summary, User } from "./types";

/** The real backend, reached through the Vite proxy at /api (see vite.config.ts). */
export const httpApi: Api = {
  login: (username, password) =>
    request<LoginResult>("/api/auth/login", { method: "POST", body: { username, password }, anonymous: true }),
  logout: async () => {
    await request("/api/auth/logout", { method: "POST" });
  },
  me: () => request<User>("/api/auth/me"),

  summary: () => request<Summary>("/api/stats/summary"),
  cameras: () => request<Camera[]>("/api/cameras"),
  camera: (id) => request<Camera>(`/api/cameras/${id}`),
  createCamera: (input) => request<Camera>("/api/cameras", { method: "POST", body: input }),
  updateCamera: (id, patch) => request<Camera>(`/api/cameras/${id}`, { method: "PUT", body: patch }),
  deleteCamera: async (id) => {
    await request(`/api/cameras/${id}`, { method: "DELETE" });
  },

  hourly: (id, from, to) =>
    request<HourlyStat[]>(`/api/cameras/${id}/stats/hourly`, {
      query: { from: from.toISOString(), to: to.toISOString() },
    }),
  daily: (id, from, to) => request<DailyStat[]>(`/api/cameras/${id}/stats/daily`, { query: { from, to } }),
  detections: (id, perPage) =>
    request<Detection[]>(`/api/cameras/${id}/detections`, { query: { per_page: perPage, order: "desc" } }),

  anomalies: (query) => request<Anomaly[]>("/api/anomalies", { query: { ...query, per_page: 100 } }),
  reviewAnomaly: (id, verdict, note) =>
    request<Anomaly>(`/api/anomalies/${id}/review`, { method: "POST", body: { verdict, note: note || null } }),
  anomalyPhoto: async (id) => {
    const token = currentToken();
    const response = await fetch(`/api/anomalies/${id}/photo`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (response.status === 401 && token) notifyUnauthorized("invalid_token");
    if (!response.ok) throw new ApiError(response.status, "photo_unavailable", "Foto tidak tersedia.");
    return response.blob();
  },

  openDetectionStream(token, { onEvent, onConnection, onAnomaly }) {
    // EventSource cannot send headers, so this endpoint takes the token in the query.
    const source = new EventSource(`/api/stream/detections?access_token=${encodeURIComponent(token)}`);
    onConnection("connecting");
    source.addEventListener("ready", () => onConnection("open"));
    source.addEventListener("detection", (message) => {
      try {
        onEvent(JSON.parse((message as MessageEvent<string>).data) as DetectionEvent);
      } catch {
        // A malformed frame is skipped; the next one replaces it within 0.2 s.
      }
    });
    source.addEventListener("anomaly", (message) => {
      try {
        onAnomaly?.(JSON.parse((message as MessageEvent<string>).data) as AnomalyEvent);
      } catch {
        // Malformed event: the list refetches on its own timer anyway.
      }
    });
    source.onerror = () => onConnection(source.readyState === EventSource.CLOSED ? "closed" : "reconnecting");
    return () => source.close();
  },
};
