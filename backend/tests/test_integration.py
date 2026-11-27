import ast
import json
import pathlib
import time
import uuid

import httpx
import jwt
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

from app.core.auth import AuthContext, current_auth
from app.core.config import Settings, get_settings
from app.main import app
from app.services.supabase_repo import SupabaseRepository, get_repository

TEST_JWT_SECRET = "test-super-secret-jwt-token-with-at-least-32-chars"
TEST_USER_ID = str(uuid.uuid4())


def _make_jwt(secret: str = TEST_JWT_SECRET, sub: str = TEST_USER_ID, aud: str = "authenticated", exp_offset: int = 3600) -> str:
    now = int(time.time())
    return jwt.encode(
        {"sub": sub, "aud": aud, "role": "authenticated", "iat": now, "exp": now + exp_offset},
        secret,
        algorithm="HS256",
    )


class FakePostgREST:
    """In-memory PostgREST simulator verifying user JWT forwarding and RLS scoping."""

    def __init__(self, expected_token: str):
        self.expected_token = expected_token
        self.tables: dict[str, list[dict]] = {
            "cities": [],
            "depots": [],
            "vehicles": [],
            "drivers": [],
            "deliveries": [],
            "optimization_runs": [],
            "routes": [],
            "route_stops": [],
            "vehicle_assignments": [],
            "app_settings": [
                {
                    "user_id": TEST_USER_ID,
                    "fuel_price_per_liter": 102.5,
                    "avg_speed_kmph": 28.0,
                    "service_minutes": 10,
                    "currency": "INR",
                }
            ],
        }
        self.seen_auth_headers: list[str] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        auth = request.headers.get("Authorization", "")
        apikey = request.headers.get("apikey", "")
        self.seen_auth_headers.append(auth)
        if auth != f"Bearer {self.expected_token}" or apikey != "test-anon-key":
            return httpx.Response(401, json={"message": "Unauthorized"})

        table = request.url.path.split("/rest/v1/")[-1]
        if table not in self.tables:
            return httpx.Response(404, json={"message": f"Unknown table {table}"})

        if request.method == "GET":
            rows = list(self.tables[table])
            for k, v in request.url.params.items():
                if k in ("select", "order", "limit"):
                    continue
                if v.startswith("eq."):
                    target = v[3:]
                    rows = [r for r in rows if str(r.get(k)) == target]
                elif v.startswith("in.(") and v.endswith(")"):
                    targets = set(v[4:-1].split(","))
                    rows = [r for r in rows if str(r.get(k)) in targets]
            order = request.url.params.get("order")
            if order:
                col, _, direction = order.partition(".")
                rows.sort(key=lambda r: r.get(col) or "", reverse=(direction == "desc"))
            limit = request.url.params.get("limit")
            if limit:
                rows = rows[: int(limit)]
            return httpx.Response(200, json=rows)

        if request.method == "POST":
            payload = json.loads(request.content.decode("utf-8"))
            items = payload if isinstance(payload, list) else [payload]
            inserted = []
            for item in items:
                row = {
                    "id": item.get("id") or str(uuid.uuid4()),
                    "user_id": TEST_USER_ID,
                    "created_at": item.get("created_at") or "2026-11-27T10:00:00Z",
                    "updated_at": "2026-11-27T10:00:00Z",
                    **item,
                }
                self.tables[table].append(row)
                inserted.append(row)
            return httpx.Response(201, json=inserted)

        if request.method == "PATCH":
            payload = json.loads(request.content.decode("utf-8"))
            updated = []
            for row in self.tables[table]:
                match = True
                for k, v in request.url.params.items():
                    if v.startswith("eq.") and str(row.get(k)) != v[3:]:
                        match = False
                    elif v.startswith("in.(") and v.endswith(")") and str(row.get(k)) not in set(v[4:-1].split(",")):
                        match = False
                if match:
                    row.update(payload)
                    updated.append(row)
            return httpx.Response(200, json=updated)

        if request.method == "DELETE":
            deleted = []
            remaining = []
            for row in self.tables[table]:
                match = True
                for k, v in request.url.params.items():
                    if k in ("select", "order", "limit"):
                        continue
                    if v.startswith("eq.") and str(row.get(k)) != v[3:]:
                        match = False
                    elif v.startswith("in.(") and v.endswith(")") and str(row.get(k)) not in set(v[4:-1].split(",")):
                        match = False
                if match:
                    deleted.append(row)
                else:
                    remaining.append(row)
            self.tables[table] = remaining
            return httpx.Response(200, json=deleted)

        return httpx.Response(405, json={"message": "Method not allowed"})


@pytest.fixture
def integration_env():
    token = _make_jwt()
    db = FakePostgREST(token)
    transport = httpx.MockTransport(db.handler)

    v1 = str(uuid.uuid4())
    v2 = str(uuid.uuid4())
    dr1 = str(uuid.uuid4())
    dr2 = str(uuid.uuid4())
    d1 = str(uuid.uuid4())
    d2 = str(uuid.uuid4())
    d3 = str(uuid.uuid4())

    db.tables["vehicles"] = [
        {
            "id": v1,
            "registration_number": "TS09-AB-1001",
            "name": "Tata Ace",
            "vehicle_type": "Mini Truck",
            "capacity_kg": 750,
            "fuel_type": "Diesel",
            "fuel_efficiency_kmpl": 18,
            "status": "Available",
            "depot_lat": 17.385,
            "depot_lng": 78.4867,
        },
        {
            "id": v2,
            "registration_number": "TS09-AB-1002",
            "name": "Bolero Pickup",
            "vehicle_type": "Van",
            "capacity_kg": 1000,
            "fuel_type": "Diesel",
            "fuel_efficiency_kmpl": 14,
            "status": "Available",
            "depot_lat": 17.4401,
            "depot_lng": 78.3489,
        },
    ]
    db.tables["drivers"] = [
        {"id": dr1, "full_name": "Ravi Kumar", "availability": "Available", "assigned_vehicle_id": v1},
        {"id": dr2, "full_name": "Srinivas Reddy", "availability": "Available", "assigned_vehicle_id": v2},
    ]
    db.tables["deliveries"] = [
        {"id": d1, "reference": "DLV-1", "priority": "High", "weight_kg": 80, "status": "Pending"},
        {"id": d2, "reference": "DLV-2", "priority": "Medium", "weight_kg": 120, "status": "Pending"},
        {"id": d3, "reference": "DLV-3", "priority": "Low", "weight_kg": 40, "status": "Completed"},
    ]

    test_settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="test-anon-key",
        supabase_jwt_secret=TEST_JWT_SECRET,
        auth_required=True,
    )

    def override_settings():
        return test_settings

    def override_repo(
        auth: AuthContext = Depends(current_auth),
        settings: Settings = Depends(get_settings),
    ):
        return SupabaseRepository(
            supabase_url=settings.supabase_url,
            anon_key=settings.supabase_anon_key,
            access_token=auth.token,
            transport=transport,
        )

    app.dependency_overrides[get_settings] = override_settings
    app.dependency_overrides[get_repository] = override_repo
    try:
        yield {
            "client": TestClient(app),
            "token": token,
            "db": db,
            "ids": {"v1": v1, "v2": v2, "dr1": dr1, "dr2": dr2, "d1": d1, "d2": d2, "d3": d3},
        }
    finally:
        app.dependency_overrides.clear()


def test_jwt_validation_rejects_bad_and_expired_tokens(integration_env):
    c = integration_env["client"]
    bad_sig = _make_jwt(secret="wrong-secret-key-that-does-not-match-32ch")
    expired = _make_jwt(exp_offset=-60)
    wrong_aud = _make_jwt(aud="anon")

    for tok in (bad_sig, expired, wrong_aud):
        res = c.get("/runs", headers={"Authorization": f"Bearer {tok}"})
        assert res.status_code == 401


def test_es256_jwks_jwt_verification(monkeypatch, integration_env):
    from cryptography.hazmat.primitives.asymmetric import ec
    from app.core import auth as auth_mod

    priv_key = ec.generate_private_key(ec.SECP256R1())
    pub_key = priv_key.public_key()
    now = int(time.time())
    es_token = jwt.encode(
        {
            "sub": TEST_USER_ID,
            "aud": "authenticated",
            "iss": "https://example.supabase.co/auth/v1",
            "role": "authenticated",
            "iat": now,
            "exp": now + 3600,
        },
        priv_key,
        algorithm="ES256",
        headers={"kid": "test-es256-kid"},
    )
    bad_iss_token = jwt.encode(
        {
            "sub": TEST_USER_ID,
            "aud": "authenticated",
            "iss": "https://wrong-project.supabase.co/auth/v1",
            "role": "authenticated",
            "iat": now,
            "exp": now + 3600,
        },
        priv_key,
        algorithm="ES256",
        headers={"kid": "test-es256-kid"},
    )

    class FakeSigningKey:
        key = pub_key

    class FakeJWKClient:
        def get_signing_key_from_jwt(self, token):
            return FakeSigningKey()

    monkeypatch.setattr(auth_mod, "_jwk_client", lambda url: FakeJWKClient())
    c = integration_env["client"]
    ids = integration_env["ids"]
    res = c.post(
        "/routing/optimize",
        json={
            "vehicles": [
                {
                    "id": ids["v1"],
                    "name": "Tata Ace",
                    "capacity_kg": 750,
                    "fuel_efficiency_kmpl": 18,
                    "status": "Available",
                    "depot_lat": 17.385,
                    "depot_lng": 78.4867,
                    "driver_available": True,
                }
            ],
            "deliveries": [
                {"id": ids["d1"], "weight_kg": 80, "priority": "High", "lat": 17.4435, "lng": 78.3772, "status": "Pending"}
            ],
            "persist": False,
            "time_limit_s": 2,
        },
        headers={"Authorization": f"Bearer {es_token}"},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "OK"
    bad_res = c.get("/runs", headers={"Authorization": f"Bearer {bad_iss_token}"})
    assert bad_res.status_code == 401


def test_routing_persists_run_and_get_run_returns_details(integration_env):
    c = integration_env["client"]
    ids = integration_env["ids"]
    db = integration_env["db"]
    headers = {"Authorization": f"Bearer {integration_env['token']}"}

    payload = {
        "vehicles": [
            {
                "id": ids["v1"],
                "name": "Tata Ace",
                "capacity_kg": 750,
                "fuel_efficiency_kmpl": 18,
                "status": "Available",
                "depot_lat": 17.385,
                "depot_lng": 78.4867,
                "driver_id": ids["dr1"],
                "driver_available": True,
            },
            {
                "id": ids["v2"],
                "name": "Bolero Pickup",
                "capacity_kg": 1000,
                "fuel_efficiency_kmpl": 14,
                "status": "Available",
                "depot_lat": 17.4401,
                "depot_lng": 78.3489,
                "driver_id": ids["dr2"],
                "driver_available": True,
            },
        ],
        "deliveries": [
            {"id": ids["d1"], "weight_kg": 80, "priority": "High", "lat": 17.4435, "lng": 78.3772, "status": "Pending"},
            {"id": ids["d2"], "weight_kg": 120, "priority": "Medium", "lat": 17.4126, "lng": 78.4482, "status": "Pending"},
        ],
        "time_limit_s": 2,
    }
    r = c.post("/routing/optimize", json=payload, headers=headers)
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "OK"
    assert body["persisted"] is True
    assert body["run_id"] is not None
    assert body["baseline_distance_km"] > 0
    assert len(db.tables["optimization_runs"]) == 1
    assert len(db.tables["routes"]) >= 1
    assert len(db.tables["route_stops"]) == 2
    assert len(db.tables["vehicle_assignments"]) == 2
    assert all(h == f"Bearer {integration_env['token']}" for h in db.seen_auth_headers)

    fetched = c.get(f"/runs/{body['run_id']}", headers=headers)
    assert fetched.status_code == 200
    run_data = fetched.json()
    assert run_data["id"] == body["run_id"]
    assert run_data["kind"] == "routing"
    assert len(run_data["routes"]) >= 1
    assert sum(len(rt["stops"]) for rt in run_data["routes"]) == 2

    applied = c.post(f"/runs/{body['run_id']}/apply", headers=headers)
    assert applied.status_code == 200
    assert applied.json()["updated_deliveries"] == 2
    assert all(d["status"] == "Assigned" for d in db.tables["deliveries"] if d["id"] in (ids["d1"], ids["d2"]))


def test_allocation_quantum_reoptimize_persistence_and_analytics_summary(integration_env):
    c = integration_env["client"]
    ids = integration_env["ids"]
    db = integration_env["db"]
    headers = {"Authorization": f"Bearer {integration_env['token']}"}

    vehicles = [
        {
            "id": ids["v1"],
            "name": "Tata Ace",
            "capacity_kg": 750,
            "fuel_efficiency_kmpl": 18,
            "status": "Available",
            "depot_lat": 17.385,
            "depot_lng": 78.4867,
            "driver_id": ids["dr1"],
            "driver_available": True,
        },
        {
            "id": ids["v2"],
            "name": "Bolero Pickup",
            "capacity_kg": 1000,
            "fuel_efficiency_kmpl": 14,
            "status": "Available",
            "depot_lat": 17.4401,
            "depot_lng": 78.3489,
            "driver_id": ids["dr2"],
            "driver_available": True,
        },
    ]
    deliveries = [
        {"id": ids["d1"], "weight_kg": 80, "priority": "High", "lat": 17.4435, "lng": 78.3772, "status": "Pending"},
        {"id": ids["d2"], "weight_kg": 120, "priority": "Medium", "lat": 17.4126, "lng": 78.4482, "status": "Pending"},
    ]

    alloc = c.post("/allocation/run", json={"vehicles": vehicles, "deliveries": deliveries}, headers=headers)
    assert alloc.status_code == 200 and alloc.json()["persisted"] is True

    quantum = c.post(
        "/quantum/run",
        json={"vehicles": vehicles, "deliveries": deliveries, "layers": 1, "shots": 256, "max_iterations": 15},
        headers=headers,
    )
    assert quantum.status_code == 200 and quantum.json()["persisted"] is True

    reopt = c.post(
        "/reoptimize",
        json={
            "vehicles": vehicles,
            "deliveries": deliveries,
            "event": {"type": "vehicle_breakdown", "vehicle_id": ids["v1"]},
            "time_limit_s": 2,
        },
        headers=headers,
    )
    assert reopt.status_code == 200 and reopt.json()["persisted"] is True

    # Simulations must not be applicable to live fleet
    sim_apply = c.post(f"/runs/{quantum.json()['run_id']}/apply", headers=headers)
    assert sim_apply.status_code == 422

    # Routing run so analytics has distance metrics too
    c.post("/routing/optimize", json={"vehicles": vehicles, "deliveries": deliveries, "time_limit_s": 2}, headers=headers)

    runs_list = c.get("/runs", headers=headers)
    assert runs_list.status_code == 200
    assert len(runs_list.json()["runs"]) == 4

    summary = c.get("/analytics/summary", headers=headers)
    assert summary.status_code == 200
    s = summary.json()
    assert s["fleet"]["total"] == 2
    assert s["drivers"]["total"] == 2
    assert s["deliveries"]["total"] == 3
    assert s["deliveries"]["completed"] == 1
    assert s["optimization"]["total_runs"] == 4
    assert s["optimization"]["runs_by_kind"]["routing"] == 1
    assert s["optimization"]["runs_by_kind"]["quantum"] == 1
    assert s["optimization"]["total_distance_km"] > 0
    assert s["optimization"]["is_fuel_estimated"] is True
    assert len(s["optimization"]["fuel_assumptions"]) >= 1
    assert len(s["vehicle_utilization"]) == 2
    assert len(s["driver_performance"]) == 2
    assert s["quantum_summary"]["total_runs"] == 1
    assert s["settings"]["currency"] == "INR"
    assert len(db.tables["optimization_runs"]) == 4


def test_run_not_found_and_invalid_uuid(integration_env):
    c = integration_env["client"]
    headers = {"Authorization": f"Bearer {integration_env['token']}"}
    assert c.get("/runs/not-a-uuid", headers=headers).status_code == 422
    assert c.get(f"/runs/{uuid.uuid4()}", headers=headers).status_code == 404


def test_multi_city_lifecycle_isolation_and_analytics(integration_env):
    c = integration_env["client"]
    db = integration_env["db"]
    headers = {"Authorization": f"Bearer {integration_env['token']}"}

    # 1. Create Visakhapatnam and Hyderabad cities with initial depots
    viz_res = c.post(
        "/cities",
        json={
            "city_name": "Visakhapatnam",
            "state": "Andhra Pradesh",
            "country": "India",
            "latitude": 17.6868,
            "longitude": 83.2185,
            "timezone": "Asia/Kolkata",
            "description": "Coastal logistics hub",
            "is_active": True,
            "initial_depot": {
                "name": "MVP Colony Hub",
                "address": "Sector 4, MVP Colony, Visakhapatnam",
                "latitude": 17.741,
                "longitude": 83.334,
                "is_active": True,
            },
        },
        headers=headers,
    )
    assert viz_res.status_code == 201
    viz = viz_res.json()
    viz_id = viz["id"]
    assert viz["city_name"] == "Visakhapatnam"

    hyd_res = c.post(
        "/cities",
        json={
            "city_name": "Hyderabad",
            "state": "Telangana",
            "country": "India",
            "latitude": 17.385,
            "longitude": 78.4867,
            "timezone": "Asia/Kolkata",
            "is_active": True,
        },
        headers=headers,
    )
    assert hyd_res.status_code == 201
    hyd_id = hyd_res.json()["id"]

    # Create a custom temporary city and test update + depot CRUD + delete when empty
    vja_res = c.post(
        "/cities",
        json={
            "city_name": "Vijayawada",
            "state": "Andhra Pradesh",
            "country": "India",
            "latitude": 16.5062,
            "longitude": 80.648,
            "is_active": True,
        },
        headers=headers,
    )
    assert vja_res.status_code == 201
    vja_id = vja_res.json()["id"]

    assert c.patch(f"/cities/{vja_id}", json={"is_active": False}, headers=headers).status_code == 200
    depot_add = c.post(
        f"/cities/{vja_id}/depots",
        json={"name": "Autonagar Hub", "latitude": 16.497, "longitude": 80.684, "is_active": True},
        headers=headers,
    )
    assert depot_add.status_code == 201
    depot_id = depot_add.json()["id"]
    assert (
        c.patch(f"/cities/{vja_id}/depots/{depot_id}", json={"name": "Autonagar Main Hub"}, headers=headers).status_code
        == 200
    )
    assert c.delete(f"/cities/{vja_id}/depots/{depot_id}", headers=headers).status_code == 200
    # Empty city deletion must succeed
    del_vja = c.delete(f"/cities/{vja_id}", headers=headers)
    assert del_vja.status_code == 200 and del_vja.json()["deleted"] is True

    # 2. Scope existing seeded fixture records to Hyderabad & add Visakhapatnam fleet + drops
    for v in db.tables["vehicles"]:
        v["city_id"] = hyd_id
    for drv in db.tables["drivers"]:
        drv["city_id"] = hyd_id
    for dlv in db.tables["deliveries"]:
        dlv["city_id"] = hyd_id

    viz_v = {
        "id": str(uuid.uuid4()),
        "registration_number": "AP39-VZ-2001",
        "name": "Vizag Bolero",
        "vehicle_type": "Pickup",
        "capacity_kg": 900,
        "fuel_type": "Diesel",
        "fuel_efficiency_kmpl": 15,
        "status": "Available",
        "depot_lat": 17.741,
        "depot_lng": 83.334,
        "city_id": viz_id,
    }
    viz_d = {
        "id": str(uuid.uuid4()),
        "reference": "VZ-001",
        "destination": "Gajuwaka",
        "lat": 17.6905,
        "lng": 83.2096,
        "weight_kg": 180,
        "priority": "High",
        "status": "Pending",
        "city_id": viz_id,
    }
    db.tables["vehicles"].append(viz_v)
    db.tables["deliveries"].append(viz_d)

    # 3. Attempting to delete Hyderabad (which has dependent vehicles/deliveries) must fail with 409
    blocked_del = c.delete(f"/cities/{hyd_id}", headers=headers)
    assert blocked_del.status_code == 409

    # 4. Cross-city mixing in optimization must be rejected with 422
    hyd_vehicle_payload = {
        "id": db.tables["vehicles"][0]["id"],
        "name": db.tables["vehicles"][0]["name"],
        "capacity_kg": 750,
        "fuel_efficiency_kmpl": 18,
        "status": "Available",
        "depot_lat": 17.385,
        "depot_lng": 78.4867,
        "city_id": hyd_id,
    }
    viz_delivery_payload = {
        "id": viz_d["id"],
        "weight_kg": 180,
        "priority": "High",
        "lat": 17.6905,
        "lng": 83.2096,
        "status": "Pending",
        "city_id": viz_id,
    }
    cross_city_vrp = c.post(
        "/routing/optimize",
        json={"vehicles": [hyd_vehicle_payload], "deliveries": [viz_delivery_payload], "city_id": hyd_id},
        headers=headers,
    )
    assert cross_city_vrp.status_code == 422

    cross_city_quantum = c.post(
        "/quantum/run",
        json={"vehicles": [hyd_vehicle_payload], "deliveries": [viz_delivery_payload], "city_id": hyd_id},
        headers=headers,
    )
    assert cross_city_quantum.status_code == 422

    # 5. Single-city Vizag routing succeeds and persists with city_id
    viz_vehicle_payload = {
        "id": viz_v["id"],
        "name": viz_v["name"],
        "capacity_kg": 900,
        "fuel_efficiency_kmpl": 15,
        "status": "Available",
        "depot_lat": 17.741,
        "depot_lng": 83.334,
        "city_id": viz_id,
    }
    viz_vrp = c.post(
        "/routing/optimize",
        json={"vehicles": [viz_vehicle_payload], "deliveries": [viz_delivery_payload], "city_id": viz_id},
        headers=headers,
    )
    assert viz_vrp.status_code == 200 and viz_vrp.json()["persisted"] is True

    # City-filtered runs endpoint returns only Vizag run
    viz_runs = c.get(f"/runs?city_id={viz_id}", headers=headers)
    assert viz_runs.status_code == 200
    assert len(viz_runs.json()["runs"]) == 1
    assert viz_runs.json()["runs"][0]["city_id"] == viz_id

    # 6. City-scoped vs Consolidated Analytics
    viz_summary = c.get(f"/analytics/summary?city_id={viz_id}", headers=headers)
    assert viz_summary.status_code == 200
    vs = viz_summary.json()
    assert vs["scope"] == "city"
    assert vs["city"]["city_name"] == "Visakhapatnam"
    assert vs["fleet"]["total"] == 1
    assert vs["deliveries"]["total"] == 1
    assert vs["optimization"]["total_runs"] == 1

    consolidated = c.get("/analytics/summary", headers=headers)
    assert consolidated.status_code == 200
    cs = consolidated.json()
    assert cs["scope"] == "consolidated"
    assert cs["fleet"]["total"] == 3
    assert cs["deliveries"]["total"] == 4
    assert len(cs["cities_breakdown"]) == 2


def test_cors_allows_production_frontend_even_with_malformed_env(integration_env):
    from app.core.config import Settings

    assert "https://fleet-iq-two.vercel.app" in Settings(cors_origins="").cors_list
    parsed = Settings(cors_origins='["https://fleet-iq-two.vercel.app/", "http://localhost:3000"]').cors_list
    assert "https://fleet-iq-two.vercel.app" in parsed
    assert "http://localhost:3000" in parsed

    c = integration_env["client"]
    origin = "https://fleet-iq-two.vercel.app"

    health = c.get("/health", headers={"Origin": origin})
    assert health.status_code == 200
    assert health.headers.get("access-control-allow-origin") == origin

    for path, method in (
        ("/analytics/summary", "GET"),
        ("/routing/optimize", "POST"),
        ("/quantum/run", "POST"),
    ):
        pre = c.options(
            path,
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": method,
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        assert pre.status_code == 200
        assert pre.headers.get("access-control-allow-origin") == origin
        assert pre.headers.get("access-control-allow-credentials") == "true"


def test_python_311_ast_syntax_compatibility():
    app_dir = pathlib.Path(__file__).resolve().parents[1] / "app"
    py_files = list(app_dir.rglob("*.py"))
    assert len(py_files) >= 15
    for path in py_files:
        src = path.read_text(encoding="utf-8")
        # Parse with feature_version=(3, 11) so any Python 3.12+ syntax fails immediately
        ast.parse(src, filename=str(path), feature_version=(3, 11))
