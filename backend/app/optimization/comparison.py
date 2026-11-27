from .qubo_builder import build_instance, formulation_text, qubo_summary
from .allocation_ortools import solve_small_cpsat
from .brute_force import solve_exact
from .qaoa_solver import solve_qaoa, InstanceTooLarge


def run_comparison(vehicles, deliveries, layers=1, shots=1024, max_iterations=40, seed=42) -> dict:
    inst = build_instance(vehicles, deliveries)
    qubo_meta = qubo_summary(inst)
    classical = solve_small_cpsat(inst)
    exact = solve_exact(inst)
    try:
        quantum = solve_qaoa(inst, layers, shots, max_iterations, seed)
    except InstanceTooLarge as e:
        quantum = {"solver": "qaoa_aer_simulation", "skipped": True, "reason": str(e)}
    rows = []
    for metric, key in [("Objective (km)", "objective_km"), ("Execution time (s)", "runtime_s"),
                        ("Feasible", "feasible"), ("Constraint violations", "violations")]:
        row = {"metric": metric}
        for name, r in (("ortools", classical), ("qaoa", quantum), ("exact", exact)):
            v = None if r.get("skipped") else r.get(key)
            row[name] = len(v) if key == "violations" and v is not None else v
        rows.append(row)
    gap = None
    if exact.get("objective_km") and quantum.get("objective_km") is not None and quantum.get("feasible"):
        gap = round((quantum["objective_km"] - exact["objective_km"]) / exact["objective_km"] * 100, 3)
    return {"instance": {"delivery_ids": inst.delivery_ids, "vehicle_ids": inst.vehicle_ids,
                         "cost_km": inst.cost, "weights_units": inst.w_units, "capacity_units": inst.cap_units,
                         "unit_kg": inst.unit_kg, "notes": inst.notes},
            "formulation": formulation_text(inst), "qubo": qubo_meta,
            "ortools": classical, "qaoa": quantum, "exact": exact,
            "comparison": rows, "qaoa_optimality_gap_pct": gap,
            "disclaimer": "QAOA runs on a local classical simulator. No quantum hardware, no quantum speed-up claimed."}
