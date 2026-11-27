from fastapi import APIRouter, Depends, HTTPException
from ..core.config import Settings, get_settings
from ..schemas.models import ReoptimizeRequest
from ..optimization.reoptimizer import reoptimize
from ..services.supabase_repo import SupabaseRepository, SupabaseRepositoryError, get_repository

router = APIRouter(prefix="/reoptimize", tags=["reoptimize"])


@router.post("")
def run(
    req: ReoptimizeRequest,
    s: Settings = Depends(get_settings),
    repo: SupabaseRepository = Depends(get_repository),
):
    try:
        scoped_city_id = repo.validate_city_scope(req.city_id, req.vehicles, req.deliveries)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))

    cfg = dict(
        osrm_url=s.osrm_url,
        use_osrm=False,
        fuel_price=s.fuel_price_per_liter,
        avg_speed_kmph=s.avg_speed_kmph,
        service_minutes=10,
        time_limit_s=req.time_limit_s,
    )
    try:
        result = reoptimize(req.vehicles, req.deliveries, req.event, cfg)
    except ValueError as e:
        raise HTTPException(422, str(e))

    before_km = result.get("before", {}).get("totals", {}).get("distance_km")
    after_km = result.get("after", {}).get("totals", {}).get("distance_km")
    runtime_s = round(
        float(result.get("before", {}).get("runtime_s") or 0.0)
        + float(result.get("after", {}).get("runtime_s") or 0.0),
        4,
    )
    run_id = None
    persisted = False
    if req.persist and repo.is_enabled:
        try:
            saved = repo.save_optimization_run(
                "reoptimize",
                req.model_dump(mode="json"),
                result,
                total_distance_km=after_km,
                baseline_distance_km=before_km,
                runtime_s=runtime_s,
                is_simulation=True,
                city_id=scoped_city_id,
            )
            if saved:
                run_id = saved["id"]
                persisted = True
        except SupabaseRepositoryError:
            pass
    return {**result, "city_id": scoped_city_id, "run_id": run_id, "persisted": persisted}
