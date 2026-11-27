from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from ..services.supabase_repo import SupabaseRepository, SupabaseRepositoryError, get_repository

router = APIRouter(prefix="/runs", tags=["runs"])


def _validate_uuid(run_id: str) -> None:
    try:
        uuid.UUID(run_id)
    except ValueError:
        raise HTTPException(422, "Invalid run ID format (UUID expected)")


@router.get("")
def list_runs(
    kind: Optional[str] = Query(default=None),
    city_id: Optional[str] = Query(default=None),
    limit: int = Query(default=25, ge=1, le=100),
    repo: SupabaseRepository = Depends(get_repository),
):
    if not repo.is_enabled:
        return {"runs": [], "persisted_backend": False}
    if city_id and city_id != "all":
        _validate_uuid(city_id)
    try:
        cid = None if city_id in (None, "", "all") else city_id
        return {"runs": repo.list_runs(kind=kind, limit=limit, city_id=cid), "persisted_backend": True}
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.get("/{run_id}")
def get_run(run_id: str, repo: SupabaseRepository = Depends(get_repository)):
    _validate_uuid(run_id)
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        run = repo.get_run_with_details(run_id)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))
    if not run:
        raise HTTPException(404, "Optimization run not found")
    return run


@router.post("/{run_id}/apply")
def apply_run(run_id: str, repo: SupabaseRepository = Depends(get_repository)):
    _validate_uuid(run_id)
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        return repo.apply_run_to_fleet(run_id)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))
