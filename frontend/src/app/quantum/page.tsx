"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Atom,
  CheckCircle2,
  Cpu,
  Grid3X3,
  Info,
  Loader2,
  Play,
  ServerOff,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useCity } from "@/components/providers/city-provider";
import { useToast } from "@/components/providers/toast-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import { getRunById, listRuns, runQuantum, toDeliveriesPayload, toVehiclesPayload } from "@/lib/api";
import type { OptimizationRunRecord, QuantumResponse } from "@/lib/types";
import {
  QaoaCircuitDiagram,
  QuantumSolverCharts,
  QuantumWorkflowStepper,
  QuboMatrixHeatmap,
} from "@/components/quantum/quantum-visuals";
import { EmptyState, KpiCard, PageHeader } from "@/components/ui/enterprise";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function QuantumEnginePage() {
  const { token } = useAuth();
  const { toast } = useToast();
  const { cities, vehicles, drivers, deliveries } = useFleetData();
  const { selectedCityId, setSelectedCityId, activeCities } = useCity();

  const activeCityId = useMemo(() => {
    if (selectedCityId !== "all") return selectedCityId;
    return activeCities[0]?.id ?? cities[0]?.id ?? null;
  }, [selectedCityId, activeCities, cities]);

  const activeCity = useMemo(
    () => cities.find((c) => c.id === activeCityId) ?? null,
    [cities, activeCityId]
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

  const [layers, setLayers] = useState("1");
  const [shots, setShots] = useState("1024");
  const [maxIter, setMaxIter] = useState("40");
  const [seed, setSeed] = useState("42");
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[]>([]);
  const [selectedDeliveryIds, setSelectedDeliveryIds] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<QuantumResponse | null>(null);
  const [history, setHistory] = useState<OptimizationRunRecord[]>([]);

  const eligibleVehicles = useMemo(
    () => cityVehicles.filter((v) => v.status === "Available"),
    [cityVehicles]
  );
  const pendingDeliveries = useMemo(
    () => cityDeliveries.filter((d) => d.status === "Pending" || d.status === "Assigned"),
    [cityDeliveries]
  );

  // Reset selections when switching cities
  useEffect(() => {
    setSelectedVehicleIds([]);
    setSelectedDeliveryIds([]);
    setResult(null);
  }, [activeCityId]);

  // Pre-select up to 2 vehicles and 4 deliveries so decision + slack qubits stay <= 16
  useEffect(() => {
    if (selectedVehicleIds.length === 0 && eligibleVehicles.length > 0) {
      setSelectedVehicleIds(eligibleVehicles.slice(0, 2).map((v) => v.id));
    }
    if (selectedDeliveryIds.length === 0 && pendingDeliveries.length > 0) {
      setSelectedDeliveryIds(pendingDeliveries.slice(0, 4).map((d) => d.id));
    }
  }, [eligibleVehicles, pendingDeliveries, selectedVehicleIds.length, selectedDeliveryIds.length]);

  const loadHistory = useCallback(async () => {
    if (!token) return;
    try {
      const res = await listRuns(token, "quantum", 10, activeCityId);
      setHistory(res.runs || []);
    } catch {
      // Ignore if backend offline
    }
  }, [token, activeCityId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  function toggleVehicle(id: string) {
    setSelectedVehicleIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  }

  function toggleDelivery(id: string) {
    setSelectedDeliveryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  }

  async function handleRunQuantum() {
    if (!token) {
      toast({ title: "Sign in required", variant: "error" });
      return;
    }
    const chosenVehicles = cityVehicles.filter((v) => selectedVehicleIds.includes(v.id));
    const chosenDeliveries = cityDeliveries.filter((d) => selectedDeliveryIds.includes(d.id));
    if (chosenVehicles.length === 0 || chosenDeliveries.length === 0) {
      toast({
        title: "Select vehicles and deliveries",
        description: "Pick 1–3 available vehicles and 1–4 pending deliveries.",
        variant: "error",
      });
      return;
    }

    setRunning(true);
    try {
      const res = await runQuantum(token, {
        vehicles: toVehiclesPayload(chosenVehicles, cityDrivers),
        deliveries: toDeliveriesPayload(chosenDeliveries),
        city_id: activeCityId || undefined,
        layers: Math.min(3, Math.max(1, Number(layers) || 1)),
        shots: Math.min(8192, Math.max(64, Number(shots) || 1024)),
        max_iterations: Math.min(200, Math.max(5, Number(maxIter) || 40)),
        seed: Number(seed) || 42,
        persist: true,
      });
      setResult(res);
      await loadHistory();
      toast({
        title: res.qaoa.skipped ? "QAOA Skipped (Qubit Cap)" : "QAOA Benchmark Complete",
        description: res.qaoa.skipped
          ? res.qaoa.reason
          : `QAOA feasibility: ${res.qaoa.feasible ? "Feasible" : "Infeasible"}`,
        variant: res.qaoa.skipped ? "info" : "success",
      });
    } catch (err) {
      toast({
        title: "Quantum simulation failed",
        description: err instanceof Error ? err.message : "Backend error",
        variant: "error",
      });
    } finally {
      setRunning(false);
    }
  }

  async function handleInspect(id: string) {
    if (!token) return;
    try {
      const full = await getRunById(token, id);
      if (full.result) {
        setResult({ ...(full.result as unknown as QuantumResponse), run_id: full.id, persisted: true });
      }
    } catch (err) {
      toast({ title: "Could not load quantum run", description: String(err), variant: "error" });
    }
  }

  const vehicleName = (id: string) =>
    cityVehicles.find((v) => v.id === id)?.name ||
    vehicles.find((v) => v.id === id)?.name ||
    id.slice(0, 8);
  const deliveryRef = (id: string) =>
    cityDeliveries.find((d) => d.id === id)?.reference ||
    deliveries.find((d) => d.id === id)?.reference ||
    id.slice(0, 8);

  const decisionBits = selectedVehicleIds.length * selectedDeliveryIds.length;
  const estMaxQubits = decisionBits + selectedVehicleIds.length * 3;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quantum Engine (QUBO / QAOA Lab)"
        description="Side-by-side experimental benchmark of Google OR-Tools CP-SAT, QUBO Exact Enumeration, and Qiskit Aer QAOA Simulator on the identical single-city discretized instance."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {activeCity && <Badge variant="info">{activeCity.city_name}</Badge>}
            <Badge variant="violet" className="gap-1">
              <Cpu className="h-3 w-3" /> Simulated (Qiskit Aer)
            </Badge>
            <Badge variant="outline" className="gap-1 text-muted-foreground">
              <ServerOff className="h-3 w-3" /> QPU Hardware: Not Connected
            </Badge>
          </div>
        }
        actions={
          selectedCityId === "all" && cities.length > 0 ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Solver City:</span>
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

      {/* Scientific Honesty Banner */}
      <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 flex items-start gap-3 text-xs sm:text-sm">
        <Info className="h-5 w-5 text-violet-500 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-foreground">
            Scientific Transparency: Local Classical Quantum Simulation
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            QAOA executes strictly on a <strong>local classical Qiskit Aer simulator</strong>. Instances are capped at{" "}
            <strong>&le; 4 deliveries, &le; 3 vehicles, and &le; 16 qubits</strong> (decision + capacity slack bits). No quantum hardware is used,{" "}
            <strong>no quantum speed-up or advantage is claimed</strong>, and suboptimal or infeasible QAOA samples are reported verbatim.
          </p>
        </div>
      </div>

      {/* Workflow Stepper */}
      <QuantumWorkflowStepper active={Boolean(result)} />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Hyperparameters & Instance Builder */}
        <Card className="border-violet-500/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Atom className="h-4 w-4 text-violet-500" />
              Experiment Configuration
            </CardTitle>
            <CardDescription>
              Pick 1–3 vehicles and 1–4 deliveries ({decisionBits} decision + up to {selectedVehicleIds.length * 3} slack ≈ {estMaxQubits}/16 qubits)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="q-layers">QAOA Layers (p)</Label>
                <Input id="q-layers" type="number" min="1" max="3" value={layers} onChange={(e) => setLayers(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="q-shots">Aer Shots</Label>
                <Input id="q-shots" type="number" min="64" max="8192" step="64" value={shots} onChange={(e) => setShots(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="q-iter">COBYLA Max Iter</Label>
                <Input id="q-iter" type="number" min="5" max="200" value={maxIter} onChange={(e) => setMaxIter(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="q-seed">Random Seed</Label>
                <Input id="q-seed" type="number" value={seed} onChange={(e) => setSeed(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Eligible Vehicles ({selectedVehicleIds.length}/3)</Label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-lg border border-border bg-muted/20 p-2">
                {eligibleVehicles.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No available vehicles</span>
                ) : (
                  eligibleVehicles.map((v) => {
                    const active = selectedVehicleIds.includes(v.id);
                    return (
                      <Button
                        key={v.id}
                        type="button"
                        size="sm"
                        variant={active ? "default" : "outline"}
                        onClick={() => toggleVehicle(v.id)}
                        className={`h-7 text-xs ${active ? "bg-violet-600 hover:bg-violet-500 text-white" : ""}`}
                      >
                        {v.name} ({v.capacity_kg}kg)
                      </Button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Pending Deliveries ({selectedDeliveryIds.length}/4)</Label>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto rounded-lg border border-border bg-muted/20 p-2">
                {pendingDeliveries.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No pending deliveries</span>
                ) : (
                  pendingDeliveries.map((d) => {
                    const active = selectedDeliveryIds.includes(d.id);
                    return (
                      <Button
                        key={d.id}
                        type="button"
                        size="sm"
                        variant={active ? "default" : "outline"}
                        onClick={() => toggleDelivery(d.id)}
                        className={`h-7 text-xs ${active ? "bg-violet-600 hover:bg-violet-500 text-white" : ""}`}
                      >
                        {d.reference} ({d.weight_kg}kg)
                      </Button>
                    );
                  })
                )}
              </div>
            </div>

            <Button
              onClick={handleRunQuantum}
              disabled={running}
              className="w-full bg-violet-600 hover:bg-violet-500 text-white"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {running ? "Running Aer Simulation..." : "Execute QUBO + QAOA Benchmark"}
            </Button>
          </CardContent>
        </Card>

        {/* Results Panel */}
        <div className="lg:col-span-2 space-y-6">
          {!result ? (
            <Card className="h-full flex items-center justify-center min-h-[380px]">
              <CardContent className="p-8 w-full">
                <EmptyState
                  icon={Atom}
                  title="Run a Quantum vs Classical Benchmark Experiment"
                  description="Select up to 3 vehicles and 4 deliveries on the left, configure QAOA depth (p) and Aer shots, and click Execute to inspect the live QUBO matrix, QAOA circuit, and OR-Tools CP-SAT vs Exact comparison."
                />
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Quantum Overview KPIs */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Total Qubits / Vars"
                  value={result.qubo?.num_qubits ?? result.qaoa.config?.qubits ?? "—"}
                  icon={Grid3X3}
                  tone="violet"
                  subtext={`${result.qubo?.num_decision_vars ?? decisionBits} decision + ${
                    result.qubo?.num_slack_vars ?? "?"
                  } slack`}
                />
                <KpiCard
                  label="QAOA Objective"
                  value={result.qaoa.objective_km != null ? `${result.qaoa.objective_km} km` : "—"}
                  icon={Atom}
                  tone={result.qaoa.feasible ? "teal" : "amber"}
                  subtext={
                    result.qaoa.qubo_fval != null
                      ? `QUBO fval: ${result.qaoa.qubo_fval}`
                      : "Simulated Aer run"
                  }
                  badge={
                    result.qaoa.skipped ? (
                      <Badge variant="warning">Skipped</Badge>
                    ) : (
                      <Badge variant={result.qaoa.feasible ? "success" : "destructive"}>
                        {result.qaoa.feasible ? "Feasible" : "Infeasible"}
                      </Badge>
                    )
                  }
                />
                <KpiCard
                  label="QAOA Runtime"
                  value={result.qaoa.runtime_s != null ? `${result.qaoa.runtime_s}s` : "—"}
                  icon={Cpu}
                  tone="blue"
                  subtext={`CP-SAT: ${result.ortools.runtime_s ?? "—"}s · Exact: ${
                    result.exact.runtime_s ?? "—"
                  }s`}
                />
                <KpiCard
                  label="Optimality Gap"
                  value={result.qaoa_optimality_gap_pct != null ? `${result.qaoa_optimality_gap_pct}%` : "—"}
                  icon={CheckCircle2}
                  tone={result.qaoa_optimality_gap_pct === 0 ? "teal" : "amber"}
                  subtext={`Exact optimum: ${result.exact.objective_km ?? "—"} km`}
                />
              </div>

              {/* Tabbed Deep Dive: Comparison | QUBO Matrix | QAOA Circuit | Assignments */}
              <Card>
                <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Benchmark Telemetry &amp; Visualizations</CardTitle>
                    <CardDescription>{result.disclaimer}</CardDescription>
                  </div>
                  <Badge variant="violet">Unit: {result.instance.unit_kg} kg/unit</Badge>
                </CardHeader>
                <CardContent>
                  <Tabs defaultValue="comparison" className="space-y-4">
                    <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
                      <TabsTrigger value="comparison">Solver Comparison</TabsTrigger>
                      <TabsTrigger value="qubo">QUBO Matrix</TabsTrigger>
                      <TabsTrigger value="circuit">QAOA Circuit</TabsTrigger>
                      <TabsTrigger value="solution">Best Solution</TabsTrigger>
                    </TabsList>

                    <TabsContent value="comparison" className="space-y-5">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Metric</TableHead>
                            <TableHead>OR-Tools CP-SAT</TableHead>
                            <TableHead>QAOA (Aer Sim)</TableHead>
                            <TableHead>Exact Brute Force</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {result.comparison.map((row) => (
                            <TableRow key={row.metric}>
                              <TableCell className="font-medium">{row.metric}</TableCell>
                              <TableCell className="tabular-nums">
                                {typeof row.ortools === "boolean" ? (
                                  row.ortools ? (
                                    <CheckCircle2 className="h-4 w-4 text-teal-500" />
                                  ) : (
                                    <XCircle className="h-4 w-4 text-red-500" />
                                  )
                                ) : (
                                  String(row.ortools ?? "—")
                                )}
                              </TableCell>
                              <TableCell className="tabular-nums">
                                {typeof row.qaoa === "boolean" ? (
                                  row.qaoa ? (
                                    <CheckCircle2 className="h-4 w-4 text-teal-500" />
                                  ) : (
                                    <XCircle className="h-4 w-4 text-red-500" />
                                  )
                                ) : (
                                  String(row.qaoa ?? (result.qaoa.skipped ? "Skipped" : "—"))
                                )}
                              </TableCell>
                              <TableCell className="tabular-nums">
                                {typeof row.exact === "boolean" ? (
                                  row.exact ? (
                                    <CheckCircle2 className="h-4 w-4 text-teal-500" />
                                  ) : (
                                    <XCircle className="h-4 w-4 text-red-500" />
                                  )
                                ) : (
                                  String(row.exact ?? "—")
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>

                      {result.qaoa.violations && result.qaoa.violations.length > 0 && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                          <strong>QAOA Constraint Violations:</strong> {result.qaoa.violations.join(" · ")}
                        </div>
                      )}

                      {result.qaoa.skipped && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                          <strong>QAOA Skipped:</strong> {result.qaoa.reason}
                        </div>
                      )}

                      <QuantumSolverCharts result={result} />
                    </TabsContent>

                    <TabsContent value="qubo" className="space-y-4">
                      {result.qubo ? (
                        <QuboMatrixHeatmap qubo={result.qubo} />
                      ) : (
                        <div className="text-xs text-muted-foreground">
                          QUBO matrix snapshot unavailable for older persisted run. Run a new experiment to inspect Q[i, j].
                        </div>
                      )}
                      <div className="space-y-1.5 text-xs font-mono rounded-xl border border-border bg-slate-950 text-slate-100 p-4">
                        {Object.entries(result.formulation).map(([k, val]) => (
                          <div key={k}>
                            <span className="text-violet-400">{k}:</span> {val}
                          </div>
                        ))}
                        {result.qubo && (
                          <div className="text-teal-400 pt-1">
                            constant_offset: {result.qubo.constant_offset} · max_qubits: {result.qubo.max_qubits}
                          </div>
                        )}
                        {result.instance.notes.map((n, i) => (
                          <div key={i} className="text-slate-400 pt-0.5">
                            # {n}
                          </div>
                        ))}
                      </div>
                    </TabsContent>

                    <TabsContent value="circuit">
                      {result.qaoa.config ? (
                        <QaoaCircuitDiagram result={result} />
                      ) : (
                        <EmptyState
                          icon={Cpu}
                          title="No Circuit Generated"
                          description={result.qaoa.reason || "QAOA was skipped for this instance."}
                        />
                      )}
                    </TabsContent>

                    <TabsContent value="solution" className="space-y-4">
                      <div className="space-y-2.5">
                        {result.instance.delivery_ids.map((did, idx) => {
                          const exactV = result.exact.assignment?.[did];
                          const ortoolsV = result.ortools.assignment?.[did];
                          const qaoaV = result.qaoa.assignment?.[did];
                          return (
                            <div
                              key={did}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-3 text-xs"
                            >
                              <div>
                                <span className="font-semibold text-foreground">{deliveryRef(did)}</span>
                                <span className="ml-2 text-muted-foreground">
                                  ({result.instance.weights_units[idx]} units)
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <Badge variant="info">
                                  CP-SAT: {ortoolsV ? vehicleName(ortoolsV) : "—"}
                                </Badge>
                                <Badge variant="outline">
                                  Exact: {exactV ? vehicleName(exactV) : "—"}
                                </Badge>
                                <Badge variant={result.qaoa.feasible ? "violet" : "destructive"}>
                                  QAOA: {qaoaV ? vehicleName(qaoaV) : "None"}
                                </Badge>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* Persisted Quantum Benchmark History */}
      {history.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Persisted Quantum Benchmark History</CardTitle>
            <CardDescription>Load any previous QAOA vs Exact vs CP-SAT experiment</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Run ID</TableHead>
                  <TableHead>QAOA Obj (km)</TableHead>
                  <TableHead>Exact Obj (km)</TableHead>
                  <TableHead>Total Runtime</TableHead>
                  <TableHead>Timestamp</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="font-mono text-xs">{h.id.slice(0, 8)}…</TableCell>
                    <TableCell className="tabular-nums">{h.total_distance_km ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{h.baseline_distance_km ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{h.runtime_s ?? "—"}s</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(h.created_at).toLocaleString("en-IN")}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => handleInspect(h.id)}>
                        Load Experiment
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
