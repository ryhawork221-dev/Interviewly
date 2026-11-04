"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellOff, Copy, Plus, Trash2 } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  deleteZadarmaChannel,
  disconnectSlackWorkspace,
  loadSlackChannels,
  loadSlackIntegration,
  loadZadarmaDirectNumbers,
  loadZadarmaSettings,
  saveZadarmaChannel,
  updateSlackAppCredentials,
  updateZadarmaCredentials,
  type SlackChannelOptionRecord,
  type SlackIntegrationRecord,
  type SlackWorkspaceRecord,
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

function errorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const withGraphQL = error as {
      message?: string;
      graphQLErrors?: Array<{ message?: string }>;
    };
    const fromGraphQL = withGraphQL.graphQLErrors?.[0]?.message;
    if (fromGraphQL) return fromGraphQL;
    if (typeof withGraphQL.message === "string" && withGraphQL.message) return withGraphQL.message;
  }
  return fallback;
}

function emptyChannel(): ZadarmaChannelRecord {
  return {
    id: crypto.randomUUID(),
    name: "",
    slackTeamId: "",
    slackTeamName: "",
    slackChannelId: "",
    slackChannelName: "",
    calledDids: [],
    events: ["missed", "sms"],
    enabled: true,
  };
}

function slackChannelLabel(option: SlackChannelOptionRecord): string {
  return option.isPrivate ? `${option.name} (private)` : `#${option.name}`;
}

function didSelected(dids: string[], number: string): boolean {
  const wanted = normalizePhone(number);
  return dids.some((did) => normalizePhone(did) === wanted);
}

function channelFingerprint(channel: ZadarmaChannelRecord): string {
  return JSON.stringify({
    id: channel.id,
    name: channel.name,
    slackTeamId: channel.slackTeamId,
    slackTeamName: channel.slackTeamName,
    slackChannelId: channel.slackChannelId,
    slackChannelName: channel.slackChannelName,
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
  const [workspaces, setWorkspaces] = useState<SlackWorkspaceRecord[]>([]);
  const [slackClientId, setSlackClientId] = useState("");
  const [slackClientSecret, setSlackClientSecret] = useState("");
  const [savedSlackClientId, setSavedSlackClientId] = useState("");
  const [savedSlackClientSecret, setSavedSlackClientSecret] = useState("");
  const [slackConfigured, setSlackConfigured] = useState(false);
  const [slackRedirectUri, setSlackRedirectUri] = useState("");
  const [savingSlackCreds, setSavingSlackCreds] = useState(false);
  const [slackChannelsByTeam, setSlackChannelsByTeam] = useState<Record<string, SlackChannelOptionRecord[]>>({});
  const [slackChannelsError, setSlackChannelsError] = useState<Record<string, string>>({});
  const [loadingTeams, setLoadingTeams] = useState<Set<string>>(new Set());
  const [connectingSlack, setConnectingSlack] = useState(false);
  const [disconnectingTeamId, setDisconnectingTeamId] = useState<string | null>(null);
  const slackLoadStarted = useRef(new Set<string>());

  const applyIntegration = useCallback((integration: SlackIntegrationRecord) => {
    setWorkspaces(integration.workspaces);
    setSlackConfigured(integration.configured);
    setSlackRedirectUri(integration.redirectUri);
    setSlackClientId(integration.clientId);
    setSlackClientSecret(integration.clientSecret);
    setSavedSlackClientId(integration.clientId);
    setSavedSlackClientSecret(integration.clientSecret);
  }, []);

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
      .catch(() => toast.error("Could not load Zadarma settings."))
      .finally(() => setLoading(false));
    loadSlackIntegration()
      .then(applyIntegration)
      .catch(() => toast.error("Could not load Slack workspaces."));
  }, [loadNumbers, applyIntegration]);

  const saveSlackCredentials = async () => {
    setSavingSlackCreds(true);
    try {
      applyIntegration(await updateSlackAppCredentials(slackClientId, slackClientSecret));
      toast.success("Slack app credentials saved.");
    } catch (error) {
      toast.error(errorMessage(error, "Save failed"));
    } finally {
      setSavingSlackCreds(false);
    }
  };

  const saveCredentials = async () => {
    setSavingCreds(true);
    try {
      const saved = await updateZadarmaCredentials(apiKey, apiSecret);
      setApiKey(saved.apiKey);
      setApiSecret(saved.apiSecret);
      setSavedApiKey(saved.apiKey);
      setSavedApiSecret(saved.apiSecret);
      toast.success("API credentials saved.");
      await loadNumbers();
    } catch (error) {
      toast.error(errorMessage(error, "Save failed"));
    } finally {
      setSavingCreds(false);
    }
  };

  const persistChannel = async (channel: ZadarmaChannelRecord) => {
    setSavingChannelId(channel.id);
    try {
      const saved = await saveZadarmaChannel(channel);
      const next = saved.channels.find((item) => item.id === channel.id) ?? channel;
      setChannels((prev) => prev.map((item) => (item.id === channel.id ? next : item)));
      setSavedIds((prev) => new Set(prev).add(next.id));
      setSavedFingerprints((prev) => ({ ...prev, [next.id]: channelFingerprint(next) }));
      toast.success(`${next.name || "Channel"} saved.`);
    } catch (error) {
      toast.error(errorMessage(error, "Save failed"));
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
      toast.error(errorMessage(error, "Delete failed"));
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

  const teamIds = useMemo(
    () => [...new Set(channels.map((channel) => channel.slackTeamId.trim()).filter(Boolean))],
    [channels]
  );

  const loadTeamChannels = useCallback(async (teamId: string) => {
    setLoadingTeams((prev) => new Set(prev).add(teamId));
    setSlackChannelsError((prev) => {
      const next = { ...prev };
      delete next[teamId];
      return next;
    });
    try {
      const list = await loadSlackChannels(teamId);
      setSlackChannelsByTeam((prev) => ({ ...prev, [teamId]: list }));
    } catch (error) {
      setSlackChannelsError((prev) => ({
        ...prev,
        [teamId]: errorMessage(error, "Could not load Slack channels"),
      }));
    } finally {
      setLoadingTeams((prev) => {
        const next = new Set(prev);
        next.delete(teamId);
        return next;
      });
    }
  }, []);

  useEffect(() => {
    for (const teamId of teamIds) {
      if (slackLoadStarted.current.has(teamId)) continue;
      slackLoadStarted.current.add(teamId);
      void loadTeamChannels(teamId);
    }
  }, [teamIds, loadTeamChannels]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const team = url.searchParams.get("slackTeam");
    const slackError = url.searchParams.get("slackError");
    if (!team && !slackError) return;
    if (slackError) toast.error(slackError);
    if (team) toast.success(`Connected ${team}.`);
    url.searchParams.delete("slackTeam");
    url.searchParams.delete("slackError");
    const search = url.searchParams.toString();
    window.history.replaceState(null, "", search ? `${url.pathname}?${search}` : url.pathname);
    if (team) void loadSlackIntegration().then(applyIntegration).catch(() => undefined);
  }, [applyIntegration]);

  const refreshTeamChannels = useCallback(
    (ids: string[]) => {
      for (const id of ids) slackLoadStarted.current.delete(id);
      setSlackChannelsByTeam((prev) => {
        const next = { ...prev };
        for (const id of ids) delete next[id];
        return next;
      });
      setSlackChannelsError((prev) => {
        const next = { ...prev };
        for (const id of ids) delete next[id];
        return next;
      });
      for (const id of ids) {
        slackLoadStarted.current.add(id);
        void loadTeamChannels(id);
      }
    },
    [loadTeamChannels]
  );

  const connectSlack = useCallback(() => {
    if (connectingSlack) return;
    const width = 520;
    const height = 720;
    const left = Math.round(window.screenX + Math.max(0, (window.outerWidth - width) / 2));
    const top = Math.round(window.screenY + Math.max(0, (window.outerHeight - height) / 2));
    const popup = window.open(
      "/api/admin/slack/auth?popup=1",
      "slack-oauth",
      `popup=yes,width=${width},height=${height},left=${left},top=${top}`
    );
    if (!popup) {
      window.location.href = "/api/admin/slack/auth";
      return;
    }

    setConnectingSlack(true);
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearInterval(closedTimer);
      window.removeEventListener("message", onMessage);
      setConnectingSlack(false);
      try {
        popup.close();
      } catch {
        // The window may already be closed.
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; teamName?: string; error?: string } | null;
      if (!data || data.type !== "slack-oauth") return;
      finish();
      if (data.error) {
        toast.error(data.error);
        return;
      }
      if (data.teamName) {
        toast.success(`Connected ${data.teamName}.`);
        void loadSlackIntegration().then(applyIntegration).catch(() => undefined);
        refreshTeamChannels(teamIds);
      }
    };
    window.addEventListener("message", onMessage);
    const closedTimer = window.setInterval(() => {
      if (popup.closed) finish();
    }, 400);
  }, [connectingSlack, applyIntegration, teamIds, refreshTeamChannels]);

  const disconnectWorkspace = async (teamId: string, teamName: string) => {
    if (!window.confirm(`Disconnect ${teamName}? Channels using it will stop posting until you connect it again.`)) {
      return;
    }
    setDisconnectingTeamId(teamId);
    try {
      applyIntegration(await disconnectSlackWorkspace(teamId));
      toast.success(`Disconnected ${teamName}.`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not disconnect Slack workspace"));
    } finally {
      setDisconnectingTeamId(null);
    }
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`);
    } catch {
      toast.error("Could not copy.");
    }
  };

  const workspaceChoices = (channel: ZadarmaChannelRecord): SlackWorkspaceRecord[] => {
    if (!channel.slackTeamId || workspaces.some((item) => item.teamId === channel.slackTeamId)) {
      return workspaces;
    }
    return [
      ...workspaces,
      { teamId: channel.slackTeamId, teamName: channel.slackTeamName || channel.slackTeamId },
    ];
  };

  const channelChoices = (channel: ZadarmaChannelRecord): SlackChannelOptionRecord[] => {
    const list = slackChannelsByTeam[channel.slackTeamId] ?? [];
    if (!channel.slackChannelId || list.some((item) => item.id === channel.slackChannelId)) return list;
    return [
      ...list,
      {
        id: channel.slackChannelId,
        name: channel.slackChannelName || channel.slackChannelId,
        isPrivate: false,
      },
    ];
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
  const slackCredsDirty =
    slackClientId.trim() !== savedSlackClientId.trim() ||
    slackClientSecret.trim() !== savedSlackClientSecret.trim();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col gap-4">
          <div>
            <h2 className="text-base font-medium">Zadarma notification webhook</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Paste this URL into Zadarma → Settings → Integrations and API → Notifications. Zadarma
              sends a GET with <code>zd_echo</code> to verify, then POST events.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <p className="min-w-0 flex-1 break-all font-mono text-sm leading-6">{webhookUrl}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void copyText(webhookUrl, "Webhook URL")}>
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

          <div>
            <h2 className="text-base font-medium">Slack app integration</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Paste this redirect URL into the Slack app under OAuth & Permissions.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <p className="min-w-0 flex-1 break-all font-mono text-sm leading-6">
                {slackRedirectUri || "/api/admin/slack/callback"}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!slackRedirectUri}
                onClick={() => void copyText(slackRedirectUri, "Redirect URL")}
              >
                <Copy className="size-4" />
                Copy
              </Button>
            </div>
          </div>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="grid gap-2">
                <Label htmlFor="slack-client-id">Client ID</Label>
                <Input
                  id="slack-client-id"
                  value={slackClientId}
                  onChange={(e) => setSlackClientId(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="slack-client-secret">Client secret</Label>
                <Input
                  id="slack-client-secret"
                  type="text"
                  value={slackClientSecret}
                  onChange={(e) => setSlackClientSecret(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  onClick={() => void saveSlackCredentials()}
                  disabled={
                    savingSlackCreds ||
                    !slackClientId.trim() ||
                    !slackClientSecret.trim() ||
                    (slackClientId.trim() === savedSlackClientId.trim() &&
                      slackClientSecret.trim() === savedSlackClientSecret.trim())
                  }
                >
                  {savingSlackCreds ? "Saving…" : "Save credentials"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={connectSlack}
                  disabled={connectingSlack || !slackConfigured || slackCredsDirty}
                >
                  <Plus className="size-4" />
                  {connectingSlack ? "Connecting…" : "Add workspace"}
                </Button>
              </div>
              {workspaces.length === 0 ? (
                <p className="text-sm text-muted-foreground">No Slack workspaces connected.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {workspaces.map((workspace) => (
                    <li
                      key={workspace.teamId}
                      className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                    >
                      <span className="min-w-0 truncate text-sm">{workspace.teamName}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={disconnectingTeamId === workspace.teamId}
                        onClick={() => void disconnectWorkspace(workspace.teamId, workspace.teamName)}
                      >
                        {disconnectingTeamId === workspace.teamId ? "Disconnecting…" : "Disconnect"}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-medium">Zadarma-Slack notification channels</h2>
              <Button type="button" variant="outline" onClick={() => setChannels((prev) => [...prev, emptyChannel()])}>
                <Plus className="size-4" />
                Add channel
              </Button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Pick a workspace and a channel the Slack app is in. Unchecked numbers match all.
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
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <div className="flex h-7 items-center">
                        <Label>Slack workspace</Label>
                      </div>
                      <Select
                        value={channel.slackTeamId || null}
                        onValueChange={(value) => {
                          const slackTeamId = String(value ?? "");
                          if (slackTeamId === channel.slackTeamId) return;
                          const workspace = workspaceChoices(channel).find((item) => item.teamId === slackTeamId);
                          updateChannel(channel.id, {
                            slackTeamId,
                            slackTeamName: workspace?.teamName ?? "",
                            slackChannelId: "",
                            slackChannelName: "",
                          });
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select workspace">
                            {workspaceChoices(channel).find((item) => item.teamId === channel.slackTeamId)
                              ?.teamName || "Select workspace"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent align="start" className="min-w-48">
                          {workspaceChoices(channel).map((workspace) => (
                            <SelectItem key={workspace.teamId} value={workspace.teamId}>
                              {workspace.teamName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <div className="flex h-7 items-center justify-between gap-2">
                        <Label>Slack channel</Label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={!channel.slackTeamId || loadingTeams.has(channel.slackTeamId)}
                          onClick={() => {
                            if (channel.slackTeamId) void loadTeamChannels(channel.slackTeamId);
                          }}
                        >
                          {channel.slackTeamId && loadingTeams.has(channel.slackTeamId) ? "Loading…" : "Refresh"}
                        </Button>
                      </div>
                      <Select
                        value={channel.slackChannelId || null}
                        disabled={!channel.slackTeamId}
                        onValueChange={(value) => {
                          const slackChannelId = String(value ?? "");
                          const option = channelChoices(channel).find((item) => item.id === slackChannelId);
                          updateChannel(channel.id, {
                            slackChannelId,
                            slackChannelName: option?.name ?? "",
                          });
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder={channel.slackTeamId ? "Select channel" : "Select a workspace first"}>
                            {(() => {
                              const selected = channelChoices(channel).find(
                                (item) => item.id === channel.slackChannelId
                              );
                              if (selected) return slackChannelLabel(selected);
                              return channel.slackTeamId ? "Select channel" : "Select a workspace first";
                            })()}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent align="start" className="min-w-48">
                          {channelChoices(channel).map((option) => (
                            <SelectItem key={option.id} value={option.id}>
                              {slackChannelLabel(option)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {channel.slackTeamId && slackChannelsError[channel.slackTeamId] ? (
                        <p className="text-sm text-destructive">{slackChannelsError[channel.slackTeamId]}</p>
                      ) : null}
                      {channel.slackTeamId &&
                      !slackChannelsError[channel.slackTeamId] &&
                      !loadingTeams.has(channel.slackTeamId) &&
                      slackChannelsByTeam[channel.slackTeamId]?.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          The app is not in any channels here. Invite it, then refresh.
                        </p>
                      ) : null}
                    </div>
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
