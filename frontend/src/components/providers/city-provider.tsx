"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { useAuth } from "@/components/providers/auth-provider";
import type { City, Depot } from "@/lib/types";

export type CityScope = string | "all";

interface CityContextValue {
  cities: City[];
  activeCities: City[];
  depots: Depot[];
  selectedCityId: CityScope;
  selectedCity: City | null;
  setSelectedCityId: (id: CityScope) => void;
  reloadCities: () => Promise<void>;
  loadingCities: boolean;
  multiCityReady: boolean;
}

const CityContext = createContext<CityContextValue>({
  cities: [],
  activeCities: [],
  depots: [],
  selectedCityId: "all",
  selectedCity: null,
  setSelectedCityId: () => {},
  reloadCities: async () => {},
  loadingCities: true,
  multiCityReady: true,
});

const STORAGE_KEY = "fleetiq-selected-city";

export function CityProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const configured = useMemo(() => isSupabaseConfigured(), []);
  const supabase = useMemo(() => createClient(), []);

  const [cities, setCities] = useState<City[]>([]);
  const [depots, setDepots] = useState<Depot[]>([]);
  const [selectedCityId, setSelectedCityIdState] = useState<CityScope>("all");
  const [loadingCities, setLoadingCities] = useState(true);
  const [multiCityReady, setMultiCityReady] = useState(true);

  const setSelectedCityId = useCallback((id: CityScope) => {
    setSelectedCityIdState(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
  }, []);

  const reloadCities = useCallback(async () => {
    if (!configured || !user) {
      setCities([]);
      setDepots([]);
      setLoadingCities(false);
      return;
    }
    setLoadingCities(true);
    try {
      const [cRes, dRes] = await Promise.all([
        supabase.from("cities").select("*").order("created_at", { ascending: true }),
        supabase.from("depots").select("*").order("created_at", { ascending: true }),
      ]);
      if (cRes.error || dRes.error) {
        setMultiCityReady(false);
        setCities([]);
        setDepots([]);
        return;
      }
      setMultiCityReady(true);
      const list = (cRes.data as City[]) || [];
      setCities(list);
      setDepots((dRes.data as Depot[]) || []);

      // Restore persisted selection if valid, otherwise select first active city (e.g. Hyderabad)
      const saved = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
      const activeList = list.filter((c) => c.is_active);
      if (saved === "all") {
        setSelectedCityIdState("all");
      } else if (saved && list.some((c) => c.id === saved)) {
        setSelectedCityIdState(saved);
      } else if (activeList.length > 0) {
        const preferred =
          activeList.find((c) => c.city_name.toLowerCase() === "hyderabad") || activeList[0];
        setSelectedCityId(preferred.id);
      } else {
        setSelectedCityIdState("all");
      }
    } finally {
      setLoadingCities(false);
    }
  }, [configured, setSelectedCityId, supabase, user]);

  useEffect(() => {
    if (!authLoading) {
      reloadCities();
    }
  }, [authLoading, reloadCities]);

  useEffect(() => {
    const handler = () => {
      reloadCities();
    };
    window.addEventListener("fleetiq:data-changed", handler);
    return () => window.removeEventListener("fleetiq:data-changed", handler);
  }, [reloadCities]);

  const activeCities = useMemo(() => cities.filter((c) => c.is_active), [cities]);
  const selectedCity = useMemo(
    () => (selectedCityId === "all" ? null : cities.find((c) => c.id === selectedCityId) || null),
    [cities, selectedCityId]
  );

  return (
    <CityContext.Provider
      value={{
        cities,
        activeCities,
        depots,
        selectedCityId,
        selectedCity,
        setSelectedCityId,
        reloadCities,
        loadingCities,
        multiCityReady,
      }}
    >
      {children}
    </CityContext.Provider>
  );
}

export function useCity() {
  return useContext(CityContext);
}
