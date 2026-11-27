from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from ..schemas.models import CityCreate, CityUpdate, DepotCreate, DepotUpdate
from ..services.supabase_repo import SupabaseRepository, SupabaseRepositoryError, get_repository

router = APIRouter(prefix="/cities", tags=["cities"])


def _validate_uuid(val: str, label: str = "ID") -> None:
    try:
        uuid.UUID(val)
    except ValueError:
        raise HTTPException(422, f"Invalid {label} format (UUID expected)")


@router.get("")
def list_cities(
    is_active: Optional[bool] = Query(default=None),
    repo: SupabaseRepository = Depends(get_repository),
):
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        return {"cities": repo.list_cities(is_active=is_active)}
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.post("", status_code=201)
def create_city(
    req: CityCreate,
    repo: SupabaseRepository = Depends(get_repository),
):
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        return repo.create_city(req.model_dump(mode="json"))
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.get("/{city_id}")
def get_city(city_id: str, repo: SupabaseRepository = Depends(get_repository)):
    _validate_uuid(city_id, "city ID")
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        return repo.get_city(city_id)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.patch("/{city_id}")
def update_city(
    city_id: str,
    req: CityUpdate,
    repo: SupabaseRepository = Depends(get_repository),
):
    _validate_uuid(city_id, "city ID")
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    payload = req.model_dump(mode="json", exclude_none=True)
    if not payload:
        raise HTTPException(422, "At least one field must be provided")
    try:
        return repo.update_city(city_id, payload)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.delete("/{city_id}")
def delete_city(city_id: str, repo: SupabaseRepository = Depends(get_repository)):
    _validate_uuid(city_id, "city ID")
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        return repo.delete_city(city_id)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.post("/{city_id}/depots", status_code=201)
def create_depot(
    city_id: str,
    req: DepotCreate,
    repo: SupabaseRepository = Depends(get_repository),
):
    _validate_uuid(city_id, "city ID")
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        return repo.create_depot(city_id, req.model_dump(mode="json"))
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.patch("/{city_id}/depots/{depot_id}")
def update_depot(
    city_id: str,
    depot_id: str,
    req: DepotUpdate,
    repo: SupabaseRepository = Depends(get_repository),
):
    _validate_uuid(city_id, "city ID")
    _validate_uuid(depot_id, "depot ID")
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    payload = req.model_dump(mode="json", exclude_none=True)
    if not payload:
        raise HTTPException(422, "At least one field must be provided")
    try:
        return repo.update_depot(city_id, depot_id, payload)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.delete("/{city_id}/depots/{depot_id}")
def delete_depot(
    city_id: str,
    depot_id: str,
    repo: SupabaseRepository = Depends(get_repository),
):
    _validate_uuid(city_id, "city ID")
    _validate_uuid(depot_id, "depot ID")
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        return repo.delete_depot(city_id, depot_id)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))


@router.get("/{city_id}/analytics")
def get_city_analytics(city_id: str, repo: SupabaseRepository = Depends(get_repository)):
    _validate_uuid(city_id, "city ID")
    if not repo.is_enabled:
        raise HTTPException(503, "Supabase persistence is not configured")
    try:
        return repo.get_analytics_summary(city_id=city_id)
    except SupabaseRepositoryError as exc:
        raise HTTPException(exc.status_code, str(exc))
