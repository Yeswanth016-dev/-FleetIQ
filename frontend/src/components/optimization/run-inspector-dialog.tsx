"use client";

import React, { useState } from "react";
import { Code2, Route as RouteIcon, ShieldAlert, Sparkles } from "lucide-react";
import type { Delivery, OptimizationRunRecord, Vehicle } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function RunInspectorDialog({
  run,
  onClose,
  vehicles = [],
  deliveries = [],
}: {
  run: OptimizationRunRecord | null;
  onClose: () => void;
  vehicles?: Vehicle[];
  deliveries?: Delivery[];
}) {
  const [showRawJson, setShowRawJson] = useState(false);

  const vehicleNameMap = new Map(vehicles.map((v) => [v.id, v.name]));
  const deliveryRefMap = new Map(deliveries.map((d) => [d.id, d.reference]));

  const inputObj = (run?.input || {}) as Record<string, unknown>;
  const inputVehicles = Array.isArray(inputObj.vehicles) ? inputObj.vehicles.length : null;
  const inputDeliveries = Array.isArray(inputObj.deliveries) ? inputObj.deliveries.length : null;

  const savedKm =
    run?.baseline_distance_km != null && run?.total_distance_km != null
      ? Math.max(0, Number(run.baseline_distance_km) - Number(run.total_distance_km)).toFixed(2)
      : null;

  return (
    <Dialog
      open={Boolean(run)}
      onOpenChange={(open) => {
        if (!open) {
          setShowRawJson(false);
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 capitalize">
            {run?.kind === "quantum" ? (
              <Sparkles className="h-4 w-4 text-violet-500" />
            ) : run?.kind === "reoptimize" ? (
              <ShieldAlert className="h-4 w-4 text-amber-500" />
            ) : (
              <RouteIcon className="h-4 w-4 text-blue-500" />
            )}
            <span>{run?.kind} Run Inspector</span>
            {run?.is_simulation ? (
              <Badge variant="warning">Simulation</Badge>
            ) : (
              <Badge variant="success">Operational</Badge>
            )}
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono">{run?.id}</span>
            {run?.created_at && <span>{new Date(run.created_at).toLocaleString("en-IN")}</span>}
          </DialogDescription>
        </DialogHeader>

        {run && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-[11px] text-muted-foreground">Optimized</div>
                <div className="mt-0.5 font-semibold tabular-nums">
                  {run.total_distance_km != null ? `${run.total_distance_km} km` : "—"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-[11px] text-muted-foreground">Original / Base</div>
                <div className="mt-0.5 font-semibold tabular-nums">
                  {run.baseline_distance_km != null ? `${run.baseline_distance_km} km` : "—"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-[11px] text-muted-foreground">Saved</div>
                <div className="mt-0.5 font-semibold tabular-nums text-teal-600 dark:text-teal-400">
                  {savedKm != null ? `${savedKm} km` : "—"}
                  {run.distance_reduction_pct != null ? ` (${run.distance_reduction_pct}%)` : ""}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-[11px] text-muted-foreground">Runtime</div>
                <div className="mt-0.5 font-semibold tabular-nums">
                  {run.runtime_s != null ? `${run.runtime_s}s` : "—"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-[11px] text-muted-foreground">Vehicles</div>
                <div className="mt-0.5 font-semibold tabular-nums">
                  {inputVehicles ?? run.routes?.length ?? "—"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-[11px] text-muted-foreground">Deliveries</div>
                <div className="mt-0.5 font-semibold tabular-nums">
                  {inputDeliveries ?? run.assignments?.length ?? "—"}
                </div>
              </div>
            </div>

            {run.routes && run.routes.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Assigned Vehicle Routes ({run.routes.length})
                </h4>
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {run.routes.map((rt) => (
                    <div
                      key={rt.id}
                      className="rounded-lg border border-border bg-card p-3 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-foreground">
                          {(rt.vehicle_id && vehicleNameMap.get(rt.vehicle_id)) ||
                            rt.vehicle_id ||
                            "Assigned Vehicle"}
                        </div>
                        <div className="tabular-nums text-muted-foreground">
                          <span className="font-semibold text-foreground">{rt.distance_km} km</span> ·{" "}
                          {rt.duration_min ?? 0} min · {rt.fuel_liters ?? 0} L
                        </div>
                      </div>
                      {rt.stops && rt.stops.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {rt.stops.map((st) => (
                            <Badge key={st.id} variant="outline" className="text-[11px]">
                              #{st.sequence}{" "}
                              {(st.delivery_id && deliveryRefMap.get(st.delivery_id)) ||
                                st.delivery_id?.slice(0, 6) ||
                                "Stop"}
                              {st.arrival_minute != null ? ` · +${st.arrival_minute}m` : ""}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {run.assignments && run.assignments.length > 0 && (!run.routes || run.routes.length === 0) && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Persisted Vehicle Assignments ({run.assignments.length})
                </h4>
                <div className="max-h-52 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                  {run.assignments.map((a) => (
                    <div key={a.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="font-medium">
                        {deliveryRefMap.get(a.delivery_id) || a.delivery_id.slice(0, 8)}
                      </span>
                      <span className="text-muted-foreground">
                        → {vehicleNameMap.get(a.vehicle_id) || a.vehicle_id.slice(0, 8)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowRawJson((prev) => !prev)}
                className="text-xs"
              >
                <Code2 className="h-3.5 w-3.5" />
                {showRawJson ? "Hide Raw Solver Payload" : "View Raw Solver Payload"}
              </Button>
            </div>

            {showRawJson && (
              <pre className="rounded-lg border border-border bg-slate-950 text-slate-100 p-4 overflow-auto max-h-72 text-[11px] leading-relaxed">
                {JSON.stringify(
                  {
                    id: run.id,
                    kind: run.kind,
                    is_simulation: run.is_simulation,
                    total_distance_km: run.total_distance_km,
                    baseline_distance_km: run.baseline_distance_km,
                    distance_reduction_pct: run.distance_reduction_pct,
                    result: run.result,
                  },
                  null,
                  2
                )}
              </pre>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
