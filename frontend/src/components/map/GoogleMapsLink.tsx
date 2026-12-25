/** "Buka di Google Maps" for a camera; nothing when its coordinates are unknown. Kept free of Leaflet so pages can use it without loading the map. */
export function GoogleMapsLink({ name, lat, lng, className = "" }: { name: string; lat: number | null; lng: number | null; className?: string }) {
  if (lat == null || lng == null) return null;
  return (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Buka lokasi ${name} di Google Maps (tab baru)`}
      // Phones: padding grows the touch area to 44px; the text size stays.
      className={`inline-flex items-center underline underline-offset-4 hover:decoration-2 max-lg:min-h-11 max-lg:py-3 ${className}`}
    >
      Buka di Google Maps
    </a>
  );
}
