"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Edit2,
  Eye,
  Globe2,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  Truck,
  Users,
} from "lucide-react";
import { useCity } from "@/components/providers/city-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import { useToast } from "@/components/providers/toast-provider";
import type { Driver, DriverAvailability } from "@/lib/types";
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

const AVAILABILITIES: DriverAvailability[] = ["Available", "On Duty", "Off Duty", "On Leave"];

interface DriverFormState {
  city_id: string;
  full_name: string;
  phone: string;
  email: string;
  license_number: string;
  assigned_vehicle_id: string;
  availability: DriverAvailability;
}

function availabilityVariant(av: DriverAvailability) {
  if (av === "Available") return "success";
  if (av === "On Duty") return "info";
  if (av === "Off Duty") return "secondary";
  return "warning";
}

export default function DriversPage() {
  const { selectedCityId, selectedCity, multiCityReady } = useCity();
  const { supabase, cities, vehicles, drivers, deliveries, loading, reload } = useFleetData();
  const { toast } = useToast();

  const [cityFilter, setCityFilter] = useState<string>(selectedCityId);
  const [search, setSearch] = useState("");
  const [availFilter, setAvailFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Driver | null>(null);
  const [detailDriver, setDetailDriver] = useState<Driver | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCityFilter(selectedCityId);
  }, [selectedCityId]);

  const defaultCityId = useMemo(() => {
    if (selectedCityId !== "all") return selectedCityId;
    return cities.find((c) => c.is_active)?.id || cities[0]?.id || "";
  }, [selectedCityId, cities]);

  const [form, setForm] = useState<DriverFormState>({
    city_id: "",
    full_name: "",
    phone: "",
    email: "",
    license_number: "",
    assigned_vehicle_id: "none",
    availability: "Available",
  });

  const cityMap = useMemo(() => new Map(cities.map((c) => [c.id, c])), [cities]);
  const vehicleMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);

  const driverStats = useMemo(() => {
    const map = new Map<string, { assigned: number; completed: number; weightKg: number }>();
    drivers.forEach((dr) => {
      const matched = deliveries.filter(
        (d) =>
          d.assigned_driver_id === dr.id ||
          (!d.assigned_driver_id && dr.assigned_vehicle_id && d.assigned_vehicle_id === dr.assigned_vehicle_id)
      );
      map.set(dr.id, {
        assigned: matched.length,
        completed: matched.filter((d) => d.status === "Completed").length,
        weightKg: Number(matched.reduce((acc, d) => acc + Number(d.weight_kg), 0).toFixed(1)),
      });
    });
    return map;
  }, [drivers, deliveries]);

  const takenVehicleIds = useMemo(() => {
    const set = new Set<string>();
    drivers.forEach((d) => {
      if (d.assigned_vehicle_id && d.id !== editing?.id) {
        set.add(d.assigned_vehicle_id);
      }
    });
    return set;
  }, [drivers, editing]);

  const cityScopedDrivers = useMemo(() => {
    if (cityFilter === "all" || !multiCityReady) return drivers;
    return drivers.filter((d) => d.city_id === cityFilter);
  }, [drivers, cityFilter, multiCityReady]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cityScopedDrivers.filter((d) => {
      if (availFilter !== "all" && d.availability !== availFilter) return false;
      if (q && !`${d.full_name} ${d.phone} ${d.license_number} ${d.email || ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [cityScopedDrivers, search, availFilter]);

  // Vehicles belonging strictly to the driver's selected city (preventing invalid cross-city assignment)
  const sameCityVehicles = useMemo(() => {
    if (!multiCityReady || !form.city_id) return vehicles;
    return vehicles.filter((v) => v.city_id === form.city_id);
  }, [vehicles, form.city_id, multiCityReady]);

  function openCreate() {
    setEditing(null);
    const cid = cityFilter !== "all" ? cityFilter : defaultCityId;
    setForm({
      city_id: cid,
      full_name: "",
      phone: "",
      email: "",
      license_number: "",
      assigned_vehicle_id: "none",
      availability: "Available",
    });
    setModalOpen(true);
  }

  function openEdit(d: Driver) {
    setEditing(d);
    setForm({
      city_id: d.city_id || defaultCityId,
      full_name: d.full_name,
      phone: d.phone,
      email: d.email || "",
      license_number: d.license_number,
      assigned_vehicle_id: d.assigned_vehicle_id || "none",
      availability: d.availability,
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.assigned_vehicle_id !== "none" && multiCityReady && form.city_id) {
      const targetVeh = vehicleMap.get(form.assigned_vehicle_id);
      if (targetVeh?.city_id && targetVeh.city_id !== form.city_id) {
        toast({
          title: "Cross-city assignment blocked",
          description: "A driver can only be assigned to a vehicle in the same operating city.",
          variant: "error",
        });
        return;
      }
    }

    setSaving(true);
    const payload: Record<string, unknown> = {
      full_name: form.full_name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || null,
      license_number: form.license_number.trim().toUpperCase(),
      assigned_vehicle_id: form.assigned_vehicle_id === "none" ? null : form.assigned_vehicle_id,
      availability: form.availability,
    };
    if (multiCityReady && form.city_id) {
      payload.city_id = form.city_id;
    }

    const { error } = editing
      ? await supabase.from("drivers").update(payload).eq("id", editing.id)
      : await supabase.from("drivers").insert(payload);

    setSaving(false);
    if (error) {
      toast({ title: "Failed to save driver", description: error.message, variant: "error" });
      return;
    }
    toast({ title: editing ? "Driver updated" : "Driver added", description: String(payload.full_name), variant: "success" });
    setModalOpen(false);
    await reload();
  }

  async function handleAvailabilityChange(id: string, availability: DriverAvailability) {
    const { error } = await supabase.from("drivers").update({ availability }).eq("id", id);
    if (error) {
      toast({ title: "Could not update availability", description: error.message, variant: "error" });
      return;
    }
    await reload();
  }

  async function handleDelete(d: Driver) {
    if (!confirm(`Delete driver ${d.full_name}?`)) return;
    const { error } = await supabase.from("drivers").delete().eq("id", d.id);
    if (error) {
      toast({ title: "Failed to delete driver", description: error.message, variant: "error" });
      return;
    }
    toast({ title: "Driver removed", variant: "success" });
    await reload();
  }

  const availCount = cityScopedDrivers.filter((d) => d.availability === "Available").length;
  const onDutyCount = cityScopedDrivers.filter((d) => d.availability === "On Duty").length;
  const assignedVehCount = cityScopedDrivers.filter((d) => Boolean(d.assigned_vehicle_id)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Drivers & Roster"
        description={
          selectedCity && cityFilter === selectedCity.id
            ? `Managing licensed drivers operating in ${selectedCity.city_name}, ${selectedCity.state}.`
            : "Manage licensed drivers, city-scoped vehicle assignments, shift availability, and delivery performance."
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
            Add Driver
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Total Drivers" value={cityScopedDrivers.length} icon={Users} tone="blue" subtext={`${assignedVehCount} assigned to vehicles`} />
        <KpiCard label="Available" value={availCount} icon={CheckCircle2} tone="teal" subtext="Ready for route assignment" />
        <KpiCard label="On Duty" value={onDutyCount} icon={Truck} tone="violet" subtext="Active shift" />
        <KpiCard
          label="Off Duty / Leave"
          value={cityScopedDrivers.filter((d) => d.availability === "Off Duty" || d.availability === "On Leave").length}
          icon={Package}
          tone="amber"
          subtext="Unavailable for optimization"
        />
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search drivers by name, phone, email, or license..."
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
          <Select value={availFilter} onValueChange={setAvailFilter}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="Availability" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Availability</SelectItem>
              {AVAILABILITIES.map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Users className="h-4 w-4 text-teal-500" />
            Driver Roster ({filtered.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No drivers found"
              description="Add a licensed driver for this city or load the multi-city demo dataset."
              action={
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Add Driver
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Driver</TableHead>
                  <TableHead>City</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>License Number</TableHead>
                  <TableHead>Assigned Vehicle</TableHead>
                  <TableHead>Deliveries (Done / Total)</TableHead>
                  <TableHead>Availability</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((d) => {
                  const veh = d.assigned_vehicle_id ? vehicleMap.get(d.assigned_vehicle_id) : null;
                  const cObj = d.city_id ? cityMap.get(d.city_id) : null;
                  const stats = driverStats.get(d.id) || { assigned: 0, completed: 0, weightKg: 0 };
                  return (
                    <TableRow key={d.id}>
                      <TableCell className="font-semibold text-foreground">{d.full_name}</TableCell>
                      <TableCell className="text-xs font-medium">
                        {cObj ? cObj.city_name : "Unscoped"}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{d.phone}</div>
                        {d.email && <div className="text-xs text-muted-foreground">{d.email}</div>}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{d.license_number}</TableCell>
                      <TableCell>
                        {veh ? (
                          <div>
                            <div className="font-medium text-sm">{veh.name}</div>
                            <div className="text-xs text-muted-foreground font-mono">{veh.registration_number}</div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">Unassigned</span>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">
                        <span className="font-semibold text-teal-600 dark:text-teal-400">{stats.completed}</span> /{" "}
                        {stats.assigned}
                        <span className="text-muted-foreground ml-1">({stats.weightKg} kg)</span>
                      </TableCell>
                      <TableCell>
                        <Select
                          value={d.availability}
                          onValueChange={(val) => handleAvailabilityChange(d.id, val as DriverAvailability)}
                        >
                          <SelectTrigger className="h-8 w-36">
                            <Badge variant={availabilityVariant(d.availability)}>{d.availability}</Badge>
                          </SelectTrigger>
                          <SelectContent>
                            {AVAILABILITIES.map((a) => (
                              <SelectItem key={a} value={a}>
                                {a}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" size="icon" onClick={() => setDetailDriver(d)} title="Driver profile">
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => openEdit(d)} title="Edit driver">
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(d)}
                            title="Delete driver"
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

      {/* Driver Details Dialog */}
      <Dialog open={Boolean(detailDriver)} onOpenChange={(open) => !open && setDetailDriver(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{detailDriver?.full_name}</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {detailDriver?.license_number}
              {detailDriver?.city_id ? ` · ${cityMap.get(detailDriver.city_id)?.city_name || ""}` : ""}
            </DialogDescription>
          </DialogHeader>
          {detailDriver && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-muted-foreground">Phone</div>
                  <div className="font-semibold mt-0.5">{detailDriver.phone}</div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-muted-foreground">Availability</div>
                  <div className="mt-1">
                    <Badge variant={availabilityVariant(detailDriver.availability)}>{detailDriver.availability}</Badge>
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-muted-foreground">Assigned Vehicle</div>
                  <div className="font-semibold mt-0.5">
                    {detailDriver.assigned_vehicle_id
                      ? vehicleMap.get(detailDriver.assigned_vehicle_id)?.name || "Assigned"
                      : "Unassigned"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-muted-foreground">Handled Cargo</div>
                  <div className="font-semibold mt-0.5 tabular-nums">
                    {driverStats.get(detailDriver.id)?.completed ?? 0} completed /{" "}
                    {driverStats.get(detailDriver.id)?.assigned ?? 0} assigned (
                    {driverStats.get(detailDriver.id)?.weightKg ?? 0} kg)
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Driver" : "Add New Driver"}</DialogTitle>
            <DialogDescription>
              Drivers may only be assigned to vehicles in the same operating city (1 driver per vehicle).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            {multiCityReady && cities.length > 0 && (
              <div className="space-y-1.5">
                <Label>Operating City</Label>
                <Select
                  value={form.city_id}
                  onValueChange={(cid) => {
                    const currentVeh = form.assigned_vehicle_id !== "none" ? vehicleMap.get(form.assigned_vehicle_id) : null;
                    const keepVeh = currentVeh && currentVeh.city_id === cid;
                    setForm({
                      ...form,
                      city_id: cid,
                      assigned_vehicle_id: keepVeh ? form.assigned_vehicle_id : "none",
                    });
                  }}
                >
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
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="d-name">Full Name</Label>
                <Input
                  id="d-name"
                  required
                  placeholder="Ravi Kumar"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-phone">Phone</Label>
                <Input
                  id="d-phone"
                  required
                  placeholder="+919876543210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="d-email">Email (Optional)</Label>
                <Input
                  id="d-email"
                  type="email"
                  placeholder="driver@fleetiq.in"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-lic">License Number</Label>
                <Input
                  id="d-lic"
                  required
                  placeholder="AP-31-20210045123"
                  value={form.license_number}
                  onChange={(e) => setForm({ ...form, license_number: e.target.value })}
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
                    {sameCityVehicles.map((v) => {
                      const taken = takenVehicleIds.has(v.id);
                      return (
                        <SelectItem key={v.id} value={v.id} disabled={taken}>
                          {v.name} ({v.registration_number}){taken ? " — Taken" : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Availability</Label>
                <Select
                  value={form.availability}
                  onValueChange={(val) => setForm({ ...form, availability: val as DriverAvailability })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AVAILABILITIES.map((a) => (
                      <SelectItem key={a} value={a}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? "Save Changes" : "Create Driver"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
