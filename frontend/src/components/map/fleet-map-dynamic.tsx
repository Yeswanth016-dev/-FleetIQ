"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import type { FleetMapProps } from "./fleet-map";

const FleetMap = dynamic<FleetMapProps>(() => import("./fleet-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[460px] w-full flex-col items-center justify-center gap-2 rounded-xl border border-border bg-muted/40 text-sm text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
      <span>Initializing interactive OpenStreetMap layer...</span>
    </div>
  ),
});

export default FleetMap;
