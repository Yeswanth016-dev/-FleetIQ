from fastapi import APIRouter, Depends, HTTPException
from ..schemas.models import AllocationRequest
from ..optimization.allocation_ortools import solve_allocation
from ..services.supabase_repo import SupabaseRepository, SupabaseRepositoryError, get_repository

router = APIRouter(prefix="/allocation", tags=["allocation"])


@router.post("/run")
def run(req: AllocationRequest, repo: SupabaseRepository = Depends(get_repository)):
    try:
        scoped_city_id = repo.validate_city_scope(req.city_id, req.vehicles, req.deliveries)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))

    result = solve_allocation(req.vehicles, req.deliveries)
    run_id = None
    persisted = False
    if req.persist and repo.is_enabled:
        try:
            saved = repo.save_optimization_run(
                "allocation",
                req.model_dump(mode="json"),
                result,
                runtime_s=result.get("runtime_s"),
                is_simulation=False,
                city_id=scoped_city_id,
            )
            if saved:
                run_id = saved["id"]
                persisted = True
        except SupabaseRepositoryError:
            pass
    return {**result, "city_id": scoped_city_id, "run_id": run_id, "persisted": persisted}
