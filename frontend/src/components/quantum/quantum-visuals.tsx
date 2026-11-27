"use client";

import React, { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, CheckCircle2, Cpu, GitCommit, Layers, ShieldCheck } from "lucide-react";
import type { QuantumResponse } from "@/lib/types";
import { Badge } from "@/components/ui/badge";

const TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "hsl(var(--popover))",
  borderColor: "hsl(var(--border))",
  borderRadius: "0.65rem",
  color: "hsl(var(--popover-foreground))",
  fontSize: "12px",
};

const WORKFLOW_STEPS = [
  { title: "Discretize", desc: "Conservative kg→units" },
  { title: "Quadratic Program", desc: "Binary x[d,v] + caps" },
  { title: "QUBO + Slack", desc: "Penalty matrix Q" },
  { title: "Ising H_C / H_M", desc: "Pauli-Z mapping" },
  { title: "QAOA (Aer Sim)", desc: "COBYLA p-layer ansatz" },
  { title: "Validate", desc: "Exact constraint check" },
];

export function QuantumWorkflowStepper({ active }: { active: boolean }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
      {WORKFLOW_STEPS.map((step, i) => (
        <div
          key={step.title}
          className={`relative rounded-xl border p-3 transition-colors ${
            active
              ? "border-violet-500/40 bg-violet-500/10"
              : "border-border bg-muted/20"
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="text-violet-600 dark:text-violet-400">Step {i + 1}</span>
            {active ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-500" />
            ) : (
              <ArrowRight className="h-3 w-3 text-muted-foreground" />
            )}
          </div>
          <div className="mt-1 text-xs font-semibold text-foreground">{step.title}</div>
          <div className="text-[11px] text-muted-foreground">{step.desc}</div>
        </div>
      ))}
    </div>
  );
}

export function QuboMatrixHeatmap({ qubo }: { qubo: NonNullable<QuantumResponse["qubo"]> }) {
  const [hovered, setHovered] = useState<{ i: number; j: number; val: number } | null>(null);
  const matrix = qubo.matrix || [];
  const vars = qubo.variables || [];

  if (matrix.length === 0) return null;

  let maxAbs = 1;
  for (const row of matrix) {
    for (const v of row) {
      maxAbs = Math.max(maxAbs, Math.abs(v));
    }
  }

  const shortLabel = (name: string) =>
    name.includes("@int_slack@")
      ? name.replace("cap_", "s").replace("@int_slack@", ".")
      : name;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-violet-600 inline-block" /> Positive Penalty
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-teal-500 inline-block" /> Negative Bias
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-muted border border-border inline-block" /> Zero Coupling
          </span>
        </div>
        <div className="font-mono text-[11px] text-foreground">
          {hovered
            ? `Q[${shortLabel(vars[hovered.i])}, ${shortLabel(vars[hovered.j])}] = ${hovered.val}`
            : `Hover cell to inspect Q[i, j] (${qubo.num_variables}×${qubo.num_variables})`}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div
          className="inline-grid gap-1 min-w-max"
          style={{ gridTemplateColumns: `64px repeat(${vars.length}, minmax(26px, 1fr))` }}
        >
          <div />
          {vars.map((v) => (
            <div
              key={`col-${v}`}
              className="text-[10px] font-mono text-center text-muted-foreground truncate px-0.5"
              title={v}
            >
              {shortLabel(v)}
            </div>
          ))}

          {matrix.map((row, i) => (
            <React.Fragment key={`row-${vars[i] || i}`}>
              <div
                className="text-[10px] font-mono text-right pr-2 flex items-center justify-end text-muted-foreground truncate"
                title={vars[i]}
              >
                {shortLabel(vars[i] || String(i))}
              </div>
              {row.map((val, j) => {
                const intensity = Math.min(1, Math.abs(val) / maxAbs);
                const bg =
                  val === 0
                    ? "hsl(var(--muted) / 0.45)"
                    : val > 0
                    ? `rgba(139, 92, 246, ${0.18 + intensity * 0.72})`
                    : `rgba(20, 184, 166, ${0.18 + intensity * 0.72})`;
                return (
                  <button
                    key={`${i}-${j}`}
                    type="button"
                    onMouseEnter={() => setHovered({ i, j, val })}
                    onFocus={() => setHovered({ i, j, val })}
                    className="h-6 min-w-[26px] rounded-[4px] border border-border/50 text-[9px] font-mono tabular-nums flex items-center justify-center transition-transform hover:scale-110 hover:z-10"
                    style={{ backgroundColor: bg }}
                    title={`Q[${vars[i]}, ${vars[j]}] = ${val}`}
                  >
                    {val !== 0 ? (Math.abs(val) >= 100 ? Math.round(val) : val.toFixed(0)) : ""}
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

export function QaoaCircuitDiagram({ result }: { result: QuantumResponse }) {
  const cfg = result.qaoa.config;
  if (!cfg) return null;

  const qubitsToShow = Math.min(cfg.qubits, 10);
  const layers = cfg.layers;
  const gateEntries = Object.entries(cfg.gate_counts || {});

  return (
    <div className="space-y-4">
      {/* Circuit Wire Representation */}
      <div className="rounded-xl border border-border bg-slate-950 p-4 text-slate-100 overflow-x-auto">
        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-3">
          <span className="flex items-center gap-1.5 font-medium text-violet-300">
            <Cpu className="h-3.5 w-3.5" /> QAOA Ansatz Topology ({cfg.qubits} qubits · p={layers} layer
            {layers > 1 ? "s" : ""})
          </span>
          <span className="font-mono">Depth: {cfg.circuit_depth} · Params: {cfg.num_parameters ?? layers * 2}</span>
        </div>

        <div className="space-y-2 min-w-[460px]">
          {Array.from({ length: qubitsToShow }).map((_, qIdx) => (
            <div key={qIdx} className="flex items-center gap-2 text-[10px] font-mono">
              <span className="w-10 text-slate-400 shrink-0">q[{qIdx}]</span>
              <div className="relative flex-1 flex items-center gap-2">
                <div className="absolute inset-x-0 top-1/2 h-px bg-slate-700" />
                <span className="relative z-10 rounded bg-blue-600 px-1.5 py-0.5 text-white font-semibold">
                  H
                </span>
                {Array.from({ length: layers }).map((__, lIdx) => (
                  <React.Fragment key={lIdx}>
                    <span className="relative z-10 rounded border border-violet-400/50 bg-violet-950/90 px-2 py-0.5 text-violet-200">
                      U_C(γ{lIdx})
                    </span>
                    <span className="relative z-10 rounded border border-teal-400/50 bg-teal-950/90 px-2 py-0.5 text-teal-200">
                      RX(2β{lIdx})
                    </span>
                  </React.Fragment>
                ))}
                <span className="relative z-10 ml-auto rounded border border-slate-600 bg-slate-900 px-1.5 py-0.5 text-amber-300">
                  M
                </span>
              </div>
            </div>
          ))}
          {cfg.qubits > qubitsToShow && (
            <div className="text-[11px] text-slate-400 pl-12 pt-1">
              … +{cfg.qubits - qubitsToShow} additional slack qubits omitted from wire preview (all{" "}
              {cfg.qubits} simulated)
            </div>
          )}
        </div>
      </div>

      {/* Gate Counts & Optimal Parameters */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-violet-500" /> Decomposed Gate Counts
          </div>
          <div className="flex flex-wrap gap-1.5">
            {gateEntries.map(([gate, count]) => (
              <Badge key={gate} variant="outline" className="font-mono text-[11px]">
                {gate}: {count}
              </Badge>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <GitCommit className="h-3.5 w-3.5 text-teal-500" /> Variational Parameters &amp; Energy
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-mono">
            {result.qaoa.eigenvalue != null && (
              <Badge variant="violet">Ising ⟨H⟩: {result.qaoa.eigenvalue}</Badge>
            )}
            {result.qaoa.cost_function_evals != null && (
              <Badge variant="secondary">COBYLA Evals: {result.qaoa.cost_function_evals}</Badge>
            )}
            {result.qaoa.optimal_params &&
              Object.entries(result.qaoa.optimal_params).map(([k, v]) => (
                <Badge key={k} variant="outline">
                  {k}: {v}
                </Badge>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function QuantumSolverCharts({ result }: { result: QuantumResponse }) {
  const perfData = [
    {
      solver: "OR-Tools CP-SAT",
      objectiveKm: result.ortools.objective_km ?? 0,
      runtimeMs: Number(((result.ortools.runtime_s ?? 0) * 1000).toFixed(2)),
    },
    {
      solver: "QAOA (Aer Sim)",
      objectiveKm: result.qaoa.skipped ? 0 : result.qaoa.objective_km ?? 0,
      runtimeMs: Number(((result.qaoa.runtime_s ?? 0) * 1000).toFixed(2)),
    },
    {
      solver: "Exact Brute-Force",
      objectiveKm: result.exact.objective_km ?? 0,
      runtimeMs: Number(((result.exact.runtime_s ?? 0) * 1000).toFixed(2)),
    },
  ];

  const samples = result.qaoa.top_samples || [];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-2">
        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Objective Distance &amp; Runtime Comparison
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={perfData} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
              <XAxis dataKey="solver" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
              <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Bar dataKey="objectiveKm" name="Objective (km)" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="runtimeMs" name="Runtime (ms)" fill="#3B82F6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            QAOA Sampled Bitstrings (Top Shots)
          </span>
          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
            <ShieldCheck className="h-3 w-3 text-teal-500" /> Teal = Feasible
          </span>
        </div>
        {samples.length === 0 ? (
          <div className="h-56 flex items-center justify-center rounded-xl border border-dashed text-xs text-muted-foreground">
            Sample distribution unavailable for this run.
          </div>
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={samples.map((s) => ({
                  bitstring: s.bitstring,
                  probPct: Number((s.probability * 100).toFixed(1)),
                  feasible: s.feasible,
                }))}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.6} />
                <XAxis dataKey="bitstring" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
                <YAxis unit="%" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="probPct" name="Sample Probability (%)" radius={[4, 4, 0, 0]}>
                  {samples.map((s, idx) => (
                    <Cell key={idx} fill={s.feasible ? "#14B8A6" : "#F59E0B"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
