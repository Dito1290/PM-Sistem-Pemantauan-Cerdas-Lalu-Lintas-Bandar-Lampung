import "leaflet/dist/leaflet.css";
import { useMemo } from "react";
import { MapContainer, Marker, TileLayer, Tooltip } from "react-leaflet";
import { useNavigate } from "react-router-dom";
import { cameraPin, OSM_ATTRIBUTION, OSM_TILES } from "@/components/map/cameraPin";
import type { SummaryCamera } from "@/lib/api";
import { streetName } from "@/features/landing/data/cameras";

type Located = SummaryCamera & { latitude: number; longitude: number };

/** Every camera with coordinates; a pin opens that camera's page. */
export function OverviewMap({ cameras, highlight }: { cameras: SummaryCamera[]; highlight: number | null }) {
  const navigate = useNavigate();
  const located = cameras.filter((c): c is Located => c.latitude !== null && c.longitude !== null);
  const icons = useMemo(() => ({ on: cameraPin(true), off: cameraPin(false) }), []);

  if (located.length === 0) {
    return (
      <div className="flex h-[320px] items-center bg-surface p-6 lg:h-[420px]">
        <p>Belum ada kamera dengan koordinat. Admin dapat mengisinya di Kelola kamera.</p>
      </div>
    );
  }

  const lats = located.map((c) => c.latitude);
  const lngs = located.map((c) => c.longitude);
  const pad = 0.006;
  const bounds: [[number, number], [number, number]] = [
    [Math.min(...lats) - pad, Math.min(...lngs) - pad],
    [Math.max(...lats) + pad, Math.max(...lngs) + pad],
  ];

  return (
    <div data-ui className="relative h-[320px] w-full overflow-hidden bg-surface lg:h-[420px]">
      <MapContainer bounds={bounds} scrollWheelZoom={false} className="city-map !absolute inset-0" aria-label="Peta lokasi kamera">
        <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} />
        {located.map((camera) => (
          <Marker
            key={camera.id}
            position={[camera.latitude, camera.longitude]}
            icon={camera.id === highlight ? icons.on : icons.off}
            zIndexOffset={camera.id === highlight ? 1000 : 0}
            title={streetName(camera.name)}
            eventHandlers={{ click: () => navigate(`/dasbor/kamera/${camera.id}`) }}
          >
            <Tooltip direction="top" offset={[0, -18]}>
              {streetName(camera.name)}
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
