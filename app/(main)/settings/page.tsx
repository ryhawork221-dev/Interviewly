"use client";

import { useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { resolveAvatarUrl } from "@/lib/avatar";
import { loadMe, updateMyProfile, updatePassword } from "@/lib/graphql/api";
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

function initialsFromNameOrEmail(name: string, email: string): string {
  const fromName = name.trim();
  if (fromName) {
    const parts = fromName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return fromName.slice(0, 2).toUpperCase();
  }
  const local = email.split("@")[0]?.trim() ?? "";
  if (!local) return "?";
  const parts = local.split(/[._\-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

export default function SettingsPage() {
  const { update: updateSession } = useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [phone, setPhone] = useState("");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [avatarPreviewKey, setAvatarPreviewKey] = useState(0);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);

  const avatarSrc = `${resolveAvatarUrl(avatar)}${
    avatar ? `?v=${avatarPreviewKey}` : ""
  }`;
  const initials = initialsFromNameOrEmail(name, email);

  useEffect(() => {
    loadMe()
      .then((me) => {
        setEmail(me.email ?? "");
        setName(me.name);
        setLocation(me.location);
        setLinkedin(me.linkedin);
        setPhone(me.phone);
        setAvatar(me.avatar);
        setAvatarPreviewKey(Date.now());
      })
      .catch(() => {
        toast.error("Could not load profile");
      })
      .finally(() => setProfileLoading(false));
  }, []);

  async function applyAvatarResult(nextAvatar: string | null) {
    setAvatar(nextAvatar);
    setAvatarPreviewKey(Date.now());
    await updateSession({ avatar: nextAvatar });
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const form = new FormData();
    form.append("avatar", file);
    setAvatarBusy(true);
    try {
      await toastPromise(
        (async () => {
          const res = await fetch("/api/avatar", { method: "POST", body: form });
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            avatar?: string | null;
          };
          if (!res.ok) {
            throw new Error(data.error || "Failed to upload avatar");
          }
          await applyAvatarResult(typeof data.avatar === "string" ? data.avatar : null);
        })(),
        {
          loading: "Uploading avatar…",
          success: "Avatar updated",
          error: (err) =>
            err instanceof Error ? err.message : "Failed to upload avatar",
        }
      );
    } catch {
      // toastPromise already surfaced the error
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    setAvatarBusy(true);
    try {
      await toastPromise(
        (async () => {
          const res = await fetch("/api/avatar", { method: "DELETE" });
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            avatar?: string | null;
          };
          if (!res.ok) {
            throw new Error(data.error || "Failed to remove avatar");
          }
          await applyAvatarResult(null);
        })(),
        {
          loading: "Removing avatar…",
          success: "Avatar removed",
          error: (err) =>
            err instanceof Error ? err.message : "Failed to remove avatar",
        }
      );
    } catch {
      // toastPromise already surfaced the error
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    try {
      await toastPromise(
        updateMyProfile({
          name: name.trim(),
          location: location.trim(),
          linkedin: linkedin.trim(),
          phone: phone.trim(),
        }),
        {
          loading: "Saving profile…",
          success: "Profile updated",
          error: (err) => graphqlErrorMessage(err, "Failed to update profile"),
        }
      );
    } catch {
      // toastPromise already surfaced the error
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New password and confirmation do not match");
      return;
    }
    setPasswordSaving(true);
    try {
      await toastPromise(updatePassword(currentPassword, newPassword), {
        loading: "Updating password…",
        success: "Password updated. Sign in again.",
        error: (err) => graphqlErrorMessage(err, "Failed to update password"),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await signOut({ callbackUrl: "/auth" });
    } catch {
      // toastPromise already surfaced the error
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Settings</h1>
      <Tabs defaultValue="profile" orientation="vertical" className="gap-8">
        <TabsList variant="line" className="w-44 shrink-0 self-start">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="password">Password</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="min-w-0 flex-1">
          <div className="mb-4">
            <h2 className="text-lg font-medium">Profile</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Update your photo, display name, and contact details.
            </p>
          </div>
          {profileLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <form
              onSubmit={(e) => void handleProfileSubmit(e)}
              className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-8"
            >
              <div className="w-full max-w-md space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="settings-email">Email</Label>
                  <Input
                    id="settings-email"
                    type="email"
                    value={email}
                    disabled
                    readOnly
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="settings-name">Name</Label>
                  <Input
                    id="settings-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="settings-location">Location</Label>
                  <Input
                    id="settings-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    autoComplete="address-level2"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="settings-phone">Phone</Label>
                  <Input
                    id="settings-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="settings-linkedin">LinkedIn</Label>
                  <Input
                    id="settings-linkedin"
                    type="url"
                    value={linkedin}
                    onChange={(e) => setLinkedin(e.target.value)}
                    placeholder="https://linkedin.com/in/…"
                  />
                </div>
                <Button type="submit" disabled={profileSaving}>
                  {profileSaving ? "Saving…" : "Save profile"}
                </Button>
              </div>

              <div className="flex max-w-sm shrink-0 flex-col items-center gap-4 sm:pt-1">
                <Label className="self-center">Avatar</Label>
                <Avatar className="size-40 text-3xl after:rounded-full data-[size=default]:size-40 sm:size-48 sm:data-[size=default]:size-48">
                  <AvatarImage src={avatarSrc} alt="" />
                  <AvatarFallback className="text-3xl sm:text-4xl">{initials}</AvatarFallback>
                </Avatar>
                <div className="flex flex-wrap justify-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleAvatarChange(e)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={avatarBusy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {avatarBusy ? "Working…" : "Upload"}
                  </Button>
                  {avatar ? (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={avatarBusy}
                      onClick={() => void handleRemoveAvatar()}
                    >
                      Remove
                    </Button>
                  ) : null}
                </div>
                <p className="max-w-56 text-center text-xs text-muted-foreground">
                  JPEG, PNG, WebP, or GIF up to 2MB. A default avatar is used when none is set.
                </p>
              </div>
            </form>
          )}
        </TabsContent>

        <TabsContent value="password" className="max-w-md">
          <div className="mb-4">
            <h2 className="text-lg font-medium">Update password</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter your current password, then choose a new one.
            </p>
          </div>
          <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-4">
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
            <Button type="submit" disabled={passwordSaving}>
              {passwordSaving ? "Updating…" : "Update password"}
            </Button>
          </form>
        </TabsContent>
      </Tabs>
    </div>
  );
}
