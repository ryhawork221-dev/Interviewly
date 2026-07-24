"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { updatePassword } from "@/lib/graphql/api";
import { toastPromise } from "@/lib/toast";

function graphqlErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const withGraphQL = error as {
      message?: string;
      graphQLErrors?: Array<{ message?: string }>;
    };
    const fromGraphQL = withGraphQL.graphQLErrors?.[0]?.message;
    if (fromGraphQL) return fromGraphQL;
    if (typeof withGraphQL.message === "string" && withGraphQL.message) {
      return withGraphQL.message;
    }
  }
  return fallback;
}

export default function SettingsPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New password and confirmation do not match");
      return;
    }
    setSaving(true);
    try {
      await toastPromise(updatePassword(currentPassword, newPassword), {
        loading: "Updating password…",
        success: "Password updated",
        error: (err) => graphqlErrorMessage(err, "Failed to update password"),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      // toastPromise already surfaced the error
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Settings</h1>
      <Tabs defaultValue="password" orientation="vertical" className="gap-8">
        <TabsList variant="line" className="w-44 shrink-0 self-start">
          <TabsTrigger value="password">Password</TabsTrigger>
        </TabsList>
        <TabsContent value="password" className="max-w-md">
          <div className="mb-4">
            <h2 className="text-lg font-medium">Update password</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter your current password, then choose a new one.
            </p>
          </div>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="current-password">Current password</Label>
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirm new password</Label>
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>
            <Button type="submit" disabled={saving}>
              {saving ? "Updating…" : "Update password"}
            </Button>
          </form>
        </TabsContent>
      </Tabs>
    </div>
  );
}
