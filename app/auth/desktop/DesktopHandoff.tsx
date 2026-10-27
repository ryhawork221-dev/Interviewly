"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const SIGN_IN_PATH = "/auth?callbackUrl=/auth/desktop";

export function DesktopHandoff() {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const open = async () => {
      const response = await fetch("/api/auth/desktop/start", { method: "POST" });
      if (response.status === 401) {
        window.location.assign(SIGN_IN_PATH);
        return;
      }
      const data = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (cancelled) return;
      if (!response.ok || !data?.url) {
        setError(data?.error || "Could not open Cuiz.");
        return;
      }
      setUrl(data.url);
      window.location.assign(data.url);
    };
    void open().catch(() => {
      if (!cancelled) setError("Could not open Cuiz.");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Opening Cuiz</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            {error || "Your browser should ask to open Cuiz and finish signing in."}
          </p>
          {url ? (
            <Button className="w-full" render={<a href={url} />}>
              Open Cuiz
            </Button>
          ) : null}
          {error ? (
            <Button variant="link" className="w-full" render={<a href={SIGN_IN_PATH} />}>
              Sign in again
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
