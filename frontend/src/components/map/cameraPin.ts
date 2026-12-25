import L from "leaflet";
import { SIGER_SMALL, SIGER_VIEWBOX } from "@/components/siger/sigerPath";

/** A camera on the map is a small Siger; the selected one is larger and drawn on top. */
export function cameraPin(active: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [30, 18],
    iconAnchor: [15, 18],
    html: `<svg class="camera-pin" data-active="${active}" viewBox="${SIGER_VIEWBOX}" width="30" height="18" fill="currentColor" aria-hidden="true"><path d="${SIGER_SMALL}"/></svg>`,
  });
}

export const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
