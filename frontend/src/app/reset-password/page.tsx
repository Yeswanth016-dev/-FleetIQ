"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LockKeyhole, MapPin } from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/providers/toast-provider";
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

export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();
  const supabase = createClient();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 6) {
      setErrorMsg("Password must contain at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    toast({
      title: "Password updated successfully",
      description: "You can now sign in using your new password.",
      variant: "success",
    });

    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white">
            <MapPin className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-white">FleetIQ</h1>
          <p className="text-sm text-slate-400">
            Quantum-Inspired Fleet Management &amp; Route Optimization
          </p>
        </div>

        <Card className="border-slate-800 bg-slate-900/95 text-slate-100 shadow-2xl">
          <CardHeader>
            <CardTitle className="text-xl flex items-center gap-2 text-white">
              <LockKeyhole className="h-5 w-5 text-blue-400" />
              Reset Password
            </CardTitle>
            <CardDescription className="text-slate-400">
              Create a new password for your FleetIQ dispatcher account.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleResetPassword} className="space-y-4">
              {errorMsg && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="new-password" className="text-slate-200">
                  New Password
                </Label>
                <Input
                  id="new-password"
                  type="password"
                  placeholder="Enter new password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  required
                  className="bg-slate-950/80 border-slate-700 text-white"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirm-password" className="text-slate-200">
                  Confirm New Password
                </Label>
                <Input
                  id="confirm-password"
                  type="password"
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={6}
                  required
                  className="bg-slate-950/80 border-slate-700 text-white"
                />
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
