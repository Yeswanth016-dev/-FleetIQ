export type VehicleType = "Bike" | "Van" | "Mini Truck" | "Truck";
export type FuelType = "Petrol" | "Diesel" | "CNG" | "Electric";
export type VehicleStatus = "Available" | "On Route" | "Maintenance" | "Broken Down";
export type DriverAvailability = "Available" | "On Duty" | "Off Duty" | "On Leave";
export type DeliveryPriority = "High" | "Medium" | "Low";
export type DeliveryStatus = "Pending" | "Assigned" | "In Transit" | "Completed" | "Cancelled";
export type OptimizationKind = "allocation" | "routing" | "quantum" | "reoptimize";

export interface City {
  id: string;
  user_id: string;
  city_name: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
  description: string | null;
  is_active: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  depots?: Depot[];
  depots_count?: number;
  vehicles_count?: number;
  drivers_count?: number;
  deliveries_count?: number;
}

export interface Depot {
  id: string;
  user_id: string;
  city_id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  is_active: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Vehicle {
  id: string;
  user_id: string;
  city_id?: string | null;
  depot_id?: string | null;
  registration_number: string;
  name: string;
  vehicle_type: VehicleType;
  capacity_kg: number;
  fuel_type: FuelType;
  fuel_efficiency_kmpl: number;
  status: VehicleStatus;
  depot_lat: number;
  depot_lng: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Driver {
  id: string;
  user_id: string;
  city_id?: string | null;
  full_name: string;
  phone: string;
  email: string | null;
  license_number: string;
  assigned_vehicle_id: string | null;
  availability: DriverAvailability;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Delivery {
  id: string;
  user_id: string;
  city_id?: string | null;
  reference: string;
  pickup_location: string;
  pickup_lat: number;
  pickup_lng: number;
  destination: string;
  dest_lat: number;
  dest_lng: number;
  weight_kg: number;
  priority: DeliveryPriority;
  deadline: string | null;
  assigned_vehicle_id: string | null;
  assigned_driver_id: string | null;
  status: DeliveryStatus;
  completed_at: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface AppSettings {
  user_id: string;
  fuel_price_per_liter: number;
  avg_speed_kmph: number;
  service_minutes: number;
  currency: string;
  created_at?: string;
  updated_at?: string;
}

export interface Profile {
  id: string;
  full_name: string | null;
  role: "admin" | "dispatcher" | "viewer";
}

export interface RouteStopResult {
  sequence: number;
  delivery_id: string;
  lat: number;
  lng: number;
  priority: DeliveryPriority;
  weight_kg: number;
  arrival_minute?: number | null;
}

export interface RoutePathPoint {
  lat: number;
  lng: number;
  type: "depot" | "stop";
}

export interface VehicleRouteResult {
  vehicle_id: string;
  driver_id: string | null;
  stops: RouteStopResult[];
  path: RoutePathPoint[];
  distance_km: number;
  duration_min: number;
  load_kg: number;
  capacity_kg: number;
  fuel_liters: number;
  cost: number;
}

export interface RoutingTotals {
  distance_km: number;
  duration_min: number;
  fuel_liters: number;
  cost: number;
  vehicles_used: number;
}

export interface RoutingResponse {
  routes: VehicleRouteResult[];
  unassigned: Array<{ delivery_id: string; priority?: string; reason: string }>;
  totals: RoutingTotals;
  distance_source: string;
  status: string;
  validation: { capacity_ok: boolean; violations: string[] };
  runtime_s: number;
  baseline_distance_km?: number;
  baseline_method?: string;
  distance_reduction_pct?: number;
  run_id?: string | null;
  persisted?: boolean;
}

export interface AllocationResponse {
  status: string;
  assignments: Array<{
    vehicle_id: string;
    driver_id: string | null;
    delivery_ids: string[];
    total_weight_kg: number;
    capacity_kg: number;
    remaining_capacity_kg: number;
    status: "Allocated" | "Idle";
  }>;
  unassigned: Array<{ delivery_id: string; weight_kg?: number; reason: string }>;
  ineligible_vehicles: Record<string, string>;
  objective: number | null;
  runtime_s: number;
  run_id?: string | null;
  persisted?: boolean;
}

export interface SolverOutcome {
  solver: string;
  runtime_s?: number;
  objective_km?: number | null;
  feasible?: boolean;
  violations?: string[];
  assignment?: Record<string, string | null>;
  status?: string;
  evaluated?: number;
  skipped?: boolean;
  reason?: string;
  qubo_fval?: number | null;
  eigenvalue?: number | null;
  cost_function_evals?: number | null;
  optimal_params?: Record<string, number>;
  top_samples?: Array<{
    bitstring: string;
    fval: number;
    probability: number;
    feasible: boolean;
  }>;
  config?: {
    qubits: number;
    layers: number;
    shots: number;
    optimizer: string;
    max_iterations: number;
    seed: number;
    circuit_depth: number;
    gate_counts: Record<string, number>;
    num_parameters?: number;
    ising_offset?: number;
    backend: string;
  };
  note?: string;
}

export interface QuboSummary {
  num_variables: number;
  num_qubits: number;
  num_decision_vars: number;
  num_slack_vars: number;
  constant_offset: number;
  variables: string[];
  matrix: number[][];
  within_qubit_cap: boolean;
  max_qubits: number;
}

export interface QuantumResponse {
  instance: {
    delivery_ids: string[];
    vehicle_ids: string[];
    cost_km: number[][];
    weights_units: number[];
    capacity_units: number[];
    unit_kg: number;
    notes: string[];
  };
  formulation: Record<string, string>;
  qubo?: QuboSummary;
  ortools: SolverOutcome;
  qaoa: SolverOutcome;
  exact: SolverOutcome;
  comparison: Array<{
    metric: string;
    ortools: string | number | boolean | null;
    qaoa: string | number | boolean | null;
    exact: string | number | boolean | null;
  }>;
  qaoa_optimality_gap_pct: number | null;
  disclaimer: string;
  run_id?: string | null;
  persisted?: boolean;
}

export interface ReoptimizeResponse {
  event: {
    type: string;
    vehicle_id?: string;
    delivery_id?: string;
  };
  before: RoutingResponse;
  after: RoutingResponse;
  affected_deliveries: string[];
  preserved_locked_deliveries: string[];
  reassigned: Array<{ delivery_id: string; from: string | null; to: string | null }>;
  delta: {
    distance_km: number;
    cost: number;
    unassigned_before: number;
    unassigned_after: number;
  };
  simulation: boolean;
  note: string;
  run_id?: string | null;
  persisted?: boolean;
}

export interface OptimizationRunRecord {
  id: string;
  kind: OptimizationKind;
  is_simulation: boolean;
  total_distance_km: number | null;
  baseline_distance_km: number | null;
  distance_reduction_pct?: number | null;
  runtime_s: number | null;
  created_at: string;
  input?: Record<string, unknown>;
  result?: Record<string, unknown>;
  routes?: Array<{
    id: string;
    vehicle_id: string | null;
    distance_km: number;
    duration_min: number | null;
    fuel_liters: number | null;
    cost: number | null;
    geometry: RoutePathPoint[] | null;
    stops: Array<{
      id: string;
      delivery_id: string | null;
      sequence: number;
      arrival_minute: number | null;
    }>;
  }>;
  assignments?: Array<{
    id: string;
    vehicle_id: string;
    driver_id: string | null;
    delivery_id: string;
  }>;
}

export interface OperationalAlert {
  id: string;
  severity: "critical" | "warning" | "info";
  category: string;
  message: string;
}

export interface CityBreakdown {
  city_id: string;
  city_name: string;
  state: string;
  is_active: boolean;
  vehicles: number;
  drivers: number;
  deliveries: number;
  completed_deliveries: number;
  utilization_pct: number;
}

export interface AnalyticsSummary {
  scope?: "city" | "consolidated";
  city?: City | null;
  cities_breakdown?: CityBreakdown[];
  fleet: {
    total: number;
    available: number;
    on_route: number;
    maintenance: number;
    broken_down: number;
    utilization_pct?: number;
    active_capable?: number;
    avg_fuel_efficiency_kmpl?: number;
    total_capacity_kg: number;
  };
  drivers: {
    total: number;
    available: number;
    on_duty: number;
    off_duty: number;
    on_leave: number;
  };
  deliveries: {
    total: number;
    pending: number;
    assigned: number;
    in_transit: number;
    completed: number;
    cancelled: number;
    delayed?: number;
    unassigned?: number;
    completion_pct?: number;
    high_priority: number;
    medium_priority: number;
    low_priority: number;
    total_weight_kg: number;
  };
  optimization: {
    total_runs: number;
    runs_by_kind: Record<OptimizationKind, number>;
    total_distance_km: number;
    total_baseline_distance_km: number;
    distance_saved_km?: number;
    avg_distance_reduction_pct: number;
    total_fuel_liters: number;
    total_cost: number;
    cost_per_km?: number | null;
    avg_runtime_s: number;
    estimated_baseline_fuel_liters?: number;
    estimated_fuel_saved_liters?: number;
    estimated_cost_savings?: number;
    is_fuel_estimated?: boolean;
    fuel_assumptions?: string[];
  };
  recent_runs: Array<{
    id: string;
    kind: OptimizationKind;
    is_simulation: boolean;
    total_distance_km: number | null;
    baseline_distance_km: number | null;
    distance_reduction_pct: number | null;
    runtime_s: number | null;
    created_at: string;
  }>;
  distance_trend: Array<{
    id: string;
    label: string;
    optimized_km: number;
    baseline_km: number | null;
    reduction_pct: number;
    created_at: string;
  }>;
  fuel_trend?: Array<{
    id: string;
    label: string;
    estimated_baseline_liters: number | null;
    estimated_optimized_liters: number;
    estimated_saved_liters: number | null;
    created_at: string;
  }>;
  delivery_activity?: Array<{
    date: string;
    created: number;
    completed: number;
    in_transit: number;
    pending: number;
  }>;
  vehicle_utilization?: Array<{
    id: string;
    name: string;
    registration_number: string;
    status: VehicleStatus;
    vehicle_type: string;
    capacity_kg: number;
    active_load_kg: number;
    load_utilization_pct: number;
    assigned_deliveries: number;
    fuel_efficiency_kmpl: number;
    driver_name: string | null;
  }>;
  driver_performance?: Array<{
    id: string;
    full_name: string;
    availability: DriverAvailability;
    assigned_vehicle_name: string | null;
    assigned_deliveries: number;
    completed_deliveries: number;
    in_transit_deliveries: number;
    total_weight_kg: number;
  }>;
  quantum_summary?: {
    total_runs: number;
    feasible_runs: number;
    avg_optimality_gap_pct: number | null;
    avg_qaoa_runtime_s: number | null;
    avg_exact_runtime_s: number | null;
    avg_ortools_runtime_s: number | null;
    latest: {
      run_id: string;
      created_at: string;
      qaoa_objective_km: number | null;
      exact_objective_km: number | null;
      ortools_objective_km: number | null;
      qaoa_runtime_s: number | null;
      exact_runtime_s: number | null;
      ortools_runtime_s: number | null;
      qaoa_feasible: boolean | null;
      optimality_gap_pct: number | null;
      qubits: number | null;
    } | null;
  };
  alerts?: OperationalAlert[];
  settings: {
    fuel_price_per_liter: number;
    avg_speed_kmph: number;
    service_minutes: number;
    currency: string;
  };
}
