"""Smart vehicle allocation with OR-Tools CP-SAT.

Hard constraints: each delivery goes to at most one vehicle; vehicle capacity is never exceeded;
only available vehicles with an available driver are eligible.
Objective: maximise priority-weighted assigned deliveries, then minimise depot->delivery distance.
"""
import time
from ortools.sat.python import cp_model

from ..services.distance import haversine_km

PRIORITY_WEIGHT = {"High": 1000, "Medium": 100, "Low": 10}
ELIGIBLE_STATUS = {"Available"}


def eligible_vehicles(vehicles):
    return [v for v in vehicles if v.status in ELIGIBLE_STATUS and v.driver_available]


def solve_allocation(vehicles, deliveries, time_limit_s: int = 10) -> dict:
    t0 = time.perf_counter()
    veh = eligible_vehicles(vehicles)
    ineligible = {v.id: ("Vehicle status is " + v.status if v.status not in ELIGIBLE_STATUS
                         else "Assigned driver unavailable") for v in vehicles if v not in veh}
    pending = [d for d in deliveries if d.status in ("Pending", "Assigned")]
    result = {"status": "NO_ELIGIBLE_VEHICLES", "assignments": [], "unassigned": [],
              "ineligible_vehicles": ineligible, "objective": None}
    if not veh:
        result["unassigned"] = [{"delivery_id": d.id, "reason": "No eligible vehicles (available + driver available)"}
                                for d in pending]
        result["runtime_s"] = time.perf_counter() - t0
        return result

    m = cp_model.CpModel()
    x = {(i, j): m.NewBoolVar(f"x_{i}_{j}") for i in range(len(pending)) for j in range(len(veh))}
    for i in range(len(pending)):
        m.Add(sum(x[i, j] for j in range(len(veh))) <= 1)
    for j, v in enumerate(veh):
        m.Add(sum(int(round(pending[i].weight_kg * 1000)) * x[i, j] for i in range(len(pending)))
              <= int(v.capacity_kg * 1000))
    dist = {(i, j): int(round(haversine_km(veh[j].depot_lat, veh[j].depot_lng, pending[i].lat, pending[i].lng) * 100))
            for i in range(len(pending)) for j in range(len(veh))}
    big = 100000
    m.Maximize(sum((PRIORITY_WEIGHT[pending[i].priority] * big - dist[i, j]) * x[i, j] for (i, j) in x))
    s = cp_model.CpSolver()
    s.parameters.max_time_in_seconds = time_limit_s
    s.parameters.random_seed = 7
    s.parameters.num_workers = 1
    st = s.Solve(m)
    result["status"] = s.StatusName(st)
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        result["runtime_s"] = time.perf_counter() - t0
        return result

    by_v = {v.id: [] for v in veh}
    for i, d in enumerate(pending):
        j = next((j for j in range(len(veh)) if s.Value(x[i, j])), None)
        if j is None:
            fits = any(d.weight_kg <= v.capacity_kg for v in veh)
            reason = ("Package heavier than every eligible vehicle's capacity" if not fits
                      else "Insufficient remaining capacity across eligible vehicles")
            result["unassigned"].append({"delivery_id": d.id, "weight_kg": d.weight_kg, "reason": reason})
        else:
            by_v[veh[j].id].append(d)
    for v in veh:
        ds = by_v[v.id]
        total = sum(d.weight_kg for d in ds)
        result["assignments"].append({
            "vehicle_id": v.id, "driver_id": v.driver_id, "delivery_ids": [d.id for d in ds],
            "total_weight_kg": round(total, 3), "capacity_kg": v.capacity_kg,
            "remaining_capacity_kg": round(v.capacity_kg - total, 3),
            "status": "Allocated" if ds else "Idle"})
    result["objective"] = s.ObjectiveValue()
    result["runtime_s"] = time.perf_counter() - t0
    return result


def solve_small_cpsat(inst) -> dict:
    """CP-SAT on the identical small instance (every delivery must be assigned)."""
    from .qubo_builder import evaluate
    t0 = time.perf_counter()
    m = cp_model.CpModel()
    x = {(d, v): m.NewBoolVar(f"x{d}_{v}") for d in range(inst.n_d) for v in range(inst.n_v)}
    for d in range(inst.n_d):
        m.AddExactlyOne(x[d, v] for v in range(inst.n_v))
    for v in range(inst.n_v):
        m.Add(sum(inst.w_units[d] * x[d, v] for d in range(inst.n_d)) <= inst.cap_units[v])
    m.Minimize(sum(int(round(inst.cost[d][v] * 10000)) * x[d, v] for (d, v) in x))
    s = cp_model.CpSolver()
    s.parameters.max_time_in_seconds = 10
    s.parameters.num_workers = 1
    st = s.Solve(m)
    rt = round(time.perf_counter() - t0, 5)
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {"solver": "ortools_cpsat", "runtime_s": rt, "objective_km": None, "feasible": False,
                "violations": ["No feasible assignment exists for this instance"], "assignment": {}}
    assign = [next(v for v in range(inst.n_v) if s.Value(x[d, v])) for d in range(inst.n_d)]
    return {"solver": "ortools_cpsat", "runtime_s": rt, "status": s.StatusName(st), **evaluate(inst, assign)}
