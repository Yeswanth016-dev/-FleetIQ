import math
import httpx

EARTH_KM = 6371.0088


def haversine_km(lat1, lng1, lat2, lng2) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(a))


def haversine_matrix_km(points: list[tuple[float, float]]) -> list[list[float]]:
    return [[haversine_km(*a, *b) for b in points] for a in points]


def distance_matrix_km(points, osrm_url: str = "", use_osrm: bool = False) -> tuple[list[list[float]], str]:
    """Returns (matrix_km, source). Falls back to Haversine if OSRM is unavailable."""
    if use_osrm and osrm_url:
        try:
            coords = ";".join(f"{lng},{lat}" for lat, lng in points)
            r = httpx.get(f"{osrm_url.rstrip('/')}/table/v1/driving/{coords}",
                          params={"annotations": "distance"}, timeout=8)
            r.raise_for_status()
            d = r.json()["distances"]
            if all(v is not None for row in d for v in row):
                return [[v / 1000.0 for v in row] for row in d], "osrm"
        except Exception:
            pass
    return haversine_matrix_km(points), "haversine"
