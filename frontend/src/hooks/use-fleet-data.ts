"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { useAuth } from "@/components/providers/auth-provider";
import type { AppSettings, City, Delivery, Depot, Driver, Vehicle } from "@/lib/types";

export function useFleetData() {
  const { user, loading: authLoading } = useAuth();
  const configured = useMemo(() => isSupabaseConfigured(), []);
  const supabase = useMemo(() => createClient(), []);

  const [cities, setCities] = useState<City[]>([]);
  const [depots, setDepots] = useState<Depot[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!configured || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [cRes, depRes, vRes, dRes, dlvRes, sRes] = await Promise.all([
        supabase.from("cities").select("*").order("created_at", { ascending: true }),
        supabase.from("depots").select("*").order("created_at", { ascending: true }),
        supabase.from("vehicles").select("*").order("created_at", { ascending: true }),
        supabase.from("drivers").select("*").order("created_at", { ascending: true }),
        supabase.from("deliveries").select("*").order("created_at", { ascending: true }),
        supabase.from("app_settings").select("*").maybeSingle(),
      ]);

      if (vRes.error) throw vRes.error;
      if (dRes.error) throw dRes.error;
      if (dlvRes.error) throw dlvRes.error;
      if (sRes.error) throw sRes.error;

      // Gracefully detect if 0002_multi_city.sql has not been applied yet
      if (cRes.error || depRes.error) {
        setMigrationRequired(true);
        setCities([]);
        setDepots([]);
      } else {
        setMigrationRequired(false);
        setCities((cRes.data as City[]) || []);
        setDepots((depRes.data as Depot[]) || []);
      }

      setVehicles((vRes.data as Vehicle[]) || []);
      setDrivers((dRes.data as Driver[]) || []);
      setDeliveries((dlvRes.data as Delivery[]) || []);
      setSettings((sRes.data as AppSettings) || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load fleet data");
    } finally {
      setLoading(false);
    }
  }, [configured, supabase, user]);

  useEffect(() => {
    if (!authLoading) {
      reload();
    }
  }, [authLoading, reload]);

  const seedDemoData = useCallback(async () => {
    if (!configured || !user) {
      throw new Error("Sign in with a configured Supabase project to load demo data.");
    }
    const { error: rpcError } = await supabase.rpc("seed_demo_data");
    if (rpcError) throw rpcError;
    await reload();
    window.dispatchEvent(new Event("fleetiq:data-changed"));
  }, [configured, reload, supabase, user]);

  return {
    supabase,
    configured,
    cities,
    depots,
    vehicles,
    drivers,
    deliveries,
    settings,
    migrationRequired,
    loading: authLoading || loading,
    error,
    reload,
    seedDemoData,
  };
}
