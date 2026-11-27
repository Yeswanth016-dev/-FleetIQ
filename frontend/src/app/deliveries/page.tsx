"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Edit2,
  Eye,
  FileSpreadsheet,
  Globe2,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  Truck,
  Upload,
} from "lucide-react";
import { useCity } from "@/components/providers/city-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import { useToast } from "@/components/providers/toast-provider";
import { HYDERABAD_DEPOTS, HYDERABAD_ZONES, VIZAG_ZONES } from "@/lib/hyderabad";
import type { Delivery, DeliveryPriority, DeliveryStatus } from "@/lib/types";
import { EmptyState, KpiCard, LoadingSkeleton, PageHeader } from "@/components/ui/enterprise";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const PRIORITIES: DeliveryPriority[] = ["High", "Medium", "Low"];
const STATUSES: DeliveryStatus[] = ["Pending", "Assigned", "In Transit", "Completed", "Cancelled"];

interface DeliveryFormState {
  city_id: string;
  reference: string;
  pickup_location: string;
  pickup_lat: string;
  pickup_lng: string;
  destination: string;
  dest_lat: string;
  dest_lng: string;
  weight_kg: string;
  priority: DeliveryPriority;
  status: DeliveryStatus;
  deadline: string;
  assigned_vehicle_id: string;
  assigned_driver_id: string;
}

function priorityVariant(p: DeliveryPriority) {
  if (p === "High") return "destructive";
  if (p === "Medium") return "warning";
  return "secondary";
}

function statusVariant(s: DeliveryStatus) {
  if (s === "Completed") return "success";
  if (s === "In Transit") return "info";
  if (s === "Assigned") return "violet";
  if (s === "Cancelled") return "secondary";
  return "outline";
}

function isDeliveryDelayed(d: Delivery): boolean {
  if (!d.deadline) return false;
  const dl = new Date(d.deadline).getTime();
  if (d.status === "Completed" && d.completed_at) {
    return new Date(d.completed_at).getTime() > dl;
  }
  return d.status !== "Completed" && d.status !== "Cancelled" && dl < Date.now();
}

export default function DeliveriesPage() {
  const { selectedCityId, selectedCity, multiCityReady } = useCity();
  const { supabase, cities, depots, vehicles, drivers, deliveries, loading, reload } = useFleetData();
  const { toast } = useToast();

  const [cityFilter, setCityFilter] = useState<string>(selectedCityId);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [detailDelivery, setDetailDelivery] = useState<Delivery | null>(null);
  const [csvText, setCsvText] = useState(
    "reference,destination,dest_lat,dest_lng,weight_kg,priority\nORD-101,City Drop Zone 1,17.4483,78.3915,65,High\nORD-102,City Drop Zone 2,17.4156,78.4347,110,Medium"
  );
  const [editing, setEditing] = useState<Delivery | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCityFilter(selectedCityId);
  }, [selectedCityId]);

  const defaultCityId = useMemo(() => {
    if (selectedCityId !== "all") return selectedCityId;
    return cities.find((c) => c.is_active)?.id || cities[0]?.id || "";
  }, [selectedCityId, cities]);

  const [form, setForm] = useState<DeliveryFormState>({
    city_id: "",
    reference: "",
    pickup_location: HYDERABAD_DEPOTS[0].name,
    pickup_lat: String(HYDERABAD_DEPOTS[0].lat),
    pickup_lng: String(HYDERABAD_DEPOTS[0].lng),
    destination: "",
    dest_lat: String(HYDERABAD_ZONES[0].lat),
    dest_lng: String(HYDERABAD_ZONES[0].lng),
    weight_kg: "45",
    priority: "Medium",
    status: "Pending",
    deadline: "",
    assigned_vehicle_id: "none",
    assigned_driver_id: "none",
  });

  const cityMap = useMemo(() => new Map(cities.map((c) => [c.id, c])), [cities]);
  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const driverMap = useMemo(() => new Map(drivers.map((dr) => [dr.id, dr])), [drivers]);

  const cityScopedDeliveries = useMemo(() => {
    if (cityFilter === "all" || !multiCityReady) return deliveries;
    return deliveries.filter((d) => d.city_id === cityFilter);
  }, [deliveries, cityFilter, multiCityReady]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cityScopedDeliveries.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (priorityFilter !== "all" && d.priority !== priorityFilter) return false;
      if (q && !`${d.reference} ${d.destination} ${d.pickup_location}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cityScopedDeliveries, search, statusFilter, priorityFilter]);

  const formCityObj = form.city_id ? cityMap.get(form.city_id) : null;
  const formDepots = useMemo(
    () => depots.filter((dep) => !form.city_id || dep.city_id === form.city_id),
    [depots, form.city_id]
  );
  const formVehicles = useMemo(
    () => (!multiCityReady || !form.city_id ? vehicles : vehicles.filter((v) => v.city_id === form.city_id)),
    [vehicles, form.city_id, multiCityReady]
  );
  const formDrivers = useMemo(
    () => (!multiCityReady || !form.city_id ? drivers : drivers.filter((d) => d.city_id === form.city_id)),
    [drivers, form.city_id, multiCityReady]
  );

  const zonePresets = useMemo(() => {
    const cname = formCityObj?.city_name.toLowerCase() || "";
    if (cname.includes("visakhapatnam") || cname.includes("vizag")) return VIZAG_ZONES;
    if (cname.includes("hyderabad")) return HYDERABAD_ZONES;
    return [];
  }, [formCityObj]);

  function applyCityDefaults(cid: string) {
    const cObj = cityMap.get(cid);
    const firstDep = depots.find((d) => d.city_id === cid);
    const pLat = firstDep?.latitude ?? cObj?.latitude ?? HYDERABAD_DEPOTS[0].lat;
    const pLng = firstDep?.longitude ?? cObj?.longitude ?? HYDERABAD_DEPOTS[0].lng;
    const pName = firstDep ? `${firstDep.name}, ${cObj?.city_name || ""}` : cObj ? `${cObj.city_name} Central Hub` : HYDERABAD_DEPOTS[0].name;

    setForm((prev) => ({
      ...prev,
      city_id: cid,
      pickup_location: pName,
      pickup_lat: String(pLat),
      pickup_lng: String(pLng),
      dest_lat: String(cObj?.latitude ?? pLat),
      dest_lng: String(cObj?.longitude ?? pLng),
      assigned_vehicle_id: "none",
      assigned_driver_id: "none",
    }));
  }

  function openCreate() {
    setEditing(null);
    const cid = cityFilter !== "all" ? cityFilter : defaultCityId;
    const cObj = cityMap.get(cid);
    const firstDep = depots.find((d) => d.city_id === cid);
    const prefix = cObj ? cObj.city_name.slice(0, 3).toUpperCase() : "ORD";
    const pLat = firstDep?.latitude ?? cObj?.latitude ?? HYDERABAD_DEPOTS[0].lat;
    const pLng = firstDep?.longitude ?? cObj?.longitude ?? HYDERABAD_DEPOTS[0].lng;

    setForm({
      city_id: cid,
      reference: `${prefix}-${String(deliveries.length + 101).padStart(3, "0")}`,
      pickup_location: firstDep ? `${firstDep.name}, ${cObj?.city_name || ""}` : cObj ? `${cObj.city_name} Hub` : HYDERABAD_DEPOTS[0].name,
      pickup_lat: String(pLat),
      pickup_lng: String(pLng),
      destination: "",
      dest_lat: String(cObj?.latitude ?? HYDERABAD_ZONES[0].lat),
      dest_lng: String(cObj?.longitude ?? HYDERABAD_ZONES[0].lng),
      weight_kg: "45",
      priority: "Medium",
      status: "Pending",
      deadline: "",
      assigned_vehicle_id: "none",
      assigned_driver_id: "none",
    });
    setModalOpen(true);
  }

  function openEdit(d: Delivery) {
    setEditing(d);
    setForm({
      city_id: d.city_id || defaultCityId,
      reference: d.reference,
      pickup_location: d.pickup_location,
      pickup_lat: String(d.pickup_lat),
      pickup_lng: String(d.pickup_lng),
      destination: d.destination,
      dest_lat: String(d.dest_lat),
      dest_lng: String(d.dest_lng),
      weight_kg: String(d.weight_kg),
      priority: d.priority,
      status: d.status,
      deadline: d.deadline ? d.deadline.slice(0, 16) : "",
      assigned_vehicle_id: d.assigned_vehicle_id || "none",
      assigned_driver_id: d.assigned_driver_id || "none",
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const w = Number(form.weight_kg);
    const plat = Number(form.pickup_lat);
    const plng = Number(form.pickup_lng);
    const dlat = Number(form.dest_lat);
    const dlng = Number(form.dest_lng);

    if (
      !(w > 0) ||
      plat < -90 ||
      plat > 90 ||
      plng < -180 ||
      plng > 180 ||
      dlat < -90 ||
      dlat > 90 ||
      dlng < -180 ||
      dlng > 180
    ) {
      toast({
        title: "Invalid delivery fields",
        description: "Weight must be > 0 and pickup/destination coordinates valid.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    const payload: Record<string, unknown> = {
      reference: form.reference.trim().toUpperCase(),
      pickup_location: form.pickup_location.trim(),
      pickup_lat: plat,
      pickup_lng: plng,
      destination: form.destination.trim(),
      dest_lat: dlat,
      dest_lng: dlng,
      weight_kg: w,
      priority: form.priority,
      status: form.status,
      deadline: form.deadline ? new Date(form.deadline).toISOString() : null,
      assigned_vehicle_id: form.assigned_vehicle_id === "none" ? null : form.assigned_vehicle_id,
      assigned_driver_id: form.assigned_driver_id === "none" ? null : form.assigned_driver_id,
      completed_at: form.status === "Completed" ? editing?.completed_at || new Date().toISOString() : null,
    };
    if (multiCityReady && form.city_id) {
      payload.city_id = form.city_id;
    }

    const { error } = editing
      ? await supabase.from("deliveries").update(payload).eq("id", editing.id)
      : await supabase.from("deliveries").insert(payload);

    setSaving(false);
    if (error) {
      toast({ title: "Failed to save delivery", description: error.message, variant: "error" });
      return;
    }
    toast({ title: editing ? "Delivery updated" : "Delivery created", description: String(payload.reference), variant: "success" });
    setModalOpen(false);
    await reload();
  }

  async function handleCsvImport(e: React.FormEvent) {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      toast({ title: "CSV needs a header row and at least one delivery", variant: "error" });
      return;
    }
    const targetCityId = cityFilter !== "all" ? cityFilter : defaultCityId;
    const targetCity = targetCityId ? cityMap.get(targetCityId) : null;
    const firstDep = depots.find((d) => d.city_id === targetCityId);

    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const rows = lines.slice(1).map((line) => {
      const cols = line.split(",").map((c) => c.trim());
      const rec: Record<string, string> = {};
      headers.forEach((h, idx) => {
        rec[h] = cols[idx] || "";
      });
      const pr = (rec.priority || "Medium") as DeliveryPriority;
      const baseRow: Record<string, unknown> = {
        reference: rec.reference || `CSV-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        pickup_location:
          rec.pickup_location ||
          (firstDep ? firstDep.name : targetCity ? `${targetCity.city_name} Central Hub` : HYDERABAD_DEPOTS[0].name),
        pickup_lat: Number(rec.pickup_lat || firstDep?.latitude || targetCity?.latitude || HYDERABAD_DEPOTS[0].lat),
        pickup_lng: Number(rec.pickup_lng || firstDep?.longitude || targetCity?.longitude || HYDERABAD_DEPOTS[0].lng),
        destination: rec.destination || `${targetCity?.city_name || "City"} Drop`,
        dest_lat: Number(rec.dest_lat || targetCity?.latitude || 17.4126),
        dest_lng: Number(rec.dest_lng || targetCity?.longitude || 78.4482),
        weight_kg: Number(rec.weight_kg || 25),
        priority: PRIORITIES.includes(pr) ? pr : "Medium",
        status: "Pending",
      };
      if (multiCityReady && targetCityId) {
        baseRow.city_id = targetCityId;
      }
      return baseRow;
    });

    setSaving(true);
    const { error } = await supabase.from("deliveries").insert(rows);
    setSaving(false);
    if (error) {
      toast({ title: "CSV import failed", description: error.message, variant: "error" });
      return;
    }
    toast({
      title: `Imported ${rows.length} deliveries`,
      description: targetCity ? `Scoped to ${targetCity.city_name}` : undefined,
      variant: "success",
    });
    setCsvOpen(false);
    await reload();
  }

  async function handleStatusChange(id: string, status: DeliveryStatus) {
    const updateData: Record<string, unknown> = {
      status,
      completed_at: status === "Completed" ? new Date().toISOString() : null,
    };
    const { error } = await supabase.from("deliveries").update(updateData).eq("id", id);
    if (error) {
      toast({ title: "Status update failed", description: error.message, variant: "error" });
      return;
    }
    await reload();
  }

  async function handleDelete(d: Delivery) {
    if (!confirm(`Delete delivery ${d.reference}?`)) return;
    const { error } = await supabase.from("deliveries").delete().eq("id", d.id);
    if (error) {
      toast({ title: "Failed to delete delivery", description: error.message, variant: "error" });
      return;
    }
    toast({ title: "Delivery deleted", variant: "success" });
    await reload();
  }

  const pendingCount = cityScopedDeliveries.filter((d) => d.status === "Pending" || d.status === "Assigned").length;
  const inTransitCount = cityScopedDeliveries.filter((d) => d.status === "In Transit").length;
  const completedCount = cityScopedDeliveries.filter((d) => d.status === "Completed").length;
  const delayedCount = cityScopedDeliveries.filter(isDeliveryDelayed).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deliveries"
        description={
          selectedCity && cityFilter === selectedCity.id
            ? `Managing customer orders and drop locations in ${selectedCity.city_name}, ${selectedCity.state}.`
            : "Manage customer orders, payload weights, priorities, vehicle/driver assignments, and regional drop zones."
        }
        badge={
          multiCityReady && (
            <Badge variant={cityFilter === "all" ? "violet" : "info"} className="gap-1">
              <Globe2 className="h-3 w-3" />
              {cityFilter === "all" ? "All Cities" : cityMap.get(cityFilter)?.city_name || "City"}
            </Badge>
          )
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setCsvOpen(true)}>
              <Upload className="h-4 w-4" />
              Import CSV
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add Delivery
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Total Orders" value={cityScopedDeliveries.length} icon={Package} tone="blue" subtext={`${pendingCount} awaiting dispatch`} />
        <KpiCard label="In Transit" value={inTransitCount} icon={Truck} tone="violet" subtext="Currently on route" />
        <KpiCard label="Completed" value={completedCount} icon={CheckCircle2} tone="teal" subtext="Successfully delivered" />
        <KpiCard
          label="Delayed Orders"
          value={delayedCount}
          icon={Clock}
          tone={delayedCount > 0 ? "red" : "slate"}
          subtext="Past target deadline"
        />
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by reference, destination, or pickup..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {multiCityReady && cities.length > 0 && (
            <Select value={cityFilter} onValueChange={setCityFilter}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="City" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Cities</SelectItem>
                {cities.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.city_name} ({c.state})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue placeholder="Priority" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="h-4 w-4 text-amber-500" />
            Delivery Queue ({filtered.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No deliveries found"
              description="Create a delivery in this city, import CSV rows, or seed the multi-city demo dataset."
              action={
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Add Delivery
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>City</TableHead>
                  <TableHead>Destination</TableHead>
                  <TableHead>Weight</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Assigned Vehicle / Driver</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((d) => {
                  const veh = d.assigned_vehicle_id ? vehicleMap.get(d.assigned_vehicle_id) : null;
                  const drv = d.assigned_driver_id ? driverMap.get(d.assigned_driver_id) : null;
                  const cObj = d.city_id ? cityMap.get(d.city_id) : null;
                  const delayed = isDeliveryDelayed(d);
                  return (
                    <TableRow key={d.id}>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-foreground">{d.reference}</span>
                          {delayed && <Badge variant="destructive" className="text-[10px]">Delayed</Badge>}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate max-w-[160px]">
                          {d.pickup_location}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs font-medium">
                        {cObj ? cObj.city_name : "Unscoped"}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">{d.destination}</div>
                        <div className="text-[11px] font-mono text-muted-foreground">
                          {Number(d.dest_lat).toFixed(4)}, {Number(d.dest_lng).toFixed(4)}
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums font-medium">{d.weight_kg} kg</TableCell>
                      <TableCell>
                        <Badge variant={priorityVariant(d.priority)}>{d.priority}</Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        {veh ? (
                          <div>
                            <div className="font-medium text-foreground">{veh.name}</div>
                            {drv && <div className="text-muted-foreground">{drv.full_name}</div>}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Unassigned</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={d.status}
                          onValueChange={(val) => handleStatusChange(d.id, val as DeliveryStatus)}
                        >
                          <SelectTrigger className="h-8 w-32">
                            <Badge variant={statusVariant(d.status)}>{d.status}</Badge>
                          </SelectTrigger>
                          <SelectContent>
                            {STATUSES.map((s) => (
                              <SelectItem key={s} value={s}>
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" size="icon" onClick={() => setDetailDelivery(d)} title="Delivery details">
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => openEdit(d)} title="Edit delivery">
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(d)}
                            title="Delete delivery"
                            className="text-red-500 hover:text-red-400 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Delivery Details Dialog */}
      <Dialog open={Boolean(detailDelivery)} onOpenChange={(open) => !open && setDetailDelivery(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>{detailDelivery?.reference}</span>
              {detailDelivery && <Badge variant={statusVariant(detailDelivery.status)}>{detailDelivery.status}</Badge>}
            </DialogTitle>
            <DialogDescription>
              {detailDelivery?.destination}
              {detailDelivery?.city_id ? ` · ${cityMap.get(detailDelivery.city_id)?.city_name || ""}` : ""}
            </DialogDescription>
          </DialogHeader>
          {detailDelivery && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-muted-foreground">Pickup Location</div>
                <div className="font-semibold mt-0.5">{detailDelivery.pickup_location}</div>
                <div className="font-mono text-[11px] text-muted-foreground mt-0.5">
                  {Number(detailDelivery.pickup_lat).toFixed(4)}, {Number(detailDelivery.pickup_lng).toFixed(4)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-muted-foreground">Destination</div>
                <div className="font-semibold mt-0.5">{detailDelivery.destination}</div>
                <div className="font-mono text-[11px] text-muted-foreground mt-0.5">
                  {Number(detailDelivery.dest_lat).toFixed(4)}, {Number(detailDelivery.dest_lng).toFixed(4)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-muted-foreground">Weight &amp; Priority</div>
                <div className="font-semibold mt-0.5">
                  {detailDelivery.weight_kg} kg · {detailDelivery.priority}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-muted-foreground">Target Deadline</div>
                <div className="font-semibold mt-0.5">
                  {detailDelivery.deadline ? new Date(detailDelivery.deadline).toLocaleString("en-IN") : "None"}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add/Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Delivery" : "Add Delivery"}</DialogTitle>
            <DialogDescription>Select operating city, pickup depot, destination coordinates, and payload.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            {multiCityReady && cities.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Operating City</Label>
                  <Select value={form.city_id} onValueChange={applyCityDefaults}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose city..." />
                    </SelectTrigger>
                    <SelectContent>
                      {cities.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.city_name} ({c.state})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {formDepots.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>Pickup Depot Preset</Label>
                    <Select
                      onValueChange={(depId) => {
                        const dep = formDepots.find((d) => d.id === depId);
                        if (dep) {
                          setForm({
                            ...form,
                            pickup_location: `${dep.name}, ${formCityObj?.city_name || ""}`,
                            pickup_lat: String(dep.latitude),
                            pickup_lng: String(dep.longitude),
                          });
                        }
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Pick a city depot..." />
                      </SelectTrigger>
                      <SelectContent>
                        {formDepots.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dlv-ref">Reference</Label>
                <Input
                  id="dlv-ref"
                  required
                  value={form.reference}
                  onChange={(e) => setForm({ ...form, reference: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dlv-wt">Weight (kg)</Label>
                <Input
                  id="dlv-wt"
                  type="number"
                  step="0.1"
                  min="0.5"
                  required
                  value={form.weight_kg}
                  onChange={(e) => setForm({ ...form, weight_kg: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select
                  value={form.priority}
                  onValueChange={(val) => setForm({ ...form, priority: val as DeliveryPriority })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-3 sm:col-span-1 space-y-1.5">
                <Label htmlFor="dlv-pick">Pickup Location</Label>
                <Input
                  id="dlv-pick"
                  required
                  value={form.pickup_location}
                  onChange={(e) => setForm({ ...form, pickup_location: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dlv-plat">Pickup Lat</Label>
                <Input
                  id="dlv-plat"
                  type="number"
                  step="0.0001"
                  required
                  value={form.pickup_lat}
                  onChange={(e) => setForm({ ...form, pickup_lat: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dlv-plng">Pickup Lng</Label>
                <Input
                  id="dlv-plng"
                  type="number"
                  step="0.0001"
                  required
                  value={form.pickup_lng}
                  onChange={(e) => setForm({ ...form, pickup_lng: e.target.value })}
                />
              </div>
            </div>

            {zonePresets.length > 0 && (
              <div className="space-y-1.5">
                <Label>{formCityObj?.city_name} Zone Quick-Fill (Optional)</Label>
                <Select
                  onValueChange={(idx) => {
                    const zone = zonePresets[Number(idx)];
                    if (zone) {
                      setForm({
                        ...form,
                        destination: zone.name,
                        dest_lat: String(zone.lat),
                        dest_lng: String(zone.lng),
                      });
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={`Pick a ${formCityObj?.city_name} zone...`} />
                  </SelectTrigger>
                  <SelectContent>
                    {zonePresets.map((z, idx) => (
                      <SelectItem key={z.name} value={String(idx)}>
                        {z.name} ({z.zone})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-3 sm:col-span-1 space-y-1.5">
                <Label htmlFor="dlv-dest">Destination Name</Label>
                <Input
                  id="dlv-dest"
                  required
                  placeholder={formCityObj ? `${formCityObj.city_name} Drop Area` : "Drop location"}
                  value={form.destination}
                  onChange={(e) => setForm({ ...form, destination: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dlv-dlat">Dest Lat</Label>
                <Input
                  id="dlv-dlat"
                  type="number"
                  step="0.0001"
                  required
                  value={form.dest_lat}
                  onChange={(e) => setForm({ ...form, dest_lat: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dlv-dlng">Dest Lng</Label>
                <Input
                  id="dlv-dlng"
                  type="number"
                  step="0.0001"
                  required
                  value={form.dest_lng}
                  onChange={(e) => setForm({ ...form, dest_lng: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Assigned Vehicle (Same City)</Label>
                <Select
                  value={form.assigned_vehicle_id}
                  onValueChange={(val) => setForm({ ...form, assigned_vehicle_id: val })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {formVehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name} ({v.registration_number})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Assigned Driver (Same City)</Label>
                <Select
                  value={form.assigned_driver_id}
                  onValueChange={(val) => setForm({ ...form, assigned_driver_id: val })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {formDrivers.map((dr) => (
                      <SelectItem key={dr.id} value={dr.id}>
                        {dr.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(val) => setForm({ ...form, status: val as DeliveryStatus })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dlv-deadline">Deadline (Optional)</Label>
                <Input
                  id="dlv-deadline"
                  type="datetime-local"
                  value={form.deadline}
                  onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? "Save Changes" : "Create Delivery"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CSV Import Dialog */}
      <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-blue-500" />
              Bulk Import Deliveries (CSV)
            </DialogTitle>
            <DialogDescription>
              Rows will be imported into{" "}
              <strong>{cityFilter !== "all" ? cityMap.get(cityFilter)?.city_name : cityMap.get(defaultCityId)?.city_name || "your workspace"}</strong>.
              Columns: <code className="font-mono">reference,destination,dest_lat,dest_lng,weight_kg,priority</code>.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCsvImport} className="space-y-4">
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                file.text().then((txt) => setCsvText(txt));
              }}
            />
            <textarea
              className="w-full h-44 rounded-md border border-input bg-background p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCsvOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Import Rows
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
