import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type AnomalyFilter } from "@/lib/api";
import { wibDay } from "@/lib/format";

/** One place for every query key, so a mutation knows what to refresh. */
export const keys = {
  summary: ["summary"] as const,
  cameras: ["cameras"] as const,
  camera: (id: number) => ["camera", id] as const,
  hourly: (id: number) => ["hourly", id] as const,
  daily: (id: number) => ["daily", id] as const,
  volume: (id: number) => ["volume", id] as const,
  detections: (id: number) => ["detections", id] as const,
  anomalies: ["anomalies"] as const,
};

const MINUTE = 60_000;

/** Camera ids come from the URL; never ask the server about a malformed one. */
const isCameraId = (id: number) => Number.isInteger(id) && id > 0;

export const useSummary = () => useQuery({ queryKey: keys.summary, queryFn: api.summary, refetchInterval: MINUTE });

export const useCameras = () => useQuery({ queryKey: keys.cameras, queryFn: api.cameras });

export const useCamera = (id: number) =>
  useQuery({ queryKey: keys.camera(id), queryFn: () => api.camera(id), enabled: isCameraId(id), refetchInterval: 5_000 });

/** The current hour and the 23 before it. */
export function lastDayWindow(now = Date.now()) {
  const end = Math.floor(now / 36e5) * 36e5;
  return { from: new Date(end - 23 * 36e5), to: new Date(now) };
}

export const useHourly = (id: number) =>
  useQuery({
    queryKey: keys.hourly(id),
    enabled: isCameraId(id),
    queryFn: () => {
      const { from, to } = lastDayWindow();
      return api.hourly(id, from, to);
    },
    refetchInterval: 5 * MINUTE,
  });

export const useDaily = (id: number) =>
  useQuery({
    queryKey: keys.daily(id),
    enabled: isCameraId(id),
    queryFn: () => api.daily(id, wibDay(-6), wibDay(0)),
    refetchInterval: 15 * MINUTE,
  });

export const useVolume = (id: number) =>
  useQuery({
    queryKey: keys.volume(id),
    enabled: isCameraId(id),
    queryFn: () => {
      const { from, to } = lastDayWindow();
      return api.volume(id, from, to);
    },
    refetchInterval: MINUTE,
  });

export const useDetections = (id: number) =>
  useQuery({
    queryKey: keys.detections(id),
    queryFn: () => api.detections(id, 20),
    enabled: isCameraId(id),
    refetchInterval: 10_000,
  });

/** Anomaly indications; the live feed also refreshes them the moment one starts, ends or is reviewed. */
export const useAnomalies = (filter: AnomalyFilter) =>
  useQuery({ queryKey: [...keys.anomalies, filter], queryFn: () => api.anomalies(filter), refetchInterval: 30_000 });

/** After a camera changes, refresh everything that lists or describes cameras. */
export function useRefreshCameras() {
  const queryClient = useQueryClient();
  return (id?: number) => {
    queryClient.invalidateQueries({ queryKey: keys.cameras });
    queryClient.invalidateQueries({ queryKey: keys.summary });
    if (id !== undefined) queryClient.invalidateQueries({ queryKey: keys.camera(id) });
  };
}
