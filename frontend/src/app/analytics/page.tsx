"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Atom,
  BarChart3,
  Building2,
  Clock,
  Eye,
  Fuel,
  Globe2,
  Info,
  RefreshCw,
  Route,
  TrendingDown,
  Truck,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useCity } from "@/components/providers/city-provider";
import { useToast } from "@/components/providers/toast-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import { getAnalyticsSummary, getRunById } from "@/lib/api";
import { formatCurrency } from "@/lib/hyderabad";
import type { AnalyticsSummary, OptimizationKind, OptimizationRunRecord } from "@/lib/types";
import {
  DeliveryActivityChart,
  DeliveryStatusChart,
  DistanceComparisonChart,
  DriverPerformanceChart,
  FleetUtilizationDonut,
  FuelSavingsTrendChart,
  QuantumComparisonChart,
  VehicleUtilizationChart,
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function AnalyticsPage() {
  const { token, loading: authLoading } = useAuth();
  const { activeCities, selectedCityId, selectedCity, setSelectedCityId, multiCityReady } = useCity();
  const { toast } = useToast();
  const { vehicles, deliveries } = useFleetData();

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inspectedRun, setInspectedRun] = useState<OptimizationRunRecord | null>(null);
  const [kindFilter, setKindFilter] = useState<"all" | OptimizationKind>("all");

  const load = useCallback(async () => {
    if (authLoading) return;
    if (!token) {
      setLoading(false);
      setErrorMsg("Active Supabase authentication session is required to load analytics.");
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await getAnalyticsSummary(token, selectedCityId);
      setSummary(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  }, [authLoading, token, selectedCityId]);

  useEffect(() => {
    load();
  }, [load]);

  async function inspectRun(runId: string) {
    if (!token) return;
    try {
      const run = await getRunById(token, runId);
      setInspectedRun(run);
    } catch (err) {
      toast({
        title: "Failed to load run details",
        description: err instanceof Error ? err.message : "Error fetching run",
        variant: "error",
      });
    }
  }

  const currency = summary?.settings?.currency || "INR";

  const filteredRuns = useMemo(() => {
    if (!summary) return [];
    if (kindFilter === "all") return summary.recent_runs;
    return summary.recent_runs.filter((r) => r.kind === kindFilter);
  }, [summary, kindFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={selectedCity ? `${selectedCity.city_name} Analytics & History` : "Consolidated Fleet Analytics"}
        description={
          selectedCity
            ? `City-scoped metrics, fuel savings estimates, driver workload, and run telemetry for ${selectedCity.city_name}, ${selectedCity.state}.`
            : "Consolidated fleet utilization, route & estimated fuel savings, and solver telemetry across all active cities."
        }
        badge={
          <Badge variant={selectedCity ? "info" : "violet"} className="gap-1">
            <Globe2 className="h-3 w-3" />
            {selectedCity ? `${selectedCity.city_name} (City Analytics)` : "All Cities (Consolidated)"}
          </Badge>
        }
        actions={
          <>
            {multiCityReady && (
              <select
                aria-label="Analytics city selector"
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
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      {errorMsg && (
        <ErrorBanner
          title="Backend Analytics Unavailable"
          message={`${errorMsg}. Ensure FastAPI and Supabase environment variables are active.`}
          onRetry={load}
        />
      )}

      {loading && !summary && (
        <Card>
          <CardContent className="p-6">
            <LoadingSkeleton rows={6} />
          </CardContent>
        </Card>
      )}

      {summary && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Distance Saved (VRP)"
              value={`${summary.optimization.distance_saved_km ?? 0} km`}
              icon={TrendingDown}
              tone="teal"
              subtext={`${summary.optimization.avg_distance_reduction_pct}% reduction vs ${summary.optimization.total_baseline_distance_km} km baseline`}
              badge={<Badge variant="success">{summary.optimization.runs_by_kind.routing} runs</Badge>}
            />
            <KpiCard
              label="Est. Fuel & Cost Savings"
              value={formatCurrency(summary.optimization.estimated_cost_savings ?? 0, currency)}
              icon={Fuel}
              tone="amber"
              subtext={`Est. ${summary.optimization.estimated_fuel_saved_liters ?? 0} L saved · ${summary.optimization.total_fuel_liters} L used`}
              badge={<Badge variant="outline">Estimated</Badge>}
            />
            <KpiCard
              label="Fleet & Delivery Health"
              value={`${summary.fleet.utilization_pct ?? 0}% util`}
              icon={Truck}
              tone="blue"
              subtext={`${summary.deliveries.completion_pct ?? 0}% orders done · ${summary.deliveries.delayed ?? 0} delayed`}
            />
            <KpiCard
              label="Avg Solver Runtime"
              value={`${summary.optimization.avg_runtime_s}s`}
              icon={Clock}
              tone="violet"
              subtext={`Cost/km: ${
                summary.optimization.cost_per_km != null
                  ? formatCurrency(summary.optimization.cost_per_km, currency)
                  : "—"
              } · ${summary.optimization.total_runs} runs`}
            />
          </div>

          {/* City Breakdown Table in Consolidated Mode */}
          {summary.scope === "consolidated" && summary.cities_breakdown && summary.cities_breakdown.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-blue-500" />
                  Consolidated City Comparison
                </CardTitle>
                <CardDescription>Click any city row to drill down into city-specific analytics</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>City</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Vehicles</TableHead>
                      <TableHead>Drivers</TableHead>
                      <TableHead>Deliveries</TableHead>
                      <TableHead>Completed</TableHead>
                      <TableHead>Utilization</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {summary.cities_breakdown.map((cb) => (
                      <TableRow
                        key={cb.city_id}
                        className="cursor-pointer"
                        onClick={() => setSelectedCityId(cb.city_id)}
                      >
                        <TableCell className="font-semibold">
                          {cb.city_name}, <span className="text-muted-foreground font-normal">{cb.state}</span>
                        </TableCell>
                        <TableCell>
                          <Badge variant={cb.is_active ? "success" : "warning"}>
                            {cb.is_active ? "Active" : "Archived"}
                          </Badge>
                        </TableCell>
                        <TableCell className="tabular-nums">{cb.vehicles}</TableCell>
                        <TableCell className="tabular-nums">{cb.drivers}</TableCell>
                        <TableCell className="tabular-nums">{cb.deliveries}</TableCell>
                        <TableCell className="tabular-nums text-teal-600 dark:text-teal-400">
                          {cb.completed_deliveries}
                        </TableCell>
                        <TableCell className="tabular-nums">{cb.utilization_pct}%</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Route className="h-4 w-4 text-blue-500" />
                  Route Distance Before vs After (km)
                </CardTitle>
                <CardDescription>Unconsolidated round-trip baseline vs VRP optimized distance</CardDescription>
              </CardHeader>
              <CardContent>
                <DistanceComparisonChart trend={summary.distance_trend} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Fuel className="h-4 w-4 text-teal-500" />
                    Estimated Fuel Savings Trend (L)
                  </CardTitle>
                  <Badge variant="outline" className="text-[10px]">Modelled Estimate</Badge>
                </div>
                <CardDescription>Estimated baseline fuel vs optimized route consumption</CardDescription>
              </CardHeader>
              <CardContent>
                <FuelSavingsTrendChart trend={summary.fuel_trend || []} />
              </CardContent>
            </Card>
          </div>

          {summary.optimization.fuel_assumptions && summary.optimization.fuel_assumptions.length > 0 && (
            <Card className="border-blue-500/25 bg-blue-500/5">
              <CardContent className="p-4 flex items-start gap-3">
                <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-foreground">
                    Estimation Methodology &amp; Assumptions (Fuel &amp; Operating Cost)
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                    {summary.optimization.fuel_assumptions.map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Fleet Utilization Donut</CardTitle>
                <CardDescription>Active vs idle and maintenance vehicles</CardDescription>
              </CardHeader>
              <CardContent>
                <FleetUtilizationDonut fleet={summary.fleet} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Delivery Status Distribution</CardTitle>
                <CardDescription>Current pipeline breakdown across all orders</CardDescription>
              </CardHeader>
              <CardContent>
                <DeliveryStatusChart deliveries={summary.deliveries} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Daily Delivery Activity</CardTitle>
                <CardDescription>Created, completed, and in-transit counts by date</CardDescription>
              </CardHeader>
              <CardContent>
                <DeliveryActivityChart activity={summary.delivery_activity || []} />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Truck className="h-4 w-4 text-blue-500" />
                  Vehicle Payload Utilization
                </CardTitle>
                <CardDescription>Active assigned cargo weight as % of vehicle capacity</CardDescription>
              </CardHeader>
              <CardContent>
                <VehicleUtilizationChart vehicles={summary.vehicle_utilization || []} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="h-4 w-4 text-teal-500" />
                  Driver Performance &amp; Workload
                </CardTitle>
                <CardDescription>Assigned vs completed deliveries per driver</CardDescription>
              </CardHeader>
              <CardContent>
                <DriverPerformanceChart drivers={summary.driver_performance || []} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Atom className="h-4 w-4 text-violet-500" />
                    Quantum vs Classical
                  </CardTitle>
                  <Link href="/quantum" className="text-xs text-primary hover:underline">
                    Open Q-Lab
                  </Link>
                </div>
                <CardDescription>
                  {summary.quantum_summary?.total_runs
                    ? `${summary.quantum_summary.total_runs} benchmark(s) · ${summary.quantum_summary.feasible_runs} feasible`
                    : "Run a QAOA experiment to populate solver comparison"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <QuantumComparisonChart quantum={summary.quantum_summary} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-blue-500" />
                  Persisted Optimization History ({filteredRuns.length})
                </CardTitle>
                <CardDescription>
                  {selectedCity
                    ? `Persisted solver runs for ${selectedCity.city_name}`
                    : "Consolidated solver runs across all cities"}
                </CardDescription>
              </div>
              <Select value={kindFilter} onValueChange={(v) => setKindFilter(v as "all" | OptimizationKind)}>
                <SelectTrigger className="w-full sm:w-44">
                  <SelectValue placeholder="Filter Algorithm" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Algorithms</SelectItem>
                  <SelectItem value="routing">VRP Routing</SelectItem>
                  <SelectItem value="allocation">CP-SAT Allocation</SelectItem>
                  <SelectItem value="quantum">QAOA Quantum</SelectItem>
                  <SelectItem value="reoptimize">What-If Reoptimize</SelectItem>
                </SelectContent>
              </Select>
            </CardHeader>
            <CardContent>
              {filteredRuns.length === 0 ? (
                <EmptyState
                  icon={Route}
                  title="No optimization runs match this filter"
                  description="Launch a VRP, Allocation, What-If, or QAOA run to persist execution history."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Run ID</TableHead>
                      <TableHead>Algorithm</TableHead>
                      <TableHead>Mode</TableHead>
                      <TableHead>Original</TableHead>
                      <TableHead>Optimized</TableHead>
                      <TableHead>Saved</TableHead>
                      <TableHead>Runtime</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Inspect</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRuns.map((r) => {
                      const savedKm =
                        r.baseline_distance_km != null && r.total_distance_km != null
                          ? Math.max(0, r.baseline_distance_km - r.total_distance_km).toFixed(2)
                          : null;
                      return (
                        <TableRow key={r.id}>
                          <TableCell className="font-mono text-xs">{r.id.slice(0, 8)}…</TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                r.kind === "routing"
                                  ? "info"
                                  : r.kind === "quantum"
                                  ? "violet"
                                  : r.kind === "reoptimize"
                                  ? "warning"
                                  : "secondary"
                              }
                              className="capitalize"
                            >
                              {r.kind}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={r.is_simulation ? "warning" : "success"}>
                              {r.is_simulation ? "Simulation" : "Operational"}
                            </Badge>
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {r.baseline_distance_km != null ? `${r.baseline_distance_km} km` : "—"}
                          </TableCell>
                          <TableCell className="tabular-nums font-medium">
                            {r.total_distance_km != null ? `${r.total_distance_km} km` : "—"}
                          </TableCell>
                          <TableCell className="tabular-nums text-teal-600 dark:text-teal-400 font-medium">
                            {savedKm != null ? `${savedKm} km` : "—"}
                            {r.distance_reduction_pct != null ? ` (${r.distance_reduction_pct}%)` : ""}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {r.runtime_s != null ? `${r.runtime_s}s` : "—"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {new Date(r.created_at).toLocaleString("en-IN")}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button size="sm" variant="ghost" onClick={() => inspectRun(r.id)}>
                              <Eye className="h-4 w-4" />
                              Details
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <RunInspectorDialog
        run={inspectedRun}
        onClose={() => setInspectedRun(null)}
        vehicles={vehicles}
        deliveries={deliveries}
      />
    </div>
  );
}
