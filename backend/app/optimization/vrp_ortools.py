"""Multi-vehicle capacitated VRP with priorities (drop penalties) and optional deadlines."""
import time
from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from ..services.distance import distance_matrix_km
from ..services.metrics import fuel_liters, fuel_cost
from .allocation_ortools import PRIORITY_WEIGHT

SCALE = 1000  # km -> metres


def _totals(routes):
    return {"distance_km": round(sum(r["distance_km"] for r in routes), 3),
            "duration_min": sum(r["duration_min"] for r in routes),
            "fuel_liters": round(sum(r["fuel_liters"] for r in routes), 3),
            "cost": round(sum(r["cost"] for r in routes), 2), "vehicles_used": len(routes)}


def _empty(todo, reason, source, status, t0):
    return {"routes": [], "unassigned": [{"delivery_id": d.id, "reason": reason} for d in todo],
            "totals": _totals([]), "distance_source": source, "status": status,
            "validation": {"capacity_ok": True, "violations": []},
            "runtime_s": round(time.perf_counter() - t0, 4)}


def solve_vrp(vehicles, deliveries, *, osrm_url="", use_osrm=False, fuel_price=100.0,
              avg_speed_kmph=30.0, service_minutes=10, time_limit_s=5) -> dict:
    t0 = time.perf_counter()
    veh = [v for v in vehicles if v.status == "Available" and v.driver_available]
    todo = [d for d in deliveries if d.status in ("Pending", "Assigned")]
    if not veh or not todo:
        return _empty(todo, "No eligible vehicles (available + driver available)", "n/a", "NO_WORK", t0)

    depot_key = lambda v: (round(v.depot_lat, 6), round(v.depot_lng, 6))
    depots = list(dict.fromkeys(depot_key(v) for v in veh))
    pts = depots + [(d.lat, d.lng) for d in todo]
    dkm, source = distance_matrix_km(pts, osrm_url, use_osrm)
    dm = [[int(round(c * SCALE)) for c in row] for row in dkm]
    n_dep = len(depots)
    starts = [depots.index(depot_key(v)) for v in veh]
    mgr = pywrapcp.RoutingIndexManager(len(pts), len(veh), starts, starts)
    rt = pywrapcp.RoutingModel(mgr)

    dist_cb = rt.RegisterTransitCallback(lambda a, b: dm[mgr.IndexToNode(a)][mgr.IndexToNode(b)])
    rt.SetArcCostEvaluatorOfAllVehicles(dist_cb)

    demand = [0] * n_dep + [int(round(d.weight_kg * 1000)) for d in todo]
    dem_cb = rt.RegisterUnaryTransitCallback(lambda i: demand[mgr.IndexToNode(i)])
    rt.AddDimensionWithVehicleCapacity(dem_cb, 0, [int(v.capacity_kg * 1000) for v in veh], True, "Load")

    speed = avg_speed_kmph * 1000 / 60  # metres per minute

    def time_fn(a, b):
        na, nb = mgr.IndexToNode(a), mgr.IndexToNode(b)
        return int(dm[na][nb] / speed) + (service_minutes if na >= n_dep else 0)
    t_cb = rt.RegisterTransitCallback(time_fn)
    rt.AddDimension(t_cb, 0, 24 * 60, True, "Time")
    tdim = rt.GetDimensionOrDie("Time")
    for k, d in enumerate(todo):
        if d.deadline_minutes is not None:
            tdim.CumulVar(mgr.NodeToIndex(n_dep + k)).SetRange(0, d.deadline_minutes)
    # dropping allowed at a priority-weighted penalty -> high priority dropped last
    for k, d in enumerate(todo):
        rt.AddDisjunction([mgr.NodeToIndex(n_dep + k)], PRIORITY_WEIGHT[d.priority] * 1_000_000)

    p = pywrapcp.DefaultRoutingSearchParameters()
    p.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    p.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    p.time_limit.seconds = time_limit_s
    sol = rt.SolveWithParameters(p)
    if sol is None:
        return _empty(todo, "Solver found no feasible plan", source, "INFEASIBLE", t0)

    routes, violations, served = [], [], set()
    for k, v in enumerate(veh):
        idx = rt.Start(k)
        stops, load, dist_m = [], 0.0, 0
        dp = pts[starts[k]]
        path = [{"lat": dp[0], "lng": dp[1], "type": "depot"}]
        while not rt.IsEnd(idx):
            nxt = sol.Value(rt.NextVar(idx))
            dist_m += dm[mgr.IndexToNode(idx)][mgr.IndexToNode(nxt)]
            idx = nxt
            node = mgr.IndexToNode(idx)
            if not rt.IsEnd(idx) and node >= n_dep:
                d = todo[node - n_dep]
                load += d.weight_kg
                served.add(d.id)
                stops.append({"sequence": len(stops) + 1, "delivery_id": d.id, "lat": d.lat, "lng": d.lng,
                              "priority": d.priority, "weight_kg": d.weight_kg,
                              "arrival_minute": sol.Min(tdim.CumulVar(idx))})
                path.append({"lat": d.lat, "lng": d.lng, "type": "stop"})
        if not stops:
            continue
        path.append({"lat": dp[0], "lng": dp[1], "type": "depot"})
        km = dist_m / SCALE
        if load > v.capacity_kg + 1e-9:
            violations.append(f"capacity: {v.id} load {load} > {v.capacity_kg}")
        dl = {d.id: d.deadline_minutes for d in todo}
        for s_ in stops:
            if dl[s_["delivery_id"]] is not None and s_["arrival_minute"] > dl[s_["delivery_id"]]:
                violations.append(f"deadline: {s_['delivery_id']} arrives late")
        liters = fuel_liters(km, v.fuel_efficiency_kmpl)
        routes.append({"vehicle_id": v.id, "driver_id": v.driver_id, "stops": stops, "path": path,
                       "distance_km": round(km, 3), "duration_min": int(sol.Min(tdim.CumulVar(rt.End(k)))),
                       "load_kg": round(load, 3), "capacity_kg": v.capacity_kg,
                       "fuel_liters": round(liters, 3), "cost": round(fuel_cost(liters, fuel_price), 2)})
    unassigned = []
    for d in todo:
        if d.id not in served:
            heavy = all(d.weight_kg > v.capacity_kg for v in veh)
            unassigned.append({"delivery_id": d.id, "priority": d.priority,
                               "reason": ("Package exceeds capacity of every eligible vehicle" if heavy else
                                          "Dropped: capacity or deadline constraints could not be satisfied")})
    return {"routes": routes, "unassigned": unassigned, "totals": _totals(routes),
            "distance_source": source, "status": "OK",
            "validation": {"capacity_ok": not any(x.startswith("capacity") for x in violations),
                           "violations": violations},
            "runtime_s": round(time.perf_counter() - t0, 4)}
