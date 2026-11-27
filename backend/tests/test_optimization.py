import pytest
from fastapi.testclient import TestClient
from app.schemas.models import DeliveryIn, ReoptimizeEvent
from app.optimization.allocation_ortools import solve_allocation
from app.optimization.vrp_ortools import solve_vrp
from app.optimization.qubo_builder import build_instance, build_qp, to_qubo, evaluate
from app.optimization.brute_force import solve_exact
from app.optimization.qaoa_solver import solve_qaoa
from app.optimization.comparison import run_comparison
from app.optimization.reoptimizer import reoptimize
from app.services.distance import haversine_km
from app.services.metrics import distance_reduction_pct, fuel_liters, fuel_cost
from app.main import app

CFG = dict(osrm_url="", use_osrm=False, fuel_price=100.0, avg_speed_kmph=30.0, service_minutes=10, time_limit_s=2)


def test_haversine_known_distance():
    assert haversine_km(17.385, 78.486, 17.385, 78.486) == 0
    assert 5.5 < haversine_km(17.385, 78.486, 17.435, 78.486) < 5.6  # 0.05 deg lat ~ 5.56 km


def test_metrics_formulas():
    assert distance_reduction_pct(100, 80) == 20
    assert fuel_liters(100, 10) == 10 and fuel_cost(10, 105) == 1050


def test_allocation_never_violates_capacity(vehicles, deliveries):
    r = solve_allocation(vehicles, deliveries)
    caps = {v.id: v.capacity_kg for v in vehicles}
    for a in r["assignments"]:
        assert a["total_weight_kg"] <= caps[a["vehicle_id"]]
        assert a["remaining_capacity_kg"] >= 0
    assert "V3" in r["ineligible_vehicles"]


def test_allocation_explains_unassignable(vehicles):
    big = [DeliveryIn(id="BIG", weight_kg=999, priority="High", lat=17.4, lng=78.4)]
    r = solve_allocation(vehicles, big)
    assert r["unassigned"][0]["delivery_id"] == "BIG" and "capacity" in r["unassigned"][0]["reason"]


def test_allocation_prefers_high_priority_when_capacity_scarce(vehicles):
    ds = [DeliveryIn(id="LOW", weight_kg=70, priority="Low", lat=17.4, lng=78.4),
          DeliveryIn(id="HIGH", weight_kg=70, priority="High", lat=17.4, lng=78.4)]
    r = solve_allocation([vehicles[0]], ds)
    assert r["assignments"][0]["delivery_ids"] == ["HIGH"]


def test_vrp_serves_all_and_respects_capacity(vehicles, deliveries):
    r = solve_vrp(vehicles, deliveries, **{k: v for k, v in CFG.items()})
    assert r["status"] == "OK" and r["validation"]["capacity_ok"]
    served = {s["delivery_id"] for rt in r["routes"] for s in rt["stops"]}
    assert served | {u["delivery_id"] for u in r["unassigned"]} == {d.id for d in deliveries}
    assert r["totals"]["distance_km"] > 0 and all(rt["fuel_liters"] > 0 for rt in r["routes"])


def test_vrp_never_uses_unavailable_vehicle(vehicles, deliveries):
    r = solve_vrp(vehicles, deliveries, **CFG)
    assert all(rt["vehicle_id"] != "V3" for rt in r["routes"])


def test_qubo_construction(vehicles, deliveries):
    inst = build_instance(vehicles, deliveries)
    qp = build_qp(inst)
    assert qp.get_num_binary_vars() == inst.n_d * inst.n_v
    assert qp.get_num_linear_constraints() == inst.n_d + inst.n_v
    _, qubo = to_qubo(qp)
    assert qubo.get_num_linear_constraints() == 0 and qubo.get_num_vars() >= qp.get_num_vars()


def test_exact_matches_cpsat_and_qaoa_is_validated(vehicles, deliveries):
    r = run_comparison(vehicles, deliveries, layers=1, shots=512, max_iterations=20)
    assert r["exact"]["feasible"] and r["ortools"]["feasible"]
    assert r["ortools"]["objective_km"] == pytest.approx(r["exact"]["objective_km"], rel=1e-3)
    assert r["qubo"]["num_qubits"] >= len(r["qubo"]["variables"])
    assert len(r["qubo"]["matrix"]) == r["qubo"]["num_variables"]
    q, inst = r["qaoa"], r["instance"]
    if q["feasible"]:
        # independently re-check the decoded assignment against capacities and the objective
        loads = {v: 0 for v in inst["vehicle_ids"]}
        obj = 0.0
        for d, v in q["assignment"].items():
            di, vi = inst["delivery_ids"].index(d), inst["vehicle_ids"].index(v)
            loads[v] += inst["weights_units"][di]
            obj += inst["cost_km"][di][vi]
        assert all(loads[v] <= inst["capacity_units"][i] for i, v in enumerate(inst["vehicle_ids"]))
        assert obj == pytest.approx(q["objective_km"], abs=1e-3)
        assert q["objective_km"] >= r["exact"]["objective_km"] - 1e-6  # can never beat the exact optimum
    else:
        assert q["violations"]  # infeasible results must be explained, never hidden


def test_qaoa_refuses_oversized_instance(vehicles):
    from app.optimization.qubo_builder import SmallInstance
    inst = SmallInstance([f"D{i}" for i in range(4)], ["A", "B", "C"], [[1, 2, 3]] * 4, [1] * 4, [7] * 3, 10, [10] * 4, [70] * 3)
    from app.optimization.qaoa_solver import InstanceTooLarge
    with pytest.raises(InstanceTooLarge):
        solve_qaoa(inst)


def test_reoptimize_breakdown_moves_deliveries(vehicles, deliveries):
    ev = ReoptimizeEvent(type="vehicle_breakdown", vehicle_id="V1")
    r = reoptimize(vehicles, deliveries, ev, CFG)
    assert r["simulation"] and all(rt["vehicle_id"] != "V1" for rt in r["after"]["routes"])
    assert vehicles[0].status == "Available"  # inputs untouched


def test_reoptimize_preserves_locked(vehicles, deliveries):
    deliveries[0].status = "In Transit"; deliveries[0].assigned_vehicle_id = "V1"
    r = reoptimize(vehicles, deliveries, ReoptimizeEvent(type="vehicle_breakdown", vehicle_id="V1"), CFG)
    assert "D0" in r["preserved_locked_deliveries"]
    assert all(s["delivery_id"] != "D0" for rt in r["after"]["routes"] for s in rt["stops"])


def test_reoptimize_reassign_respects_capacity(vehicles):
    ds = [DeliveryIn(id="A", weight_kg=45, lat=17.40, lng=78.40), DeliveryIn(id="B", weight_kg=40, lat=17.41, lng=78.41)]
    plan = solve_vrp(vehicles, ds, **CFG)
    holder = next(rt["vehicle_id"] for rt in plan["routes"] if any(s["delivery_id"] == "A" for s in rt["stops"]))
    with pytest.raises(ValueError, match="capacity"):  # A(45)+B(40) exceeds both 70 and 50 kg
        reoptimize(vehicles, ds, ReoptimizeEvent(type="reassign_delivery", delivery_id="B", vehicle_id=holder), CFG)


def test_reoptimize_reassign_valid_move(vehicles, deliveries):
    r = reoptimize(vehicles, deliveries, ReoptimizeEvent(type="reassign_delivery", delivery_id="D1", vehicle_id="V2"), CFG)
    owner = {s["delivery_id"]: rt["vehicle_id"] for rt in r["after"]["routes"] for s in rt["stops"]}
    assert owner["D1"] == "V2"


def test_api_health_and_auth(monkeypatch):
    c = TestClient(app)
    assert c.get("/health").json()["status"] == "ok"
    r = c.post("/routing/optimize", json={"vehicles": [], "deliveries": []})
    assert r.status_code in (401, 422)
    body = {"vehicles": [{"id": "V", "capacity_kg": 10, "depot_lat": 17.4, "depot_lng": 78.4}],
            "deliveries": [{"id": "D", "weight_kg": 5, "lat": 17.41, "lng": 78.41}]}
    assert c.post("/routing/optimize", json=body).status_code == 401  # no token
