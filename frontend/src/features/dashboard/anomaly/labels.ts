import type { AnomalyType } from "@/lib/api";

export const ANOMALY_LABELS: Record<AnomalyType, string> = {
  high_density: "Kepadatan tidak wajar",
  camera_offline: "Kamera tidak mengirim gambar",
  stopped_vehicle: "Kendaraan berhenti tidak wajar",
  people_on_road: "Orang di badan jalan",
};
