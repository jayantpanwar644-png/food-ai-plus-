import React, { useEffect } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import { MapPin } from "lucide-react";

export interface MapMarkerPoint {
  id: string | number;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  type: "donor" | "ngo" | "driver";
}

interface DonationsOverviewMapProps {
  points: MapMarkerPoint[];
  routeLine?: [number, number][];
  routeIsFallback?: boolean;
  driverRouteLine?: [number, number][];
  height?: string;
}

const createMarkerIcon = (type: "donor" | "ngo" | "driver") =>
  L.divIcon({
    className: "fb-map-marker",
    html:
      type === "donor"
        ? `<div style="width:28px;height:28px;border-radius:999px;background:#1B4332;border:3px solid #FAF8F3;box-shadow:0 3px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">D</div>`
        : type === "ngo"
        ? `<div style="width:28px;height:28px;border-radius:999px;background:#D96B27;border:3px solid #FAF8F3;box-shadow:0 3px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">N</div>`
        : `<div style="width:32px;height:32px;border-radius:999px;background:#0EA5E9;border:3px solid #FAF8F3;box-shadow:0 0 0 6px rgba(14,165,233,0.28),0 4px 12px rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:800;">T</div>`,
    iconSize: type === "driver" ? [32, 32] : [28, 28],
    iconAnchor: type === "driver" ? [16, 16] : [14, 14],
  });

const FitBoundsController: React.FC<{
  points: MapMarkerPoint[];
  routeLine?: [number, number][];
  driverRouteLine?: [number, number][];
}> = ({ points, routeLine, driverRouteLine }) => {
  const map = useMap();

  useEffect(() => {
    const coords: [number, number][] = [];
    points.forEach((p) => coords.push([p.lat, p.lng]));
    routeLine?.forEach((c) => coords.push(c));
    driverRouteLine?.forEach((c) => coords.push(c));

    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.setView(coords[0], 14, { animate: true });
      return;
    }

    const bounds = L.latLngBounds(coords);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15, animate: true });
    }
  }, [map, points, routeLine, driverRouteLine]);

  return null;
};

export const DonationsOverviewMap: React.FC<DonationsOverviewMapProps> = ({
  points,
  routeLine,
  routeIsFallback = false,
  driverRouteLine,
  height = "340px",
}) => {
  const validPoints = points.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && !(p.lat === 0 && p.lng === 0)
  );

  if (validPoints.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#0b0d0b] px-6 text-center"
        style={{ height }}
      >
        <MapPin className="mb-2 h-6 w-6 text-stone-500" />
        <p className="text-sm font-semibold text-[#F5F5F0]">No real locations pinned yet</p>
        <p className="mt-1 max-w-sm text-xs text-stone-400">
          Map pins and live routes appear automatically once donors, NGOs, or delivery partners share coordinates.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/15" style={{ height }}>
      <MapContainer
        center={[validPoints[0].lat, validPoints[0].lng]}
        zoom={12}
        style={{ height: "100%", width: "100%" }}
        scrollWheelZoom={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBoundsController
          points={validPoints}
          routeLine={routeLine}
          driverRouteLine={driverRouteLine}
        />
        {routeLine && routeLine.length >= 2 && (
          <Polyline
            positions={routeLine}
            pathOptions={{
              color: "#F26B27",
              weight: 4,
              opacity: 0.9,
              dashArray: routeIsFallback ? "8 8" : undefined,
            }}
          />
        )}
        {driverRouteLine && driverRouteLine.length >= 2 && (
          <Polyline
            positions={driverRouteLine}
            pathOptions={{ color: "#0EA5E9", weight: 4, opacity: 0.95 }}
          />
        )}
        {validPoints.map((pt) => (
          <Marker
            key={`${pt.type}-${pt.id}`}
            position={[pt.lat, pt.lng]}
            icon={createMarkerIcon(pt.type)}
          >
            <Popup>
              <div className="text-xs">
                <p className="font-semibold text-forest-700">{pt.title}</p>
                {pt.subtitle && <p className="mt-0.5 text-stone-600">{pt.subtitle}</p>}
                <p className="mt-1 font-mono text-[10px] text-stone-500">
                  {pt.type === "donor"
                    ? "Donor Pickup"
                    : pt.type === "ngo"
                    ? "NGO Drop-off"
                    : "Live Delivery Partner"}{" "}
                  ({pt.lat.toFixed(5)}, {pt.lng.toFixed(5)})
                </p>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
};
