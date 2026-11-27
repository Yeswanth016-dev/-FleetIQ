from fastapi import APIRouter, Depends, HTTPException
from ..core.config import Settings, get_settings
from ..schemas.models import RoutingRequest
from ..optimization.vrp_ortools import solve_vrp
from ..services.distance import haversine_km
from ..services.metrics import distance_reduction_pct
from ..services.supabase_repo import SupabaseRepository, SupabaseRepositoryError, get_repository

router = APIRouter(prefix="/routing", tags=["routing"])


def _unconsolidated_baseline_km(req: RoutingRequest, result: dict) -> float:
    if req.baseline_distance_km is not None:
        return round(req.baseline_distance_km, 3)
    eligible = [v for v in req.vehicles if v.status == "Available" and v.driver_available]
    if not eligible:
        return 0.0
    served_ids = {s["delivery_id"] for rt in result.get("routes", []) for s in rt.get("stops", [])}
    baseline = 0.0
    for d in req.deliveries:
        if d.id in served_ids:
            nearest = min(haversine_km(v.depot_lat, v.depot_lng, d.lat, d.lng) for v in eligible)
            baseline += 2.0 * nearest
    return round(baseline, 3)


@router.post("/optimize")
def optimize(
    req: RoutingRequest,
    s: Settings = Depends(get_settings),
    repo: SupabaseRepository = Depends(get_repository),
):
    try:
        scoped_city_id = repo.validate_city_scope(req.city_id, req.vehicles, req.deliveries)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))

    result = solve_vrp(
        req.vehicles,
        req.deliveries,
        osrm_url=s.osrm_url,
        use_osrm=req.use_osrm,
        fuel_price=req.fuel_price_per_liter or s.fuel_price_per_liter,
        avg_speed_kmph=req.avg_speed_kmph or s.avg_speed_kmph,
        service_minutes=req.service_minutes,
        time_limit_s=req.time_limit_s,
    )
    opt_km = float(result.get("totals", {}).get("distance_km", 0.0))
    baseline_km = _unconsolidated_baseline_km(req, result)
    reduction_pct = round(distance_reduction_pct(baseline_km, opt_km), 2) if baseline_km > 0 else 0.0
    enriched = {
        **result,
        "city_id": scoped_city_id,
        "baseline_distance_km": baseline_km,
        "baseline_method": "custom" if req.baseline_distance_km is not None else "unconsolidated_roundtrip",
        "distance_reduction_pct": reduction_pct,
    }
    run_id = None
    persisted = False
    if req.persist and repo.is_enabled and result.get("status") == "OK":
        try:
            saved = repo.save_optimization_run(
                "routing",
                req.model_dump(mode="json"),
                enriched,
                total_distance_km=opt_km,
                baseline_distance_km=baseline_km,
                runtime_s=result.get("runtime_s"),
                is_simulation=False,
                city_id=scoped_city_id,
            )
            if saved:
                run_id = saved["id"]
                persisted = True
        except SupabaseRepositoryError:
            pass
    return {**enriched, "run_id": run_id, "persisted": persisted}
