from fastapi import APIRouter, Depends, HTTPException
from ..schemas.models import QuantumRequest
from ..optimization.comparison import run_comparison
from ..services.supabase_repo import SupabaseRepository, SupabaseRepositoryError, get_repository

router = APIRouter(prefix="/quantum", tags=["quantum"])


@router.post("/run")
def run(req: QuantumRequest, repo: SupabaseRepository = Depends(get_repository)):
    try:
        scoped_city_id = repo.validate_city_scope(req.city_id, req.vehicles, req.deliveries)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))

    try:
        result = run_comparison(req.vehicles, req.deliveries, req.layers, req.shots, req.max_iterations, req.seed)
    except ValueError as e:
        raise HTTPException(422, str(e))

    exact_km = result.get("exact", {}).get("objective_km")
    qaoa_km = result.get("qaoa", {}).get("objective_km")
    total_runtime = round(
        sum(
            float(result.get(k, {}).get("runtime_s") or 0.0)
            for k in ("ortools", "qaoa", "exact")
            if not result.get(k, {}).get("skipped")
        ),
        4,
    )
    run_id = None
    persisted = False
    if req.persist and repo.is_enabled:
        try:
            saved = repo.save_optimization_run(
                "quantum",
                req.model_dump(mode="json"),
                result,
                total_distance_km=qaoa_km if qaoa_km is not None else exact_km,
                baseline_distance_km=exact_km,
                runtime_s=total_runtime,
                is_simulation=True,
                city_id=scoped_city_id,
            )
            if saved:
                run_id = saved["id"]
                persisted = True
        except SupabaseRepositoryError:
            pass
    return {**result, "city_id": scoped_city_id, "run_id": run_id, "persisted": persisted}
