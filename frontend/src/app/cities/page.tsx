"use client";

import React, { useMemo, useState } from "react";
import {
  Archive,
  Building2,
  CheckCircle2,
  Edit2,
  Globe2,
  Loader2,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useCity } from "@/components/providers/city-provider";
import { useToast } from "@/components/providers/toast-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import type { City, Depot } from "@/lib/types";
import { EmptyState, ErrorBanner, KpiCard, LoadingSkeleton, PageHeader } from "@/components/ui/enterprise";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Switch } from "@/components/ui/switch";

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
];

interface CityFormState {
  city_name: string;
  state: string;
  country: string;
  latitude: string;
  longitude: string;
  timezone: string;
  description: string;
  is_active: boolean;
  depot_name: string;
  depot_address: string;
  depot_lat: string;
  depot_lng: string;
}

const EMPTY_CITY_FORM: CityFormState = {
  city_name: "",
  state: "",
  country: "India",
  latitude: "",
  longitude: "",
  timezone: "Asia/Kolkata",
  description: "",
  is_active: true,
  depot_name: "",
  depot_address: "",
  depot_lat: "",
  depot_lng: "",
};

interface DepotFormState {
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  is_active: boolean;
}

export default function CitiesPage() {
  const { user } = useAuth();
  const { selectedCityId, setSelectedCityId, reloadCities } = useCity();
  const { toast } = useToast();
  const {
    supabase,
    cities,
    depots,
    vehicles,
    drivers,
    deliveries,
    migrationRequired,
    loading,
    reload,
  } = useFleetData();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCity, setEditingCity] = useState<City | null>(null);
  const [form, setForm] = useState<CityFormState>(EMPTY_CITY_FORM);
  const [saving, setSaving] = useState(false);

  // Depot management modal
  const [depotCity, setDepotCity] = useState<City | null>(null);
  const [editingDepot, setEditingDepot] = useState<Depot | null>(null);
  const [depotForm, setDepotForm] = useState<DepotFormState>({
    name: "",
    address: "",
    latitude: "",
    longitude: "",
    is_active: true,
  });
  const [savingDepot, setSavingDepot] = useState(false);

  const cityCounts = useMemo(() => {
    const map = new Map<string, { depots: number; vehicles: number; drivers: number; deliveries: number }>();
    cities.forEach((c) => map.set(c.id, { depots: 0, vehicles: 0, drivers: 0, deliveries: 0 }));
    depots.forEach((d) => {
      const entry = map.get(d.city_id);
      if (entry) entry.depots += 1;
    });
    vehicles.forEach((v) => {
      if (v.city_id) {
        const entry = map.get(v.city_id);
        if (entry) entry.vehicles += 1;
      }
    });
    drivers.forEach((d) => {
      if (d.city_id) {
        const entry = map.get(d.city_id);
        if (entry) entry.drivers += 1;
      }
    });
    deliveries.forEach((dl) => {
      if (dl.city_id) {
        const entry = map.get(dl.city_id);
        if (entry) entry.deliveries += 1;
      }
    });
    return map;
  }, [cities, depots, vehicles, drivers, deliveries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cities.filter((c) => {
      if (statusFilter === "active" && !c.is_active) return false;
      if (statusFilter === "inactive" && c.is_active) return false;
      if (q && !`${c.city_name} ${c.state} ${c.country} ${c.description || ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [cities, search, statusFilter]);

  function openCreateCity() {
    setEditingCity(null);
    setForm(EMPTY_CITY_FORM);
    setModalOpen(true);
  }

  function openEditCity(c: City) {
    setEditingCity(c);
    setForm({
      city_name: c.city_name,
      state: c.state,
      country: c.country,
      latitude: String(c.latitude),
      longitude: String(c.longitude),
      timezone: c.timezone || "Asia/Kolkata",
      description: c.description || "",
      is_active: c.is_active,
      depot_name: "",
      depot_address: "",
      depot_lat: "",
      depot_lng: "",
    });
    setModalOpen(true);
  }

  async function handleSaveCity(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const lat = Number(form.latitude);
    const lng = Number(form.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      toast({
        title: "Invalid coordinates",
        description: "Latitude must be between -90 and 90, longitude between -180 and 180.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        city_name: form.city_name.trim(),
        state: form.state.trim(),
        country: form.country.trim() || "India",
        latitude: lat,
        longitude: lng,
        timezone: form.timezone.trim() || "Asia/Kolkata",
        description: form.description.trim() || null,
        is_active: form.is_active,
      };

      if (editingCity) {
        const { error } = await supabase.from("cities").update(payload).eq("id", editingCity.id);
        if (error) throw error;
        toast({ title: "City updated", description: `${payload.city_name}, ${payload.state}`, variant: "success" });
      } else {
        const { data: created, error } = await supabase.from("cities").insert(payload).select().single();
        if (error) throw error;

        // Create initial depot automatically if provided (or default central depot at city center)
        const depName = form.depot_name.trim() || `${payload.city_name} Central Depot`;
        const depLat = form.depot_lat.trim() ? Number(form.depot_lat) : lat;
        const depLng = form.depot_lng.trim() ? Number(form.depot_lng) : lng;
        const { error: depErr } = await supabase.from("depots").insert({
          city_id: created.id,
          name: depName,
          address: form.depot_address.trim() || `${payload.city_name}, ${payload.state}`,
          latitude: Number.isFinite(depLat) ? depLat : lat,
          longitude: Number.isFinite(depLng) ? depLng : lng,
          is_active: true,
        });
        if (depErr) throw depErr;

        setSelectedCityId(created.id);
        toast({
          title: "City & initial depot registered",
          description: `${payload.city_name} is now available in the global city selector.`,
          variant: "success",
        });
      }

      setModalOpen(false);
      await reload();
      await reloadCities();
      window.dispatchEvent(new Event("fleetiq:data-changed"));
    } catch (err) {
      toast({
        title: "Failed to save city",
        description: err instanceof Error ? err.message : "Database error",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(c: City) {
    const next = !c.is_active;
    const { error } = await supabase.from("cities").update({ is_active: next }).eq("id", c.id);
    if (error) {
      toast({ title: "Could not update city status", description: error.message, variant: "error" });
      return;
    }
    toast({
      title: next ? "City activated" : "City archived",
      description: `${c.city_name} is now ${next ? "active" : "inactive"}.`,
      variant: "info",
    });
    if (!next && selectedCityId === c.id) {
      setSelectedCityId("all");
    }
    await reload();
    await reloadCities();
  }

  async function handleDeleteCity(c: City) {
    const counts = cityCounts.get(c.id) || { depots: 0, vehicles: 0, drivers: 0, deliveries: 0 };
    if (counts.vehicles > 0 || counts.drivers > 0 || counts.deliveries > 0) {
      toast({
        title: "Cannot delete city with active records",
        description: `${c.city_name} has ${counts.vehicles} vehicles, ${counts.drivers} drivers, and ${counts.deliveries} deliveries. Archive (deactivate) it instead.`,
        variant: "error",
      });
      return;
    }
    if (!confirm(`Delete city ${c.city_name}, ${c.state} and its ${counts.depots} depot(s)?`)) return;
    const { error } = await supabase.from("cities").delete().eq("id", c.id);
    if (error) {
      toast({ title: "Failed to delete city", description: error.message, variant: "error" });
      return;
    }
    if (selectedCityId === c.id) {
      setSelectedCityId("all");
    }
    toast({ title: "City deleted", variant: "success" });
    await reload();
    await reloadCities();
  }

  function openDepotManager(c: City) {
    setDepotCity(c);
    setEditingDepot(null);
    setDepotForm({
      name: "",
      address: `${c.city_name}, ${c.state}`,
      latitude: String(c.latitude),
      longitude: String(c.longitude),
      is_active: true,
    });
  }

  async function handleSaveDepot(e: React.FormEvent) {
    e.preventDefault();
    if (!depotCity) return;
    const lat = Number(depotForm.latitude);
    const lng = Number(depotForm.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      toast({ title: "Invalid depot coordinates", variant: "error" });
      return;
    }

    setSavingDepot(true);
    try {
      const payload = {
        city_id: depotCity.id,
        name: depotForm.name.trim(),
        address: depotForm.address.trim() || null,
        latitude: lat,
        longitude: lng,
        is_active: depotForm.is_active,
      };
      const { error } = editingDepot
        ? await supabase.from("depots").update(payload).eq("id", editingDepot.id)
        : await supabase.from("depots").insert(payload);
      if (error) throw error;

      toast({ title: editingDepot ? "Depot updated" : "Depot added", description: payload.name, variant: "success" });
      setEditingDepot(null);
      setDepotForm({
        name: "",
        address: `${depotCity.city_name}, ${depotCity.state}`,
        latitude: String(depotCity.latitude),
        longitude: String(depotCity.longitude),
        is_active: true,
      });
      await reload();
      await reloadCities();
    } catch (err) {
      toast({
        title: "Failed to save depot",
        description: err instanceof Error ? err.message : "Database error",
        variant: "error",
      });
    } finally {
      setSavingDepot(false);
    }
  }

  async function handleDeleteDepot(dep: Depot) {
    if (!confirm(`Delete depot "${dep.name}"? Vehicles assigned to it will keep their lat/lng.`)) return;
    const { error } = await supabase.from("depots").delete().eq("id", dep.id);
    if (error) {
      toast({ title: "Failed to delete depot", description: error.message, variant: "error" });
      return;
    }
    toast({ title: "Depot removed", variant: "success" });
    await reload();
    await reloadCities();
  }

  const activeCount = cities.filter((c) => c.is_active).length;
  const inactiveCount = cities.length - activeCount;
  const cityDepots = depotCity ? depots.filter((d) => d.city_id === depotCity.id) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="City Management"
        description="Register any operating city dynamically, manage regional depot hubs, and control active dispatch zones."
        actions={
          <Button onClick={openCreateCity} disabled={migrationRequired}>
            <Plus className="h-4 w-4" />
            Add City
          </Button>
        }
      />

      {migrationRequired && (
        <ErrorBanner
          title="Multi-City Database Migration Required"
          message="Run supabase/migrations/0002_multi_city.sql (and updated supabase/seed.sql) in your Supabase SQL Editor to enable the cities and depots tables."
          onRetry={reload}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Registered Cities" value={cities.length} icon={Globe2} tone="blue" subtext="User-scoped via RLS" />
        <KpiCard label="Active Cities" value={activeCount} icon={CheckCircle2} tone="teal" subtext="Available in dispatch selector" />
        <KpiCard label="Archived / Inactive" value={inactiveCount} icon={Archive} tone="amber" subtext="Hidden from active dispatch" />
        <KpiCard label="Total Depots" value={depots.length} icon={Warehouse} tone="violet" subtext="Across all cities" />
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search cities by name, state, or country..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Cities</SelectItem>
              <SelectItem value="active">Active Only</SelectItem>
              <SelectItem value="inactive">Archived / Inactive</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {loading ? (
        <Card>
          <CardContent className="p-6">
            <LoadingSkeleton rows={4} />
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No cities registered yet"
          description="Click Add City to register Hyderabad, Visakhapatnam, Vijayawada, Bengaluru, or any custom operating region—or load the demo scenario from the Dashboard."
          action={
            <Button size="sm" onClick={openCreateCity} disabled={migrationRequired}>
              <Plus className="h-4 w-4" /> Add City
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((city) => {
            const counts = cityCounts.get(city.id) || { depots: 0, vehicles: 0, drivers: 0, deliveries: 0 };
            const isSelected = selectedCityId === city.id;
            const hasDependentRows = counts.vehicles > 0 || counts.drivers > 0 || counts.deliveries > 0;
            return (
              <Card
                key={city.id}
                className={`flex flex-col justify-between transition-all ${
                  isSelected ? "border-blue-500 ring-1 ring-blue-500/30" : ""
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <span>{city.city_name}</span>
                        {isSelected && <Badge variant="info">Selected</Badge>}
                      </CardTitle>
                      <CardDescription>
                        {city.state}, {city.country}
                      </CardDescription>
                    </div>
                    <Badge variant={city.is_active ? "success" : "warning"}>
                      {city.is_active ? "Active" : "Archived"}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4 text-xs">
                  {city.description && (
                    <p className="text-muted-foreground leading-relaxed line-clamp-2">{city.description}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/25 px-3 py-2 font-mono text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-blue-500" />
                      {Number(city.latitude).toFixed(4)}, {Number(city.longitude).toFixed(4)}
                    </span>
                    <span>{city.timezone}</span>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg border border-border bg-muted/20 p-2">
                      <Warehouse className="h-3.5 w-3.5 text-violet-500 mx-auto mb-1" />
                      <div className="font-bold text-sm tabular-nums">{counts.depots}</div>
                      <div className="text-[10px] text-muted-foreground">Depots</div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/20 p-2">
                      <Truck className="h-3.5 w-3.5 text-blue-500 mx-auto mb-1" />
                      <div className="font-bold text-sm tabular-nums">{counts.vehicles}</div>
                      <div className="text-[10px] text-muted-foreground">Vehicles</div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/20 p-2">
                      <Users className="h-3.5 w-3.5 text-teal-500 mx-auto mb-1" />
                      <div className="font-bold text-sm tabular-nums">{counts.drivers}</div>
                      <div className="text-[10px] text-muted-foreground">Drivers</div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/20 p-2">
                      <Package className="h-3.5 w-3.5 text-amber-500 mx-auto mb-1" />
                      <div className="font-bold text-sm tabular-nums">{counts.deliveries}</div>
                      <div className="text-[10px] text-muted-foreground">Orders</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                    <div className="flex flex-wrap gap-1.5">
                      {city.is_active && (
                        <Button
                          size="sm"
                          variant={isSelected ? "secondary" : "default"}
                          className="h-7 text-xs"
                          onClick={() => setSelectedCityId(city.id)}
                        >
                          {isSelected ? "Active Scope" : "Switch To City"}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => openDepotManager(city)}
                      >
                        <Warehouse className="h-3 w-3" />
                        Depots
                      </Button>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditCity(city)} title="Edit city">
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => handleToggleActive(city)}
                        title={city.is_active ? "Archive (deactivate) city" : "Reactivate city"}
                      >
                        {city.is_active ? <Archive className="h-3.5 w-3.5 text-amber-500" /> : <RotateCcw className="h-3.5 w-3.5 text-teal-500" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-red-500 hover:text-red-400 hover:bg-red-500/10"
                        onClick={() => handleDeleteCity(city)}
                        title={
                          hasDependentRows
                            ? "Cannot delete city with dependent records (archive instead)"
                            : "Delete city"
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit City Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingCity ? `Edit ${editingCity.city_name}` : "Add New Operating City"}</DialogTitle>
            <DialogDescription>
              Register any city worldwide with its coordinates, timezone, and initial depot hub.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCity} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="c-name">City Name</Label>
                <Input
                  id="c-name"
                  required
                  placeholder="Vijayawada"
                  value={form.city_name}
                  onChange={(e) => setForm({ ...form, city_name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-state">State / Region</Label>
                <Input
                  id="c-state"
                  required
                  placeholder="Andhra Pradesh"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-country">Country</Label>
                <Input
                  id="c-country"
                  required
                  placeholder="India"
                  value={form.country}
                  onChange={(e) => setForm({ ...form, country: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="c-lat">Latitude</Label>
                <Input
                  id="c-lat"
                  type="number"
                  step="0.0001"
                  required
                  placeholder="16.5062"
                  value={form.latitude}
                  onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-lng">Longitude</Label>
                <Input
                  id="c-lng"
                  type="number"
                  step="0.0001"
                  required
                  placeholder="80.6480"
                  value={form.longitude}
                  onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Timezone</Label>
                <Select value={form.timezone} onValueChange={(v) => setForm({ ...form, timezone: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMMON_TIMEZONES.map((tz) => (
                      <SelectItem key={tz} value={tz}>
                        {tz}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="c-desc">Description (Optional)</Label>
              <Input
                id="c-desc"
                placeholder="Regional logistics corridor, hubs, and delivery coverage"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3">
              <div>
                <div className="text-sm font-medium">City Active Status</div>
                <div className="text-xs text-muted-foreground">Active cities appear in dispatch selectors</div>
              </div>
              <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
            </div>

            {!editingCity && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Initial Depot Hub (Defaults to City Center if Left Blank)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="cd-name">Depot Name</Label>
                    <Input
                      id="cd-name"
                      placeholder={form.city_name ? `${form.city_name} Central Depot` : "Central Depot"}
                      value={form.depot_name}
                      onChange={(e) => setForm({ ...form, depot_name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cd-addr">Depot Address</Label>
                    <Input
                      id="cd-addr"
                      placeholder="Industrial Park / Ring Road"
                      value={form.depot_address}
                      onChange={(e) => setForm({ ...form, depot_address: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cd-lat">Depot Lat (Optional)</Label>
                    <Input
                      id="cd-lat"
                      type="number"
                      step="0.0001"
                      placeholder={form.latitude || "City lat"}
                      value={form.depot_lat}
                      onChange={(e) => setForm({ ...form, depot_lat: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="cd-lng">Depot Lng (Optional)</Label>
                    <Input
                      id="cd-lng"
                      type="number"
                      step="0.0001"
                      placeholder={form.longitude || "City lng"}
                      value={form.depot_lng}
                      onChange={(e) => setForm({ ...form, depot_lng: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingCity ? "Save City" : "Create City & Depot"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Depot Manager Dialog */}
      <Dialog open={Boolean(depotCity)} onOpenChange={(open) => !open && setDepotCity(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Warehouse className="h-4 w-4 text-violet-500" />
              {depotCity?.city_name} Depots ({cityDepots.length})
            </DialogTitle>
            <DialogDescription>
              Add or edit regional hubs inside {depotCity?.city_name}, {depotCity?.state}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {cityDepots.length > 0 && (
              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {cityDepots.map((dep) => (
                  <div
                    key={dep.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-foreground">{dep.name}</div>
                      <div className="text-muted-foreground">
                        {dep.address || "No address"} ·{" "}
                        <span className="font-mono">
                          {Number(dep.latitude).toFixed(4)}, {Number(dep.longitude).toFixed(4)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => {
                          setEditingDepot(dep);
                          setDepotForm({
                            name: dep.name,
                            address: dep.address || "",
                            latitude: String(dep.latitude),
                            longitude: String(dep.longitude),
                            is_active: dep.is_active,
                          });
                        }}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-red-500 hover:bg-red-500/10"
                        onClick={() => handleDeleteDepot(dep)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleSaveDepot} className="space-y-3 rounded-xl border border-border bg-card p-3.5">
              <div className="text-xs font-semibold">
                {editingDepot ? `Edit Depot: ${editingDepot.name}` : "Add New Depot"}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="dp-name">Depot Name</Label>
                  <Input
                    id="dp-name"
                    required
                    placeholder="North Logistics Park"
                    value={depotForm.name}
                    onChange={(e) => setDepotForm({ ...depotForm, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="dp-addr">Address</Label>
                  <Input
                    id="dp-addr"
                    placeholder="Sector / Highway Hub"
                    value={depotForm.address}
                    onChange={(e) => setDepotForm({ ...depotForm, address: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="dp-lat">Latitude</Label>
                  <Input
                    id="dp-lat"
                    type="number"
                    step="0.0001"
                    required
                    value={depotForm.latitude}
                    onChange={(e) => setDepotForm({ ...depotForm, latitude: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="dp-lng">Longitude</Label>
                  <Input
                    id="dp-lng"
                    type="number"
                    step="0.0001"
                    required
                    value={depotForm.longitude}
                    onChange={(e) => setDepotForm({ ...depotForm, longitude: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                {editingDepot && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingDepot(null);
                      if (depotCity) {
                        setDepotForm({
                          name: "",
                          address: `${depotCity.city_name}, ${depotCity.state}`,
                          latitude: String(depotCity.latitude),
                          longitude: String(depotCity.longitude),
                          is_active: true,
                        });
                      }
                    }}
                  >
                    Cancel Edit
                  </Button>
                )}
                <Button type="submit" size="sm" disabled={savingDepot}>
                  {savingDepot && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingDepot ? "Save Depot" : "Add Depot"}
                </Button>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
