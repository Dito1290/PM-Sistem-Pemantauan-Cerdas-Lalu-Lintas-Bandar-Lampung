import type { AnomalyType } from "@/lib/api";

export const ANOMALY_LABEL: Record<AnomalyType, string> = {
  high_density: "Kepadatan tidak wajar",
  camera_offline: "Kamera tidak mengirim gambar",
  stopped_vehicle: "Kendaraan berhenti",
  people_on_road: "Orang di badan jalan",
};
