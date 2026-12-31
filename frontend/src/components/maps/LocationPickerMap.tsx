import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { AlertTriangle, Crosshair, MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { geoApi } from "@/services/api";
import type { GeoPlace } from "@/types";

export interface LocationDetails {
  address?: string | null;
  city?: string | null;
}

interface LocationPickerMapProps {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number, lng: number, details?: LocationDetails) => void;
  height?: string;
}

const pinIcon = L.divIcon({
  className: "custom-fb-pin",
  html: `<div style="width:28px;height:28px;border-radius:999px;background:#1B4332;border:3px solid #FAF8F3;box-shadow:0 4px 12px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:999px;background:#F26B27;"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const DEFAULT_MAP_CENTER: [number, number] = [20.5937, 78.9629];
const COARSE_ACCURACY_THRESHOLD_M = 500;

function zoomForAccuracy(accuracyM: number | null): number {
  if (accuracyM === null) return 15;
  if (accuracyM <= 100) return 17;
  if (accuracyM <= 500) return 15;
  if (accuracyM <= 2000) return 13;
  if (accuracyM <= 10000) return 11;
  return 9;
}

function formatAccuracy(meters: number): string {
  if (meters >= 1000) return `±${(meters / 1000).toFixed(1)} km`;
  return `±${Math.round(meters)} m`;
}

const MapCenterUpdater: React.FC<{ lat: number | null; lng: number | null; accuracyM: number | null }> = ({
  lat,
  lng,
  accuracyM,
}) => {
  const map = useMap();
  useEffect(() => {
    if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
      const targetZoom = accuracyM !== null ? zoomForAccuracy(accuracyM) : Math.max(map.getZoom(), 15);
      map.setView([lat, lng], targetZoom, { animate: true });
    }
  }, [lat, lng, accuracyM, map]);
  return null;
};

const ClickHandler: React.FC<{ onPick: (lat: number, lng: number) => void }> = ({ onPick }) => {
  useMapEvents({
    click(e) {
      onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
};

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  latitude,
  longitude,
  onChange,
  height = "280px",
}) => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoPlace[]>([]);
  const [searching, setSearching] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [coarseWarning, setCoarseWarning] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [searchError, setSearchError] = useState("");

  const markerRef = useRef<L.Marker | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const refineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bestPosRef = useRef<GeolocationPosition | null>(null);

  const hasCoords =
    latitude !== null && longitude !== null && Number.isFinite(latitude) && Number.isFinite(longitude);

  const clearGpsWatch = () => {
    if (refineTimerRef.current) {
      clearTimeout(refineTimerRef.current);
      refineTimerRef.current = null;
    }
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearGpsWatch();
  }, []);

  const applyReverseGeocode = async (lat: number, lng: number, preserveFields = false) => {
    onChange(lat, lng);
    setStatusNote(preserveFields ? "Coordinates updated." : "Resolving exact address from coordinates...");
    setSearchError("");
    try {
      const place = await geoApi.reverse(lat, lng);
      if (!preserveFields) {
        onChange(lat, lng, { address: place.display_name, city: place.city });
      }
      setStatusNote(place.display_name);
    } catch {
      setStatusNote("Coordinates pinned. You can enter your street address manually above.");
    }
  };

  const finalizeGpsSample = async (pos: GeolocationPosition) => {
    clearGpsWatch();
    setLocatingGps(false);

    const lat = Number(pos.coords.latitude.toFixed(6));
    const lng = Number(pos.coords.longitude.toFixed(6));
    const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
    setAccuracyM(acc);

    const isCoarse = acc !== null && acc > COARSE_ACCURACY_THRESHOLD_M;
    if (isCoarse && acc !== null) {
      setCoarseWarning(
        `Your device returned an approximate location (${formatAccuracy(acc)}). On Windows laptops/desktops without GPS hardware, browsers fall back to ISP/Wi-Fi estimation which can be kilometers off. Search your exact street/locality or drag the pin for accurate coordinates.`
      );
    } else {
      setCoarseWarning("");
    }

    // Never overwrite typed city/address with a coarse ISP guess
    await applyReverseGeocode(lat, lng, isCoarse);
  };

  const handleGeocode = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    clearGpsWatch();
    setLocatingGps(false);
    setSearching(true);
    setSearchError("");
    setCoarseWarning("");
    setAccuracyM(null);
    setStatusNote("");
    setResults([]);
    try {
      const hits = await geoApi.geocode(trimmed, 5);
      if (hits.length === 1) {
        const hit = hits[0];
        onChange(hit.lat, hit.lng, { address: hit.display_name, city: hit.city });
        setStatusNote(hit.display_name);
      } else if (hits.length > 1) {
        setResults(hits);
      } else {
        setSearchError("No matching location found. Try adding city/state or click directly on the map.");
      }
    } catch {
      setSearchError("Live geocoding service is unreachable right now. Click on the map to pin your exact spot.");
    } finally {
      setSearching(false);
    }
  };

  const handleSelectResult = (hit: GeoPlace) => {
    setAccuracyM(null);
    setCoarseWarning("");
    onChange(hit.lat, hit.lng, { address: hit.display_name, city: hit.city });
    setResults([]);
    setQuery(hit.display_name);
    setStatusNote(hit.display_name);
    setSearchError("");
  };

  const handleManualPick = (lat: number, lng: number) => {
    clearGpsWatch();
    setLocatingGps(false);
    setAccuracyM(null);
    setCoarseWarning("");
    applyReverseGeocode(lat, lng, false);
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setSearchError("GPS / Geolocation is not supported by this browser.");
      return;
    }

    clearGpsWatch();
    bestPosRef.current = null;
    setLocatingGps(true);
    setSearchError("");
    setCoarseWarning("");
    setResults([]);
    setStatusNote("Refining device location (fresh reading, up to 8s)...");

    // Use watchPosition with maximumAge: 0 so we discard stale cached IP coordinates
    // and pick the highest-accuracy sample received during the refinement window.
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const currentBest = bestPosRef.current;
        if (!currentBest || pos.coords.accuracy < currentBest.coords.accuracy) {
          bestPosRef.current = pos;
          setAccuracyM(pos.coords.accuracy);
          setStatusNote(`Refining location... best fix so far ${formatAccuracy(pos.coords.accuracy)}`);
        }
        // Stop immediately once we get a sharp street-level GPS fix
        if (pos.coords.accuracy <= 35) {
          finalizeGpsSample(pos);
        }
      },
      (err) => {
        clearGpsWatch();
        if (bestPosRef.current) {
          finalizeGpsSample(bestPosRef.current);
          return;
        }
        if (err.code === err.PERMISSION_DENIED) {
          setLocatingGps(false);
          setStatusNote("");
          setSearchError("Location permission denied. Allow location access in browser settings, or search your address.");
          return;
        }
        // Fallback: try low-accuracy once if high-accuracy timed out on desktop
        setStatusNote("High-accuracy GPS unavailable; checking network location...");
        navigator.geolocation.getCurrentPosition(
          (fallbackPos) => finalizeGpsSample(fallbackPos),
          () => {
            setLocatingGps(false);
            setStatusNote("");
            setSearchError("Unable to read device location. Please search your street/area or click on the map.");
          },
          { enableHighAccuracy: false, timeout: 8000, maximumAge: 0 }
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

    refineTimerRef.current = setTimeout(() => {
      if (bestPosRef.current) {
        finalizeGpsSample(bestPosRef.current);
      } else {
        clearGpsWatch();
        setLocatingGps(false);
        setStatusNote("");
        setSearchError("GPS timed out without a fresh fix. Search your exact address or click directly on the map.");
      }
    }, 8000);
  };

  const dragHandlers = useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (marker) {
          const p = marker.getLatLng();
          handleManualPick(Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6)));
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onChange]
  );

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-500" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleGeocode();
              }
            }}
            placeholder="Search exact street, landmark, or city"
            className="pl-9"
          />
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={handleGeocode} loading={searching}>
            <MapPin className="h-4 w-4" />
            Search
          </Button>
          <Button type="button" variant="outline" onClick={handleUseGps} loading={locatingGps}>
            <Crosshair className="h-4 w-4 text-emerald-400" />
            {locatingGps ? "Refining..." : "Use My GPS"}
          </Button>
        </div>
      </div>

      {results.length > 0 && (
        <div className="divide-y divide-white/10 overflow-hidden rounded-xl border border-white/15 bg-[#101210]">
          {results.map((hit, idx) => (
            <button
              key={`${hit.lat}-${hit.lng}-${idx}`}
              type="button"
              onClick={() => handleSelectResult(hit)}
              className="flex w-full items-start gap-2 px-3.5 py-2.5 text-left text-xs text-stone-300 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F26B27]" />
              <span>{hit.display_name}</span>
            </button>
          ))}
        </div>
      )}

      {coarseWarning && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-950/45 px-3.5 py-2.5 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>{coarseWarning}</span>
        </div>
      )}
      {searchError && <p className="text-xs font-medium text-[#F26B27]">{searchError}</p>}
      {statusNote && !searchError && <p className="text-xs text-emerald-300/90">{statusNote}</p>}

      <div className="overflow-hidden rounded-xl border border-white/15" style={{ height }}>
        <MapContainer
          center={hasCoords ? [latitude, longitude] : DEFAULT_MAP_CENTER}
          zoom={hasCoords ? zoomForAccuracy(accuracyM) : 5}
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapCenterUpdater lat={latitude} lng={longitude} accuracyM={accuracyM} />
          <ClickHandler onPick={handleManualPick} />
          {hasCoords && accuracyM !== null && accuracyM > 20 && (
            <Circle
              center={[latitude, longitude]}
              radius={accuracyM}
              pathOptions={{
                color: accuracyM > COARSE_ACCURACY_THRESHOLD_M ? "#F59E0B" : "#10B981",
                fillColor: accuracyM > COARSE_ACCURACY_THRESHOLD_M ? "#F59E0B" : "#10B981",
                fillOpacity: 0.14,
                weight: 1.5,
              }}
            />
          )}
          {hasCoords && (
            <Marker
              ref={markerRef}
              position={[latitude, longitude]}
              icon={pinIcon}
              draggable={true}
              eventHandlers={dragHandlers}
            />
          )}
        </MapContainer>
      </div>

      <p className="text-xs text-stone-400">
        {hasCoords ? (
          <>
            Pinned coordinates:{" "}
            <span className="font-mono font-medium text-[#F26B27]">
              {latitude.toFixed(5)}, {longitude.toFixed(5)}
            </span>
            {accuracyM !== null && (
              <span
                className={
                  accuracyM > COARSE_ACCURACY_THRESHOLD_M ? " ml-2 text-amber-300" : " ml-2 text-emerald-400"
                }
              >
                ({formatAccuracy(accuracyM)})
              </span>
            )}{" "}
            — drag the pin or click the map to fine-tune.
          </>
        ) : (
          <span className="text-amber-300">
            No real location pinned yet. Click &ldquo;Use My GPS&rdquo;, search your exact address, or click directly on the map.
          </span>
        )}
      </p>
    </div>
  );
};
