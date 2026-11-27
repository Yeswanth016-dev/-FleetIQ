"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { AlertTriangle, Layers, RotateCcw } from "lucide-react";
import type {
  Delivery,
  DeliveryPriority,
  DeliveryStatus,
  Depot,
  Driver,
  Vehicle,
  VehicleRouteResult,
} from "@/lib/types";
import { HYDERABAD_CENTER, ROUTE_PALETTE } from "@/lib/hyderabad";
import { Button } from "@/components/ui/button";

export interface FleetMapProps {
  vehicles: Vehicle[];
  deliveries: Delivery[];
  drivers?: Driver[];
  depots?: Depot[];
  center?: [number, number];
  routes?: VehicleRouteResult[];
  selectedVehicleId?: string | null;
  onSelectVehicle?: (id: string | null) => void;
  showControls?: boolean;
  heightClassName?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function FleetMap({
  vehicles,
  deliveries,
  drivers = [],
  depots = [],
  center = HYDERABAD_CENTER,
  routes = [],
  selectedVehicleId = null,
  onSelectVehicle,
  showControls = true,
  heightClassName = "h-[460px]",
}: FleetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [internalVehicleId, setInternalVehicleId] = useState<string | null>(null);
  const [showRoutes, setShowRoutes] = useState(true);
  const [showDepots, setShowDepots] = useState(true);
  const [priorityFilter, setPriorityFilter] = useState<"all" | DeliveryPriority>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | DeliveryStatus>("all");
  const [tileError, setTileError] = useState(false);

  const activeVehicleId =
    selectedVehicleId !== undefined && onSelectVehicle
      ? selectedVehicleId
      : selectedVehicleId ?? internalVehicleId;

  const handleVehicleSelect = (id: string | null) => {
    if (onSelectVehicle) {
      onSelectVehicle(id);
    } else {
      setInternalVehicleId(id);
    }
  };

  const filteredDeliveries = useMemo(() => {
    return deliveries.filter((d) => {
      if (priorityFilter !== "all" && d.priority !== priorityFilter) return false;
      if (statusFilter === "active") {
        return d.status === "Pending" || d.status === "Assigned" || d.status === "In Transit";
      }
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      return true;
    });
  }, [deliveries, priorityFilter, statusFilter]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center,
      zoom: 12,
      zoomControl: true,
    });

    const tiles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    });
    tiles.on("tileerror", () => setTileError(true));
    tiles.on("tileload", () => setTileError(false));
    tiles.addTo(map);

    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    layerGroupRef.current = group;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 250);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(container);

    return () => {
      window.clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const boundsPoints: L.LatLngExpression[] = [];
    const vehicleMap = new Map(vehicles.map((v) => [v.id, v]));
    const deliveryMap = new Map(deliveries.map((d) => [d.id, d]));
    const driverByVehicle = new Map<string, Driver>();
    drivers.forEach((dr) => {
      if (dr.assigned_vehicle_id) driverByVehicle.set(dr.assigned_vehicle_id, dr);
    });

    const stopOverlay = new Map<
      string,
      { sequence: number; color: string; vehicleName: string; arrival?: number | null }
    >();

    const visibleRoutes = activeVehicleId
      ? routes.filter((rt) => rt.vehicle_id === activeVehicleId)
      : routes;

    // Draw optimized route polylines
    routes.forEach((rt, idx) => {
      const color = ROUTE_PALETTE[idx % ROUTE_PALETTE.length];
      const vehicle = vehicleMap.get(rt.vehicle_id);
      const vehicleName = vehicle ? vehicle.name : rt.vehicle_id;
      const isVisible = showRoutes && (!activeVehicleId || rt.vehicle_id === activeVehicleId);

      if (isVisible && rt.path && rt.path.length > 1) {
        const latlngs: L.LatLngExpression[] = rt.path.map((p) => [p.lat, p.lng]);
        latlngs.forEach((point) => boundsPoints.push(point));

        L.polyline(latlngs, {
          color,
          weight: activeVehicleId ? 5 : 3.5,
          opacity: 0.9,
        })
          .bindPopup(`
            <div style="font-size:12px;line-height:1.45;min-width:170px">
              <strong>${escapeHtml(vehicleName)}</strong><br/>
              Stops: ${rt.stops.length} &middot; <strong>${rt.distance_km} km</strong><br/>
              Load: ${rt.load_kg} / ${rt.capacity_kg} kg<br/>
              Duration: ${rt.duration_min} min &middot; Est. Fuel: ${rt.fuel_liters} L
            </div>
          `)
          .addTo(group);
      }

      if (!activeVehicleId || rt.vehicle_id === activeVehicleId) {
        rt.stops.forEach((stop) => {
          stopOverlay.set(stop.delivery_id, {
            sequence: stop.sequence,
            color,
            vehicleName,
            arrival: stop.arrival_minute,
          });
        });
      }
    });

    // Render explicit city depot records + fallback depot rings from vehicles
    if (showDepots) {
      const seenKeys = new Set<string>();
      depots.forEach((dep) => {
        const lat = Number(dep.latitude);
        const lng = Number(dep.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        seenKeys.add(`${lat.toFixed(4)},${lng.toFixed(4)}`);
        boundsPoints.push([lat, lng]);

        L.circleMarker([lat, lng], {
          radius: 17,
          color: "#2563EB",
          weight: 2,
          dashArray: "4 3",
          fillColor: "#3B82F6",
          fillOpacity: 0.16,
        })
          .bindPopup(`
            <div style="font-size:12px;line-height:1.45">
              <strong>${escapeHtml(dep.name)}</strong><br/>
              ${dep.address ? `${escapeHtml(dep.address)}<br/>` : ""}
              <span style="opacity:0.75">${lat.toFixed(4)}, ${lng.toFixed(4)}</span>
            </div>
          `)
          .addTo(group);
      });

      const fallbackHubs = new Map<string, { lat: number; lng: number; count: number }>();
      vehicles.forEach((v) => {
        if (activeVehicleId && v.id !== activeVehicleId) return;
        const lat = Number(v.depot_lat);
        const lng = Number(v.depot_lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
        if (seenKeys.has(key)) return;
        const entry = fallbackHubs.get(key) || { lat, lng, count: 0 };
        entry.count += 1;
        fallbackHubs.set(key, entry);
      });

      fallbackHubs.forEach((hub) => {
        L.circleMarker([hub.lat, hub.lng], {
          radius: 16,
          color: "#2563EB",
          weight: 1.5,
          dashArray: "4 3",
          fillColor: "#3B82F6",
          fillOpacity: 0.12,
        })
          .bindPopup(`
            <div style="font-size:12px;line-height:1.45">
              <strong>Depot Hub</strong><br/>
              ${hub.count} stationed vehicle(s)<br/>
              <span style="opacity:0.75">${hub.lat.toFixed(4)}, ${hub.lng.toFixed(4)}</span>
            </div>
          `)
          .addTo(group);
      });
    }

    // Render vehicle markers
    vehicles.forEach((v, idx) => {
      if (activeVehicleId && v.id !== activeVehicleId) return;
      const lat = Number(v.depot_lat);
      const lng = Number(v.depot_lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      boundsPoints.push([lat, lng]);
      const routeIdx = routes.findIndex((r) => r.vehicle_id === v.id);
      const driver = driverByVehicle.get(v.id);

      const color =
        routeIdx >= 0
          ? ROUTE_PALETTE[routeIdx % ROUTE_PALETTE.length]
          : v.status === "Broken Down"
          ? "#DC2626"
          : v.status === "Maintenance"
          ? "#D97706"
          : v.status === "On Route"
          ? "#2563EB"
          : "#0D9488";

      const depotIcon = L.divIcon({
        className: "fleetiq-pin",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `
          <div style="
            width:28px;height:28px;border-radius:8px;background:${color};
            border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,.4);
            display:flex;align-items:center;justify-content:center;
            color:#fff;font-size:10px;font-weight:700;
          ">V${idx + 1}</div>
        `,
      });

      L.marker([lat, lng], { icon: depotIcon })
        .bindPopup(`
          <div style="font-size:12px;line-height:1.45;min-width:175px">
            <strong>${escapeHtml(v.name)}</strong> (${escapeHtml(v.registration_number)})<br/>
            Type: ${escapeHtml(v.vehicle_type)} &middot; Cap: ${v.capacity_kg} kg<br/>
            Fuel: ${escapeHtml(v.fuel_type)} (${v.fuel_efficiency_kmpl} km/L)<br/>
            Driver: ${driver ? escapeHtml(driver.full_name) : "Unassigned"}<br/>
            Status: <strong>${escapeHtml(v.status)}</strong>
          </div>
        `)
        .addTo(group);
    });

    // Render filtered delivery markers
    filteredDeliveries.forEach((d) => {
      const overlay = stopOverlay.get(d.id);
      if (activeVehicleId && !overlay && d.assigned_vehicle_id !== activeVehicleId) return;

      const lat = Number(d.dest_lat);
      const lng = Number(d.dest_lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      boundsPoints.push([lat, lng]);

      const pinColor = overlay
        ? overlay.color
        : d.status === "Completed"
        ? "#0D9488"
        : d.status === "In Transit"
        ? "#2563EB"
        : d.status === "Cancelled"
        ? "#64748B"
        : d.priority === "High"
        ? "#DC2626"
        : d.priority === "Medium"
        ? "#D97706"
        : "#475569";

      const label = overlay ? String(overlay.sequence) : d.priority[0];

      const pinIcon = L.divIcon({
        className: "fleetiq-pin",
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `
          <div style="
            width:24px;height:24px;border-radius:9999px;background:${pinColor};
            border:2px solid #ffffff;box-shadow:0 2px 5px rgba(15,23,42,.35);
            display:flex;align-items:center;justify-content:center;
            color:#fff;font-size:10px;font-weight:700;
          ">${label}</div>
        `,
      });

      const assignedVehicle = d.assigned_vehicle_id ? vehicleMap.get(d.assigned_vehicle_id)?.name : null;

      L.marker([lat, lng], { icon: pinIcon })
        .bindPopup(`
          <div style="font-size:12px;line-height:1.45;min-width:180px">
            <strong>${escapeHtml(d.reference)}</strong> &middot;
            <span style="font-weight:600">${escapeHtml(d.priority)} Priority</span><br/>
            ${escapeHtml(d.destination)}<br/>
            Weight: ${d.weight_kg} kg &middot; Status: <strong>${escapeHtml(d.status)}</strong><br/>
            ${
              overlay
                ? `Stop #${overlay.sequence} on <strong>${escapeHtml(overlay.vehicleName)}</strong> ${
                    overlay.arrival != null ? `(ETA +${overlay.arrival} min)` : ""
                  }`
                : assignedVehicle
                ? `Assigned: ${escapeHtml(assignedVehicle)}`
                : "Unassigned"
            }
          </div>
        `)
        .addTo(group);
    });

    if (showRoutes) {
      visibleRoutes.forEach((rt, idx) => {
        const color = ROUTE_PALETTE[idx % ROUTE_PALETTE.length];
        rt.stops.forEach((stop) => {
          if (deliveryMap.has(stop.delivery_id)) return;
          boundsPoints.push([stop.lat, stop.lng]);
          const pinIcon = L.divIcon({
            className: "fleetiq-pin",
            iconSize: [24, 24],
            iconAnchor: [12, 12],
            html: `
              <div style="
                width:24px;height:24px;border-radius:9999px;background:${color};
                border:2px solid #ffffff;box-shadow:0 2px 5px rgba(15,23,42,.35);
                display:flex;align-items:center;justify-content:center;
                color:#fff;font-size:10px;font-weight:700;
              ">${stop.sequence}</div>
            `,
          });
          L.marker([stop.lat, stop.lng], { icon: pinIcon })
            .bindPopup(`Simulated Stop #${stop.sequence} (${stop.weight_kg} kg)`)
            .addTo(group);
        });
      });
    }

    if (boundsPoints.length > 0) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 13 });
    } else {
      map.setView(center, 12);
    }

    requestAnimationFrame(() => {
      map.invalidateSize();
    });
  }, [vehicles, deliveries, filteredDeliveries, drivers, depots, center, routes, activeVehicleId, showRoutes, showDepots]);

  const handleResetView = () => {
    handleVehicleSelect(null);
    setPriorityFilter("all");
    setStatusFilter("all");
    setShowRoutes(true);
    setShowDepots(true);
  };

  return (
    <div className="space-y-3">
      {showControls && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Filter by vehicle"
              value={activeVehicleId || "all"}
              onChange={(e) => handleVehicleSelect(e.target.value === "all" ? null : e.target.value)}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs text-foreground"
            >
              <option value="all">All Vehicles ({vehicles.length})</option>
              {vehicles.map((v, i) => (
                <option key={v.id} value={v.id}>
                  V{i + 1}: {v.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by delivery priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as "all" | DeliveryPriority)}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs text-foreground"
            >
              <option value="all">All Priorities</option>
              <option value="High">High Priority</option>
              <option value="Medium">Medium Priority</option>
              <option value="Low">Low Priority</option>
            </select>

            <select
              aria-label="Filter by delivery status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | DeliveryStatus)}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs text-foreground"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="Pending">Pending</option>
              <option value="Assigned">Assigned</option>
              <option value="In Transit">In Transit</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {routes.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant={showRoutes ? "default" : "outline"}
                onClick={() => setShowRoutes((v) => !v)}
                className="h-7 px-2.5 text-xs"
              >
                <Layers className="h-3.5 w-3.5" />
                Routes ({routes.length})
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant={showDepots ? "secondary" : "outline"}
              onClick={() => setShowDepots((v) => !v)}
              className="h-7 px-2.5 text-xs"
            >
              Depots ({depots.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleResetView}
              className="h-7 px-2 text-xs"
              title="Reset map filters"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      <div className={`relative w-full overflow-hidden rounded-xl border border-border bg-muted/40 ${heightClassName}`}>
        <div ref={containerRef} className="h-full w-full" />
        {tileError && (
          <div className="absolute top-3 left-3 z-[400] flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-950/90 px-3 py-1.5 text-xs text-amber-200 shadow">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            Map tiles unavailable offline; markers and routes remain interactive.
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded bg-teal-600 border border-white/70" />
          Vehicle / Depot (V#)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full bg-red-600 border border-white/70" />
          High Priority
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full bg-amber-600 border border-white/70" />
          Medium Priority
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full bg-blue-600 border border-white/70" />
          In Transit / Route Stop (#)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full bg-teal-600 border border-white/70" />
          Completed
        </span>
      </div>
    </div>
  );
}
