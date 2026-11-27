"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Atom,
  Loader2,
  MapPin,
  Route,
  ShieldCheck,
  Truck,
} from "lucide-react";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { useToast } from "@/components/providers/toast-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();

  const configured = useMemo(() => isSupabaseConfigured(), []);
  const supabase = useMemo(() => createClient(), []);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleForgotPassword() {
    if (!configured) {
      setErrorMsg("Supabase is not configured.");
      return;
    }
    if (!email.trim()) {
      setErrorMsg("Please enter your email address first.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    toast({
      title: "Reset email sent",
      description: "Check your inbox for the password reset link.",
      variant: "success",
    });
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) {
      setErrorMsg(
        "Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local first."
      );
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    toast({
      title: "Signed in",
      description: "Welcome back to FleetIQ Control Tower.",
      variant: "success",
    });
    router.push("/");
    router.refresh();
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) {
      setErrorMsg(
        "Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local first."
      );
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim() || email.trim() },
      },
    });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    if (data.session) {
      toast({
        title: "Account created",
        description: "Profile initialized in Supabase.",
        variant: "success",
      });
      router.push("/");
      router.refresh();
    } else {
      toast({
        title: "Verification email sent",
        description: "Check your inbox to confirm your email, then sign in.",
        variant: "info",
      });
    }
  }

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl grid gap-8 lg:grid-cols-2 items-center">
        {/* Enterprise Brand & Capabilities Panel */}
        <div className="hidden lg:flex flex-col space-y-6 pr-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white ring-1 ring-blue-400/30">
              <MapPin className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-white">FleetIQ</h1>
                <Badge variant="violet">Enterprise</Badge>
              </div>
              <p className="text-xs text-slate-400">
                Quantum-Inspired Fleet Management &amp; Route Optimization
              </p>
            </div>
          </div>

          <h2 className="text-3xl font-bold tracking-tight text-white leading-tight">
            Intelligent dispatch control tower for urban logistics corridors.
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Unify multi-vehicle capacitated route optimization, live disruption simulations, and
            honest QUBO/QAOA quantum-classical benchmarks on one tenant-isolated workspace.
          </p>

          <div className="space-y-3 pt-2">
            <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
              <Route className="h-5 w-5 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">OR-Tools CVRP &amp; What-If Reoptimizer</div>
                <div className="text-xs text-slate-400">
                  Capacity, priority, and deadline-aware multi-vehicle routing across Hyderabad hubs.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
              <Atom className="h-5 w-5 text-violet-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">QUBO / QAOA Simulation Lab</div>
                <div className="text-xs text-slate-400">
                  Side-by-side Qiskit Aer simulation vs CP-SAT and Exact Brute-Force benchmarks.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
              <Truck className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-white">PostgreSQL RLS Tenant Security</div>
                <div className="text-xs text-slate-400">
                  Every API call forwards your verified Supabase JWT with strict row-level isolation.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Auth Card */}
        <div className="w-full max-w-md mx-auto space-y-5">
          <div className="flex lg:hidden flex-col items-center text-center space-y-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <MapPin className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">FleetIQ</h1>
            <p className="text-xs text-slate-400">
              Quantum-Inspired Fleet Management &amp; Route Optimization
            </p>
          </div>

          {!configured && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/60 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Supabase keys missing in <code className="font-mono">frontend/.env.local</code>. Add your
                project URL and anon key to enable authentication.
              </span>
            </div>
          )}

          <Card className="border-slate-800 bg-slate-900/95 text-slate-100 shadow-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-xl text-white">Dispatcher Access</CardTitle>
              <CardDescription className="text-slate-400">
                Sign in with your Supabase account to access your isolated fleet control tower.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <Tabs defaultValue="signin" onValueChange={() => setErrorMsg(null)}>
                <TabsList className="grid w-full grid-cols-2 mb-4 bg-slate-800/80 text-slate-300">
                  <TabsTrigger value="signin">Sign In</TabsTrigger>
                  <TabsTrigger value="signup">Create Account</TabsTrigger>
                </TabsList>

                {errorMsg && (
                  <div className="mb-4 rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                    {errorMsg}
                  </div>
                )}

                <TabsContent value="signin">
                  <form onSubmit={handleSignIn} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="signin-email" className="text-slate-200">
                        Work Email
                      </Label>
                      <Input
                        id="signin-email"
                        type="email"
                        required
                        placeholder="dispatcher@fleetiq.in"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="bg-slate-950/80 border-slate-700 text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="signin-password" className="text-slate-200">
                        Password
                      </Label>
                      <Input
                        id="signin-password"
                        type="password"
                        required
                        minLength={6}
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="bg-slate-950/80 border-slate-700 text-white"
                      />
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          disabled={loading}
                          className="text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline disabled:opacity-50"
                        >
                          {loading ? "Please wait..." : "Forgot Password?"}
                        </button>
                      </div>
                    </div>

                    <Button type="submit" className="w-full" disabled={loading}>
                      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                      Sign In to Control Tower
                    </Button>
                  </form>
                </TabsContent>

                <TabsContent value="signup">
                  <form onSubmit={handleSignUp} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="signup-name" className="text-slate-200">
                        Full Name
                      </Label>
                      <Input
                        id="signup-name"
                        type="text"
                        required
                        placeholder="Aarav Sharma"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="bg-slate-950/80 border-slate-700 text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="signup-email" className="text-slate-200">
                        Work Email
                      </Label>
                      <Input
                        id="signup-email"
                        type="email"
                        required
                        placeholder="dispatcher@fleetiq.in"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="bg-slate-950/80 border-slate-700 text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="signup-password" className="text-slate-200">
                        Password
                      </Label>
                      <Input
                        id="signup-password"
                        type="password"
                        required
                        minLength={6}
                        placeholder="At least 6 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="bg-slate-950/80 border-slate-700 text-white"
                      />
                    </div>

                    <Button type="submit" className="w-full" disabled={loading}>
                      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                      Create Dispatcher Account
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>

              <div className="mt-5 pt-4 border-t border-slate-800 flex items-center gap-2 text-xs text-slate-400">
                <ShieldCheck className="h-4 w-4 text-teal-400 shrink-0" />
                <span>JWT-authenticated requests to FastAPI and Supabase PostgREST.</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
