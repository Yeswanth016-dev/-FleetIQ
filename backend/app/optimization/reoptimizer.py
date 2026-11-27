"""What-if reoptimisation. Pure functions: never touches stored delivery records."""
import copy
from ..services.distance import haversine_km
from ..services.metrics import fuel_liters, fuel_cost
from .vrp_ortools import solve_vrp, _totals

LOCKED = ("Completed", "In Transit")


def _plan(vehicles, deliveries, cfg):
    return solve_vrp(vehicles, deliveries, **cfg)


def _owner_map(plan):
    return {s["delivery_id"]: r["vehicle_id"] for r in plan["routes"] for s in r["stops"]}


def _insert_cheapest(plan, vehicles, delivery, vehicle_id, cfg):
    v = next((x for x in vehicles if x.id == vehicle_id), None)
    if v is None or v.status != "Available" or not v.driver_available:
        raise ValueError(f"Vehicle {vehicle_id} cannot accept deliveries (not available)")
    route = next((r for r in plan["routes"] if r["vehicle_id"] == vehicle_id), None)
    if route is None:
        route = {"vehicle_id": vehicle_id, "driver_id": v.driver_id, "stops": [], "load_kg": 0.0,
                 "capacity_kg": v.capacity_kg, "path": [{"lat": v.depot_lat, "lng": v.depot_lng, "type": "depot"}] * 2}
        plan["routes"].append(route)
    if route["load_kg"] + delivery.weight_kg > v.capacity_kg + 1e-9:
        raise ValueError(f"Reassignment would exceed {vehicle_id} capacity "
                         f"({route['load_kg'] + delivery.weight_kg:.1f} > {v.capacity_kg} kg)")
    path = route["path"]
    best, pos = None, 1
    for i in range(len(path) - 1):
        a, b = path[i], path[i + 1]
        add = (haversine_km(a["lat"], a["lng"], delivery.lat, delivery.lng) +
               haversine_km(delivery.lat, delivery.lng, b["lat"], b["lng"]) -
               haversine_km(a["lat"], a["lng"], b["lat"], b["lng"]))
        if best is None or add < best:
            best, pos = add, i + 1
    path.insert(pos, {"lat": delivery.lat, "lng": delivery.lng, "type": "stop"})
    route["stops"].insert(pos - 1, {"sequence": pos, "delivery_id": delivery.id, "lat": delivery.lat,
                                    "lng": delivery.lng, "priority": delivery.priority, "weight_kg": delivery.weight_kg})
    for i, s in enumerate(route["stops"], 1):
        s["sequence"] = i
    km = sum(haversine_km(path[i]["lat"], path[i]["lng"], path[i + 1]["lat"], path[i + 1]["lng"])
             for i in range(len(path) - 1))
    route["distance_km"] = round(km, 3)
    route["duration_min"] = int(km / cfg["avg_speed_kmph"] * 60 + cfg["service_minutes"] * len(route["stops"]))
    route["load_kg"] = round(route["load_kg"] + delivery.weight_kg, 3)
    route["fuel_liters"] = round(fuel_liters(km, v.fuel_efficiency_kmpl), 3)
    route["cost"] = round(fuel_cost(route["fuel_liters"], cfg["fuel_price"]), 2)
    plan["totals"] = _totals(plan["routes"])
    plan["unassigned"] = [u for u in plan["unassigned"] if u["delivery_id"] != delivery.id]


def reoptimize(vehicles, deliveries, event, cfg) -> dict:
    vehicles, deliveries = copy.deepcopy(vehicles), copy.deepcopy(deliveries)
    before = _plan(vehicles, deliveries, cfg)
    before_owner = _owner_map(before)
    affected, preserved, pin = [], [], None
    vmap = {v.id: v for v in vehicles}
    dmap = {d.id: d for d in deliveries}

    if event.type in ("vehicle_breakdown", "vehicle_unavailable"):
        if event.vehicle_id not in vmap:
            raise ValueError("Unknown vehicle_id")
        vmap[event.vehicle_id].status = "Broken Down" if event.type == "vehicle_breakdown" else "Maintenance"
        affected = [d for d, v in before_owner.items() if v == event.vehicle_id]
        preserved = [d.id for d in deliveries if d.status in LOCKED and d.assigned_vehicle_id == event.vehicle_id]
    elif event.type == "new_delivery":
        if event.new_delivery is None:
            raise ValueError("new_delivery payload required")
        if event.new_delivery.id in dmap:
            raise ValueError("Delivery id already exists")
        deliveries.append(event.new_delivery)
        affected = [event.new_delivery.id]
    elif event.type == "cancel_delivery":
        if event.delivery_id not in dmap:
            raise ValueError("Unknown delivery_id")
        if dmap[event.delivery_id].status in LOCKED:
            raise ValueError("Completed or in-transit deliveries cannot be cancelled")
        dmap[event.delivery_id].status = "Cancelled"
        affected = [event.delivery_id]
    elif event.type == "reassign_delivery":
        if event.delivery_id not in dmap or not event.vehicle_id:
            raise ValueError("delivery_id and vehicle_id required")
        if dmap[event.delivery_id].status in LOCKED:
            raise ValueError("Completed or in-transit deliveries cannot be reassigned")
        pin = dmap[event.delivery_id]
        affected = [pin.id]
        deliveries = [d for d in deliveries if d.id != pin.id]

    after = _plan(vehicles, deliveries, cfg)
    if pin is not None:
        _insert_cheapest(after, vehicles, pin, event.vehicle_id, cfg)
    after_owner = _owner_map(after)
    moved = [{"delivery_id": d, "from": before_owner.get(d), "to": after_owner.get(d)}
             for d in set(before_owner) | set(after_owner)
             if before_owner.get(d) != after_owner.get(d) and (d in before_owner or d in after_owner)]
    bt, at = before["totals"], after["totals"]
    return {"event": event.model_dump(exclude_none=True), "before": before, "after": after,
            "affected_deliveries": sorted(affected), "preserved_locked_deliveries": preserved,
            "reassigned": sorted(moved, key=lambda m: m["delivery_id"]),
            "delta": {"distance_km": round(at["distance_km"] - bt["distance_km"], 3),
                      "cost": round(at["cost"] - bt["cost"], 2),
                      "unassigned_before": len(before["unassigned"]), "unassigned_after": len(after["unassigned"])},
            "simulation": True,
            "note": "Simulation only: stored deliveries, vehicles and routes were not modified."}
