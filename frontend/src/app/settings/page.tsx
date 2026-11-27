"use client";

import React, { useEffect, useState } from "react";
import { Activity, Database, Loader2, Moon, Save, ShieldCheck, Sun, Trash2 } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useTheme } from "@/components/providers/theme-provider";
import { useToast } from "@/components/providers/toast-provider";
import { useFleetData } from "@/hooks/use-fleet-data";
import { checkBackendHealth, getApiBaseUrl } from "@/lib/api";
import { PageHeader } from "@/components/ui/enterprise";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function SettingsPage() {
  const { user, token } = useAuth();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const { supabase, settings, reload, seedDemoData, cities, depots, vehicles, drivers, deliveries } = useFleetData();

  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"admin" | "dispatcher" | "viewer">("admin");
  const [fuelPrice, setFuelPrice] = useState("100");
  const [avgSpeed, setAvgSpeed] = useState("30");
  const [serviceMin, setServiceMin] = useState("10");
  const [currency, setCurrency] = useState("INR");
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [healthStatus, setHealthStatus] = useState<string>("Checking...");

  useEffect(() => {
    if (settings) {
      setFuelPrice(String(settings.fuel_price_per_liter));
      setAvgSpeed(String(settings.avg_speed_kmph));
      setServiceMin(String(settings.service_minutes));
      setCurrency(settings.currency || "INR");
    }
  }, [settings]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("profiles")
      .select("full_name, role")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setFullName(data.full_name || "");
          if (data.role) setRole(data.role);
        }
      });
  }, [supabase, user]);

  useEffect(() => {
    checkBackendHealth()
      .then((res) => setHealthStatus(`${res.status.toUpperCase()} (${res.service})`))
      .catch(() => setHealthStatus("Unreachable"));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const [sRes, pRes] = await Promise.all([
        supabase.from("app_settings").upsert({
          user_id: user.id,
          fuel_price_per_liter: Number(fuelPrice) || 100,
          avg_speed_kmph: Number(avgSpeed) || 30,
          service_minutes: Number(serviceMin) || 10,
          currency: currency.trim().toUpperCase() || "INR",
        }),
        supabase.from("profiles").upsert({
          id: user.id,
          full_name: fullName.trim() || user.email,
          role,
        }),
      ]);
      if (sRes.error) throw sRes.error;
      if (pRes.error) throw pRes.error;
      await reload();
      toast({ title: "Settings saved", variant: "success" });
    } catch (err) {
      toast({
        title: "Failed to save settings",
        description: err instanceof Error ? err.message : "Error saving settings",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSeed() {
    setSeeding(true);
    try {
      await seedDemoData();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fleetiq:data-changed"));
      }
      toast({
        title: "Multi-city demo data loaded",
        description: "Hyderabad (10V/10D/30O/4 depots) and Visakhapatnam (6V/6D/15O/3 depots) ready.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Demo seed failed",
        description: err instanceof Error ? err.message : "Make sure supabase/seed.sql was run.",
        variant: "error",
      });
    } finally {
      setSeeding(false);
    }
  }

  async function handleClearDemo() {
    if (!user) return;
    if (!confirm("Remove all demo rows (is_demo = true) from your workspace?")) return;
    setClearing(true);
    try {
      await supabase.from("deliveries").delete().eq("user_id", user.id).eq("is_demo", true);
      await supabase.from("drivers").delete().eq("user_id", user.id).eq("is_demo", true);
      await supabase.from("vehicles").delete().eq("user_id", user.id).eq("is_demo", true);
      // Clear demo depots and demo cities (best-effort if multi-city migration applied)
      await supabase.from("depots").delete().eq("user_id", user.id).eq("is_demo", true);
      await supabase.from("cities").delete().eq("user_id", user.id).eq("is_demo", true);
      await reload();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fleetiq:data-changed"));
      }
      toast({ title: "Demo records cleared", variant: "success" });
    } catch (err) {
      toast({
        title: "Failed to clear demo data",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Settings & Environment"
        description="Configure routing cost defaults, dispatcher profile, appearance theme, and multi-city demonstration data."
      />

      {/* Appearance Theme */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Interface Theme</CardTitle>
          <CardDescription>
            Choose between the Deep Navy Control Tower dark theme and Crisp Light mode.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant={theme === "dark" ? "default" : "outline"}
            onClick={() => setTheme("dark")}
          >
            <Moon className="h-4 w-4" />
            Deep Navy (Dark)
          </Button>
          <Button
            type="button"
            variant={theme === "light" ? "default" : "outline"}
            onClick={() => setTheme("light")}
          >
            <Sun className="h-4 w-4" />
            Crisp Slate (Light)
          </Button>
        </CardContent>
      </Card>

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dispatcher Profile</CardTitle>
            <CardDescription>Stored in your Supabase `profiles` table scoped by RLS.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="set-name">Full Name</Label>
              <Input id="set-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="dispatcher">Dispatcher</SelectItem>
                  <SelectItem value="viewer">Viewer</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Routing &amp; Cost Defaults</CardTitle>
            <CardDescription>Persisted to `app_settings` and preloaded in Route Optimization &amp; Analytics.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="set-fuel">Fuel Price per Liter</Label>
              <Input id="set-fuel" type="number" step="0.5" min="1" value={fuelPrice} onChange={(e) => setFuelPrice(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-speed">Average Speed (km/h)</Label>
              <Input id="set-speed" type="number" step="1" min="5" value={avgSpeed} onChange={(e) => setAvgSpeed(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-svc">Service Time per Stop (min)</Label>
              <Input id="set-svc" type="number" min="0" value={serviceMin} onChange={(e) => setServiceMin(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="set-curr">Currency Code</Label>
              <Input id="set-curr" maxLength={5} value={currency} onChange={(e) => setCurrency(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={saving || !user}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Settings
          </Button>
        </div>
      </form>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Database className="h-4 w-4 text-blue-500" />
            Multi-City Demonstration Data
          </CardTitle>
          <CardDescription>
            Calls Supabase RPC <code className="font-mono">seed_demo_data()</code> to seed Hyderabad (10V/10D/30O) &amp; Visakhapatnam (6V/6D/15O).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-sm text-muted-foreground">
            Current workspace: <strong className="text-foreground">{cities.length}</strong> cities ·{" "}
            <strong className="text-foreground">{depots.length}</strong> depots ·{" "}
            <strong className="text-foreground">{vehicles.length}</strong> vehicles ·{" "}
            <strong className="text-foreground">{drivers.length}</strong> drivers ·{" "}
            <strong className="text-foreground">{deliveries.length}</strong> deliveries
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleSeed} disabled={seeding || !user}>
              {seeding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
              Load Multi-City Demo Data
            </Button>
            <Button variant="destructive" onClick={handleClearDemo} disabled={clearing || !user}>
              {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Clear Demo Data
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Activity className="h-4 w-4 text-teal-500" />
            System Diagnostics
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="text-muted-foreground">FastAPI Base URL</span>
            <span className="font-mono text-xs">{getApiBaseUrl()}</span>
          </div>
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="text-muted-foreground">Backend Health</span>
            <Badge variant={healthStatus.startsWith("OK") ? "success" : "warning"}>{healthStatus}</Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-teal-500" /> Supabase JWT Session
            </span>
            <Badge variant={token ? "success" : "secondary"}>{token ? "Active Bearer JWT" : "Not Signed In"}</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
