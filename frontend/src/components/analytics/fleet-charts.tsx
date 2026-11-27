"use client";

import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Atom, BarChart3, Calendar, Fuel, Truck, Users } from "lucide-react";
import type { AnalyticsSummary } from "@/lib/types";
import { EmptyState } from "@/components/ui/enterprise";

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "hsl(var(--popover))",
  borderColor: "hsl(var(--border))",
  borderRadius: "0.65rem",
  color: "hsl(var(--popover-foreground))",
  fontSize: "12px",
};

const FLEET_COLORS: Record<string, string> = {
  Available: "#14B8A6",
  "On Route": "#3B82F6",
  Maintenance: "#F59E0B",
  "Broken Down": "#EF4444",
};

const DELIVERY_COLORS: Record<string, string> = {
  Pending: "#F59E0B",
  Assigned: "#8B5CF6",
  "In Transit": "#3B82F6",
  Completed: "#14B8A6",
  Cancelled: "#64748B",
};

export function FleetUtilizationDonut({ fleet }: { fleet: AnalyticsSummary["fleet"] }) {
  const data = [
    { name: "Available", value: fleet.available },
    { name: "On Route", value: fleet.on_route },
    { name: "Maintenance", value: fleet.maintenance },
    { name: "Broken Down", value: fleet.broken_down },
  ].filter((d) => d.value > 0);

  if (fleet.total === 0 || data.length === 0) {
    return (
      <EmptyState
        icon={Truck}
        title="No vehicles registered"
        description="Add vehicles or load the Hyderabad demo dataset to view fleet utilization."
        className="h-64"
      />
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={56}
            outerRadius={84}
            paddingAngle={3}
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={FLEET_COLORS[entry.name] || "#64748B"} />
            ))}
          </Pie>
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DeliveryStatusChart({ deliveries }: { deliveries: AnalyticsSummary["deliveries"] }) {
  const data = [
    { name: "Pending", count: deliveries.pending },
    { name: "Assigned", count: deliveries.assigned },
    { name: "In Transit", count: deliveries.in_transit },
    { name: "Completed", count: deliveries.completed },
    { name: "Cancelled", count: deliveries.cancelled },
  ];

  if (deliveries.total === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No deliveries recorded"
        description="Create deliveries or seed Hyderabad drops to inspect pipeline status distribution."
        className="h-64"
      />
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="count" name="Deliveries" radius={[6, 6, 0, 0]}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={DELIVERY_COLORS[entry.name] || "#3B82F6"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DeliveryActivityChart({
  activity,
}: {
  activity: NonNullable<AnalyticsSummary["delivery_activity"]>;
}) {
  if (!activity || activity.length === 0) {
    return (
      <EmptyState
        icon={Calendar}
        title="No historical delivery activity available"
        description="Delivery creation and completion timestamps will appear here as orders are logged."
        className="h-64"
      />
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={activity} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar dataKey="created" name="Created" fill="#3B82F6" radius={[4, 4, 0, 0]} />
          <Bar dataKey="completed" name="Completed" fill="#14B8A6" radius={[4, 4, 0, 0]} />
          <Bar dataKey="in_transit" name="In Transit" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DistanceComparisonChart({
  trend,
}: {
  trend: AnalyticsSummary["distance_trend"];
}) {
  if (!trend || trend.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No VRP optimization runs yet"
        description="Execute a Route Optimization run to compare unconsolidated baseline vs optimized route distance."
        className="h-64"
      />
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={trend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} unit=" km" />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar dataKey="baseline_km" name="Original Baseline (km)" fill="#64748B" radius={[4, 4, 0, 0]} />
          <Bar dataKey="optimized_km" name="VRP Optimized (km)" fill="#3B82F6" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function FuelSavingsTrendChart({
  trend,
}: {
  trend: NonNullable<AnalyticsSummary["fuel_trend"]>;
}) {
  if (!trend || trend.length === 0) {
    return (
      <EmptyState
        icon={Fuel}
        title="No fuel trend data yet"
        description="Run VRP route optimization to generate estimated baseline vs optimized fuel projections."
        className="h-64"
      />
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={trend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} unit=" L" />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Area
            type="monotone"
            dataKey="estimated_baseline_liters"
            name="Est. Baseline Fuel (L)"
            stroke="#F59E0B"
            fill="#F59E0B"
            fillOpacity={0.14}
          />
          <Area
            type="monotone"
            dataKey="estimated_optimized_liters"
            name="Est. Optimized Fuel (L)"
            stroke="#14B8A6"
            fill="#14B8A6"
            fillOpacity={0.22}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function VehicleUtilizationChart({
  vehicles,
}: {
  vehicles: NonNullable<AnalyticsSummary["vehicle_utilization"]>;
}) {
  if (!vehicles || vehicles.length === 0) {
    return (
      <EmptyState
        icon={Truck}
        title="No vehicle utilization records"
        description="Register vehicles and assign deliveries to track payload capacity utilization."
        className="h-64"
      />
    );
  }

  const data = vehicles.slice(0, 12).map((v) => ({
    name: v.name.replace("[DEMO] ", "").slice(0, 14),
    loadPct: v.load_utilization_pct,
    activeLoadKg: v.active_load_kg,
    capacityKg: v.capacity_kg,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
          <XAxis dataKey="name" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar dataKey="loadPct" name="Capacity Load (%)" fill="#3B82F6" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DriverPerformanceChart({
  drivers,
}: {
  drivers: NonNullable<AnalyticsSummary["driver_performance"]>;
}) {
  if (!drivers || drivers.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No driver performance data"
        description="Add drivers and assign deliveries to inspect driver workload and completions."
        className="h-64"
      />
    );
  }

  const data = drivers.slice(0, 12).map((d) => ({
    name: d.full_name.replace("[DEMO] ", "").split(" ")[0],
    assigned: d.assigned_deliveries,
    completed: d.completed_deliveries,
    inTransit: d.in_transit_deliveries,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar dataKey="assigned" name="Total Assigned" fill="#3B82F6" radius={[4, 4, 0, 0]} />
          <Bar dataKey="completed" name="Completed" fill="#14B8A6" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function QuantumComparisonChart({
  quantum,
}: {
  quantum: AnalyticsSummary["quantum_summary"];
}) {
  if (!quantum || quantum.total_runs === 0 || !quantum.latest) {
    return (
      <EmptyState
        icon={Atom}
        title="No quantum benchmark executed yet"
        description="Run a QUBO + QAOA experiment in the Quantum Engine to compare OR-Tools CP-SAT, QAOA (Aer Simulator), and Exact Brute-Force."
        className="h-64"
      />
    );
  }

  const latest = quantum.latest;
  const data = [
    {
      solver: "OR-Tools CP-SAT",
      objectiveKm: latest.ortools_objective_km ?? 0,
      runtimeMs: Number(((latest.ortools_runtime_s ?? 0) * 1000).toFixed(2)),
    },
    {
      solver: "QAOA (Aer Sim)",
      objectiveKm: latest.qaoa_objective_km ?? 0,
      runtimeMs: Number(((latest.qaoa_runtime_s ?? 0) * 1000).toFixed(2)),
    },
    {
      solver: "Exact Brute-Force",
      objectiveKm: latest.exact_objective_km ?? 0,
      runtimeMs: Number(((latest.exact_runtime_s ?? 0) * 1000).toFixed(2)),
    },
  ];

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
          <XAxis dataKey="solver" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar dataKey="objectiveKm" name="Objective (km)" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
