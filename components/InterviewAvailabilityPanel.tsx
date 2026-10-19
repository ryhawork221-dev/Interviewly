"use client";

import { Check, Clock, Copy, Pencil, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AvailabilityTimeClock } from "@/components/AvailabilityTimeClock";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { resolveAvatarUrl } from "@/lib/avatar";
import { loadUserAvailabilities, updateUserAvailability } from "@/lib/graphql/api";
import {
  type AvailabilityConfig,
  type AvailabilityDay,
  type AvailabilityInterviewLike,
  type AvailabilityMinDuration,
  type AvailabilityStartStep,
  computeAvailability,
  DEFAULT_AVAILABILITY_CONFIG,
  formatAvailabilityScript,
  resolveDefaultTimezoneLabel,
  scriptDaysFromSavedAvailability,
} from "@/lib/interviewAvailability";
import {
  availabilityDaysToObject,
  availabilityObjectToDays,
  stripPastAvailability,
} from "@/lib/userAvailability";

const TIMEZONE_OPTIONS = [
  "EDT",
  "EST",
  "ET",
  "CDT",
  "CST",
  "MDT",
  "MST",
  "PDT",
  "PST",
  "UTC",
] as const;

const START_STEP_OPTIONS: AvailabilityStartStep[] = [15, 30];
const MIN_DURATION_OPTIONS: AvailabilityMinDuration[] = [15, 30, 60, 90];

const GENERAL_ID = "general";
const EMPTY_DAYS: AvailabilityDay[] = [];
const SECTION_HEIGHT = "h-72";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

function PersonAvatar({ name, avatar }: { name: string; avatar?: string | null }) {
  return (
    <Avatar className="size-5 border-0">
      <AvatarImage src={resolveAvatarUrl(avatar)} alt="" />
      <AvatarFallback className="text-[9px]">{initials(name)}</AvatarFallback>
    </Avatar>
  );
}

export type AvailabilityUserOption = {
  id: string;
  name: string;
  avatar?: string | null;
};

export function InterviewAvailabilityPanel({
  dayKeys,
  interviews,
  users,
  currentUserId,
  active = true,
  previewDays,
  editing,
  onClose,
  onDaysChange,
  onEditingChange,
}: {
  dayKeys: string[];
  interviews: AvailabilityInterviewLike[];
  users: AvailabilityUserOption[];
  /** Signed-in user. Selected when the panel opens, when they are in `users`. */
  currentUserId?: string | null;
  /** True while this panel is the visible side panel. */
  active?: boolean;
  /** Calendar preview, including unsaved edits. */
  previewDays: AvailabilityDay[];
  editing: boolean;
  onClose: () => void;
  onDaysChange?: (days: AvailabilityDay[]) => void;
  onEditingChange?: (editing: boolean) => void;
}) {
  const [config, setConfig] = useState<AvailabilityConfig>(() => ({
    ...DEFAULT_AVAILABILITY_CONFIG,
    timezoneLabel: resolveDefaultTimezoneLabel(),
  }));
  const [selection, setSelection] = useState(GENERAL_ID);
  const [savedByUser, setSavedByUser] = useState<Record<string, AvailabilityDay[]>>({});
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const userIdsKey = users.map((user) => user.id).join("\n");
  const people = useMemo(
    () => [...users].sort((a, b) => a.name.localeCompare(b.name)),
    [users]
  );

  const computedDays: AvailabilityDay[] = useMemo(
    () =>
      computeAvailability({
        dayKeys,
        config,
        interviews,
      }),
    [dayKeys, config, interviews]
  );

  const selectedSaved =
    selection === GENERAL_ID ? computedDays : (savedByUser[selection] ?? EMPTY_DAYS);
  const activeDays = editing && selection !== GENERAL_ID ? previewDays : selectedSaved;
  const scriptDays = useMemo(() => {
    if (selection === GENERAL_ID) return activeDays;
    return scriptDaysFromSavedAvailability({
      days: selectedSaved,
      config,
      interviews,
    });
  }, [activeDays, config, interviews, selectedSaved, selection]);
  const script = useMemo(
    () => formatAvailabilityScript(scriptDays, config),
    [scriptDays, config]
  );
  const availabilityText = useMemo(
    () => formatAvailabilityScript(activeDays, config),
    [activeDays, config]
  );
  const isGeneral = selection === GENERAL_ID;
  const selectedPerson = isGeneral
    ? null
    : (people.find((person) => person.id === selection) ?? null);
  const selectedName = selectedPerson?.name ?? "General";

  useEffect(() => {
    let cancelled = false;
    const ids = userIdsKey ? userIdsKey.split("\n") : [];
    if (!ids.length) {
      setSavedByUser({});
      setLoaded(true);
      return;
    }
    setLoaded(false);
    void loadUserAvailabilities(ids)
      .then((rows) => {
        if (cancelled) return;
        const next: Record<string, AvailabilityDay[]> = {};
        for (const row of rows) {
          const days =
            row.days && typeof row.days === "object" && !Array.isArray(row.days) ? row.days : {};
          next[row.userId] = availabilityObjectToDays(stripPastAvailability(days));
        }
        setSavedByUser(next);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load availability.");
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userIdsKey]);

  const appliedOpenDefault = useRef(false);
  useEffect(() => {
    if (!active) {
      appliedOpenDefault.current = false;
      return;
    }
    if (appliedOpenDefault.current || !currentUserId) return;
    if (!people.some((person) => person.id === currentUserId)) {
      if (people.length > 0) appliedOpenDefault.current = true;
      return;
    }
    appliedOpenDefault.current = true;
    setSelection(currentUserId);
  }, [active, currentUserId, people]);

  useEffect(() => {
    if (selection !== GENERAL_ID && !people.some((person) => person.id === selection)) {
      setSelection(GENERAL_ID);
    }
  }, [people, selection]);

  useEffect(() => {
    if (editing) return;
    onDaysChange?.(!isGeneral && !loaded ? EMPTY_DAYS : scriptDays);
  }, [editing, isGeneral, loaded, onDaysChange, scriptDays]);

  useEffect(() => {
    return () => onDaysChange?.([]);
  }, [onDaysChange]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(t);
  }, [copied]);

  const patch = (partial: Partial<AvailabilityConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  };

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(
        isGeneral || activeDays.length > 0 ? script : "No availability."
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const selectPerson = (id: string) => {
    if (id === selection) return;
    if (editing) onEditingChange?.(false);
    setError("");
    setSelection(id);
  };

  const startEdit = () => {
    if (isGeneral || !loaded) return;
    setError("");
    onDaysChange?.(selectedSaved);
    onEditingChange?.(true);
  };

  const cancelEdit = () => {
    setError("");
    onDaysChange?.(scriptDays);
    onEditingChange?.(false);
  };

  const saveEdit = async () => {
    if (isGeneral || saving) return;
    setSaving(true);
    setError("");
    try {
      const payload = stripPastAvailability(availabilityDaysToObject(previewDays));
      const saved = await updateUserAvailability(selection, payload);
      const days = availabilityObjectToDays(
        stripPastAvailability(
          saved.days && typeof saved.days === "object" && !Array.isArray(saved.days) ? saved.days : {}
        )
      );
      setSavedByUser((prev) => ({ ...prev, [selection]: days }));
      onDaysChange?.(
        scriptDaysFromSavedAvailability({
          days,
          config,
          interviews,
        })
      );
      onEditingChange?.(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save availability.");
    } finally {
      setSaving(false);
    }
  };

  const text =
    !loaded && !isGeneral
      ? "Loading availability…"
      : activeDays.length === 0
        ? "No saved availability."
        : availabilityText;

  return (
    <div className="flex h-full min-h-0 flex-col p-px">
      <Card
        size="sm"
        className="flex h-full min-h-0 w-full flex-col gap-0 overflow-hidden pt-0"
      >
        <CardHeader className="flex h-12 shrink-0 flex-row items-center justify-between gap-2 rounded-t-xl border-b px-(--card-spacing) [.border-b]:pb-0">
          <CardTitle className="leading-none">Availability</CardTitle>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close availability panel"
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </CardHeader>

        <CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-0">
          <ScrollArea className="min-h-0 flex-1">
            <div className="flex flex-col gap-4 p-3">
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex min-w-0 items-center gap-1">
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex max-w-36 items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-xs font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50">
                        {isGeneral ? (
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted">
                            <Clock className="size-3" />
                          </span>
                        ) : (
                          <PersonAvatar name={selectedName} avatar={selectedPerson?.avatar} />
                        )}
                        <span className="truncate">{selectedName}</span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="max-h-72 min-w-44">
                        <DropdownMenuItem onClick={() => selectPerson(GENERAL_ID)}>
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted">
                            <Clock className="size-3" />
                          </span>
                          <span className="truncate">General</span>
                          {isGeneral ? <Check className="ml-auto size-3.5" /> : null}
                        </DropdownMenuItem>
                        {people.map((person) => (
                          <DropdownMenuItem
                            key={person.id}
                            onClick={() => selectPerson(person.id)}
                          >
                            <PersonAvatar name={person.name} avatar={person.avatar} />
                            <span className="truncate">{person.name}</span>
                            {selection === person.id ? (
                              <Check className="ml-auto size-3.5" />
                            ) : null}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <p className="shrink-0 text-xs text-muted-foreground">'s availability</p>
                  </div>
                  {isGeneral ? null : editing ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={saving}
                        onClick={cancelEdit}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        disabled={saving}
                        onClick={() => void saveEdit()}
                      >
                        Save
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={!loaded}
                      onClick={startEdit}
                    >
                      <Pencil />
                      Edit
                    </Button>
                  )}
                </div>
                {isGeneral ? (
                  <div className={`flex ${SECTION_HEIGHT} items-center justify-center`}>
                    <AvailabilityTimeClock
                      startMinutes={config.startMinutes}
                      endMinutes={config.endMinutes}
                      timezoneLabel={config.timezoneLabel}
                      onChange={(startMinutes, endMinutes) =>
                        patch({ startMinutes, endMinutes })
                      }
                    />
                  </div>
                ) : (
                  <pre className={`${SECTION_HEIGHT} min-h-0 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-2.5 font-mono text-xs leading-relaxed text-foreground [scrollbar-width:thin] [scrollbar-color:color-mix(in_oklab,var(--foreground)_35%,transparent)_transparent] [&::-webkit-scrollbar]:w-0.5 [&::-webkit-scrollbar]:h-0.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-foreground/35 [&::-webkit-scrollbar-track]:bg-transparent`}>
                    {text}
                  </pre>
                )}
              </div>

              {error ? <p className="text-xs text-destructive">{error}</p> : null}

              <div className="grid grid-cols-3 gap-2">
                <div className="min-w-0 space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Start step</Label>
                  <NativeSelect
                    size="sm"
                    className="w-full"
                    value={String(config.startStepMinutes)}
                    onChange={(e) =>
                      patch({
                        startStepMinutes: Number(e.target.value) as AvailabilityStartStep,
                      })
                    }
                  >
                    {START_STEP_OPTIONS.map((step) => (
                      <NativeSelectOption key={step} value={String(step)}>
                        {step}m
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Min duration</Label>
                  <NativeSelect
                    size="sm"
                    className="w-full"
                    value={String(config.minDurationMinutes)}
                    onChange={(e) =>
                      patch({
                        minDurationMinutes: Number(e.target.value) as AvailabilityMinDuration,
                      })
                    }
                  >
                    {MIN_DURATION_OPTIONS.map((dur) => (
                      <NativeSelectOption key={dur} value={String(dur)}>
                        {dur}m
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Timezone</Label>
                  <NativeSelect
                    size="sm"
                    className="w-full"
                    value={config.timezoneLabel}
                    onChange={(e) => patch({ timezoneLabel: e.target.value })}
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <NativeSelectOption key={tz} value={tz}>
                        {tz}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              </div>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Script
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={copied ? "Copied" : "Copy availability script"}
                    title={copied ? "Copied" : "Copy"}
                    onClick={() => void copyScript()}
                  >
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  </Button>
                </div>
                <pre className="whitespace-pre-wrap rounded-lg bg-muted/40 p-2.5 font-mono text-xs leading-relaxed text-foreground">
                  {isGeneral || activeDays.length > 0 ? script : "No availability."}
                </pre>
              </div>
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
}
