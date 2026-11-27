"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Atom,
  Building2,
  CheckCircle2,
  Database,
  Fuel,
  Globe2,
  Loader2,
  Package,
  RefreshCw,
  Route,
  Sparkles,
  TrendingDown,
  Truck,
  Users,
} from "lucide-react";

import { useAuth } from "@/components/providers/auth-provider";
import { useCity } from "@/components/providers/city-provider";
import { useToast } from "@/components/providers/toast-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import { getAnalyticsSummary, getRunById } from "@/lib/api";
import { formatCurrency, HYDERABAD_CENTER } from "@/lib/hyderabad";
import type {
  AnalyticsSummary,
  OptimizationRunRecord,
  VehicleRouteResult,
} from "@/lib/types";

import FleetMap from "@/components/map/fleet-map-dynamic";
import {
  DeliveryStatusChart,
  FleetUtilizationDonut,
} from "@/components/analytics/fleet-charts";
import { RunInspectorDialog } from "@/components/optimization/run-inspector-dialog";
import {
  EmptyState,
  ErrorBanner,
  KpiCard,
  LoadingSkeleton,
  PageHeader,
} from "@/components/ui/enterprise";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function DashboardPage() {
  const { token, user } = useAuth();
  const { activeCities, selectedCityId, selectedCity, setSelectedCityId, multiCityReady } = useCity();
  const { toast } = useToast();

  const {
    cities,
    depots,
    vehicles,
    drivers,
    deliveries,
    settings,
    migrationRequired,
    loading,
    seedDemoData,
    reload,
  } = useFleetData();

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [latestRoutingRoutes, setLatestRoutingRoutes] = useState<VehicleRouteResult[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [inspectedRun, setInspectedRun] = useState<OptimizationRunRecord | null>(null);

  // Scoped operational records based on global city selector
  const scopedVehicles = useMemo(
    () =>
      selectedCityId === "all" || !multiCityReady
        ? vehicles
        : vehicles.filter((v) => v.city_id === selectedCityId),
    [vehicles, selectedCityId, multiCityReady]
  );
  const scopedDrivers = useMemo(
    () =>
      selectedCityId === "all" || !multiCityReady
        ? drivers
        : drivers.filter((d) => d.city_id === selectedCityId),
    [drivers, selectedCityId, multiCityReady]
  );
  const scopedDeliveries = useMemo(
    () =>
      selectedCityId === "all" || !multiCityReady
        ? deliveries
        : deliveries.filter((d) => d.city_id === selectedCityId),
    [deliveries, selectedCityId, multiCityReady]
  );
  const scopedDepots = useMemo(
    () =>
      selectedCityId === "all" || !multiCityReady
        ? depots
        : depots.filter((dep) => dep.city_id === selectedCityId),
    [depots, selectedCityId, multiCityReady]
  );

  const mapCenter: [number, number] = useMemo(() => {
    if (selectedCity) {
      return [Number(selectedCity.latitude), Number(selectedCity.longitude)];
    }
    return HYDERABAD_CENTER;
  }, [selectedCity]);

  const loadAnalytics = useCallback(async () => {
    if (!token) return;
    setLoadingSummary(true);
    try {
      const data = await getAnalyticsSummary(token, selectedCityId);
      setSummary(data);

      const latestRouting = data.recent_runs.find(
        (r) => r.kind === "routing" && !r.is_simulation
      );
      if (latestRouting) {
        const fullRun = await getRunById(token, latestRouting.id);
        const resultRoutes =
          (fullRun.result?.routes as VehicleRouteResult[] | undefined) || [];
        setLatestRoutingRoutes(resultRoutes);
      } else {
        setLatestRoutingRoutes([]);
      }
    } catch {
      // Backend may be offline or migration pending
    } finally {
      setLoadingSummary(false);
    }
  }, [token, selectedCityId]);

  useEffect(() => {
    setSelectedVehicleId(null);
    loadAnalytics();
  }, [loadAnalytics]);

  async function handleSeedDemo() {
    setSeeding(true);
    try {
      await seedDemoData();
      await reload();
      await loadAnalytics();
      toast({
        title: "Multi-city demo scenario loaded",
        description: "Hyderabad (10V/10D/30O) & Visakhapatnam (6V/6D/15O) added safely.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Could not load demo data",
        description: err instanceof Error ? err.message : "Ensure 0002_multi_city.sql & seed.sql were executed.",
        variant: "error",
      });
    } finally {
      setSeeding(false);
    }
  }

  async function handleInspectRun(runId: string) {
    if (!token) return;
    try {
      const detail = await getRunById(token, runId);
      setInspectedRun(detail);
    } catch (err) {
      toast({
        title: "Failed to load run details",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "error",
      });
    }
  }

  const activeVehicles = scopedVehicles.filter((v) => v.status === "On Route").length;
  const idleVehicles = scopedVehicles.filter((v) => v.status === "Available").length;
  const maintenanceVehicles = scopedVehicles.filter(
    (v) => v.status === "Maintenance" || v.status === "Broken Down"
  ).length;
  const utilizationPct =
    summary?.fleet.utilization_pct ??
    (scopedVehicles.length > 0 ? Number(((activeVehicles / scopedVehicles.length) * 100).toFixed(1)) : 0);

  const availableDrivers = scopedDrivers.filter(
    (d) => d.availability === "Available" || d.availability === "On Duty"
  ).length;

  const completedDeliveries = scopedDeliveries.filter((d) => d.status === "Completed").length;
  const activeDeliveries = scopedDeliveries.filter((d) =>
    ["Pending", "Assigned", "In Transit"].includes(d.status)
  ).length;
  const completionPct =
    summary?.deliveries.completion_pct ??
    (scopedDeliveries.length > 0 ? Number(((completedDeliveries / scopedDeliveries.length) * 100).toFixed(1)) : 0);

  const delayedDeliveries = useMemo(() => {
    if (summary?.deliveries.delayed !== undefined) return summary.deliveries.delayed;
    const now = Date.now();
    return scopedDeliveries.filter((d) => {
      if (!d.deadline) return false;
      const dl = new Date(d.deadline).getTime();
      if (d.status === "Completed" && d.completed_at) {
        return new Date(d.completed_at).getTime() > dl;
      }
      return d.status !== "Completed" && d.status !== "Cancelled" && dl < now;
    }).length;
  }, [scopedDeliveries, summary]);

  const currency = settings?.currency || summary?.settings?.currency || "INR";

  const operationalAlerts = useMemo(() => {
    if (summary?.alerts) return summary.alerts;
    const list: Array<{ id: string; severity: "critical" | "warning" | "info"; message: string }> = [];
    scopedVehicles
      .filter((v) => v.status === "Broken Down")
      .forEach((v) =>
        list.push({ id: `bd-${v.id}`, severity: "critical", message: `Vehicle ${v.name} is Broken Down` })
      );
    scopedVehicles
      .filter((v) => v.status === "Maintenance")
      .forEach((v) =>
        list.push({ id: `mt-${v.id}`, severity: "warning", message: `Vehicle ${v.name} is in Maintenance` })
      );
    const unassigned = scopedDeliveries.filter(
      (d) => (d.status === "Pending" || d.status === "Assigned") && !d.assigned_vehicle_id
    ).length;
    if (unassigned > 0) {
      list.push({
        id: "unassigned",
        severity: "info",
        message: `${unassigned} active delivery(s) await vehicle assignment`,
      });
    }
    return list;
  }, [summary, scopedVehicles, scopedDeliveries]);

  const effectiveFleet = summary?.fleet || {
    total: scopedVehicles.length,
    available: idleVehicles,
    on_route: activeVehicles,
    maintenance: scopedVehicles.filter((v) => v.status === "Maintenance").length,
    broken_down: scopedVehicles.filter((v) => v.status === "Broken Down").length,
    total_capacity_kg: scopedVehicles.reduce((acc, v) => acc + Number(v.capacity_kg), 0),
  };

  const effectiveDeliveries = summary?.deliveries || {
    total: scopedDeliveries.length,
    pending: scopedDeliveries.filter((d) => d.status === "Pending").length,
    assigned: scopedDeliveries.filter((d) => d.status === "Assigned").length,
    in_transit: scopedDeliveries.filter((d) => d.status === "In Transit").length,
    completed: completedDeliveries,
    cancelled: scopedDeliveries.filter((d) => d.status === "Cancelled").length,
    high_priority: scopedDeliveries.filter((d) => d.priority === "High").length,
    medium_priority: scopedDeliveries.filter((d) => d.priority === "Medium").length,
    low_priority: scopedDeliveries.filter((d) => d.priority === "Low").length,
    total_weight_kg: scopedDeliveries.reduce((acc, d) => acc + Number(d.weight_kg), 0),
  };

  const scopeTitle = selectedCity
    ? `${selectedCity.city_name} Control Tower`
    : "Consolidated Multi-City Control Tower";
  const scopeDesc = selectedCity
    ? `Individual city analytics for ${selectedCity.city_name}, ${selectedCity.state} (${scopedDepots.length} depot(s), ${scopedVehicles.length} vehicles, ${scopedDeliveries.length} deliveries).`
    : `Consolidated analytics across ${activeCities.length} active cities (${vehicles.length} total vehicles, ${deliveries.length} total deliveries).`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={scopeTitle}
        description={scopeDesc}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={selectedCity ? "info" : "violet"} className="text-[11px] gap-1">
              <Globe2 className="h-3 w-3" />
              {selectedCity ? `${selectedCity.city_name} (City Scope)` : `Consolidated (${activeCities.length} Cities)`}
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              {scopedVehicles.length} Vehicles · {scopedDeliveries.length} Drops
            </Badge>
          </div>
        }
        actions={
          <>
            {multiCityReady && (
              <select
                aria-label="Dashboard city filter"
                value={selectedCityId}
                onChange={(e) => setSelectedCityId(e.target.value)}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground"
              >
                {activeCities.map((c) => (
                  <option key={c.id} value={c.id}>
                    City: {c.city_name}
                  </option>
                ))}
                <option value="all">All Active Cities (Consolidated)</option>
              </select>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                reload();
                loadAnalytics();
              }}
              disabled={loading || loadingSummary}
            >
              <RefreshCw className={`h-4 w-4 ${loading || loadingSummary ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={handleSeedDemo} disabled={seeding || !user}>
              {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
              Load Hyderabad &amp; Vizag Demo
            </Button>
            <Link href="/optimization">
              <Button size="sm">
                <Route className="h-4 w-4" />
                Optimize Routes
              </Button>
            </Link>
          </>
        }
      />

      {migrationRequired && (
        <ErrorBanner
          title="Multi-City Migration Pending"
          message="Run supabase/migrations/0002_multi_city.sql and updated supabase/seed.sql in Supabase SQL Editor to enable cities, depots, and Visakhapatnam demo data."
          onRetry={reload}
        />
      )}

      {!loading && vehicles.length === 0 && deliveries.length === 0 && (
        <Card className="border-blue-500/30 bg-blue-500/5">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Sparkles className="h-4 w-4 text-blue-500" />
                Initialize Multi-City Fleet Workspace
              </div>
              <p className="text-sm text-muted-foreground">
                Seed Hyderabad (10 vehicles, 10 drivers, 30 deliveries) and Visakhapatnam (6 vehicles, 6 drivers, 15 deliveries), or add any city in City Management.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Link href="/cities">
                <Button variant="outline">
                  <Building2 className="h-4 w-4" /> Add Custom City
                </Button>
              </Link>
              <Button onClick={handleSeedDemo} disabled={seeding || !user}>
                {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
                Seed Hyderabad &amp; Vizag
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Primary KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Fleet Utilization"
          value={`${utilizationPct}%`}
          icon={Truck}
          tone="blue"
          subtext={`${activeVehicles} active · ${idleVehicles} idle · ${maintenanceVehicles} down`}
          badge={<Badge variant="info">{scopedVehicles.length} total</Badge>}
        />
        <KpiCard
          label="Driver Readiness"
          value={`${availableDrivers} / ${scopedDrivers.length}`}
          icon={Users}
          tone="teal"
          subtext={`${scopedDrivers.filter((d) => d.assigned_vehicle_id).length} assigned to vehicles`}
          badge={<Badge variant="success">Active</Badge>}
        />
        <KpiCard
          label="Delivery Completion"
          value={`${completionPct}%`}
          icon={Package}
          tone="amber"
          subtext={`${completedDeliveries} done · ${activeDeliveries} open · ${delayedDeliveries} delayed`}
          badge={
            delayedDeliveries > 0 ? (
              <Badge variant="destructive">{delayedDeliveries} late</Badge>
            ) : (
              <Badge variant="secondary">{scopedDeliveries.length} total</Badge>
            )
          }
        />
        <KpiCard
          label="Distance & Fuel Saved (Est.)"
          value={
            summary?.optimization.avg_distance_reduction_pct
              ? `${summary.optimization.avg_distance_reduction_pct}%`
              : "0%"
          }
          icon={TrendingDown}
          tone="violet"
          subtext={
            summary
              ? `${summary.optimization.distance_saved_km ?? 0} km · Est. ${formatCurrency(
                  summary.optimization.estimated_cost_savings ?? 0,
                  currency
                )} saved`
              : "Run VRP optimizer to measure"
          }
          badge={<Badge variant="violet">{summary?.optimization.total_runs ?? 0} runs</Badge>}
        />
      </div>

      {/* Consolidated Multi-City Breakdown Strip */}
      {selectedCityId === "all" && cities.length > 0 && (
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="h-4 w-4 text-blue-500" />
                City-by-City Fleet Snapshot
              </CardTitle>
              <CardDescription>Click any city card to switch the dashboard &amp; map into individual city mode</CardDescription>
            </div>
            <Link href="/cities" className="text-xs text-primary hover:underline flex items-center gap-1">
              Manage Cities <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {cities.map((c) => {
              const cVeh = vehicles.filter((v) => v.city_id === c.id).length;
              const cDrv = drivers.filter((d) => d.city_id === c.id).length;
              const cDlv = deliveries.filter((d) => d.city_id === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCityId(c.id)}
                  className="rounded-xl border border-border bg-muted/25 p-3 text-left transition-colors hover:border-blue-500/60 hover:bg-muted/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-foreground">{c.city_name}</span>
                    <Badge variant={c.is_active ? "success" : "warning"} className="text-[10px]">
                      {c.is_active ? "Active" : "Archived"}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{c.state}</div>
                  <div className="mt-2 text-xs tabular-nums text-foreground">
                    {cVeh} vehicles · {cDrv} drivers · {cDlv} drops
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Charts + Alerts Row */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Fleet Utilization Breakdown</CardTitle>
            <CardDescription>
              Active vs idle and maintenance across {scopedVehicles.length} vehicles
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? <LoadingSkeleton rows={4} /> : <FleetUtilizationDonut fleet={effectiveFleet} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Delivery Pipeline Distribution</CardTitle>
            <CardDescription>
              {effectiveDeliveries.pending} pending · {effectiveDeliveries.in_transit} in-transit ·{" "}
              {effectiveDeliveries.completed} completed
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? <LoadingSkeleton rows={4} /> : <DeliveryStatusChart deliveries={effectiveDeliveries} />}
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Operational Alerts
              </CardTitle>
              <Badge variant={operationalAlerts.length > 0 ? "warning" : "success"}>
                {operationalAlerts.length}
              </Badge>
            </div>
            <CardDescription>
              {selectedCity ? `${selectedCity.city_name} real-time alerts` : "Consolidated alerts across all cities"}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            {operationalAlerts.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="All Systems Nominal"
                description="No breakdowns, delayed orders, or driver availability conflicts detected."
                className="h-56"
              />
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {operationalAlerts.slice(0, 8).map((alert) => (
                  <div
                    key={alert.id}
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs ${
                      alert.severity === "critical"
                        ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                        : alert.severity === "warning"
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                        : "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                    }`}
                  >
                    <Activity className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{alert.message}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Multi-City Interactive Map + Recent Runs */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  {selectedCity ? `${selectedCity.city_name} Operations Map` : "Multi-City Fleet Map"}
                </CardTitle>
                <CardDescription>
                  {latestRoutingRoutes.length > 0
                    ? `Overlaying ${latestRoutingRoutes.length} optimized VRP routes over ${scopedDepots.length} depot(s) & ${scopedDeliveries.length} drops.`
                    : `Showing ${scopedDepots.length} depot hub(s), ${scopedVehicles.length} vehicle(s), and ${scopedDeliveries.length} drop(s).`}
                </CardDescription>
              </div>
              <Link href="/optimization" className="text-xs font-medium text-primary hover:underline flex items-center gap-1">
                Open Route Studio <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <FleetMap
              vehicles={scopedVehicles}
              deliveries={scopedDeliveries}
              drivers={scopedDrivers}
              depots={scopedDepots}
              center={mapCenter}
              routes={latestRoutingRoutes}
              selectedVehicleId={selectedVehicleId}
              onSelectVehicle={setSelectedVehicleId}
              heightClassName="h-[440px]"
            />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <Fuel className="h-4 w-4 text-teal-500" />
                  Estimated Fuel &amp; Cost
                </CardTitle>
                <Badge variant="outline" className="text-[10px]">Estimated</Badge>
              </div>
              <CardDescription>
                {selectedCity ? `${selectedCity.city_name} VRP estimates` : "Consolidated VRP estimates"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                  <div className="text-muted-foreground">Est. Fuel Used</div>
                  <div className="text-base font-bold tabular-nums mt-0.5">
                    {summary?.optimization.total_fuel_liters ?? 0} L
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                  <div className="text-muted-foreground">Est. Fuel Saved</div>
                  <div className="text-base font-bold tabular-nums text-teal-600 dark:text-teal-400 mt-0.5">
                    {summary?.optimization.estimated_fuel_saved_liters ?? 0} L
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                  <div className="text-muted-foreground">Est. Cost / km</div>
                  <div className="text-base font-bold tabular-nums mt-0.5">
                    {summary?.optimization.cost_per_km != null
                      ? formatCurrency(summary.optimization.cost_per_km, currency)
                      : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                  <div className="text-muted-foreground">Avg Runtime</div>
                  <div className="text-base font-bold tabular-nums mt-0.5">
                    {summary?.optimization.avg_runtime_s ?? 0}s
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Recent Optimization Runs</CardTitle>
                <Link href="/analytics" className="flex items-center gap-1 text-xs text-primary hover:underline">
                  Full History <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <CardDescription>
                {selectedCity ? `Filtered to ${selectedCity.city_name}` : "All cities combined"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!summary || summary.recent_runs.length === 0 ? (
                <EmptyState
                  icon={Atom}
                  title="No optimization runs yet"
                  description="Launch a VRP or Quantum benchmark run to persist results."
                />
              ) : (
                <div className="space-y-2">
                  {summary.recent_runs.slice(0, 5).map((run) => (
                    <button
                      key={run.id}
                      type="button"
                      onClick={() => handleInspectRun(run.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5 text-left transition-colors hover:bg-accent/50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={
                              run.kind === "routing"
                                ? "info"
                                : run.kind === "quantum"
                                ? "violet"
                                : run.kind === "reoptimize"
                                ? "warning"
                                : "secondary"
                            }
                            className="capitalize"
                          >
                            {run.kind}
                          </Badge>
                          {run.is_simulation && <span className="text-[11px] text-muted-foreground">Sim</span>}
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {new Date(run.created_at).toLocaleString("en-IN")}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <div className="text-sm font-semibold">
                          {run.total_distance_km != null ? `${run.total_distance_km} km` : "—"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {run.runtime_s != null ? `${run.runtime_s}s` : ""}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <RunInspectorDialog
        run={inspectedRun}
        onClose={() => setInspectedRun(null)}
        vehicles={scopedVehicles}
        deliveries={scopedDeliveries}
      />
    </div>
  );
}
