"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Atom,
  BarChart3,
  Bell,
  Building2,
  Globe2,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Package,
  Route,
  Settings,
  Sun,
  Truck,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/providers/auth-provider";
import { useCity } from "@/components/providers/city-provider";
import { useTheme } from "@/components/providers/theme-provider";
import { checkBackendHealth, getAnalyticsSummary } from "@/lib/api";
import type { OperationalAlert } from "@/lib/types";
import { Button } from "@/components/ui/button";

const NAV_GROUPS = [
  {
    label: "Operations",
    items: [
      { href: "/", label: "Control Tower", icon: LayoutDashboard },
      { href: "/cities", label: "City Management", icon: Building2 },
      { href: "/vehicles", label: "Vehicles", icon: Truck },
      { href: "/drivers", label: "Drivers", icon: Users },
      { href: "/deliveries", label: "Deliveries", icon: Package },
    ],
  },
  {
    label: "Optimization & Intelligence",
    items: [
      { href: "/optimization", label: "Route Optimization", icon: Route },
      { href: "/quantum", label: "Quantum Engine", icon: Atom, accent: "violet" as const },
      { href: "/analytics", label: "Analytics & History", icon: BarChart3 },
    ],
  },
  {
    label: "System",
    items: [{ href: "/settings", label: "Settings", icon: Settings }],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, token, configured, signOut } = useAuth();
  const { activeCities, selectedCityId, setSelectedCityId, multiCityReady } = useCity();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alerts, setAlerts] = useState<OperationalAlert[]>([]);

  useEffect(() => {
    let mounted = true;
    const ping = () => {
      checkBackendHealth()
        .then(() => {
          if (mounted) setApiOnline(true);
        })
        .catch(() => {
          if (mounted) setApiOnline(false);
        });
    };
    ping();
    const timer = window.setInterval(ping, 15000);
    window.addEventListener("focus", ping);
    return () => {
      mounted = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", ping);
    };
  }, [pathname]);

  useEffect(() => {
    if (!token || pathname === "/login" || pathname === "/reset-password") return;
    let mounted = true;
    getAnalyticsSummary(token, selectedCityId)
      .then((res) => {
        if (mounted && Array.isArray(res.alerts)) {
          setAlerts(res.alerts);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [token, pathname, selectedCityId]);

  if (pathname === "/login" || pathname === "/reset-password") {
    return <>{children}</>;
  }

  const currentPage = ALL_NAV_ITEMS.find((item) =>
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
  );

  const sidebarBody = (
    <div className="flex h-full flex-col bg-[#060B18] text-slate-100 border-r border-slate-800/80">
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-800/80">
        <Link href="/" className="flex items-center gap-3" onClick={() => setMobileOpen(false)}>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white ring-1 ring-blue-400/30">
            <MapPin className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-bold tracking-tight text-white">FleetIQ</span>
              <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300 border border-violet-500/30">
                MULTI-CITY
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-400">Operations Control Tower</div>
          </div>
        </Link>
        <button
          type="button"
          className="lg:hidden text-slate-400 hover:text-white"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 px-3 py-4 overflow-y-auto">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-1">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {group.label}
            </div>
            {group.items.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const Icon = item.icon;
              const isQuantum = "accent" in item && item.accent === "violet";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150",
                    active
                      ? isQuantum
                        ? "bg-violet-600/90 text-white"
                        : "bg-blue-600 text-white"
                      : "text-slate-300 hover:bg-slate-900/90 hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        active ? "text-white" : isQuantum ? "text-violet-400" : "text-slate-400"
                      )}
                    />
                    <span>{item.label}</span>
                  </span>
                  {isQuantum && !active && <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-800/80 p-4 space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5" />
            Solver Engine
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 font-medium",
              apiOnline === true
                ? "text-teal-400"
                : apiOnline === false
                ? "text-amber-400"
                : "text-slate-400"
            )}
          >
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                apiOnline === true
                  ? "bg-teal-400"
                  : apiOnline === false
                  ? "bg-amber-400"
                  : "bg-slate-500"
              )}
            />
            {apiOnline === true ? "Online" : apiOnline === false ? "Offline" : "Checking"}
          </span>
        </div>

        {user ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-white truncate">{user.email}</p>
              <p className="text-[11px] text-teal-400/90">RLS Authenticated</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={signOut}
              className="h-8 w-8 text-slate-300 hover:bg-slate-800 hover:text-white shrink-0"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Link href="/login" onClick={() => setMobileOpen(false)}>
            <Button size="sm" className="w-full bg-blue-600 hover:bg-blue-500 text-white">
              Sign In
            </Button>
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[85vw] h-full z-10">{sidebarBody}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-card/90 backdrop-blur-md px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden rounded-md p-1.5 text-muted-foreground hover:bg-accent"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold text-foreground truncate">
              {currentPage?.label || "FleetIQ"}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Global City Selector */}
            {multiCityReady && (
              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2 py-1 text-xs">
                <Globe2 className="h-3.5 w-3.5 text-blue-500 shrink-0 hidden sm:block" />
                <span className="text-muted-foreground hidden md:inline">City:</span>
                <select
                  aria-label="Global city selector"
                  value={selectedCityId}
                  onChange={(e) => setSelectedCityId(e.target.value)}
                  className="bg-transparent font-medium text-foreground focus:outline-none max-w-[140px] sm:max-w-[190px]"
                >
                  {activeCities.map((c) => (
                    <option key={c.id} value={c.id} className="bg-popover text-popover-foreground">
                      {c.city_name} ({c.state})
                    </option>
                  ))}
                  <option value="all" className="bg-popover text-popover-foreground">
                    All Active Cities (Consolidated)
                  </option>
                </select>
              </div>
            )}

            <div className="relative">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setAlertsOpen((v) => !v)}
                aria-label="Operational alerts"
                className="relative h-8 w-8"
              >
                <Bell className="h-4 w-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-slate-950">
                    {alerts.length > 9 ? "9+" : alerts.length}
                  </span>
                )}
              </Button>
              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-border bg-popover p-3 shadow-xl z-50">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-border">
                    <span className="text-xs font-semibold">Operational Alerts ({alerts.length})</span>
                    <button
                      type="button"
                      onClick={() => setAlertsOpen(false)}
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      Close
                    </button>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-3 text-center">
                      No active operational alerts.
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-2">
                      {alerts.slice(0, 8).map((a) => (
                        <div
                          key={a.id}
                          className={cn(
                            "rounded-lg border p-2 text-xs",
                            a.severity === "critical"
                              ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                              : a.severity === "warning"
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                              : "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                          )}
                        >
                          {a.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="h-8 w-8"
              title={theme === "dark" ? "Switch to Light Theme" : "Switch to Deep Navy Dark Theme"}
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </Button>

            <Link href="/optimization">
              <Button size="sm" variant="outline" className="hidden sm:inline-flex h-8">
                <Route className="h-3.5 w-3.5 text-blue-500" />
                Optimize
              </Button>
            </Link>
            <Link href="/quantum">
              <Button
                size="sm"
                className="hidden md:inline-flex h-8 bg-violet-600 hover:bg-violet-500 text-white"
              >
                <Atom className="h-3.5 w-3.5" />
                QAOA Lab
              </Button>
            </Link>
          </div>
        </header>

        {!configured && (
          <div className="mx-4 sm:mx-6 mt-4 flex items-start gap-3 rounded-xl border border-amber-400/50 bg-amber-50/90 p-3.5 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Supabase environment variables are not configured yet.</p>
              <p className="text-xs opacity-85 mt-0.5">
                Copy <code className="font-mono bg-amber-500/20 px-1 rounded">frontend/.env.example</code> to{" "}
                <code className="font-mono bg-amber-500/20 px-1 rounded">frontend/.env.local</code>, add your Supabase URL
                and anon key, and restart the dev server.
              </p>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto animate-fade-in">
          {children}
        </main>
      </div>
    </div>
  );
}
