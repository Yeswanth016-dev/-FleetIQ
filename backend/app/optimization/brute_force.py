import itertools, time
from .qubo_builder import SmallInstance, evaluate


def solve_exact(inst: SmallInstance) -> dict:
    """Exhaustive enumeration of all n_v ** n_d assignments (exact baseline)."""
    t0 = time.perf_counter()
    best, best_assign, n_eval = None, None, 0
    for combo in itertools.product(range(inst.n_v), repeat=inst.n_d):
        n_eval += 1
        loads = [0] * inst.n_v
        for d, v in enumerate(combo):
            loads[v] += inst.w_units[d]
        if any(loads[v] > inst.cap_units[v] for v in range(inst.n_v)):
            continue
        c = sum(inst.cost[d][v] for d, v in enumerate(combo))
        if best is None or c < best - 1e-12:
            best, best_assign = c, combo
    out = {"solver": "exact_bruteforce", "evaluated": n_eval, "runtime_s": round(time.perf_counter() - t0, 5)}
    if best_assign is None:
        return {**out, "objective_km": None, "feasible": False,
                "violations": ["No feasible assignment exists for this instance"], "assignment": {}}
    return {**out, **evaluate(inst, list(best_assign))}
