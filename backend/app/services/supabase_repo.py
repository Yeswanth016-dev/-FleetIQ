"""Supabase PostgREST repository layer authenticated strictly with the user's JWT."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
from fastapi import Depends

from ..core.auth import AuthContext, current_auth
from ..core.config import Settings, get_settings
from .metrics import distance_reduction_pct

log = logging.getLogger("fleetiq.repo")


def _is_uuid(value: Optional[str]) -> bool:
    if not value:
        return False
    try:
        uuid.UUID(str(value))
        return True
    except (ValueError, TypeError):
        return False


class SupabaseRepositoryError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


class SupabaseRepository:
    def __init__(
        self,
        supabase_url: str,
        anon_key: str,
        access_token: Optional[str],
        transport: Optional[httpx.BaseTransport] = None,
    ):
        self.supabase_url = (supabase_url or "").rstrip("/")
        self.anon_key = anon_key or ""
        self.access_token = access_token
        self.transport = transport

    @property
    def is_enabled(self) -> bool:
        return bool(
            self.supabase_url
            and self.anon_key
            and self.access_token
            and "YOUR-PROJECT" not in self.supabase_url
        )

    def _headers(self, prefer: Optional[str] = None) -> dict[str, str]:
        headers = {
            "apikey": self.anon_key,
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        return headers

    def _client(self) -> httpx.Client:
        kwargs: dict[str, Any] = {"timeout": 15.0}
        if self.transport is not None:
            kwargs["transport"] = self.transport
        return httpx.Client(**kwargs)

    def _request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[dict[str, str]] = None,
        json_body: Any = None,
        prefer: Optional[str] = None,
    ) -> Any:
        if not self.is_enabled:
            raise SupabaseRepositoryError("Supabase repository is not configured or unauthenticated", 503)
        url = f"{self.supabase_url}/rest/v1/{path.lstrip('/')}"
        with self._client() as client:
            resp = client.request(
                method,
                url,
                params=params,
                json=json_body,
                headers=self._headers(prefer),
            )
        if resp.status_code >= 400:
            detail = resp.text
            try:
                err_json = resp.json()
                detail = err_json.get("message") or err_json.get("hint") or resp.text
            except Exception:
                pass
            raise SupabaseRepositoryError(f"Supabase error ({resp.status_code}): {detail}", resp.status_code)
        if not resp.text:
            return None
        return resp.json()

    def list_rows(
        self,
        table: str,
        *,
        select: str = "*",
        filters: Optional[dict[str, str]] = None,
        order: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, str] = {"select": select}
        if filters:
            params.update(filters)
        if order:
            params["order"] = order
        if limit is not None:
            params["limit"] = str(limit)
        data = self._request("GET", table, params=params)
        return data if isinstance(data, list) else []

    def get_row(self, table: str, row_id: str, *, select: str = "*") -> Optional[dict[str, Any]]:
        rows = self.list_rows(table, select=select, filters={"id": f"eq.{row_id}"}, limit=1)
        return rows[0] if rows else None

    def insert_rows(self, table: str, rows: list[dict[str, Any]] | dict[str, Any]) -> list[dict[str, Any]]:
        data = self._request("POST", table, json_body=rows, prefer="return=representation")
        return data if isinstance(data, list) else []

    def update_rows(
        self,
        table: str,
        filters: dict[str, str],
        values: dict[str, Any],
    ) -> list[dict[str, Any]]:
        data = self._request("PATCH", table, params=filters, json_body=values, prefer="return=representation")
        return data if isinstance(data, list) else []

    def delete_rows(
        self,
        table: str,
        filters: dict[str, str],
    ) -> list[dict[str, Any]]:
        data = self._request("DELETE", table, params=filters, prefer="return=representation")
        return data if isinstance(data, list) else []

    # ---- Multi-City & Depot Operations ----

    def list_cities(self, is_active: Optional[bool] = None) -> list[dict[str, Any]]:
        filters: dict[str, str] = {}
        if is_active is not None:
            filters["is_active"] = f"eq.{'true' if is_active else 'false'}"
        cities = self.list_rows("cities", filters=filters, order="created_at.asc")
        depots = self.list_rows("depots", order="created_at.asc")
        vehicles = self.list_rows("vehicles", select="id,city_id,status")
        drivers = self.list_rows("drivers", select="id,city_id,availability")
        deliveries = self.list_rows("deliveries", select="id,city_id,status")

        depots_by_city: dict[str, list[dict[str, Any]]] = {}
        for dep in depots:
            cid = dep.get("city_id")
            if cid:
                depots_by_city.setdefault(cid, []).append(dep)

        veh_counts: dict[str, int] = {}
        for v in vehicles:
            if v.get("city_id"):
                veh_counts[v["city_id"]] = veh_counts.get(v["city_id"], 0) + 1
        drv_counts: dict[str, int] = {}
        for d in drivers:
            if d.get("city_id"):
                drv_counts[d["city_id"]] = drv_counts.get(d["city_id"], 0) + 1
        dlv_counts: dict[str, int] = {}
        for dl in deliveries:
            if dl.get("city_id"):
                dlv_counts[dl["city_id"]] = dlv_counts.get(dl["city_id"], 0) + 1

        enriched: list[dict[str, Any]] = []
        for c in cities:
            cid = c["id"]
            c_depots = depots_by_city.get(cid, [])
            enriched.append(
                {
                    **c,
                    "depots": c_depots,
                    "depots_count": len(c_depots),
                    "vehicles_count": veh_counts.get(cid, 0),
                    "drivers_count": drv_counts.get(cid, 0),
                    "deliveries_count": dlv_counts.get(cid, 0),
                }
            )
        return enriched

    def get_city(self, city_id: str) -> dict[str, Any]:
        city = self.get_row("cities", city_id)
        if not city:
            raise SupabaseRepositoryError("City not found", 404)
        depots = self.list_rows("depots", filters={"city_id": f"eq.{city_id}"}, order="created_at.asc")
        vehicles = self.list_rows("vehicles", select="id", filters={"city_id": f"eq.{city_id}"})
        drivers = self.list_rows("drivers", select="id", filters={"city_id": f"eq.{city_id}"})
        deliveries = self.list_rows("deliveries", select="id", filters={"city_id": f"eq.{city_id}"})
        return {
            **city,
            "depots": depots,
            "depots_count": len(depots),
            "vehicles_count": len(vehicles),
            "drivers_count": len(drivers),
            "deliveries_count": len(deliveries),
        }

    def create_city(self, payload: dict[str, Any]) -> dict[str, Any]:
        initial_depot = payload.pop("initial_depot", None)
        inserted = self.insert_rows("cities", payload)
        if not inserted:
            raise SupabaseRepositoryError("Could not create city", 502)
        city = inserted[0]
        if initial_depot:
            self.insert_rows(
                "depots",
                {
                    "city_id": city["id"],
                    "name": initial_depot["name"],
                    "address": initial_depot.get("address"),
                    "latitude": initial_depot["latitude"],
                    "longitude": initial_depot["longitude"],
                    "is_active": initial_depot.get("is_active", True),
                },
            )
        return self.get_city(city["id"])

    def update_city(self, city_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        updated = self.update_rows("cities", {"id": f"eq.{city_id}"}, payload)
        if not updated:
            raise SupabaseRepositoryError("City not found", 404)
        return self.get_city(city_id)

    def delete_city(self, city_id: str) -> dict[str, Any]:
        city = self.get_row("cities", city_id)
        if not city:
            raise SupabaseRepositoryError("City not found", 404)
        veh = self.list_rows("vehicles", select="id", filters={"city_id": f"eq.{city_id}"}, limit=1)
        drv = self.list_rows("drivers", select="id", filters={"city_id": f"eq.{city_id}"}, limit=1)
        dlv = self.list_rows("deliveries", select="id", filters={"city_id": f"eq.{city_id}"}, limit=1)
        if veh or drv or dlv:
            raise SupabaseRepositoryError(
                "Cannot delete city because it has dependent vehicles, drivers, or deliveries. Archive (deactivate) it instead.",
                409,
            )
        self.delete_rows("depots", {"city_id": f"eq.{city_id}"})
        self.delete_rows("cities", {"id": f"eq.{city_id}"})
        return {"deleted": True, "id": city_id}

    def create_depot(self, city_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        city = self.get_row("cities", city_id)
        if not city:
            raise SupabaseRepositoryError("City not found", 404)
        rows = self.insert_rows("depots", {**payload, "city_id": city_id})
        if not rows:
            raise SupabaseRepositoryError("Could not create depot", 502)
        return rows[0]

    def update_depot(self, city_id: str, depot_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        updated = self.update_rows("depots", {"id": f"eq.{depot_id}", "city_id": f"eq.{city_id}"}, payload)
        if not updated:
            raise SupabaseRepositoryError("Depot not found in this city", 404)
        return updated[0]

    def delete_depot(self, city_id: str, depot_id: str) -> dict[str, Any]:
        deleted = self.delete_rows("depots", {"id": f"eq.{depot_id}", "city_id": f"eq.{city_id}"})
        if not deleted:
            raise SupabaseRepositoryError("Depot not found in this city", 404)
        return {"deleted": True, "id": depot_id}

    def save_optimization_run(
        self,
        kind: str,
        input_payload: dict[str, Any],
        result_payload: dict[str, Any],
        *,
        total_distance_km: Optional[float] = None,
        baseline_distance_km: Optional[float] = None,
        runtime_s: Optional[float] = None,
        is_simulation: bool = False,
        city_id: Optional[str] = None,
    ) -> Optional[dict[str, Any]]:
        if not self.is_enabled:
            return None
        row_data: dict[str, Any] = {
            "kind": kind,
            "is_simulation": is_simulation,
            "input": input_payload,
            "result": result_payload,
            "total_distance_km": total_distance_km,
            "baseline_distance_km": baseline_distance_km,
            "runtime_s": runtime_s,
        }
        if _is_uuid(city_id):
            row_data["city_id"] = city_id
        inserted = self.insert_rows("optimization_runs", row_data)
        if not inserted:
            return None
        run_row = inserted[0]
        run_id = run_row["id"]

        if kind == "routing" and not is_simulation:
            self._persist_routing_children(run_id, input_payload, result_payload)
        elif kind == "allocation":
            self._persist_allocation_children(run_id, result_payload)

        return run_row

    def _persist_routing_children(
        self,
        run_id: str,
        input_payload: dict[str, Any],
        result_payload: dict[str, Any],
    ) -> None:
        vehicle_driver_map = {
            v.get("id"): v.get("driver_id")
            for v in input_payload.get("vehicles", [])
            if _is_uuid(v.get("id"))
        }
        for rt in result_payload.get("routes", []):
            vid = rt.get("vehicle_id")
            driver_id = rt.get("driver_id") or vehicle_driver_map.get(vid)
            try:
                route_rows = self.insert_rows(
                    "routes",
                    {
                        "run_id": run_id,
                        "vehicle_id": vid if _is_uuid(vid) else None,
                        "distance_km": rt.get("distance_km", 0),
                        "duration_min": rt.get("duration_min"),
                        "fuel_liters": rt.get("fuel_liters"),
                        "cost": rt.get("cost"),
                        "geometry": rt.get("path"),
                    },
                )
                if not route_rows:
                    continue
                route_id = route_rows[0]["id"]
                stops_payload = []
                assign_payload = []
                for stop in rt.get("stops", []):
                    did = stop.get("delivery_id")
                    stops_payload.append(
                        {
                            "route_id": route_id,
                            "delivery_id": did if _is_uuid(did) else None,
                            "sequence": stop.get("sequence", 1),
                            "arrival_minute": stop.get("arrival_minute"),
                        }
                    )
                    if _is_uuid(vid) and _is_uuid(did):
                        assign_payload.append(
                            {
                                "run_id": run_id,
                                "vehicle_id": vid,
                                "driver_id": driver_id if _is_uuid(driver_id) else None,
                                "delivery_id": did,
                            }
                        )
                if stops_payload:
                    self.insert_rows("route_stops", stops_payload)
                if assign_payload:
                    self.insert_rows("vehicle_assignments", assign_payload)
            except SupabaseRepositoryError as exc:
                log.warning("Could not persist route child records for run %s: %s", run_id, exc)

    def _persist_allocation_children(self, run_id: str, result_payload: dict[str, Any]) -> None:
        assign_payload = []
        for item in result_payload.get("assignments", []):
            vid = item.get("vehicle_id")
            driver_id = item.get("driver_id")
            if not _is_uuid(vid):
                continue
            for did in item.get("delivery_ids", []):
                if _is_uuid(did):
                    assign_payload.append(
                        {
                            "run_id": run_id,
                            "vehicle_id": vid,
                            "driver_id": driver_id if _is_uuid(driver_id) else None,
                            "delivery_id": did,
                        }
                    )
        if assign_payload:
            try:
                self.insert_rows("vehicle_assignments", assign_payload)
            except SupabaseRepositoryError as exc:
                log.warning("Could not persist allocation assignments for run %s: %s", run_id, exc)

    def list_runs(
        self,
        kind: Optional[str] = None,
        limit: int = 25,
        city_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        filters: dict[str, str] = {}
        if kind:
            filters["kind"] = f"eq.{kind}"
        if _is_uuid(city_id):
            filters["city_id"] = f"eq.{city_id}"
        return self.list_rows(
            "optimization_runs",
            select="id,kind,city_id,is_simulation,total_distance_km,baseline_distance_km,runtime_s,created_at,updated_at,result",
            filters=filters,
            order="created_at.desc",
            limit=limit,
        )

    def get_run_with_details(self, run_id: str) -> Optional[dict[str, Any]]:
        run = self.get_row("optimization_runs", run_id)
        if not run:
            return None
        routes = self.list_rows(
            "routes",
            filters={"run_id": f"eq.{run_id}"},
            order="created_at.asc",
        )
        route_ids = [r["id"] for r in routes if r.get("id")]
        stops_by_route: dict[str, list[dict[str, Any]]] = {rid: [] for rid in route_ids}
        if route_ids:
            in_filter = ",".join(route_ids)
            stops = self.list_rows(
                "route_stops",
                filters={"route_id": f"in.({in_filter})"},
                order="sequence.asc",
            )
            for s in stops:
                stops_by_route.setdefault(s["route_id"], []).append(s)
        for r in routes:
            r["stops"] = stops_by_route.get(r["id"], [])
        assignments = self.list_rows(
            "vehicle_assignments",
            filters={"run_id": f"eq.{run_id}"},
            order="created_at.asc",
        )
        baseline = run.get("baseline_distance_km")
        total = run.get("total_distance_km")
        reduction = (
            round(distance_reduction_pct(float(baseline), float(total)), 2)
            if baseline is not None and total is not None and float(baseline) > 0
            else None
        )
        return {
            **run,
            "distance_reduction_pct": reduction,
            "routes": routes,
            "assignments": assignments,
        }

    def apply_run_to_fleet(self, run_id: str) -> dict[str, Any]:
        run = self.get_run_with_details(run_id)
        if not run:
            raise SupabaseRepositoryError("Optimization run not found", 404)
        if run.get("is_simulation"):
            raise SupabaseRepositoryError("Simulation runs cannot modify fleet records", 422)

        assignments = run.get("assignments") or []
        if not assignments:
            # Fall back to result payload if child rows were omitted
            result = run.get("result") or {}
            if run.get("kind") == "routing":
                for rt in result.get("routes", []):
                    for st in rt.get("stops", []):
                        if _is_uuid(rt.get("vehicle_id")) and _is_uuid(st.get("delivery_id")):
                            assignments.append(
                                {
                                    "vehicle_id": rt["vehicle_id"],
                                    "driver_id": rt.get("driver_id"),
                                    "delivery_id": st["delivery_id"],
                                }
                            )
            elif run.get("kind") == "allocation":
                for a in result.get("assignments", []):
                    for did in a.get("delivery_ids", []):
                        if _is_uuid(a.get("vehicle_id")) and _is_uuid(did):
                            assignments.append(
                                {
                                    "vehicle_id": a["vehicle_id"],
                                    "driver_id": a.get("driver_id"),
                                    "delivery_id": did,
                                }
                            )

        updated_deliveries = 0
        updated_vehicles: set[str] = set()
        for item in assignments:
            did = item.get("delivery_id")
            vid = item.get("vehicle_id")
            drv_id = item.get("driver_id")
            if not (_is_uuid(did) and _is_uuid(vid)):
                continue
            rows = self.update_rows(
                "deliveries",
                {"id": f"eq.{did}", "status": "in.(Pending,Assigned)"},
                {
                    "assigned_vehicle_id": vid,
                    "assigned_driver_id": drv_id if _is_uuid(drv_id) else None,
                    "status": "Assigned",
                },
            )
            updated_deliveries += len(rows)
            if vid not in updated_vehicles:
                self.update_rows(
                    "vehicles",
                    {"id": f"eq.{vid}", "status": "eq.Available"},
                    {"status": "On Route"},
                )
                updated_vehicles.add(vid)

        return {
            "run_id": run_id,
            "updated_deliveries": updated_deliveries,
            "updated_vehicles": len(updated_vehicles),
        }

    def validate_city_scope(self, city_id: Optional[str], vehicles: list[Any], deliveries: list[Any]) -> Optional[str]:
        """Ensure optimization never mixes records from different cities."""
        v_cities = {getattr(v, "city_id", None) for v in vehicles if getattr(v, "city_id", None)}
        d_cities = {getattr(d, "city_id", None) for d in deliveries if getattr(d, "city_id", None)}
        all_cities = v_cities | d_cities
        if city_id:
            if not _is_uuid(city_id):
                raise SupabaseRepositoryError("Invalid city_id format (UUID expected)", 422)
            if self.is_enabled:
                self.get_city(city_id)
            if any(c != city_id for c in all_cities):
                raise SupabaseRepositoryError(
                    "Cross-city optimization is disabled: all selected vehicles and deliveries must belong to the target city.",
                    422,
                )
            return city_id
        if len(all_cities) > 1:
            raise SupabaseRepositoryError(
                "Cross-city optimization is disabled: vehicles and deliveries from multiple cities cannot be combined in one run.",
                422,
            )
        return next(iter(all_cities), None)

    def get_analytics_summary(self, city_id: Optional[str] = None) -> dict[str, Any]:
        selected_city: Optional[dict[str, Any]] = None
        row_filter: Optional[dict[str, str]] = None
        if city_id:
            selected_city = self.get_row("cities", city_id)
            if not selected_city:
                raise SupabaseRepositoryError("City not found", 404)
            row_filter = {"city_id": f"eq.{city_id}"}

        vehicles = self.list_rows(
            "vehicles",
            select="id,city_id,name,registration_number,status,capacity_kg,vehicle_type,fuel_type,fuel_efficiency_kmpl",
            filters=row_filter,
        )
        drivers = self.list_rows(
            "drivers",
            select="id,city_id,full_name,availability,assigned_vehicle_id",
            filters=row_filter,
        )
        deliveries = self.list_rows(
            "deliveries",
            select="id,city_id,reference,status,priority,weight_kg,deadline,assigned_vehicle_id,assigned_driver_id,created_at,completed_at",
            filters=row_filter,
        )
        runs = self.list_rows(
            "optimization_runs",
            select="id,kind,city_id,is_simulation,total_distance_km,baseline_distance_km,runtime_s,created_at,result",
            filters=row_filter,
            order="created_at.desc",
            limit=50,
        )
        if city_id:
            run_ids = [r["id"] for r in runs if r.get("id")]
            routes = (
                self.list_rows(
                    "routes",
                    select="id,run_id,vehicle_id,distance_km,duration_min,fuel_liters,cost",
                    filters={"run_id": f"in.({','.join(run_ids)})"},
                )
                if run_ids
                else []
            )
        else:
            routes = self.list_rows("routes", select="id,run_id,vehicle_id,distance_km,duration_min,fuel_liters,cost")

        cities_breakdown: list[dict[str, Any]] = []
        if not city_id:
            try:
                all_cities = self.list_rows("cities", order="created_at.asc")
                for c in all_cities:
                    cid = c["id"]
                    c_vehs = [v for v in vehicles if v.get("city_id") == cid]
                    c_drvs = [d for d in drivers if d.get("city_id") == cid]
                    c_dlvs = [dl for dl in deliveries if dl.get("city_id") == cid]
                    on_route = sum(1 for v in c_vehs if v.get("status") == "On Route")
                    cities_breakdown.append(
                        {
                            "city_id": cid,
                            "city_name": c["city_name"],
                            "state": c["state"],
                            "is_active": c.get("is_active", True),
                            "vehicles": len(c_vehs),
                            "drivers": len(c_drvs),
                            "deliveries": len(c_dlvs),
                            "completed_deliveries": sum(1 for dl in c_dlvs if dl.get("status") == "Completed"),
                            "utilization_pct": round((on_route / len(c_vehs)) * 100.0, 1) if c_vehs else 0.0,
                        }
                    )
            except SupabaseRepositoryError:
                cities_breakdown = []
        settings_rows = self.list_rows("app_settings", select="fuel_price_per_liter,avg_speed_kmph,service_minutes,currency", limit=1)
        app_settings = settings_rows[0] if settings_rows else {
            "fuel_price_per_liter": 100.0,
            "avg_speed_kmph": 30.0,
            "service_minutes": 10,
            "currency": "INR",
        }
        fuel_price = float(app_settings.get("fuel_price_per_liter") or 100.0)

        v_status = {"Available": 0, "On Route": 0, "Maintenance": 0, "Broken Down": 0}
        vehicle_map: dict[str, dict[str, Any]] = {}
        eff_values: list[float] = []
        for v in vehicles:
            vehicle_map[v["id"]] = v
            st = v.get("status", "")
            if st in v_status:
                v_status[st] += 1
            eff = v.get("fuel_efficiency_kmpl")
            if eff is not None and float(eff) > 0:
                eff_values.append(float(eff))
        avg_fleet_kmpl = round(sum(eff_values) / len(eff_values), 2) if eff_values else 15.0

        d_avail = {"Available": 0, "On Duty": 0, "Off Duty": 0, "On Leave": 0}
        driver_by_vehicle: dict[str, dict[str, Any]] = {}
        for d in drivers:
            av = d.get("availability", "")
            if av in d_avail:
                d_avail[av] += 1
            if d.get("assigned_vehicle_id"):
                driver_by_vehicle[d["assigned_vehicle_id"]] = d

        now_utc = datetime.now(timezone.utc)
        dlv_status = {"Pending": 0, "Assigned": 0, "In Transit": 0, "Completed": 0, "Cancelled": 0}
        dlv_priority = {"High": 0, "Medium": 0, "Low": 0}
        delayed_count = 0
        unassigned_active = 0
        activity_by_day: dict[str, dict[str, int]] = {}
        dlv_by_vehicle: dict[str, list[dict[str, Any]]] = {}
        dlv_by_driver: dict[str, list[dict[str, Any]]] = {}
        alerts: list[dict[str, Any]] = []

        for dlv in deliveries:
            st = dlv.get("status", "")
            pr = dlv.get("priority", "")
            if st in dlv_status:
                dlv_status[st] += 1
            if pr in dlv_priority:
                dlv_priority[pr] += 1
            if dlv.get("assigned_vehicle_id"):
                dlv_by_vehicle.setdefault(dlv["assigned_vehicle_id"], []).append(dlv)
            if dlv.get("assigned_driver_id"):
                dlv_by_driver.setdefault(dlv["assigned_driver_id"], []).append(dlv)

            if st in ("Pending", "Assigned") and not dlv.get("assigned_vehicle_id"):
                unassigned_active += 1

            # Parse deadline to identify delayed deliveries honestly
            dl_raw = dlv.get("deadline")
            if dl_raw:
                try:
                    dl_dt = datetime.fromisoformat(str(dl_raw).replace("Z", "+00:00"))
                    comp_raw = dlv.get("completed_at")
                    if st == "Completed" and comp_raw:
                        comp_dt = datetime.fromisoformat(str(comp_raw).replace("Z", "+00:00"))
                        if comp_dt > dl_dt:
                            delayed_count += 1
                    elif st not in ("Completed", "Cancelled") and dl_dt < now_utc:
                        delayed_count += 1
                        alerts.append({
                            "id": f"delayed-{dlv['id']}",
                            "severity": "critical" if pr == "High" else "warning",
                            "category": "delayed_delivery",
                            "message": f"Delivery {dlv.get('reference') or dlv['id'][:8]} is past its deadline",
                        })
                except ValueError:
                    pass

            created_raw = dlv.get("created_at")
            if created_raw:
                day_key = str(created_raw)[:10]
                bucket = activity_by_day.setdefault(day_key, {"created": 0, "completed": 0, "in_transit": 0, "pending": 0})
                bucket["created"] += 1
                if st == "In Transit":
                    bucket["in_transit"] += 1
                elif st in ("Pending", "Assigned"):
                    bucket["pending"] += 1
            comp_raw = dlv.get("completed_at")
            if comp_raw:
                comp_day = str(comp_raw)[:10]
                bucket = activity_by_day.setdefault(comp_day, {"created": 0, "completed": 0, "in_transit": 0, "pending": 0})
                bucket["completed"] += 1

        # Operational alerts derived strictly from real records
        for v in vehicles:
            if v.get("status") == "Broken Down":
                alerts.append({
                    "id": f"breakdown-{v['id']}",
                    "severity": "critical",
                    "category": "vehicle_breakdown",
                    "message": f"Vehicle {v.get('name', v['id'][:8])} ({v.get('registration_number', '')}) is Broken Down",
                })
            elif v.get("status") == "Maintenance":
                alerts.append({
                    "id": f"maint-{v['id']}",
                    "severity": "warning",
                    "category": "maintenance",
                    "message": f"Vehicle {v.get('name', v['id'][:8])} is currently in Maintenance",
                })
        for d in drivers:
            if d.get("availability") in ("Off Duty", "On Leave") and d.get("assigned_vehicle_id"):
                veh_name = vehicle_map.get(d["assigned_vehicle_id"], {}).get("name", "Assigned vehicle")
                alerts.append({
                    "id": f"driver-{d['id']}",
                    "severity": "warning",
                    "category": "driver_availability",
                    "message": f"Driver {d.get('full_name', '')} is {d.get('availability')} (assigned to {veh_name})",
                })
        if unassigned_active > 0:
            alerts.append({
                "id": "unassigned-deliveries",
                "severity": "info",
                "category": "unassigned_deliveries",
                "message": f"{unassigned_active} active delivery(s) do not yet have an assigned vehicle",
            })

        runs_by_kind = {"allocation": 0, "routing": 0, "quantum": 0, "reoptimize": 0}
        routing_runs = []
        quantum_runs = []
        runtimes = []
        routes_by_run: dict[str, list[dict[str, Any]]] = {}
        for rt in routes:
            if rt.get("run_id"):
                routes_by_run.setdefault(rt["run_id"], []).append(rt)

        for r in runs:
            k = r.get("kind", "")
            if k in runs_by_kind:
                runs_by_kind[k] += 1
            if r.get("runtime_s") is not None:
                runtimes.append(float(r["runtime_s"]))
            if k == "routing" and not r.get("is_simulation") and r.get("total_distance_km") is not None:
                routing_runs.append(r)
            elif k == "quantum":
                quantum_runs.append(r)

        total_opt_km = round(sum(float(r["total_distance_km"]) for r in routing_runs), 2)
        baseline_runs = [r for r in routing_runs if r.get("baseline_distance_km") is not None and float(r["baseline_distance_km"]) > 0]
        total_base_km = round(sum(float(r["baseline_distance_km"]) for r in baseline_runs), 2)
        paired_opt_km = sum(float(r["total_distance_km"]) for r in baseline_runs)
        distance_saved_km = round(max(0.0, total_base_km - paired_opt_km), 2)
        avg_reduction = round(distance_reduction_pct(total_base_km, paired_opt_km), 2) if total_base_km > 0 else 0.0

        total_fuel = round(sum(float(rt.get("fuel_liters") or 0) for rt in routes), 2)
        total_cost = round(sum(float(rt.get("cost") or 0) for rt in routes), 2)
        avg_runtime = round(sum(runtimes) / len(runtimes), 4) if runtimes else 0.0

        # Estimated fuel & cost savings derived from actual baseline vs optimized distance and fleet efficiency
        est_baseline_fuel = round(total_base_km / avg_fleet_kmpl, 2) if total_base_km > 0 and avg_fleet_kmpl > 0 else 0.0
        est_opt_fuel_paired = round(paired_opt_km / avg_fleet_kmpl, 2) if paired_opt_km > 0 and avg_fleet_kmpl > 0 else 0.0
        est_fuel_saved = round(max(0.0, est_baseline_fuel - est_opt_fuel_paired), 2)
        est_cost_savings = round(est_fuel_saved * fuel_price, 2)
        cost_per_km = round(total_cost / total_opt_km, 2) if total_opt_km > 0 and total_cost > 0 else None

        recent_runs = []
        for r in runs[:15]:
            tot = r.get("total_distance_km")
            base = r.get("baseline_distance_km")
            red = (
                round(distance_reduction_pct(float(base), float(tot)), 2)
                if tot is not None and base is not None and float(base) > 0
                else None
            )
            recent_runs.append(
                {
                    "id": r["id"],
                    "kind": r["kind"],
                    "is_simulation": r["is_simulation"],
                    "total_distance_km": float(tot) if tot is not None else None,
                    "baseline_distance_km": float(base) if base is not None else None,
                    "distance_reduction_pct": red,
                    "runtime_s": float(r["runtime_s"]) if r.get("runtime_s") is not None else None,
                    "created_at": r["created_at"],
                }
            )

        distance_trend = []
        fuel_trend = []
        for idx, r in enumerate(reversed(routing_runs[:12]), start=1):
            tot = float(r["total_distance_km"])
            base = float(r["baseline_distance_km"]) if r.get("baseline_distance_km") is not None else None
            red = round(distance_reduction_pct(base, tot), 2) if base and base > 0 else 0.0
            run_routes = routes_by_run.get(r["id"], [])
            run_fuel = round(sum(float(rt.get("fuel_liters") or 0) for rt in run_routes), 2)
            if run_fuel == 0 and tot > 0:
                run_fuel = round(tot / avg_fleet_kmpl, 2)
            base_fuel = round(base / avg_fleet_kmpl, 2) if base and base > 0 else None
            saved_fuel = round(max(0.0, (base_fuel or 0.0) - run_fuel), 2) if base_fuel is not None else None
            distance_trend.append(
                {
                    "id": r["id"],
                    "label": f"Run #{idx}",
                    "optimized_km": round(tot, 2),
                    "baseline_km": round(base, 2) if base is not None else None,
                    "reduction_pct": red,
                    "created_at": r["created_at"],
                }
            )
            fuel_trend.append(
                {
                    "id": r["id"],
                    "label": f"Run #{idx}",
                    "estimated_baseline_liters": base_fuel,
                    "estimated_optimized_liters": run_fuel,
                    "estimated_saved_liters": saved_fuel,
                    "created_at": r["created_at"],
                }
            )

        delivery_activity = [
            {"date": day, **counts}
            for day, counts in sorted(activity_by_day.items())[-14:]
        ]

        vehicle_utilization = []
        for v in vehicles:
            assigned_dlvs = dlv_by_vehicle.get(v["id"], [])
            active_load = sum(
                float(d.get("weight_kg") or 0)
                for d in assigned_dlvs
                if d.get("status") not in ("Completed", "Cancelled")
            )
            cap = float(v.get("capacity_kg") or 0)
            load_pct = round(min(100.0, (active_load / cap) * 100.0), 1) if cap > 0 else 0.0
            drv = driver_by_vehicle.get(v["id"])
            vehicle_utilization.append({
                "id": v["id"],
                "name": v.get("name", v["id"][:8]),
                "registration_number": v.get("registration_number", ""),
                "status": v.get("status", "Available"),
                "vehicle_type": v.get("vehicle_type", ""),
                "capacity_kg": cap,
                "active_load_kg": round(active_load, 1),
                "load_utilization_pct": load_pct,
                "assigned_deliveries": len(assigned_dlvs),
                "fuel_efficiency_kmpl": float(v.get("fuel_efficiency_kmpl") or avg_fleet_kmpl),
                "driver_name": drv.get("full_name") if drv else None,
            })

        driver_performance = []
        for d in drivers:
            assigned_dlvs = dlv_by_driver.get(d["id"], [])
            # Also count deliveries assigned to the driver's vehicle if assigned_driver_id wasn't explicitly set
            if not assigned_dlvs and d.get("assigned_vehicle_id"):
                assigned_dlvs = [
                    dl for dl in dlv_by_vehicle.get(d["assigned_vehicle_id"], [])
                    if not dl.get("assigned_driver_id")
                ]
            completed_cnt = sum(1 for dl in assigned_dlvs if dl.get("status") == "Completed")
            in_transit_cnt = sum(1 for dl in assigned_dlvs if dl.get("status") == "In Transit")
            veh = vehicle_map.get(d.get("assigned_vehicle_id") or "")
            driver_performance.append({
                "id": d["id"],
                "full_name": d.get("full_name", "Driver"),
                "availability": d.get("availability", "Available"),
                "assigned_vehicle_name": veh.get("name") if veh else None,
                "assigned_deliveries": len(assigned_dlvs),
                "completed_deliveries": completed_cnt,
                "in_transit_deliveries": in_transit_cnt,
                "total_weight_kg": round(sum(float(dl.get("weight_kg") or 0) for dl in assigned_dlvs), 1),
            })

        q_feasible = 0
        q_gaps: list[float] = []
        qaoa_rt: list[float] = []
        exact_rt: list[float] = []
        ortools_rt: list[float] = []
        latest_quantum = None
        for qr in quantum_runs:
            res = qr.get("result") or {}
            qaoa_res = res.get("qaoa") or {}
            exact_res = res.get("exact") or {}
            ort_res = res.get("ortools") or {}
            if qaoa_res.get("feasible"):
                q_feasible += 1
            if res.get("qaoa_optimality_gap_pct") is not None:
                q_gaps.append(float(res["qaoa_optimality_gap_pct"]))
            if qaoa_res.get("runtime_s") is not None:
                qaoa_rt.append(float(qaoa_res["runtime_s"]))
            if exact_res.get("runtime_s") is not None:
                exact_rt.append(float(exact_res["runtime_s"]))
            if ort_res.get("runtime_s") is not None:
                ortools_rt.append(float(ort_res["runtime_s"]))
            if latest_quantum is None and res:
                latest_quantum = {
                    "run_id": qr["id"],
                    "created_at": qr["created_at"],
                    "qaoa_objective_km": qaoa_res.get("objective_km"),
                    "exact_objective_km": exact_res.get("objective_km"),
                    "ortools_objective_km": ort_res.get("objective_km"),
                    "qaoa_runtime_s": qaoa_res.get("runtime_s"),
                    "exact_runtime_s": exact_res.get("runtime_s"),
                    "ortools_runtime_s": ort_res.get("runtime_s"),
                    "qaoa_feasible": qaoa_res.get("feasible"),
                    "optimality_gap_pct": res.get("qaoa_optimality_gap_pct"),
                    "qubits": (qaoa_res.get("config") or {}).get("qubits"),
                }

        total_veh = len(vehicles)
        total_dlv = len(deliveries)
        utilization_pct = round((v_status["On Route"] / total_veh) * 100.0, 1) if total_veh > 0 else 0.0
        completion_pct = round((dlv_status["Completed"] / total_dlv) * 100.0, 1) if total_dlv > 0 else 0.0

        return {
            "scope": "city" if selected_city else "consolidated",
            "city": selected_city,
            "cities_breakdown": cities_breakdown,
            "fleet": {
                "total": total_veh,
                "available": v_status["Available"],
                "on_route": v_status["On Route"],
                "maintenance": v_status["Maintenance"],
                "broken_down": v_status["Broken Down"],
                "utilization_pct": utilization_pct,
                "active_capable": v_status["Available"] + v_status["On Route"],
                "avg_fuel_efficiency_kmpl": avg_fleet_kmpl,
                "total_capacity_kg": round(sum(float(v.get("capacity_kg") or 0) for v in vehicles), 1),
            },
            "drivers": {
                "total": len(drivers),
                "available": d_avail["Available"],
                "on_duty": d_avail["On Duty"],
                "off_duty": d_avail["Off Duty"],
                "on_leave": d_avail["On Leave"],
            },
            "deliveries": {
                "total": total_dlv,
                "pending": dlv_status["Pending"],
                "assigned": dlv_status["Assigned"],
                "in_transit": dlv_status["In Transit"],
                "completed": dlv_status["Completed"],
                "cancelled": dlv_status["Cancelled"],
                "delayed": delayed_count,
                "unassigned": unassigned_active,
                "completion_pct": completion_pct,
                "high_priority": dlv_priority["High"],
                "medium_priority": dlv_priority["Medium"],
                "low_priority": dlv_priority["Low"],
                "total_weight_kg": round(sum(float(d.get("weight_kg") or 0) for d in deliveries), 1),
            },
            "optimization": {
                "total_runs": len(runs),
                "runs_by_kind": runs_by_kind,
                "total_distance_km": total_opt_km,
                "total_baseline_distance_km": total_base_km,
                "distance_saved_km": distance_saved_km,
                "avg_distance_reduction_pct": avg_reduction,
                "total_fuel_liters": total_fuel,
                "total_cost": total_cost,
                "cost_per_km": cost_per_km,
                "avg_runtime_s": avg_runtime,
                "estimated_baseline_fuel_liters": est_baseline_fuel,
                "estimated_fuel_saved_liters": est_fuel_saved,
                "estimated_cost_savings": est_cost_savings,
                "is_fuel_estimated": True,
                "fuel_assumptions": [
                    f"Average fleet fuel efficiency: {avg_fleet_kmpl} km/L across registered vehicles",
                    f"Fuel price: {fuel_price} {app_settings.get('currency', 'INR')}/L from app_settings",
                    "Baseline distance uses unconsolidated depot-to-stop round-trips per delivery",
                    "Distances computed via Haversine (or OSRM when enabled); values are modelled estimates, not odometer/fuel-sensor readings",
                ],
            },
            "recent_runs": recent_runs,
            "distance_trend": distance_trend,
            "fuel_trend": fuel_trend,
            "delivery_activity": delivery_activity,
            "vehicle_utilization": vehicle_utilization,
            "driver_performance": driver_performance,
            "quantum_summary": {
                "total_runs": len(quantum_runs),
                "feasible_runs": q_feasible,
                "avg_optimality_gap_pct": round(sum(q_gaps) / len(q_gaps), 2) if q_gaps else None,
                "avg_qaoa_runtime_s": round(sum(qaoa_rt) / len(qaoa_rt), 4) if qaoa_rt else None,
                "avg_exact_runtime_s": round(sum(exact_rt) / len(exact_rt), 4) if exact_rt else None,
                "avg_ortools_runtime_s": round(sum(ortools_rt) / len(ortools_rt), 4) if ortools_rt else None,
                "latest": latest_quantum,
            },
            "alerts": alerts,
            "settings": app_settings,
        }


def get_repository(
    auth: AuthContext = Depends(current_auth),
    settings: Settings = Depends(get_settings),
) -> SupabaseRepository:
    return SupabaseRepository(
        supabase_url=settings.supabase_url,
        anon_key=settings.supabase_anon_key,
        access_token=auth.token,
    )
