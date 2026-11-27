"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  History,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Route,
  ShieldAlert,
  TrendingDown,
  Truck,
  Users,
  Wrench,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useCity } from "@/components/providers/city-provider";
import { useToast } from "@/components/providers/toast-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import {
  applyRunToFleet,
  getRunById,
  listRuns,
  runAllocation,
  runReoptimize,
  runRouting,
  toDeliveriesPayload,
  toVehiclesPayload,
} from "@/lib/api";
import {
  formatCurrency,
  HYDERABAD_CENTER,
  HYDERABAD_ZONES,
  ROUTE_PALETTE,
  VIZAG_ZONES,
} from "@/lib/hyderabad";
import type {
  AllocationResponse,
  DeliveryPriority,
  OptimizationRunRecord,
  ReoptimizeResponse,
  RoutingResponse,
} from "@/lib/types";
import FleetMap from "@/components/map/fleet-map-dynamic";
import { RunInspectorDialog } from "@/components/optimization/run-inspector-dialog";
import { KpiCard, PageHeader } from "@/components/ui/enterprise";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function OptimizationPage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const { cities, depots, vehicles, drivers, deliveries, settings, reload } = useFleetData();
  const { selectedCityId, setSelectedCityId, activeCities } = useCity();

  // Route optimization must strictly run within a single city
  const activeCityId = useMemo(() => {
    if (selectedCityId !== "all") return selectedCityId;
    return activeCities[0]?.id ?? cities[0]?.id ?? null;
  }, [selectedCityId, activeCities, cities]);

  const activeCity = useMemo(
    () => cities.find((c) => c.id === activeCityId) ?? null,
    [cities, activeCityId]
  );

  const cityDepots = useMemo(
    () => (activeCityId ? depots.filter((d) => d.city_id === activeCityId) : depots),
    [depots, activeCityId]
  );
  const cityVehicles = useMemo(
    () => (activeCityId ? vehicles.filter((v) => v.city_id === activeCityId) : vehicles),
    [vehicles, activeCityId]
  );
  const cityDrivers = useMemo(
    () => (activeCityId ? drivers.filter((d) => d.city_id === activeCityId) : drivers),
    [drivers, activeCityId]
  );
  const cityDeliveries = useMemo(
    () => (activeCityId ? deliveries.filter((d) => d.city_id === activeCityId) : deliveries),
    [deliveries, activeCityId]
  );

  const activeCityCenter = useMemo<[number, number]>(() => {
    if (activeCity) return [activeCity.latitude, activeCity.longitude];
    return HYDERABAD_CENTER;
  }, [activeCity]);

  const dropZones = useMemo(() => {
    if (!activeCity) return HYDERABAD_ZONES;
    const name = activeCity.city_name.toLowerCase();
    if (name.includes("hyderabad")) return HYDERABAD_ZONES;
    if (name.includes("visakhapatnam") || name.includes("vizag")) return VIZAG_ZONES;
    const baseLat = activeCity.latitude;
    const baseLng = activeCity.longitude;
    return [
      { name: `${activeCity.city_name} Central Hub`, lat: baseLat, lng: baseLng },
      { name: `${activeCity.city_name} North Zone`, lat: Number((baseLat + 0.04).toFixed(5)), lng: Number((baseLng + 0.02).toFixed(5)) },
      { name: `${activeCity.city_name} East Industrial`, lat: Number((baseLat + 0.015).toFixed(5)), lng: Number((baseLng + 0.045).toFixed(5)) },
      { name: `${activeCity.city_name} South Terminal`, lat: Number((baseLat - 0.038).toFixed(5)), lng: Number((baseLng - 0.02).toFixed(5)) },
      { name: `${activeCity.city_name} West Corridor`, lat: Number((baseLat + 0.01).toFixed(5)), lng: Number((baseLng - 0.045).toFixed(5)) },
    ];
  }, [activeCity]);

  // Subset selection state (defaults to all eligible vehicles & all open deliveries in active city)
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[] | null>(null);
  const [selectedDeliveryIds, setSelectedDeliveryIds] = useState<string[] | null>(null);

  // Solver parameters
  const [fuelPrice, setFuelPrice] = useState("100");
  const [avgSpeed, setAvgSpeed] = useState("30");
  const [serviceMin, setServiceMin] = useState("10");
  const [timeLimit, setTimeLimit] = useState("5");
  const [useOsrm, setUseOsrm] = useState(false);

  useEffect(() => {
    if (settings) {
      setFuelPrice(String(settings.fuel_price_per_liter));
      setAvgSpeed(String(settings.avg_speed_kmph));
      setServiceMin(String(settings.service_minutes));
    }
  }, [settings]);

  // VRP state
  const [routingResult, setRoutingResult] = useState<RoutingResponse | null>(null);
  const [selectedMapVehicleId, setSelectedMapVehicleId] = useState<string | null>(null);
  const [runningVrp, setRunningVrp] = useState(false);
  const [applyingRun, setApplyingRun] = useState(false);

  // Allocation state
  const [allocResult, setAllocResult] = useState<AllocationResponse | null>(null);
  const [runningAlloc, setRunningAlloc] = useState(false);

  // Reoptimization state
  const [eventType, setEventType] = useState<
    "vehicle_breakdown" | "vehicle_unavailable" | "new_delivery" | "cancel_delivery" | "reassign_delivery"
  >("vehicle_breakdown");
  const [eventVehicleId, setEventVehicleId] = useState<string>("");
  const [eventDeliveryId, setEventDeliveryId] = useState<string>("");
  const [newDlvWeight, setNewDlvWeight] = useState("50");
  const [newDlvPriority, setNewDlvPriority] = useState<DeliveryPriority>("High");
  const [newDlvZoneIdx, setNewDlvZoneIdx] = useState("0");
  const [reoptView, setReoptView] = useState<"after" | "before">("after");
  const [reoptResult, setReoptResult] = useState<ReoptimizeResponse | null>(null);
  const [runningReopt, setRunningReopt] = useState(false);

  // Persisted runs
  const [pastRuns, setPastRuns] = useState<OptimizationRunRecord[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [inspectedRun, setInspectedRun] = useState<OptimizationRunRecord | null>(null);

  const currency = settings?.currency || "INR";
  const vehicleMap = useMemo(() => new Map(cityVehicles.map((v) => [v.id, v])), [cityVehicles]);
  const deliveryMap = useMemo(() => new Map(cityDeliveries.map((d) => [d.id, d])), [cityDeliveries]);
  const driverByVehicle = useMemo(() => {
    const map = new Map<string, string>();
    cityDrivers.forEach((d) => {
      if (d.assigned_vehicle_id) map.set(d.assigned_vehicle_id, d.full_name);
    });
    return map;
  }, [cityDrivers]);

  const eligibleVehicles = useMemo(
    () =>
      cityVehicles.filter((v) => {
        if (v.status !== "Available") return false;
        const drv = cityDrivers.find((d) => d.assigned_vehicle_id === v.id);
        return drv ? drv.availability === "Available" || drv.availability === "On Duty" : true;
      }),
    [cityVehicles, cityDrivers]
  );

  const openDeliveries = useMemo(
    () => cityDeliveries.filter((d) => d.status === "Pending" || d.status === "Assigned"),
    [cityDeliveries]
  );

  // Clear local selections & solver results when active city changes
  useEffect(() => {
    setSelectedVehicleIds(null);
    setSelectedDeliveryIds(null);
    setEventVehicleId("");
    setEventDeliveryId("");
    setNewDlvZoneIdx("0");
    setRoutingResult(null);
    setAllocResult(null);
    setReoptResult(null);
    setSelectedMapVehicleId(null);
  }, [activeCityId]);

  const effectiveVehicleIds = useMemo(
    () => selectedVehicleIds ?? eligibleVehicles.map((v) => v.id),
    [selectedVehicleIds, eligibleVehicles]
  );
  const effectiveDeliveryIds = useMemo(
    () => selectedDeliveryIds ?? openDeliveries.map((d) => d.id),
    [selectedDeliveryIds, openDeliveries]
  );

  const activeVehicles = useMemo(
    () => cityVehicles.filter((v) => effectiveVehicleIds.includes(v.id)),
    [cityVehicles, effectiveVehicleIds]
  );
  const activeDeliveries = useMemo(
    () => cityDeliveries.filter((d) => effectiveDeliveryIds.includes(d.id)),
    [cityDeliveries, effectiveDeliveryIds]
  );

  const totalSelectedCapacity = useMemo(
    () => activeVehicles.reduce((acc, v) => acc + Number(v.capacity_kg), 0),
    [activeVehicles]
  );
  const totalSelectedWeight = useMemo(
    () => activeDeliveries.reduce((acc, d) => acc + Number(d.weight_kg), 0),
    [activeDeliveries]
  );

  useEffect(() => {
    if (!eventVehicleId && cityVehicles.length > 0) {
      const firstAvail = cityVehicles.find((v) => v.status === "Available") || cityVehicles[0];
      setEventVehicleId(firstAvail.id);
    }
    if (!eventDeliveryId && cityDeliveries.length > 0) {
      const firstPending =
        cityDeliveries.find((d) => d.status === "Pending" || d.status === "Assigned") || cityDeliveries[0];
      setEventDeliveryId(firstPending.id);
    }
  }, [cityVehicles, cityDeliveries, eventVehicleId, eventDeliveryId]);

  const loadRunHistory = useCallback(async () => {
    if (!token) return;
    setLoadingRuns(true);
    try {
      const res = await listRuns(token, undefined, 15, activeCityId);
      setPastRuns(res.runs || []);
    } catch {
      // Ignore if backend offline
    } finally {
      setLoadingRuns(false);
    }
  }, [token, activeCityId]);

  useEffect(() => {
    loadRunHistory();
  }, [loadRunHistory]);

  function toggleVehicleSelection(id: string) {
    const base = effectiveVehicleIds;
    setSelectedVehicleIds(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
  }

  function toggleDeliverySelection(id: string) {
    const base = effectiveDeliveryIds;
    setSelectedDeliveryIds(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
  }

  async function handleRunVrp() {
    if (!token) {
      toast({ title: "Authentication required", description: "Please sign in first.", variant: "error" });
      return;
    }
    if (activeVehicles.length === 0 || activeDeliveries.length === 0) {
      toast({
        title: "Select vehicles and deliveries",
        description: "Choose at least one available vehicle and one open delivery.",
        variant: "error",
      });
      return;
    }
    setRunningVrp(true);
    setSelectedMapVehicleId(null);
    try {
      const res = await runRouting(token, {
        vehicles: toVehiclesPayload(activeVehicles, cityDrivers),
        deliveries: toDeliveriesPayload(activeDeliveries),
        city_id: activeCityId || undefined,
        use_osrm: useOsrm,
        fuel_price_per_liter: Number(fuelPrice) || 100,
        avg_speed_kmph: Number(avgSpeed) || 30,
        service_minutes: Number(serviceMin) || 10,
        time_limit_s: Number(timeLimit) || 5,
        persist: true,
      });
      setRoutingResult(res);
      await loadRunHistory();
      toast({
        title: `VRP completed (${res.status})`,
        description: `${res.totals.vehicles_used} routes · ${res.totals.distance_km} km${
          res.persisted ? " · Saved to DB" : ""
        }`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "VRP optimization failed",
        description: err instanceof Error ? err.message : "Backend request error",
        variant: "error",
      });
    } finally {
      setRunningVrp(false);
    }
  }

  async function handleApplyPlan() {
    if (!token || !routingResult?.run_id) return;
    setApplyingRun(true);
    try {
      const res = await applyRunToFleet(token, routingResult.run_id);
      await reload();
      toast({
        title: "Plan applied to live fleet",
        description: `${res.updated_deliveries} deliveries assigned across ${res.updated_vehicles} vehicles.`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Failed to apply plan",
        description: err instanceof Error ? err.message : "Error applying assignments",
        variant: "error",
      });
    } finally {
      setApplyingRun(false);
    }
  }

  async function handleLoadSavedRun(runId: string) {
    if (!token) return;
    try {
      const full = await getRunById(token, runId);
      if (full.kind === "routing" && full.result) {
        setRoutingResult({
          ...(full.result as unknown as RoutingResponse),
          run_id: full.id,
          persisted: true,
        });
        setSelectedMapVehicleId(null);
        toast({ title: "Loaded persisted routing run", description: full.id.slice(0, 8), variant: "info" });
      } else if (full.kind === "allocation" && full.result) {
        setAllocResult({
          ...(full.result as unknown as AllocationResponse),
          run_id: full.id,
          persisted: true,
        });
        toast({ title: "Loaded persisted allocation run", variant: "info" });
      } else if (full.kind === "reoptimize" && full.result) {
        setReoptResult({
          ...(full.result as unknown as ReoptimizeResponse),
          run_id: full.id,
          persisted: true,
        });
        toast({ title: "Loaded persisted reoptimization run", variant: "info" });
      }
    } catch (err) {
      toast({
        title: "Could not load run",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "error",
      });
    }
  }

  async function handleInspectRun(runId: string) {
    if (!token) return;
    try {
      const full = await getRunById(token, runId);
      setInspectedRun(full);
    } catch (err) {
      toast({ title: "Could not inspect run", description: String(err), variant: "error" });
    }
  }

  async function handleRunAllocation() {
    if (!token) return;
    if (activeVehicles.length === 0 || activeDeliveries.length === 0) {
      toast({ title: "Need selected vehicles and deliveries", variant: "error" });
      return;
    }
    setRunningAlloc(true);
    try {
      const res = await runAllocation(token, {
        vehicles: toVehiclesPayload(activeVehicles, cityDrivers),
        deliveries: toDeliveriesPayload(activeDeliveries),
        city_id: activeCityId || undefined,
        persist: true,
      });
      setAllocResult(res);
      await loadRunHistory();
      toast({
        title: `Allocation solved (${res.status})`,
        description: `Runtime ${res.runtime_s.toFixed(3)}s`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Allocation failed",
        description: err instanceof Error ? err.message : "Backend error",
        variant: "error",
      });
    } finally {
      setRunningAlloc(false);
    }
  }

  async function handleRunReoptimize() {
    if (!token) return;
    if (cityVehicles.length === 0 || cityDeliveries.length === 0) {
      toast({ title: "Need vehicles and deliveries in selected city", variant: "error" });
      return;
    }
    setRunningReopt(true);
    try {
      const zone = dropZones[Number(newDlvZoneIdx)] || dropZones[0] || HYDERABAD_ZONES[0];
      const eventPayload =
        eventType === "vehicle_breakdown" || eventType === "vehicle_unavailable"
          ? { type: eventType, vehicle_id: eventVehicleId }
          : eventType === "cancel_delivery"
          ? { type: eventType, delivery_id: eventDeliveryId }
          : eventType === "reassign_delivery"
          ? { type: eventType, delivery_id: eventDeliveryId, vehicle_id: eventVehicleId }
          : {
              type: "new_delivery" as const,
              new_delivery: {
                id: `SIM-NEW-${Date.now().toString().slice(-4)}`,
                city_id: activeCityId || undefined,
                weight_kg: Number(newDlvWeight) || 50,
                priority: newDlvPriority,
                lat: zone.lat,
                lng: zone.lng,
                status: "Pending",
              },
            };

      const res = await runReoptimize(token, {
        vehicles: toVehiclesPayload(cityVehicles, cityDrivers),
        deliveries: toDeliveriesPayload(cityDeliveries),
        city_id: activeCityId || undefined,
        event: eventPayload,
        time_limit_s: Number(timeLimit) || 5,
        persist: true,
      });
      setReoptResult(res);
      setReoptView("after");
      await loadRunHistory();
      toast({
        title: "What-If Simulation Complete",
        description: `Distance delta: ${res.delta.distance_km >= 0 ? "+" : ""}${
          res.delta.distance_km
        } km (live records untouched)`,
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Simulation failed",
        description: err instanceof Error ? err.message : "Check event parameters",
        variant: "error",
      });
    } finally {
      setRunningReopt(false);
    }
  }

  const labelForDelivery = (id: string) => {
    const d = deliveryMap.get(id);
    return d ? `${d.reference} (${d.destination})` : id;
  };

  const distanceSavedKm =
    routingResult?.baseline_distance_km != null
      ? Math.max(0, routingResult.baseline_distance_km - routingResult.totals.distance_km).toFixed(2)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Route Optimization Studio"
        description="Configure single-city capacity-constrained VRP routing, CP-SAT priority allocation, and non-destructive What-If disruption reoptimization."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {activeCity && <Badge variant="info">{activeCity.city_name}</Badge>}
            <Badge variant="info">
              {activeVehicles.length}/{eligibleVehicles.length} Eligible Vehicles
            </Badge>
            <Badge variant="secondary">
              {activeDeliveries.length}/{openDeliveries.length} Open Drops
            </Badge>
          </div>
        }
        actions={
          selectedCityId === "all" && cities.length > 0 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Optimizer City:</span>
              <Select value={activeCityId || ""} onValueChange={(v) => setSelectedCityId(v)}>
                <SelectTrigger className="h-8 w-[190px] text-xs">
                  <SelectValue placeholder="Choose city" />
                </SelectTrigger>
                <SelectContent>
                  {cities.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.city_name} ({c.state})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null
        }
      />

      {/* Pre-flight Constraint & Scope Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Selected Fleet Capacity"
          value={`${totalSelectedCapacity} kg`}
          icon={Truck}
          tone="blue"
          subtext={`${activeVehicles.length} vehicles · ${cityDrivers.filter((d) => d.availability === "Available" || d.availability === "On Duty").length} drivers ready`}
        />
        <KpiCard
          label="Selected Cargo Load"
          value={`${totalSelectedWeight.toFixed(1)} kg`}
          icon={Layers}
          tone={totalSelectedWeight <= totalSelectedCapacity ? "teal" : "amber"}
          subtext={
            totalSelectedCapacity > 0
              ? `${((totalSelectedWeight / totalSelectedCapacity) * 100).toFixed(1)}% of selected capacity`
              : "No capacity selected"
          }
        />
        <KpiCard
          label="High Priority Queue"
          value={activeDeliveries.filter((d) => d.priority === "High").length}
          icon={Users}
          tone="violet"
          subtext="Prioritized via OR-Tools drop penalties"
        />
      </div>

      {/* Interactive Scope Selection */}
      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <CardTitle className="text-base">Dispatch Scope &amp; Constraints</CardTitle>
            <CardDescription>
              Select which eligible vehicles and open deliveries to include in VRP / Allocation runs.
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSelectedVehicleIds(null);
                setSelectedDeliveryIds(null);
              }}
            >
              Reset to All Eligible
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">
              Eligible Vehicles ({activeVehicles.length} selected)
            </Label>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-lg border border-border bg-muted/20 p-2.5">
              {eligibleVehicles.length === 0 ? (
                <span className="text-xs text-muted-foreground">No available vehicles with ready drivers.</span>
              ) : (
                eligibleVehicles.map((v) => {
                  const on = effectiveVehicleIds.includes(v.id);
                  return (
                    <Button
                      key={v.id}
                      type="button"
                      size="sm"
                      variant={on ? "default" : "outline"}
                      onClick={() => toggleVehicleSelection(v.id)}
                      className="h-7 text-xs"
                    >
                      {v.name.replace("[DEMO] ", "")} ({v.capacity_kg}kg)
                    </Button>
                  );
                })
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">
              Open Deliveries ({activeDeliveries.length} selected)
            </Label>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-lg border border-border bg-muted/20 p-2.5">
              {openDeliveries.length === 0 ? (
                <span className="text-xs text-muted-foreground">No Pending or Assigned deliveries.</span>
              ) : (
                openDeliveries.map((d) => {
                  const on = effectiveDeliveryIds.includes(d.id);
                  return (
                    <Button
                      key={d.id}
                      type="button"
                      size="sm"
                      variant={on ? "default" : "outline"}
                      onClick={() => toggleDeliverySelection(d.id)}
                      className="h-7 text-xs"
                    >
                      {d.reference} ({d.weight_kg}kg · {d.priority[0]})
                    </Button>
                  );
                })
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="vrp" className="space-y-4">
        <TabsList className="grid w-full max-w-xl grid-cols-3">
          <TabsTrigger value="vrp" className="gap-1.5">
            <Route className="h-4 w-4" /> VRP Routing
          </TabsTrigger>
          <TabsTrigger value="allocation" className="gap-1.5">
            <Layers className="h-4 w-4" /> Smart Allocation
          </TabsTrigger>
          <TabsTrigger value="reoptimize" className="gap-1.5">
            <Wrench className="h-4 w-4" /> What-If Simulator
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: VRP ROUTING */}
        <TabsContent value="vrp" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Solver Parameters</CardTitle>
                <CardDescription>OR-Tools Guided Local Search CVRP</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="vrp-fuel">Fuel Price ({currency}/L)</Label>
                    <Input id="vrp-fuel" type="number" step="0.5" value={fuelPrice} onChange={(e) => setFuelPrice(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vrp-speed">Avg Speed (km/h)</Label>
                    <Input id="vrp-speed" type="number" step="1" value={avgSpeed} onChange={(e) => setAvgSpeed(e.target.value)} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="vrp-svc">Stop Service (min)</Label>
                    <Input id="vrp-svc" type="number" min="0" value={serviceMin} onChange={(e) => setServiceMin(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vrp-tl">Time Limit (s)</Label>
                    <Input id="vrp-tl" type="number" min="1" max="60" value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} />
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3">
                  <div>
                    <div className="text-sm font-medium">Use OSRM Road Distances</div>
                    <div className="text-xs text-muted-foreground">Falls back to Haversine if OSRM unavailable</div>
                  </div>
                  <Switch checked={useOsrm} onCheckedChange={setUseOsrm} />
                </div>

                <Button onClick={handleRunVrp} disabled={runningVrp} className="w-full">
                  {runningVrp ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {runningVrp ? "Solving Multi-Vehicle VRP..." : "Run VRP Optimization"}
                </Button>

                {routingResult?.run_id && (
                  <Button
                    variant="outline"
                    onClick={handleApplyPlan}
                    disabled={applyingRun}
                    className="w-full border-teal-500/40 text-teal-600 dark:text-teal-400 hover:bg-teal-500/10"
                  >
                    {applyingRun ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Apply Assignments to Live Fleet
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Interactive Route Map</CardTitle>
                <CardDescription>
                  {routingResult
                    ? `Source: ${routingResult.distance_source.toUpperCase()} · ${routingResult.routes.length} vehicle routes · ${routingResult.runtime_s}s`
                    : "Click Run VRP Optimization to compute multi-vehicle routes."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FleetMap
                  vehicles={cityVehicles}
                  deliveries={cityDeliveries}
                  drivers={cityDrivers}
                  depots={cityDepots}
                  center={activeCityCenter}
                  routes={routingResult?.routes || []}
                  selectedVehicleId={selectedMapVehicleId}
                  onSelectVehicle={setSelectedMapVehicleId}
                  heightClassName="h-[430px]"
                />
              </CardContent>
            </Card>
          </div>

          {routingResult && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <KpiCard
                  label="Original vs Optimized"
                  value={`${routingResult.totals.distance_km} km`}
                  icon={Route}
                  tone="blue"
                  subtext={
                    routingResult.baseline_distance_km != null
                      ? `Baseline: ${routingResult.baseline_distance_km} km`
                      : "VRP optimal total"
                  }
                />
                <KpiCard
                  label="Distance Saved"
                  value={distanceSavedKm ? `${distanceSavedKm} km` : "0 km"}
                  icon={TrendingDown}
                  tone="teal"
                  subtext={`${routingResult.distance_reduction_pct ?? 0}% reduction · ${routingResult.runtime_s}s`}
                />
                <KpiCard
                  label="Route Duration"
                  value={`${routingResult.totals.duration_min} min`}
                  icon={Truck}
                  tone="slate"
                  subtext="Includes service time per stop"
                />
                <KpiCard
                  label="Est. Fuel & Cost"
                  value={formatCurrency(routingResult.totals.cost, currency)}
                  icon={Layers}
                  tone="amber"
                  subtext={`Est. ${routingResult.totals.fuel_liters} L · ${routingResult.totals.vehicles_used} vehicles`}
                />
                <KpiCard
                  label="Validation & Storage"
                  value={routingResult.validation.capacity_ok ? "Feasible" : "Violations"}
                  icon={CheckCircle2}
                  tone={routingResult.validation.capacity_ok ? "teal" : "red"}
                  subtext={routingResult.persisted ? `Saved (${routingResult.run_id?.slice(0, 8)})` : "Stateless"}
                />
              </div>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Vehicle Assignments &amp; Stop Sequence</CardTitle>
                  <CardDescription>Ordered delivery stops with arrival ETAs and payload utilization</CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Vehicle &amp; Driver</TableHead>
                        <TableHead>Stop Sequence</TableHead>
                        <TableHead>Load / Cap</TableHead>
                        <TableHead>Distance</TableHead>
                        <TableHead>Duration</TableHead>
                        <TableHead>Est. Fuel &amp; Cost</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {routingResult.routes.map((rt, idx) => (
                        <TableRow key={rt.vehicle_id}>
                          <TableCell>
                            <div className="flex items-center gap-2 font-semibold">
                              <span
                                className="h-3 w-3 rounded-full shrink-0"
                                style={{ backgroundColor: ROUTE_PALETTE[idx % ROUTE_PALETTE.length] }}
                              />
                              <span>{vehicleMap.get(rt.vehicle_id)?.name || rt.vehicle_id}</span>
                            </div>
                            <div className="text-xs text-muted-foreground pl-5">
                              {driverByVehicle.get(rt.vehicle_id) || "No assigned driver"}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1.5">
                              {rt.stops.map((st) => (
                                <Badge key={st.delivery_id} variant="outline" className="text-[11px]">
                                  #{st.sequence} {deliveryMap.get(st.delivery_id)?.reference || st.delivery_id.slice(0, 6)}
                                  {st.arrival_minute != null ? ` (+${st.arrival_minute}m)` : ""}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {rt.load_kg} / {rt.capacity_kg} kg
                          </TableCell>
                          <TableCell className="tabular-nums font-medium">{rt.distance_km} km</TableCell>
                          <TableCell className="tabular-nums">{rt.duration_min} min</TableCell>
                          <TableCell className="tabular-nums">
                            {rt.fuel_liters} L · {formatCurrency(rt.cost, currency)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              {routingResult.unassigned.length > 0 && (
                <Card className="border-amber-500/30 bg-amber-500/10">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-500" />
                      Unassigned Deliveries ({routingResult.unassigned.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {routingResult.unassigned.map((u) => (
                      <div
                        key={u.delivery_id}
                        className="flex items-center justify-between border-b border-border/50 pb-1.5 last:border-0"
                      >
                        <span className="font-medium">{labelForDelivery(u.delivery_id)}</span>
                        <span className="text-xs text-muted-foreground">{u.reason}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: SMART ALLOCATION */}
        <TabsContent value="allocation" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">OR-Tools CP-SAT Smart Allocation</CardTitle>
                <CardDescription>
                  Priority-weighted assignment maximizing served deliveries without violating vehicle capacity.
                </CardDescription>
              </div>
              <Button onClick={handleRunAllocation} disabled={runningAlloc}>
                {runningAlloc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Run Allocation
              </Button>
            </CardHeader>
            {allocResult && (
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2 text-sm">
                  <Badge variant="success">Status: {allocResult.status}</Badge>
                  <Badge variant="outline">Runtime: {allocResult.runtime_s.toFixed(4)}s</Badge>
                  {allocResult.persisted && <Badge variant="info">Persisted Run</Badge>}
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vehicle</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Weight / Capacity</TableHead>
                      <TableHead>Remaining</TableHead>
                      <TableHead>Assigned Deliveries</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {allocResult.assignments.map((a) => (
                      <TableRow key={a.vehicle_id}>
                        <TableCell className="font-semibold">
                          {vehicleMap.get(a.vehicle_id)?.name || a.vehicle_id}
                        </TableCell>
                        <TableCell>
                          <Badge variant={a.status === "Allocated" ? "info" : "secondary"}>{a.status}</Badge>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {a.total_weight_kg} / {a.capacity_kg} kg
                        </TableCell>
                        <TableCell className="tabular-nums text-teal-600 dark:text-teal-400">
                          {a.remaining_capacity_kg} kg
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {a.delivery_ids.length === 0 ? (
                              <span className="text-xs text-muted-foreground">None</span>
                            ) : (
                              a.delivery_ids.map((id) => (
                                <Badge key={id} variant="outline" className="text-[11px]">
                                  {deliveryMap.get(id)?.reference || id.slice(0, 6)}
                                </Badge>
                              ))
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            )}
          </Card>
        </TabsContent>

        {/* TAB 3: WHAT-IF REOPTIMIZER */}
        <TabsContent value="reoptimize" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Disruption Scenario</CardTitle>
                <CardDescription>
                  Pure simulation — live database vehicle and delivery rows are never modified.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Event Type</Label>
                  <Select value={eventType} onValueChange={(v) => setEventType(v as typeof eventType)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="vehicle_breakdown">Vehicle Breakdown</SelectItem>
                      <SelectItem value="vehicle_unavailable">Vehicle Unavailable / Maintenance</SelectItem>
                      <SelectItem value="new_delivery">Urgent New Delivery</SelectItem>
                      <SelectItem value="cancel_delivery">Cancel Delivery</SelectItem>
                      <SelectItem value="reassign_delivery">Force Reassign Delivery</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {(eventType === "vehicle_breakdown" ||
                  eventType === "vehicle_unavailable" ||
                  eventType === "reassign_delivery") && (
                  <div className="space-y-1.5">
                    <Label>Target Vehicle</Label>
                    <Select value={eventVehicleId} onValueChange={setEventVehicleId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose vehicle" />
                      </SelectTrigger>
                      <SelectContent>
                        {cityVehicles.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.name} ({v.status})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {(eventType === "cancel_delivery" || eventType === "reassign_delivery") && (
                  <div className="space-y-1.5">
                    <Label>Target Delivery</Label>
                    <Select value={eventDeliveryId} onValueChange={setEventDeliveryId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose delivery" />
                      </SelectTrigger>
                      <SelectContent>
                        {cityDeliveries.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.reference} · {d.destination} ({d.status})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {eventType === "new_delivery" && (
                  <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
                    <div className="space-y-1.5">
                      <Label>{activeCity ? `${activeCity.city_name} Drop Zone` : "City Drop Zone"}</Label>
                      <Select value={newDlvZoneIdx} onValueChange={setNewDlvZoneIdx}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {dropZones.map((z, idx) => (
                            <SelectItem key={z.name} value={String(idx)}>
                              {z.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label>Weight (kg)</Label>
                        <Input type="number" min="1" value={newDlvWeight} onChange={(e) => setNewDlvWeight(e.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <Label>Priority</Label>
                        <Select value={newDlvPriority} onValueChange={(v) => setNewDlvPriority(v as DeliveryPriority)}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="High">High</SelectItem>
                            <SelectItem value="Medium">Medium</SelectItem>
                            <SelectItem value="Low">Low</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                )}

                <Button onClick={handleRunReoptimize} disabled={runningReopt} className="w-full">
                  {runningReopt ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  Simulate Reoptimization
                </Button>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3">
                <div>
                  <CardTitle className="text-base">Before vs After Route Map</CardTitle>
                  <CardDescription>
                    {reoptResult ? reoptResult.note : "Run a simulation to inspect route diffs."}
                  </CardDescription>
                </div>
                {reoptResult && (
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant={reoptView === "before" ? "default" : "outline"}
                      onClick={() => setReoptView("before")}
                    >
                      Before ({reoptResult.before.totals.distance_km} km)
                    </Button>
                    <Button
                      size="sm"
                      variant={reoptView === "after" ? "default" : "outline"}
                      onClick={() => setReoptView("after")}
                    >
                      After ({reoptResult.after.totals.distance_km} km)
                    </Button>
                  </div>
                )}
              </CardHeader>
              <CardContent>
                <FleetMap
                  vehicles={cityVehicles}
                  deliveries={cityDeliveries}
                  drivers={cityDrivers}
                  depots={cityDepots}
                  center={activeCityCenter}
                  routes={
                    reoptResult
                      ? reoptView === "before"
                        ? reoptResult.before.routes
                        : reoptResult.after.routes
                      : []
                  }
                  heightClassName="h-[400px]"
                />
              </CardContent>
            </Card>
          </div>

          {reoptResult && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-500" />
                  Simulation Impact Summary
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-border bg-muted/20 p-3">
                    <div className="text-xs text-muted-foreground">Distance Delta</div>
                    <div className="text-lg font-bold tabular-nums">
                      {reoptResult.delta.distance_km >= 0 ? "+" : ""}
                      {reoptResult.delta.distance_km} km
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/20 p-3">
                    <div className="text-xs text-muted-foreground">Est. Cost Delta</div>
                    <div className="text-lg font-bold tabular-nums">
                      {reoptResult.delta.cost >= 0 ? "+" : ""}
                      {formatCurrency(reoptResult.delta.cost, currency)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/20 p-3">
                    <div className="text-xs text-muted-foreground">Reassigned Stops</div>
                    <div className="text-lg font-bold tabular-nums">{reoptResult.reassigned.length}</div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/20 p-3">
                    <div className="text-xs text-muted-foreground">Locked Preserved</div>
                    <div className="text-lg font-bold tabular-nums">
                      {reoptResult.preserved_locked_deliveries.length}
                    </div>
                  </div>
                </div>

                {reoptResult.reassigned.length > 0 && (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Delivery</TableHead>
                        <TableHead>Previous Vehicle</TableHead>
                        <TableHead>New Vehicle</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reoptResult.reassigned.map((mv) => (
                        <TableRow key={mv.delivery_id}>
                          <TableCell className="font-medium">{labelForDelivery(mv.delivery_id)}</TableCell>
                          <TableCell>{mv.from ? vehicleMap.get(mv.from)?.name || mv.from : "Unassigned"}</TableCell>
                          <TableCell className="font-semibold text-blue-500">
                            {mv.to ? vehicleMap.get(mv.to)?.name || mv.to : "Unassigned"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Persisted Run History */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <History className="h-4 w-4 text-muted-foreground" />
              Persisted Optimization Runs
            </CardTitle>
            <CardDescription>Load any run onto the workspace map or inspect full route stop details.</CardDescription>
          </div>
          <Button variant="ghost" size="sm" onClick={loadRunHistory} disabled={loadingRuns}>
            <RefreshCw className={`h-4 w-4 ${loadingRuns ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent>
          {pastRuns.length === 0 ? (
            <div className="text-sm text-muted-foreground py-4">No persisted runs found yet.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Algorithm</TableHead>
                  <TableHead>Optimized</TableHead>
                  <TableHead>Baseline</TableHead>
                  <TableHead>Runtime</TableHead>
                  <TableHead>Timestamp</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pastRuns.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {r.kind}
                      </Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {r.total_distance_km != null ? `${r.total_distance_km} km` : "—"}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {r.baseline_distance_km != null ? `${r.baseline_distance_km} km` : "—"}
                    </TableCell>
                    <TableCell className="tabular-nums">{r.runtime_s != null ? `${r.runtime_s}s` : "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => handleInspectRun(r.id)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        {r.kind !== "quantum" && (
                          <Button size="sm" variant="outline" onClick={() => handleLoadSavedRun(r.id)}>
                            Load on Map
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <RunInspectorDialog
        run={inspectedRun}
        onClose={() => setInspectedRun(null)}
        vehicles={vehicles}
        deliveries={deliveries}
      />
    </div>
  );
}
