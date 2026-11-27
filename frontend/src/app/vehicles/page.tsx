"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit2,
  Eye,
  Fuel,
  Globe2,
  Loader2,
  Plus,
  Search,
  Trash2,
  Truck,
} from "lucide-react";
import { useCity } from "@/components/providers/city-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import { useToast } from "@/components/providers/toast-provider";
import { HYDERABAD_DEPOTS } from "@/lib/hyderabad";
import type { FuelType, Vehicle, VehicleStatus, VehicleType } from "@/lib/types";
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

const VEHICLE_TYPES: VehicleType[] = ["Bike", "Van", "Mini Truck", "Truck"];
const FUEL_TYPES: FuelType[] = ["Petrol", "Diesel", "CNG", "Electric"];
const VEHICLE_STATUSES: VehicleStatus[] = ["Available", "On Route", "Maintenance", "Broken Down"];

interface VehicleFormState {
  city_id: string;
  depot_id: string;
  registration_number: string;
  name: string;
  vehicle_type: VehicleType;
  capacity_kg: string;
  fuel_type: FuelType;
  fuel_efficiency_kmpl: string;
  status: VehicleStatus;
  depot_lat: string;
  depot_lng: string;
}

function statusVariant(status: VehicleStatus) {
  if (status === "Available") return "success";
  if (status === "On Route") return "info";
  if (status === "Maintenance") return "warning";
  return "destructive";
}

export default function VehiclesPage() {
  const { selectedCityId, selectedCity, multiCityReady } = useCity();
  const { supabase, cities, depots, vehicles, drivers, deliveries, loading, reload } = useFleetData();
  const { toast } = useToast();

  const [cityFilter, setCityFilter] = useState<string>(selectedCityId);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [detailVehicle, setDetailVehicle] = useState<Vehicle | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCityFilter(selectedCityId);
  }, [selectedCityId]);

  const defaultCityId = useMemo(() => {
    if (selectedCityId !== "all") return selectedCityId;
    return cities.find((c) => c.is_active)?.id || cities[0]?.id || "";
  }, [selectedCityId, cities]);

  const [form, setForm] = useState<VehicleFormState>({
    city_id: "",
    depot_id: "none",
    registration_number: "",
    name: "",
    vehicle_type: "Mini Truck",
    capacity_kg: "750",
    fuel_type: "Diesel",
    fuel_efficiency_kmpl: "18",
    status: "Available",
    depot_lat: String(HYDERABAD_DEPOTS[0].lat),
    depot_lng: String(HYDERABAD_DEPOTS[0].lng),
  });

  const cityMap = useMemo(() => new Map(cities.map((c) => [c.id, c])), [cities]);
  const depotMap = useMemo(() => new Map(depots.map((d) => [d.id, d])), [depots]);

  const driverByVehicle = useMemo(() => {
    const map = new Map<string, string>();
    drivers.forEach((d) => {
      if (d.assigned_vehicle_id) map.set(d.assigned_vehicle_id, d.full_name);
    });
    return map;
  }, [drivers]);

  const deliveriesByVehicle = useMemo(() => {
    const map = new Map<string, typeof deliveries>();
    deliveries.forEach((dlv) => {
      if (dlv.assigned_vehicle_id) {
        const arr = map.get(dlv.assigned_vehicle_id) || [];
        arr.push(dlv);
        map.set(dlv.assigned_vehicle_id, arr);
      }
    });
    return map;
  }, [deliveries]);

  const cityScopedVehicles = useMemo(() => {
    if (cityFilter === "all" || !multiCityReady) return vehicles;
    return vehicles.filter((v) => v.city_id === cityFilter);
  }, [vehicles, cityFilter, multiCityReady]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cityScopedVehicles.filter((v) => {
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (typeFilter !== "all" && v.vehicle_type !== typeFilter) return false;
      if (q && !`${v.name} ${v.registration_number} ${v.vehicle_type}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cityScopedVehicles, search, statusFilter, typeFilter]);

  const formDepots = useMemo(
    () => depots.filter((d) => !form.city_id || d.city_id === form.city_id),
    [depots, form.city_id]
  );

  function applyCitySelection(cid: string) {
    const cityObj = cityMap.get(cid);
    const firstDepot = depots.find((d) => d.city_id === cid);
    setForm((prev) => ({
      ...prev,
      city_id: cid,
      depot_id: firstDepot ? firstDepot.id : "none",
      depot_lat: firstDepot
        ? String(firstDepot.latitude)
        : cityObj
        ? String(cityObj.latitude)
        : prev.depot_lat,
      depot_lng: firstDepot
        ? String(firstDepot.longitude)
        : cityObj
        ? String(cityObj.longitude)
        : prev.depot_lng,
    }));
  }

  function openCreate() {
    setEditing(null);
    const cid = cityFilter !== "all" ? cityFilter : defaultCityId;
    const cityObj = cityMap.get(cid);
    const firstDepot = depots.find((d) => d.city_id === cid);
    setForm({
      city_id: cid,
      depot_id: firstDepot ? firstDepot.id : "none",
      registration_number: "",
      name: "",
      vehicle_type: "Mini Truck",
      capacity_kg: "750",
      fuel_type: "Diesel",
      fuel_efficiency_kmpl: "18",
      status: "Available",
      depot_lat: String(firstDepot?.latitude ?? cityObj?.latitude ?? HYDERABAD_DEPOTS[0].lat),
      depot_lng: String(firstDepot?.longitude ?? cityObj?.longitude ?? HYDERABAD_DEPOTS[0].lng),
    });
    setModalOpen(true);
  }

  function openEdit(v: Vehicle) {
    setEditing(v);
    setForm({
      city_id: v.city_id || defaultCityId,
      depot_id: v.depot_id || "none",
      registration_number: v.registration_number,
      name: v.name,
      vehicle_type: v.vehicle_type,
      capacity_kg: String(v.capacity_kg),
      fuel_type: v.fuel_type,
      fuel_efficiency_kmpl: String(v.fuel_efficiency_kmpl),
      status: v.status,
      depot_lat: String(v.depot_lat),
      depot_lng: String(v.depot_lng),
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cap = Number(form.capacity_kg);
    const eff = Number(form.fuel_efficiency_kmpl);
    const lat = Number(form.depot_lat);
    const lng = Number(form.depot_lng);

    if (!(cap > 0) || !(eff > 0) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      toast({
        title: "Invalid vehicle measurements",
        description: "Check capacity, efficiency, and coordinates.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    const payload: Record<string, unknown> = {
      registration_number: form.registration_number.trim().toUpperCase(),
      name: form.name.trim(),
      vehicle_type: form.vehicle_type,
      capacity_kg: cap,
      fuel_type: form.fuel_type,
      fuel_efficiency_kmpl: eff,
      status: form.status,
      depot_lat: lat,
      depot_lng: lng,
    };
    if (multiCityReady && form.city_id) {
      payload.city_id = form.city_id;
      payload.depot_id = form.depot_id === "none" ? null : form.depot_id;
    }

    const { error } = editing
      ? await supabase.from("vehicles").update(payload).eq("id", editing.id)
      : await supabase.from("vehicles").insert(payload);

    setSaving(false);
    if (error) {
      toast({ title: "Failed to save vehicle", description: error.message, variant: "error" });
      return;
    }
    toast({
      title: editing ? "Vehicle updated" : "Vehicle added",
      description: `${payload.name} (${payload.registration_number})`,
      variant: "success",
    });
    setModalOpen(false);
    await reload();
  }

  async function handleStatusChange(id: string, nextStatus: VehicleStatus) {
    const { error } = await supabase.from("vehicles").update({ status: nextStatus }).eq("id", id);
    if (error) {
      toast({ title: "Could not update status", description: error.message, variant: "error" });
      return;
    }
    await reload();
  }

  async function handleDelete(v: Vehicle) {
    if (!confirm(`Delete vehicle ${v.name} (${v.registration_number})?`)) return;
    const { error } = await supabase.from("vehicles").delete().eq("id", v.id);
    if (error) {
      toast({ title: "Failed to delete vehicle", description: error.message, variant: "error" });
      return;
    }
    toast({ title: "Vehicle removed", variant: "success" });
    await reload();
  }

  const availCount = cityScopedVehicles.filter((v) => v.status === "Available").length;
  const onRouteCount = cityScopedVehicles.filter((v) => v.status === "On Route").length;
  const downCount = cityScopedVehicles.filter((v) => v.status === "Maintenance" || v.status === "Broken Down").length;
  const totalCap = cityScopedVehicles.reduce((acc, v) => acc + Number(v.capacity_kg), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fleet Vehicles"
        description={
          selectedCity && cityFilter === selectedCity.id
            ? `Managing commercial vehicles stationed in ${selectedCity.city_name}, ${selectedCity.state}.`
            : "Manage commercial vehicles, payload capacities, fuel profiles, and city depot assignments."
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
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Vehicle
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Total Fleet" value={cityScopedVehicles.length} icon={Truck} tone="blue" subtext={`${totalCap} kg total payload`} />
        <KpiCard label="Available (Idle)" value={availCount} icon={CheckCircle2} tone="teal" subtext="Ready for dispatch" />
        <KpiCard label="On Route" value={onRouteCount} icon={Fuel} tone="violet" subtext="Currently deployed" />
        <KpiCard
          label="Maintenance / Down"
          value={downCount}
          icon={AlertTriangle}
          tone={downCount > 0 ? "amber" : "slate"}
          subtext="Excluded from optimization"
        />
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by vehicle name, registration, or type..."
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
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {VEHICLE_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-full sm:w-40">
              <SelectValue placeholder="Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {VEHICLE_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Truck className="h-4 w-4 text-blue-500" />
            Registered Vehicles ({filtered.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No vehicles match your filters"
              description="Register a new vehicle for this city or load the multi-city demo dataset."
              action={
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Add Vehicle
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>City &amp; Depot</TableHead>
                  <TableHead>Type &amp; Fuel</TableHead>
                  <TableHead>Capacity</TableHead>
                  <TableHead>Efficiency</TableHead>
                  <TableHead>Assigned Driver</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((v) => {
                  const cObj = v.city_id ? cityMap.get(v.city_id) : null;
                  const depObj = v.depot_id ? depotMap.get(v.depot_id) : null;
                  return (
                    <TableRow key={v.id}>
                      <TableCell>
                        <div className="font-semibold text-foreground">{v.name}</div>
                        <div className="text-xs font-mono text-muted-foreground">{v.registration_number}</div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{cObj ? cObj.city_name : "Unscoped"}</div>
                        <div className="text-xs text-muted-foreground truncate max-w-[160px]">
                          {depObj ? depObj.name : `${Number(v.depot_lat).toFixed(3)}, ${Number(v.depot_lng).toFixed(3)}`}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div>{v.vehicle_type}</div>
                        <div className="text-xs text-muted-foreground">{v.fuel_type}</div>
                      </TableCell>
                      <TableCell className="tabular-nums font-medium">{v.capacity_kg} kg</TableCell>
                      <TableCell className="tabular-nums">{v.fuel_efficiency_kmpl} km/L</TableCell>
                      <TableCell className="text-foreground">
                        {driverByVehicle.get(v.id) || <span className="text-xs text-muted-foreground">Unassigned</span>}
                      </TableCell>
                      <TableCell>
                        <Select value={v.status} onValueChange={(val) => handleStatusChange(v.id, val as VehicleStatus)}>
                          <SelectTrigger className="h-8 w-36">
                            <Badge variant={statusVariant(v.status)}>{v.status}</Badge>
                          </SelectTrigger>
                          <SelectContent>
                            {VEHICLE_STATUSES.map((s) => (
                              <SelectItem key={s} value={s}>
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" size="icon" onClick={() => setDetailVehicle(v)} title="Vehicle details">
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => openEdit(v)} title="Edit vehicle">
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(v)}
                            title="Delete vehicle"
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

      {/* Vehicle Details Dialog */}
      <Dialog open={Boolean(detailVehicle)} onOpenChange={(open) => !open && setDetailVehicle(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-blue-500" />
              {detailVehicle?.name}
            </DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {detailVehicle?.registration_number}
              {detailVehicle?.city_id ? ` · ${cityMap.get(detailVehicle.city_id)?.city_name || ""}` : ""}
            </DialogDescription>
          </DialogHeader>
          {detailVehicle && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-muted-foreground">Type &amp; Fuel</div>
                  <div className="font-semibold mt-0.5">
                    {detailVehicle.vehicle_type} · {detailVehicle.fuel_type}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-muted-foreground">Capacity &amp; Mileage</div>
                  <div className="font-semibold mt-0.5 tabular-nums">
                    {detailVehicle.capacity_kg} kg · {detailVehicle.fuel_efficiency_kmpl} km/L
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-muted-foreground">Assigned Driver</div>
                  <div className="font-semibold mt-0.5">
                    {driverByVehicle.get(detailVehicle.id) || "Unassigned"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-muted-foreground">Depot Hub</div>
                  <div className="font-semibold mt-0.5">
                    {(detailVehicle.depot_id && depotMap.get(detailVehicle.depot_id)?.name) ||
                      `${Number(detailVehicle.depot_lat).toFixed(4)}, ${Number(detailVehicle.depot_lng).toFixed(4)}`}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  Assigned Deliveries ({(deliveriesByVehicle.get(detailVehicle.id) || []).length})
                </div>
                {(deliveriesByVehicle.get(detailVehicle.id) || []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No deliveries currently assigned to this vehicle.</p>
                ) : (
                  <div className="max-h-44 overflow-y-auto space-y-1.5">
                    {(deliveriesByVehicle.get(detailVehicle.id) || []).map((dlv) => (
                      <div key={dlv.id} className="flex items-center justify-between rounded-md border border-border p-2 text-xs">
                        <span className="font-medium">
                          {dlv.reference} · {dlv.destination}
                        </span>
                        <Badge variant="outline">{dlv.status}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add/Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Vehicle" : "Add New Vehicle"}</DialogTitle>
            <DialogDescription>Assign operating city, depot hub, and vehicle specifications.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            {multiCityReady && cities.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Operating City</Label>
                  <Select value={form.city_id} onValueChange={applyCitySelection}>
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
                <div className="space-y-1.5">
                  <Label>City Depot Hub</Label>
                  <Select
                    value={form.depot_id}
                    onValueChange={(depId) => {
                      const dep = depotMap.get(depId);
                      setForm({
                        ...form,
                        depot_id: depId,
                        depot_lat: dep ? String(dep.latitude) : form.depot_lat,
                        depot_lng: dep ? String(dep.longitude) : form.depot_lng,
                      });
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose depot..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Manual Coordinates</SelectItem>
                      {formDepots.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-name">Vehicle Name</Label>
                <Input
                  id="v-name"
                  required
                  placeholder="Tata Ace Gold"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-reg">Registration No.</Label>
                <Input
                  id="v-reg"
                  required
                  placeholder="AP31-UB-4512"
                  value={form.registration_number}
                  onChange={(e) => setForm({ ...form, registration_number: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Vehicle Type</Label>
                <Select
                  value={form.vehicle_type}
                  onValueChange={(val) => setForm({ ...form, vehicle_type: val as VehicleType })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VEHICLE_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Fuel Type</Label>
                <Select value={form.fuel_type} onValueChange={(val) => setForm({ ...form, fuel_type: val as FuelType })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FUEL_TYPES.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-cap">Capacity (kg)</Label>
                <Input
                  id="v-cap"
                  type="number"
                  step="0.1"
                  min="1"
                  required
                  value={form.capacity_kg}
                  onChange={(e) => setForm({ ...form, capacity_kg: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-eff">Mileage (km/L)</Label>
                <Input
                  id="v-eff"
                  type="number"
                  step="0.1"
                  min="0.5"
                  required
                  value={form.fuel_efficiency_kmpl}
                  onChange={(e) => setForm({ ...form, fuel_efficiency_kmpl: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(val) => setForm({ ...form, status: val as VehicleStatus })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VEHICLE_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-lat">Depot Latitude</Label>
                <Input
                  id="v-lat"
                  type="number"
                  step="0.0001"
                  required
                  value={form.depot_lat}
                  onChange={(e) => setForm({ ...form, depot_lat: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-lng">Depot Longitude</Label>
                <Input
                  id="v-lng"
                  type="number"
                  step="0.0001"
                  required
                  value={form.depot_lng}
                  onChange={(e) => setForm({ ...form, depot_lng: e.target.value })}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? "Save Changes" : "Create Vehicle"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
