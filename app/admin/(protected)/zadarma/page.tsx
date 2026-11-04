"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BellOff, Copy, Plus, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  deleteZadarmaChannel,
  loadZadarmaDirectNumbers,
  loadZadarmaSettings,
  saveZadarmaChannel,
  updateZadarmaCredentials,
  type ZadarmaChannelRecord,
  type ZadarmaDirectNumberRecord,
} from "@/lib/graphql/api";
import {
  ZADARMA_FILTER_EVENT_LABELS,
  ZADARMA_FILTER_EVENTS,
  type ZadarmaFilterEvent,
} from "@/lib/zadarmaEvents";

function normalizePhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "");
}

function emptyChannel(): ZadarmaChannelRecord {
  return {
    id: crypto.randomUUID(),
    name: "",
    slackWebhookUrl: "",
    calledDids: [],
    events: ["missed", "sms"],
    enabled: true,
  };
}

function didSelected(dids: string[], number: string): boolean {
  const wanted = normalizePhone(number);
  return dids.some((did) => normalizePhone(did) === wanted);
}

function channelFingerprint(channel: ZadarmaChannelRecord): string {
  return JSON.stringify({
    id: channel.id,
    name: channel.name,
    slackWebhookUrl: channel.slackWebhookUrl,
    calledDids: [...channel.calledDids].map(normalizePhone).sort(),
    events: [...channel.events].sort(),
    enabled: channel.enabled,
  });
}

export default function AdminZadarmaPage() {
  const [loading, setLoading] = useState(true);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [channels, setChannels] = useState<ZadarmaChannelRecord[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [savedApiKey, setSavedApiKey] = useState("");
  const [savedApiSecret, setSavedApiSecret] = useState("");
  const [savedFingerprints, setSavedFingerprints] = useState<Record<string, string>>({});
  const [numbers, setNumbers] = useState<ZadarmaDirectNumberRecord[]>([]);
  const [numbersError, setNumbersError] = useState<string | null>(null);
  const [numbersLoading, setNumbersLoading] = useState(false);
  const [savingCreds, setSavingCreds] = useState(false);
  const [savingChannelId, setSavingChannelId] = useState<string | null>(null);
  const [deletingChannelId, setDeletingChannelId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const webhookUrl = useMemo(() => {
    if (typeof window === "undefined") return "/api/webhooks/zadarma";
    return `${window.location.origin}/api/webhooks/zadarma`;
  }, []);

  const loadNumbers = useCallback(async () => {
    setNumbersLoading(true);
    setNumbersError(null);
    try {
      setNumbers(await loadZadarmaDirectNumbers());
    } catch (error) {
      setNumbers([]);
      setNumbersError(error instanceof Error ? error.message : "Could not load numbers");
    } finally {
      setNumbersLoading(false);
    }
  }, []);

  useEffect(() => {
    loadZadarmaSettings()
      .then((settings) => {
        setApiKey(settings.apiKey);
        setApiSecret(settings.apiSecret);
        setSavedApiKey(settings.apiKey);
        setSavedApiSecret(settings.apiSecret);
        setChannels(settings.channels);
        setSavedIds(new Set(settings.channels.map((channel) => channel.id)));
        setSavedFingerprints(
          Object.fromEntries(settings.channels.map((channel) => [channel.id, channelFingerprint(channel)]))
        );
        if (settings.apiKey && settings.apiSecret) void loadNumbers();
        else setNumbersError("Save API credentials to load called numbers.");
      })
      .catch(() => setMessage({ type: "err", text: "Could not load Zadarma settings." }))
      .finally(() => setLoading(false));
  }, [loadNumbers]);

  const saveCredentials = async () => {
    setSavingCreds(true);
    setMessage(null);
    try {
      const saved = await updateZadarmaCredentials(apiKey, apiSecret);
      setApiKey(saved.apiKey);
      setApiSecret(saved.apiSecret);
      setSavedApiKey(saved.apiKey);
      setSavedApiSecret(saved.apiSecret);
      setMessage({ type: "ok", text: "API credentials saved." });
      await loadNumbers();
    } catch (error) {
      setMessage({ type: "err", text: error instanceof Error ? error.message : "Save failed" });
    } finally {
      setSavingCreds(false);
    }
  };

  const persistChannel = async (channel: ZadarmaChannelRecord) => {
    setSavingChannelId(channel.id);
    setMessage(null);
    try {
      const saved = await saveZadarmaChannel(channel);
      const next = saved.channels.find((item) => item.id === channel.id) ?? channel;
      setChannels((prev) => prev.map((item) => (item.id === channel.id ? next : item)));
      setSavedIds((prev) => new Set(prev).add(next.id));
      setSavedFingerprints((prev) => ({ ...prev, [next.id]: channelFingerprint(next) }));
      setMessage({ type: "ok", text: `${next.name || "Channel"} saved.` });
    } catch (error) {
      setMessage({ type: "err", text: error instanceof Error ? error.message : "Save failed" });
    } finally {
      setSavingChannelId(null);
    }
  };

  const pendingDelete = channels.find((channel) => channel.id === pendingDeleteId) ?? null;
  const pendingDeleteLabel =
    pendingDelete?.name.trim() ||
    (pendingDelete ? `Channel ${channels.findIndex((channel) => channel.id === pendingDelete.id) + 1}` : "this channel");

  const removeChannel = async (id: string) => {
    setDeletingChannelId(id);
    setMessage(null);
    try {
      if (savedIds.has(id)) await deleteZadarmaChannel(id);
      setChannels((prev) => prev.filter((item) => item.id !== id));
      setSavedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setSavedFingerprints((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setPendingDeleteId(null);
    } catch (error) {
      setMessage({ type: "err", text: error instanceof Error ? error.message : "Delete failed" });
    } finally {
      setDeletingChannelId(null);
    }
  };

  const updateChannel = (id: string, patch: Partial<ZadarmaChannelRecord>) => {
    setChannels((prev) => prev.map((channel) => (channel.id === id ? { ...channel, ...patch } : channel)));
  };

  const toggleEvent = (id: string, event: ZadarmaFilterEvent, on: boolean) => {
    setChannels((prev) =>
      prev.map((channel) => {
        if (channel.id !== id) return channel;
        const events = on
          ? [...new Set([...channel.events, event])]
          : channel.events.filter((item) => item !== event);
        return { ...channel, events };
      })
    );
  };

  const toggleDid = (id: string, number: string, on: boolean) => {
    setChannels((prev) =>
      prev.map((channel) => {
        if (channel.id !== id) return channel;
        const calledDids = on
          ? [...new Set([...channel.calledDids, number])]
          : channel.calledDids.filter((did) => normalizePhone(did) !== normalizePhone(number));
        return { ...channel, calledDids };
      })
    );
  };

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      toast.success("Webhook URL copied.");
    } catch {
      toast.error("Could not copy URL.");
    }
  };

  const numberOptions = (channel: ZadarmaChannelRecord): ZadarmaDirectNumberRecord[] => {
    const seen = new Set(numbers.map((item) => normalizePhone(item.number)));
    const extra = channel.calledDids
      .filter((did) => !seen.has(normalizePhone(did)))
      .map((did) => ({ number: did, label: "Saved", status: "", pbxNumber: "", displayName: "" }));
    return [...numbers, ...extra];
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-6">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    );
  }

  const credsDirty =
    apiKey.trim() !== savedApiKey.trim() || apiSecret.trim() !== savedApiSecret.trim();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6">
      {message ? (
        <Alert variant={message.type === "err" ? "destructive" : "default"}>
          <AlertDescription>{message.text}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col gap-4">
          <div>
            <h2 className="text-base font-medium">Notification webhook</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Paste this URL into Zadarma → Settings → Integrations and API → Notifications. Zadarma
              sends a GET with <code>zd_echo</code> to verify, then POST events.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <p className="min-w-0 flex-1 break-all font-mono text-sm leading-6">{webhookUrl}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void copyWebhook()}>
                <Copy className="size-4" />
                Copy
              </Button>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>API credentials</CardTitle>
              <CardDescription>Key and secret from Zadarma → Settings → Integrations and API.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="grid gap-2">
                <Label htmlFor="zadarma-key">API key</Label>
                <Input
                  id="zadarma-key"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="zadarma-secret">API secret</Label>
                <Input
                  id="zadarma-secret"
                  type="text"
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div>
                <Button
                  type="button"
                  onClick={() => void saveCredentials()}
                  disabled={savingCreds || !apiKey.trim() || !apiSecret.trim() || !credsDirty}
                >
                  {savingCreds ? "Saving…" : "Save credentials"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-medium">Notification channels</h2>
              <Button type="button" variant="outline" onClick={() => setChannels((prev) => [...prev, emptyChannel()])}>
                <Plus className="size-4" />
                Add channel
              </Button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Each channel posts matching events to Slack. Unchecked numbers match all.
            </p>
          </div>

          {channels.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16 text-center">
              <BellOff className="size-10 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">No notification channels</p>
              <p className="mt-1 text-sm text-muted-foreground">Add a channel to send Zadarma events to Slack.</p>
            </div>
          ) : (
            channels.map((channel, index) => {
              const channelDirty =
                !savedFingerprints[channel.id] ||
                savedFingerprints[channel.id] !== channelFingerprint(channel);
              return (
              <Card key={channel.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <div>
                    <CardTitle>{channel.name.trim() || `Channel ${index + 1}`}</CardTitle>
                    <CardDescription>{channel.enabled ? "Enabled" : "Disabled"}</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={channel.enabled}
                      onCheckedChange={(checked) => updateChannel(channel.id, { enabled: checked })}
                      aria-label="Enable channel"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remove channel"
                      disabled={deletingChannelId === channel.id}
                      onClick={() => setPendingDeleteId(channel.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="grid gap-2">
                    <Label htmlFor={`channel-name-${channel.id}`}>Name</Label>
                    <Input
                      id={`channel-name-${channel.id}`}
                      value={channel.name}
                      onChange={(e) => updateChannel(channel.id, { name: e.target.value })}
                      placeholder="Support missed calls"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor={`channel-slack-${channel.id}`}>Slack webhook URL</Label>
                    <Input
                      id={`channel-slack-${channel.id}`}
                      value={channel.slackWebhookUrl}
                      onChange={(e) => updateChannel(channel.id, { slackWebhookUrl: e.target.value })}
                      placeholder="https://hooks.slack.com/services/…"
                      spellCheck={false}
                    />
                  </div>
                  <div className="grid gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label>Called numbers</Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void loadNumbers()}
                        disabled={numbersLoading}
                      >
                        {numbersLoading ? "Loading…" : "Refresh"}
                      </Button>
                    </div>
                    {numbersError ? <p className="text-sm text-destructive">{numbersError}</p> : null}
                    {numberOptions(channel).length === 0 && !numbersError ? (
                      <p className="text-sm text-muted-foreground">No numbers on this Zadarma account.</p>
                    ) : (
                      <div className="grid gap-2">
                        {numberOptions(channel).map((item) => (
                          <label key={`${item.pbxNumber}-${item.number}`} className="flex items-start gap-2 text-sm">
                            <Checkbox
                              checked={didSelected(channel.calledDids, item.number)}
                              onCheckedChange={(checked) =>
                                toggleDid(channel.id, item.number, checked === true)
                              }
                              className="mt-0.5"
                            />
                            <span>
                              <span className="font-mono">{item.number}</span>
                              {item.label ? (
                                <span className="text-muted-foreground"> · {item.label}</span>
                              ) : null}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="grid gap-2">
                    <Label>Events</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {ZADARMA_FILTER_EVENTS.map((event) => (
                        <label key={event} className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={channel.events.includes(event)}
                            onCheckedChange={(checked) => toggleEvent(channel.id, event, checked === true)}
                          />
                          {ZADARMA_FILTER_EVENT_LABELS[event]}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Button
                      type="button"
                      onClick={() => void persistChannel(channel)}
                      disabled={savingChannelId === channel.id || !channelDirty}
                    >
                      {savingChannelId === channel.id ? "Saving…" : "Save channel"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
            })
          )}
        </div>
      </div>

      <Dialog open={pendingDeleteId != null} onOpenChange={(open) => { if (!open) setPendingDeleteId(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete channel?</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete {pendingDeleteLabel}? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Cancel</Button>} />
            <Button
              variant="destructive"
              disabled={deletingChannelId === pendingDeleteId}
              onClick={() => {
                if (pendingDeleteId) void removeChannel(pendingDeleteId);
              }}
            >
              {deletingChannelId === pendingDeleteId ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
