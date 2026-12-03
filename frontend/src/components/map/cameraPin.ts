import L from "leaflet";
import { SIGER_HEIGHT, SIGER_WIDTH, sigerPath } from "@/components/siger/sigerPath";

/** A camera on the map is a small Siger; the selected one is larger and drawn on top. */
export function cameraPin(active: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [30, 18],
    iconAnchor: [15, 18],
    html: `<svg class="camera-pin" data-active="${active}" viewBox="0 0 ${SIGER_WIDTH} ${SIGER_HEIGHT}" width="30" height="18" fill="currentColor" aria-hidden="true"><path d="${sigerPath}"/></svg>`,
  });
}

export const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
