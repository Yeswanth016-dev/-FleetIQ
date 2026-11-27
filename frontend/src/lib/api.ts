import type {
  AllocationResponse,
  AnalyticsSummary,
  City,
  Delivery,
  Depot,
  Driver,
  OptimizationRunRecord,
  QuantumResponse,
  ReoptimizeResponse,
  RoutingResponse,
  Vehicle,
} from "./types";

const PRODUCTION_API_URL = "https://fleet-iq-uvjd-3cuex898m-yaash1.vercel.app";
const LOCAL_DEV_API_URL = "http://localhost:8000";

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0" ||
    hostname === "::1"
  );
}

function isLocalApiUrl(url: string): boolean {
  try {
    return isLocalHostname(new URL(url).hostname);
  } catch {
    return /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(url);
  }
}

export function getApiBaseUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  const isDeployedHost =
    typeof window !== "undefined"
      ? !isLocalHostname(window.location.hostname)
      : Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

  if (configured) {
    if (isDeployedHost && isLocalApiUrl(configured)) {
      return PRODUCTION_API_URL;
    }
    return configured;
  }

  const isProd = isDeployedHost || process.env.NODE_ENV === "production";
  return isProd ? PRODUCTION_API_URL : LOCAL_DEV_API_URL;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(
  path: string,
  options: { method?: string; token?: string | null; body?: unknown } = {}
): Promise<T> {
  const baseUrl = getApiBaseUrl().replace(/\/+$/, "");
  const normalizedPath = `/${path.replace(/^\/+/, "")}`;
  const url = `${baseUrl}${normalizedPath}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new ApiError(
      `Cannot reach FastAPI backend at ${baseUrl} (${detail}).${
        isLocalApiUrl(baseUrl)
          ? " Ensure uvicorn is running on port 8000."
          : " Verify the backend deployment URL, Vercel authentication/protection settings, and CORS configuration."
      }`,
      0
    );
  }
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { detail: text };
  }
  if (!res.ok) {
    const msg = typeof parsed.detail === "string" ? parsed.detail : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }
  return parsed as T;
}

export function toVehiclesPayload(vehicles: Vehicle[], drivers: Driver[]) {
  const driverByVehicle = new Map<string, Driver>();
  for (const d of drivers) {
    if (d.assigned_vehicle_id) {
      driverByVehicle.set(d.assigned_vehicle_id, d);
    }
  }
  return vehicles.map((v) => {
    const driver = driverByVehicle.get(v.id);
    const driverAvailable = driver ? driver.availability === "Available" || driver.availability === "On Duty" : true;
    return {
      id: v.id,
      name: v.name,
      vehicle_type: v.vehicle_type,
      capacity_kg: Number(v.capacity_kg),
      fuel_efficiency_kmpl: Number(v.fuel_efficiency_kmpl),
      status: v.status,
      depot_lat: Number(v.depot_lat),
      depot_lng: Number(v.depot_lng),
      driver_id: driver ? driver.id : null,
      driver_available: driverAvailable,
      city_id: v.city_id ?? null,
    };
  });
}

export function toDeliveriesPayload(deliveries: Delivery[]) {
  const now = Date.now();
  return deliveries.map((d) => {
    let deadlineMinutes: number | null = null;
    if (d.deadline) {
      const diff = Math.round((new Date(d.deadline).getTime() - now) / 60000);
      if (Number.isFinite(diff)) {
        deadlineMinutes = Math.max(30, diff);
      }
    }
    return {
      id: d.id,
      weight_kg: Number(d.weight_kg),
      priority: d.priority,
      lat: Number(d.dest_lat),
      lng: Number(d.dest_lng),
      deadline_minutes: deadlineMinutes,
      status: d.status,
      assigned_vehicle_id: d.assigned_vehicle_id,
      city_id: d.city_id ?? null,
    };
  });
}

export async function checkBackendHealth(): Promise<{ status: string; service: string }> {
  return apiFetch("/health");
}

export async function runAllocation(
  token: string,
  payload: {
    vehicles: ReturnType<typeof toVehiclesPayload>;
    deliveries: ReturnType<typeof toDeliveriesPayload>;
    city_id?: string | null;
    persist?: boolean;
  }
): Promise<AllocationResponse> {
  return apiFetch("/allocation/run", { method: "POST", token, body: payload });
}

export async function runRouting(
  token: string,
  payload: {
    vehicles: ReturnType<typeof toVehiclesPayload>;
    deliveries: ReturnType<typeof toDeliveriesPayload>;
    city_id?: string | null;
    use_osrm?: boolean;
    fuel_price_per_liter?: number;
    avg_speed_kmph?: number;
    service_minutes?: number;
    time_limit_s?: number;
    persist?: boolean;
  }
): Promise<RoutingResponse> {
  return apiFetch("/routing/optimize", { method: "POST", token, body: payload });
}

export async function runQuantum(
  token: string,
  payload: {
    vehicles: ReturnType<typeof toVehiclesPayload>;
    deliveries: ReturnType<typeof toDeliveriesPayload>;
    city_id?: string | null;
    layers: number;
    shots: number;
    max_iterations: number;
    seed: number;
    persist?: boolean;
  }
): Promise<QuantumResponse> {
  return apiFetch("/quantum/run", { method: "POST", token, body: payload });
}

export async function runReoptimize(
  token: string,
  payload: {
    vehicles: ReturnType<typeof toVehiclesPayload>;
    deliveries: ReturnType<typeof toDeliveriesPayload>;
    city_id?: string | null;
    event: {
      type: "vehicle_breakdown" | "vehicle_unavailable" | "new_delivery" | "cancel_delivery" | "reassign_delivery";
      vehicle_id?: string;
      delivery_id?: string;
      new_delivery?: {
        id: string;
        weight_kg: number;
        priority: "High" | "Medium" | "Low";
        lat: number;
        lng: number;
        status?: string;
        city_id?: string | null;
      };
    };
    time_limit_s?: number;
    persist?: boolean;
  }
): Promise<ReoptimizeResponse> {
  return apiFetch("/reoptimize", { method: "POST", token, body: payload });
}

export async function listRuns(
  token: string,
  kind?: string,
  limit = 25,
  cityId?: string | null
): Promise<{ runs: OptimizationRunRecord[]; persisted_backend: boolean }> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (kind) qs.set("kind", kind);
  if (cityId && cityId !== "all") qs.set("city_id", cityId);
  return apiFetch(`/runs?${qs.toString()}`, { token });
}

export async function getRunById(token: string, runId: string): Promise<OptimizationRunRecord> {
  return apiFetch(`/runs/${runId}`, { token });
}

export async function applyRunToFleet(
  token: string,
  runId: string
): Promise<{ run_id: string; updated_deliveries: number; updated_vehicles: number }> {
  return apiFetch(`/runs/${runId}/apply`, { method: "POST", token });
}

export async function getAnalyticsSummary(token: string, cityId?: string | null): Promise<AnalyticsSummary> {
  const qs = cityId && cityId !== "all" ? `?city_id=${encodeURIComponent(cityId)}` : "";
  return apiFetch(`/analytics/summary${qs}`, { token });
}

export async function listCities(token: string, isActive?: boolean): Promise<{ cities: City[] }> {
  const qs = isActive === undefined ? "" : `?is_active=${String(isActive)}`;
  return apiFetch(`/cities${qs}`, { token });
}

export async function createCity(
  token: string,
  payload: {
    city_name: string;
    state: string;
    country: string;
    latitude: number;
    longitude: number;
    timezone: string;
    description?: string | null;
    is_active: boolean;
    initial_depot?: { name: string; address?: string | null; latitude: number; longitude: number; is_active?: boolean };
  }
): Promise<City> {
  return apiFetch("/cities", { method: "POST", token, body: payload });
}

export async function updateCity(
  token: string,
  cityId: string,
  payload: Partial<{
    city_name: string;
    state: string;
    country: string;
    latitude: number;
    longitude: number;
    timezone: string;
    description: string | null;
    is_active: boolean;
  }>
): Promise<City> {
  return apiFetch(`/cities/${cityId}`, { method: "PATCH", token, body: payload });
}

export async function deleteCity(token: string, cityId: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch(`/cities/${cityId}`, { method: "DELETE", token });
}

export async function createDepot(
  token: string,
  cityId: string,
  payload: { name: string; address?: string | null; latitude: number; longitude: number; is_active?: boolean }
): Promise<Depot> {
  return apiFetch(`/cities/${cityId}/depots`, { method: "POST", token, body: payload });
}

export async function updateDepot(
  token: string,
  cityId: string,
  depotId: string,
  payload: Partial<{ name: string; address: string | null; latitude: number; longitude: number; is_active: boolean }>
): Promise<Depot> {
  return apiFetch(`/cities/${cityId}/depots/${depotId}`, { method: "PATCH", token, body: payload });
}

export async function deleteDepot(
  token: string,
  cityId: string,
  depotId: string
): Promise<{ deleted: boolean; id: string }> {
  return apiFetch(`/cities/${cityId}/depots/${depotId}`, { method: "DELETE", token });
}
