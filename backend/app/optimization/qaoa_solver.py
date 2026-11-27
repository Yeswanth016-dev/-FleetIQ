"""Local QAOA *simulation* (Qiskit Aer). Not quantum hardware; no speed-up is claimed."""
import time
from qiskit.circuit.library import QAOAAnsatz
from qiskit_aer.primitives import Sampler as AerSampler
from qiskit_algorithms import QAOA
from qiskit_algorithms.optimizers import COBYLA
from qiskit_algorithms.utils import algorithm_globals
from qiskit_optimization.algorithms import MinimumEigenOptimizer

from .qubo_builder import (SmallInstance, build_qp, to_qubo, evaluate, MAX_QUBITS,
                           MAX_DELIVERIES, MAX_VEHICLES)


class InstanceTooLarge(Exception):
    pass


def qubit_count(inst: SmallInstance) -> int:
    _, qubo = to_qubo(build_qp(inst))
    return qubo.get_num_vars()


def solve_qaoa(inst: SmallInstance, layers=1, shots=1024, max_iterations=40, seed=42) -> dict:
    qp = build_qp(inst)
    conv, qubo = to_qubo(qp)
    n = qubo.get_num_vars()
    if n > MAX_QUBITS:
        raise InstanceTooLarge(
            f"QUBO needs {n} qubits (decision + slack bits); local simulation is capped at {MAX_QUBITS} "
            f"(<= {MAX_DELIVERIES} deliveries x <= {MAX_VEHICLES} vehicles). Reduce the problem size.")
    algorithm_globals.random_seed = seed
    sampler = AerSampler(run_options={"shots": shots, "seed": seed}, backend_options={"seed_simulator": seed})
    qaoa = QAOA(sampler=sampler, optimizer=COBYLA(maxiter=max_iterations), reps=layers)
    t0 = time.perf_counter()
    res = MinimumEigenOptimizer(qaoa).solve(qp)
    runtime = time.perf_counter() - t0

    # decode + independently validate against the original (non-QUBO) constraints
    x = [int(round(v)) for v in res.x]
    assign, multi = [], False
    for d in range(inst.n_d):
        chosen = [v for v in range(inst.n_v) if x[d * inst.n_v + v] == 1]
        multi |= len(chosen) > 1
        assign.append(chosen[0] if len(chosen) == 1 else None)
    ev = evaluate(inst, assign)
    if multi:
        ev["violations"].append("Delivery assigned to more than one vehicle")
        ev["feasible"] = False

    op, offset = qubo.to_ising()
    ans = QAOAAnsatz(op, reps=layers).decompose(reps=3)
    mr = getattr(res, "min_eigen_solver_result", None)
    eigenvalue = None
    cost_evals = None
    optimal_params = {}
    if mr is not None:
        ev_raw = getattr(mr, "eigenvalue", None)
        if ev_raw is not None:
            eigenvalue = round(float(getattr(ev_raw, "real", ev_raw)), 4)
        cost_evals = getattr(mr, "cost_function_evals", None)
        opt_p = getattr(mr, "optimal_parameters", None) or {}
        optimal_params = {str(k): round(float(v), 4) for k, v in opt_p.items()}
    top_samples = []
    for s in (getattr(res, "samples", None) or [])[:6]:
        bits = "".join(str(int(round(b))) for b in s.x[: inst.n_d * inst.n_v])
        top_samples.append({
            "bitstring": bits,
            "fval": round(float(s.fval), 4),
            "probability": round(float(s.probability), 4),
            "feasible": getattr(getattr(s, "status", None), "name", "") == "SUCCESS",
        })
    return {"solver": "qaoa_aer_simulation", "runtime_s": round(runtime, 4), **ev,
            "qubo_fval": round(float(res.fval), 4) if getattr(res, "fval", None) is not None else None,
            "eigenvalue": eigenvalue,
            "cost_function_evals": int(cost_evals) if cost_evals is not None else None,
            "optimal_params": optimal_params,
            "top_samples": top_samples,
            "config": {"qubits": n, "layers": layers, "shots": shots, "optimizer": "COBYLA",
                       "max_iterations": max_iterations, "seed": seed,
                       "circuit_depth": ans.depth(), "gate_counts": {k: int(v) for k, v in ans.count_ops().items()},
                       "num_parameters": int(ans.num_parameters),
                       "ising_offset": round(float(offset), 4),
                       "backend": "qiskit_aer (local classical simulation of a quantum circuit)"},
            "note": "Local simulation; no quantum hardware used and no quantum speed-up is claimed."}
