"""Small fleet-allocation instance + QUBO formulation.

Variables:  x[d,v] = 1  iff delivery d is assigned to vehicle v.
Objective:  minimise  sum_{d,v} cost[d][v] * x[d,v]            (depot -> delivery distance, km)
Assignment: for every delivery d:  sum_v x[d,v] = 1
Capacity:   for every vehicle v:   sum_d w_units[d] * x[d,v] <= cap_units[v]
QUBO:       equalities become penalty terms P*(sum_v x - 1)^2; the capacity inequality is turned
            into an equality with binary slack variables and penalised the same way
            (qiskit-optimization QuadraticProgramToQubo).

Weights are discretised CONSERVATIVELY (ceil on weights, floor on capacities) so that any solution
feasible in units is feasible in real kilograms. This keeps the slack-bit count (qubits) small.
"""
import math
from dataclasses import dataclass, field
from qiskit_optimization import QuadraticProgram
from qiskit_optimization.converters import QuadraticProgramToQubo

from ..services.distance import haversine_km
from .allocation_ortools import PRIORITY_WEIGHT, eligible_vehicles

MAX_DELIVERIES = 4
MAX_VEHICLES = 3
MAX_QUBITS = 16          # after slack variables; keeps local simulation fast and honest
MAX_CAP_UNITS = 7        # => 3 slack bits per vehicle


@dataclass
class SmallInstance:
    delivery_ids: list
    vehicle_ids: list
    cost: list                 # cost[d][v] km
    w_units: list
    cap_units: list
    unit_kg: float
    weights_kg: list
    caps_kg: list
    notes: list = field(default_factory=list)

    @property
    def n_d(self): return len(self.delivery_ids)
    @property
    def n_v(self): return len(self.vehicle_ids)


def build_instance(vehicles, deliveries) -> SmallInstance:
    veh = eligible_vehicles(vehicles)
    todo = [d for d in deliveries if d.status in ("Pending", "Assigned")]
    notes = []
    if not veh or not todo:
        raise ValueError("Need at least one eligible vehicle and one pending delivery.")
    todo = sorted(todo, key=lambda d: -PRIORITY_WEIGHT[d.priority])
    if len(todo) > MAX_DELIVERIES:
        notes.append(f"Instance capped: using the {MAX_DELIVERIES} highest-priority of {len(todo)} pending deliveries.")
        todo = todo[:MAX_DELIVERIES]
    if len(veh) > MAX_VEHICLES:
        notes.append(f"Instance capped: using {MAX_VEHICLES} of {len(veh)} eligible vehicles.")
        veh = veh[:MAX_VEHICLES]
    unit = max(1.0, math.ceil(max(v.capacity_kg for v in veh) / MAX_CAP_UNITS))
    w_units = [max(1, math.ceil(d.weight_kg / unit)) for d in todo]
    cap_units = [int(v.capacity_kg // unit) for v in veh]
    cost = [[haversine_km(v.depot_lat, v.depot_lng, d.lat, d.lng) for v in veh] for d in todo]
    notes.append(f"Weights discretised to {unit:g} kg units (conservative rounding).")
    return SmallInstance([d.id for d in todo], [v.id for v in veh], cost, w_units, cap_units, unit,
                         [d.weight_kg for d in todo], [v.capacity_kg for v in veh], notes)


def build_qp(inst: SmallInstance) -> QuadraticProgram:
    qp = QuadraticProgram("fleet_allocation")
    for d in range(inst.n_d):
        for v in range(inst.n_v):
            qp.binary_var(f"x_{d}_{v}")
    qp.minimize(linear={f"x_{d}_{v}": inst.cost[d][v] for d in range(inst.n_d) for v in range(inst.n_v)})
    for d in range(inst.n_d):
        qp.linear_constraint({f"x_{d}_{v}": 1 for v in range(inst.n_v)}, "==", 1, f"assign_{d}")
    for v in range(inst.n_v):
        qp.linear_constraint({f"x_{d}_{v}": inst.w_units[d] for d in range(inst.n_d)}, "<=",
                             inst.cap_units[v], f"cap_{v}")
    return qp


def to_qubo(qp: QuadraticProgram):
    conv = QuadraticProgramToQubo()
    return conv, conv.convert(qp)


def qubo_summary(inst: SmallInstance) -> dict:
    qp = build_qp(inst)
    _, qubo = to_qubo(qp)
    n = qubo.get_num_vars()
    var_names = [v.name for v in qubo.variables]
    quad = qubo.objective.quadratic.to_array(symmetric=True)
    lin = qubo.objective.linear.to_array()
    matrix = []
    for i in range(n):
        row = []
        for j in range(n):
            val = float(quad[i][j]) + (float(lin[i]) if i == j else 0.0)
            row.append(round(val, 4))
        matrix.append(row)
    n_decision = inst.n_d * inst.n_v
    return {
        "num_variables": n,
        "num_qubits": n,
        "num_decision_vars": n_decision,
        "num_slack_vars": max(0, n - n_decision),
        "constant_offset": round(float(qubo.objective.constant), 4),
        "variables": var_names,
        "matrix": matrix,
        "within_qubit_cap": n <= MAX_QUBITS,
        "max_qubits": MAX_QUBITS,
    }


def formulation_text(inst: SmallInstance) -> dict:
    return {
        "variables": f"x[d,v] in {{0,1}}: {inst.n_d} deliveries x {inst.n_v} vehicles = {inst.n_d * inst.n_v} decision bits",
        "objective": "minimise  sum_{d,v} dist(depot_v, delivery_d) * x[d,v]",
        "assignment_constraint": "sum_v x[d,v] = 1  for each delivery d   ->  penalty P*(sum_v x[d,v] - 1)^2",
        "capacity_constraint": "sum_d w_d * x[d,v] + s_v = cap_v with binary slack s_v  ->  penalty P*(...)^2",
        "qubo": "min  x^T Q x + c^T x + const  over binary x (decision + slack bits)",
    }


def evaluate(inst: SmallInstance, assign: list) -> dict:
    """assign[d] = vehicle index or None. Validates against the ORIGINAL constraints."""
    violations = []
    for d, v in enumerate(assign):
        if v is None:
            violations.append(f"{inst.delivery_ids[d]} not assigned")
    loads = [0] * inst.n_v
    for d, v in enumerate(assign):
        if v is not None:
            loads[v] += inst.w_units[d]
    for v in range(inst.n_v):
        if loads[v] > inst.cap_units[v]:
            violations.append(f"{inst.vehicle_ids[v]} over capacity ({loads[v]} > {inst.cap_units[v]} units)")
    obj = sum(inst.cost[d][v] for d, v in enumerate(assign) if v is not None)
    return {"objective_km": round(obj, 4), "feasible": not violations, "violations": violations,
            "assignment": {inst.delivery_ids[d]: (inst.vehicle_ids[v] if v is not None else None)
                           for d, v in enumerate(assign)}}
