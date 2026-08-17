import { useCallback, useEffect, useState } from "react";
import { Loader2Icon } from "lucide-react";
import { checkAuth, getBaseUrl, setBaseUrl } from "../api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { HelpTip } from "./HelpTip";
import SidePanelTabs from "./SidePanelTabs";

type PanelView = "loading" | "login" | "app";

function LoadingScreen() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6">
      <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
      <p className="text-xs text-muted-foreground">Loading…</p>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<PanelView>("loading");
  const [baseUrl, setBaseUrlState] = useState("");

  const resolveView = useCallback(async (url: string) => {
    const ok = url ? await checkAuth() : false;
    setView(ok ? "app" : "login");
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const url = await getBaseUrl();
      if (cancelled) return;
      setBaseUrlState(url);
      await resolveView(url);
    })();
    return () => {
      cancelled = true;
    };
  }, [resolveView]);

  const handleSaveBaseUrl = async () => {
    const url = baseUrl.trim().replace(/\/$/, "") || "http://localhost:3000";
    setView("loading");
    await setBaseUrl(url);
    setBaseUrlState(url);
    await resolveView(url);
  };

  const handleOpenLogin = () => {
    const url = baseUrl.trim() || "http://localhost:3000";
    chrome.tabs.create({ url: `${url.replace(/\/$/, "")}/auth` });
  };

  const handleLoggedIn = async () => {
    setView("loading");
    await resolveView(baseUrl);
  };

  if (view === "loading") {
    return <LoadingScreen />;
  }

  if (view === "login") {
    return (
      <div className="h-full space-y-3 overflow-y-auto p-3">
        <Field className="gap-1">
          <FieldLabel>App URL</FieldLabel>
          <Input
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrlState(e.target.value)}
            placeholder="http://localhost:3000"
            className="h-7 text-xs"
          />
        </Field>
        <Button type="button" size="sm" className="w-full" onClick={() => void handleSaveBaseUrl()}>
          Save URL
        </Button>
        {baseUrl && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={handleOpenLogin}>
                Open login page
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void handleLoggedIn()}>
                I&apos;ve logged in
              </Button>
              <HelpTip>Log in to the app in a tab, then click below.</HelpTip>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden p-2">
      <SidePanelTabs />
    </div>
  );
}
