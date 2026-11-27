from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from ..services.supabase_repo import SupabaseRepository, SupabaseRepositoryError, get_repository

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary")
def analytics_summary(
    city_id: Optional[str] = Query(default=None),
    repo: SupabaseRepository = Depends(get_repository),
):
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    if city_id and city_id != "all":
        try:
            uuid.UUID(city_id)
        except ValueError:
            raise HTTPException(422, "Invalid city_id format (UUID expected)")
    try:
        return repo.get_analytics_summary(city_id=None if city_id in (None, "", "all") else city_id)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))
