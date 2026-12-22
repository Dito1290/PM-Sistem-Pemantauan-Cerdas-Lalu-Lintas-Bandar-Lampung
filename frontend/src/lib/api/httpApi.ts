import { request, requestBlob, requestWithMeta } from "./client";
import type { Anomaly, Api, Camera, DailyStat, Detection, DetectionEvent, HourlyStat, LoginResult, AnomalyEvent, PageMeta, ReviewSummaryRow, Summary, User, Volume } from "./types";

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
  volume: (id, from, to) =>
    request<Volume>(`/api/cameras/${id}/stats/volume`, {
      query: { from: from.toISOString(), to: to.toISOString() },
    }),
  detections: (id, perPage) =>
    request<Detection[]>(`/api/cameras/${id}/detections`, { query: { per_page: perPage, order: "desc" } }),

  anomalies: (filter) => requestWithMeta<Anomaly[], PageMeta>("/api/anomalies", { query: filter }),
  reviewAnomaly: (id, verdict, note) =>
    request<Anomaly>(`/api/anomalies/${id}/review`, { method: "POST", body: { verdict, note } }),
  reviewSummary: () => request<ReviewSummaryRow[]>("/api/anomalies/review-summary"),
  anomalyPhoto: (path) => requestBlob(path),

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
