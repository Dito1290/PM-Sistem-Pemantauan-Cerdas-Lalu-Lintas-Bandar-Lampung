import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { memo, useEffect, useMemo, useRef, type RefObject } from "react";
import { MapContainer, Marker, TileLayer, ZoomControl, useMap } from "react-leaflet";
import { cameraPin, OSM_ATTRIBUTION, OSM_TILES } from "@/components/map/cameraPin";
import { CAMERAS, type CameraSample } from "../data/cameras";

type Covers = { panel: RefObject<HTMLElement | null>; card: RefObject<HTMLElement | null> };

const GAP = 24;

/**
 * Moves the map so the selected pin sits in the part not covered by the panel
 * (left) or the camera card (bottom right). On a phone neither overlaps the map.
 */
function Follow({ camera, covers }: { camera: CameraSample; covers: Covers }) {
  const map = useMap();
  const first = useRef(true);

  useEffect(() => {
    const place = (animate: boolean) => {
      const box = map.getContainer().getBoundingClientRect();
      const overlap = (el: HTMLElement | null) => {
        const r = el?.getBoundingClientRect();
        return r && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top ? r : null;
      };
      const panel = overlap(covers.panel.current);
      const card = overlap(covers.card.current);
      const options: L.FitBoundsOptions = {
        maxZoom: 16,
        paddingTopLeft: [panel ? panel.right - box.left + GAP : GAP, GAP],
        paddingBottomRight: [GAP, card ? box.bottom - card.top + GAP : GAP],
      };
      const target = L.latLng(camera.lat, camera.lng).toBounds(400);
      if (animate) map.flyToBounds(target, { ...options, duration: 1 });
      else map.fitBounds(target, { ...options, animate: false });
    };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    place(!first.current && !reduce);
    first.current = false;
    // Leaflet fires "resize" after the window (and so the panel and card) changed size.
    const onResize = () => place(false);
    map.on("resize", onResize);
    return () => {
      map.off("resize", onResize);
    };
  }, [camera, covers, map]);

  return null;
}

// memo: the camera poll re-renders the hero every few seconds; the map has no reason to follow.
export default memo(function HeroMap({
  camera,
  onSelect,
  covers,
}: {
  camera: CameraSample;
  onSelect: (id: number) => void;
  covers: Covers;
}) {
  const icons = useMemo(() => ({ on: cameraPin(true), off: cameraPin(false) }), []);

  return (
    <MapContainer
      center={[camera.lat, camera.lng]}
      zoom={16}
      zoomControl={false}
      scrollWheelZoom={false}
      className="city-map h-full w-full"
      aria-label="Peta Kota Bandar Lampung dengan tiga titik kamera"
    >
      <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} />
      <ZoomControl position="topright" zoomInTitle="Perbesar" zoomOutTitle="Perkecil" />
      {CAMERAS.map((c) => (
        <Marker
          key={c.id}
          position={[c.lat, c.lng]}
          icon={c.id === camera.id ? icons.on : icons.off}
          zIndexOffset={c.id === camera.id ? 1000 : 0}
          title={c.name}
          alt={c.name}
          eventHandlers={{ click: () => onSelect(c.id) }}
        />
      ))}
      <Follow camera={camera} covers={covers} />
    </MapContainer>
  );
});
