import time
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, HTTPException, Query, status
import httpx
from pydantic import BaseModel

from app.services.matching import haversine_km


router = APIRouter(prefix="/geo", tags=["Maps, Geocoding & Routing"])

USER_AGENT = "FoodBridgeAI/1.0 (https://foodbridge.local; contact@foodbridge.ai)"
NOMINATIM_SEARCH = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE = "https://nominatim.openstreetmap.org/reverse"
OSRM_ROUTE = "https://router.project-osrm.org/route/v1/driving"

# Lightweight in-memory TTL cache to respect OpenStreetMap / OSRM public API politeness
_cache: Dict[str, Tuple[float, Any]] = {}
CACHE_TTL_SECONDS = 300.0


def _cache_get(key: str) -> Optional[Any]:
    item = _cache.get(key)
    if not item:
        return None
    ts, val = item
    if time.monotonic() - ts > CACHE_TTL_SECONDS:
        _cache.pop(key, None)
        return None
    return val


def _cache_set(key: str, val: Any) -> None:
    if len(_cache) > 500:
        _cache.clear()
    _cache[key] = (time.monotonic(), val)


class GeoPlaceOut(BaseModel):
    display_name: str
    lat: float
    lng: float
    city: Optional[str] = None
    address: Optional[str] = None


class RouteOut(BaseModel):
    distance_km: float
    duration_minutes: float
    coordinates: List[List[float]]  # [[lat, lng], ...]
    source: str  # "osrm" | "straight_line_fallback"


def _extract_city(address_obj: dict | None) -> Optional[str]:
    if not address_obj:
        return None
    return (
        address_obj.get("city")
        or address_obj.get("town")
        or address_obj.get("village")
        or address_obj.get("municipality")
        or address_obj.get("suburb")
        or address_obj.get("county")
        or address_obj.get("state_district")
        or address_obj.get("state")
    )


@router.get("/geocode", response_model=List[GeoPlaceOut])
async def geocode_address(
    q: str = Query(..., min_length=2, max_length=300),
    limit: int = Query(default=5, ge=1, le=8),
):
    query = q.strip()
    cache_key = f"geo:{query.lower()}:{limit}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": USER_AGENT}) as client:
            resp = await client.get(
                NOMINATIM_SEARCH,
                params={
                    "q": query,
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "limit": limit,
                },
            )
            resp.raise_for_status()
            rows = resp.json()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Live geocoding service is temporarily unreachable. Please use GPS or click on the map.",
        ) from exc

    results: List[GeoPlaceOut] = []
    for row in rows if isinstance(rows, list) else []:
        try:
            addr = row.get("address") or {}
            results.append(
                GeoPlaceOut(
                    display_name=row.get("display_name") or query,
                    lat=round(float(row["lat"]), 6),
                    lng=round(float(row["lon"]), 6),
                    city=_extract_city(addr),
                    address=row.get("display_name"),
                )
            )
        except (KeyError, ValueError, TypeError):
            continue

    _cache_set(cache_key, results)
    return results


@router.get("/reverse", response_model=GeoPlaceOut)
async def reverse_geocode(
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
):
    cache_key = f"rev2:{lat:.5f}:{lng:.5f}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": USER_AGENT}) as client:
            resp = await client.get(
                NOMINATIM_REVERSE,
                params={
                    "lat": lat,
                    "lon": lng,
                    "zoom": 18,
                    "format": "jsonv2",
                    "addressdetails": 1,
                },
            )
            resp.raise_for_status()
            row = resp.json()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Reverse geocoding service is temporarily unreachable.",
        ) from exc

    addr = row.get("address") if isinstance(row, dict) else {}
    display = (row.get("display_name") if isinstance(row, dict) else None) or f"{lat:.5f}, {lng:.5f}"
    result = GeoPlaceOut(
        display_name=display,
        lat=round(lat, 6),
        lng=round(lng, 6),
        city=_extract_city(addr),
        address=display,
    )
    _cache_set(cache_key, result)
    return result


@router.get("/route", response_model=RouteOut)
async def get_road_route(
    from_lat: float = Query(..., ge=-90, le=90),
    from_lng: float = Query(..., ge=-180, le=180),
    to_lat: float = Query(..., ge=-90, le=90),
    to_lng: float = Query(..., ge=-180, le=180),
):
    """Fetch real driving road geometry, distance (km), and ETA (min) from OSRM."""
    cache_key = f"rt:{from_lat:.4f},{from_lng:.4f}:{to_lat:.4f},{to_lng:.4f}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    url = f"{OSRM_ROUTE}/{from_lng},{from_lat};{to_lng},{to_lat}"
    try:
        async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": USER_AGENT}) as client:
            resp = await client.get(url, params={"overview": "full", "geometries": "geojson"})
            resp.raise_for_status()
            payload = resp.json()
            routes = payload.get("routes") or []
            if payload.get("code") == "Ok" and routes:
                best = routes[0]
                raw_coords = best.get("geometry", {}).get("coordinates") or []
                # OSRM returns [lng, lat]; Leaflet expects [lat, lng]
                latlngs = [[round(float(c[1]), 6), round(float(c[0]), 6)] for c in raw_coords if len(c) >= 2]
                if not latlngs:
                    latlngs = [[from_lat, from_lng], [to_lat, to_lng]]
                result = RouteOut(
                    distance_km=round(float(best["distance"]) / 1000.0, 2),
                    duration_minutes=round(float(best["duration"]) / 60.0, 1),
                    coordinates=latlngs,
                    source="osrm",
                )
                _cache_set(cache_key, result)
                return result
    except Exception:
        pass

    # Explicit honest fallback labeled straight_line_fallback (never disguised as road routing)
    km = haversine_km(from_lat, from_lng, to_lat, to_lng)
    est_min = round((km / 25.0) * 60.0, 1)
    return RouteOut(
        distance_km=km,
        duration_minutes=est_min,
        coordinates=[[from_lat, from_lng], [to_lat, to_lng]],
        source="straight_line_fallback",
    )
