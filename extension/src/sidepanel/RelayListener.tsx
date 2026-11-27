import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field, FieldLabel } from "@/components/ui/field";
import { WithHelp } from "./HelpTip";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  gqlRelayPromptContent,
  gqlRelayPrompts,
  gqlSubmitApplicationAnswer,
  subscribeJobPrompts,
  type RelayJobPrompt,
} from "../graphql";
import {
  FRAMES_STORAGE_KEY,
  type ChatGptFrameRecord,
  getListeningFrames,
  newFrameId,
  removeLocalFrame,
  upsertLocalFrame,
} from "../chatgpt/frames";
import {
  LISTENING_KEY,
  chatgptPageAddFrame,
  chatgptPageNewChat,
  chatgptPagePing,
  chatgptPageRemoveFrame,
  chatgptPageSubmitPrompt,
  ensureChatGptPageTab,
  extractChatGptAnswer,
  waitForChatGptPagePort,
} from "../chatgpt/pageClient";

const PATH_KEY = "relayListeningPath";
const PROMPT_KEY = "relayListeningPromptId";
/** Rotate to a fresh ChatGPT chat after this many job prompts in the current conversation. */
const NEW_CHAT_EVERY_PROMPTS = 30;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isFrameConnectionError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /did not load|not mounted|not ready|not connected|not responding|not open|timed out|Frame .* did not/i.test(
    msg
  );
}

function isSendButtonError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /Send button not available/i.test(msg);
}

function isRecoverableSubmitError(error: unknown): boolean {
  return isFrameConnectionError(error) || isSendButtonError(error);
}

async function waitForFrameReady(frameId: string, attempts = 60): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    const ping = await chatgptPagePing(frameId).catch(() => null);
    if (ping?.ok) return;
    await sleep(500);
  }
  throw new Error("ChatGPT frame iframe is not ready");
}

async function submitMasterPrompt(frameId: string, master: string): Promise<void> {
  const res = await chatgptPageSubmitPrompt({
    frameId,
    prompt: master,
    delayMsBeforePoll: 400,
    delayMsAfterDone: 200,
    timeoutMs: 240000,
    seedOnly: true,
  });
  if (!res.ok) throw new Error(res.error ?? "Failed to seed master prompt");
}

/**
 * Fresh iframe loads chatgpt.com as a new chat — seed master with submitPrompt.
 * (Ctrl+Shift+O new-chat shortcut is unreliable inside iframes.)
 */
async function seedFrame(frameId: string, path: string, master: string): Promise<void> {
  const tabId = await ensureChatGptPageTab({ activate: false, create: true });
  await chrome.runtime.sendMessage({ action: "chatgptPageKeepAlive", tabId }).catch(() => {});
  await waitForChatGptPagePort();

  const added = await chatgptPageAddFrame(frameId, path);
  if (!added.ok) throw new Error(added.error ?? "Failed to add ChatGPT frame");

  await waitForFrameReady(frameId);
  await sleep(500);
  await submitMasterPrompt(frameId, master);
}

async function submitOnFrame(
  frameId: string,
  prompt: string
): Promise<{ ok?: boolean; code?: string; text?: string; error?: string }> {
  const started = Date.now();
  console.log("[relay] submit:start", { frameId, chars: prompt.length });
  try {
    const result = await chatgptPageSubmitPrompt({
      frameId,
      prompt,
      delayMsBeforePoll: 400,
      delayMsAfterDone: 400,
      timeoutMs: 240000,
    });
    console.log("[relay] submit:done", {
      frameId,
      ok: result.ok,
      error: result.error,
      ms: Date.now() - started,
    });
    return result;
  } catch (error) {
    console.warn("[relay] submit:fail", { frameId, error, ms: Date.now() - started });
    throw error;
  }
}

async function refreshChatWithMaster(frameId: string, master: string): Promise<void> {
  const newChat = await chatgptPageNewChat({
    frameId,
    delayMsAfterCreate: 2000,
    timeoutMs: 120000,
  });
  if (!newChat.ok) throw new Error(newChat.error ?? "Failed to create new chat");
  await sleep(1000);
  await submitMasterPrompt(frameId, master);
}

/**
 * After browser/page reopen: ensure iframe exists, and re-seed master when the
 * chat is empty or the frame is unreachable.
 */
async function reconnectFrame(
  frame: ChatGptFrameRecord,
  master: string
): Promise<"ready" | "seeded"> {
  await waitForChatGptPagePort();

  const ping = await chatgptPagePing(frame.id).catch(() => null);
  if (ping?.ok && ping.hasConversation) {
    return "ready";
  }

  if (ping?.ok && !ping.hasConversation) {
    await sleep(1000);
    await submitMasterPrompt(frame.id, master);
    return "seeded";
  }

  await seedFrame(frame.id, frame.path, master);
  return "seeded";
}

function frameStatusClass(status: string): string {
  if (status === "ready") return "border-transparent bg-emerald-500/15 text-emerald-800";
  if (status === "error") return "border-transparent bg-destructive/10 text-destructive";
  if (status === "starting" || status === "busy") return "border-transparent bg-blue-500/15 text-blue-800";
  return "";
}

export default function RelayListener() {
  const [path, setPath] = useState("");
  const [promptId, setPromptId] = useState("");
  const [promptOptions, setPromptOptions] = useState<{ id: string; name: string }[]>([]);
  const [frames, setFrames] = useState<ChatGptFrameRecord[]>([]);
  const [status, setStatus] = useState("Off — select a prompt, enter a path, and click Listen");
  const [adding, setAdding] = useState(false);
  const [promptCounts, setPromptCounts] = useState<Record<string, number>>({});

  const framesRef = useRef<ChatGptFrameRecord[]>([]);
  const mastersRef = useRef<Map<string, string>>(new Map());
  const unsubsRef = useRef<Map<string, () => void>>(new Map());
  const queuesRef = useRef<Map<string, Promise<void>>>(new Map());
  const resubscribeTimersRef = useRef<Map<string, number>>(new Map());
  const promptCountsRef = useRef<Map<string, number>>(new Map());
  const restoringRef = useRef(false);
  const restoreDoneRef = useRef(false);

  const setPromptCount = useCallback((frameId: string, count: number) => {
    promptCountsRef.current.set(frameId, count);
    setPromptCounts((prev) => (prev[frameId] === count ? prev : { ...prev, [frameId]: count }));
  }, []);

  const refreshFrames = useCallback(async () => {
    const list = await getListeningFrames();
    framesRef.current = list;
    setFrames(list);
    const listening = list.length > 0;
    await chrome.storage.local.set({
      [LISTENING_KEY]: listening,
    });
    return list;
  }, []);

  const loadMasterForFrame = useCallback(async (frame: ChatGptFrameRecord): Promise<string> => {
    const cached = mastersRef.current.get(frame.id);
    if (cached?.trim()) return cached;
    if (!frame.promptId) throw new Error(`Frame ${frame.path} has no prompt id to restore`);
    const master = await gqlRelayPromptContent(frame.promptId);
    if (!master.trim()) throw new Error(`Prompt for "${frame.path}" is empty`);
    mastersRef.current.set(frame.id, master);
    return master;
  }, []);

  useEffect(() => {
    void refreshFrames().then((list) => {
      // Nothing to restore on a fresh panel — don't treat a later Listen as restore.
      if (list.length === 0) restoreDoneRef.current = true;
    });
    const onChanged = (
      changes: { [key: string]: chrome.storage.StorageChange },
      area: string
    ) => {
      if (area === "local" && changes[FRAMES_STORAGE_KEY]) void refreshFrames();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [refreshFrames]);

  useEffect(() => {
    void gqlRelayPrompts()
      .then((options) => {
        setPromptOptions(options);
        chrome.storage.local.get([PATH_KEY, PROMPT_KEY], (data) => {
          if (typeof data[PATH_KEY] === "string") setPath(data[PATH_KEY]);
          const savedId = typeof data[PROMPT_KEY] === "string" ? data[PROMPT_KEY] : "";
          if (savedId && options.some((o) => o.id === savedId)) setPromptId(savedId);
          else if (options.length > 0) setPromptId(options[0]!.id);
        });
      })
      .catch(() => {
        chrome.storage.local.get([PATH_KEY, PROMPT_KEY], (data) => {
          if (typeof data[PATH_KEY] === "string") setPath(data[PATH_KEY]);
          if (typeof data[PROMPT_KEY] === "string") setPromptId(data[PROMPT_KEY]);
        });
      });
  }, []);

  const ensureFrameConnected = useCallback(
    async (frame: ChatGptFrameRecord): Promise<void> => {
      const master = await loadMasterForFrame(frame);
      const ping = await chatgptPagePing(frame.id).catch(() => null);
      if (ping?.ok && ping.hasConversation) return;

      await upsertLocalFrame({ ...frame, status: "starting", error: undefined });
      const result = await reconnectFrame(frame, master);
      await upsertLocalFrame({ ...frame, status: "ready", error: undefined });
      if (result === "seeded") {
        setPromptCount(frame.id, 0);
        setStatus(`Re-seeded master on "${frame.path}" — listening…`);
      }
    },
    [loadMasterForFrame, setPromptCount]
  );

  const startNewChat = useCallback(
    async (frame: ChatGptFrameRecord) => {
      const master = await loadMasterForFrame(frame);
      await refreshChatWithMaster(frame.id, master);
      setPromptCount(frame.id, 0);
    },
    [loadMasterForFrame, setPromptCount]
  );

  const runPromptOnFrame = useCallback(
    async (frame: ChatGptFrameRecord, prompt: string) => {
      const tryOnce = async () => {
        const connectedStarted = Date.now();
        await ensureFrameConnected(frame);
        console.log("[relay] connected", { frameId: frame.id, ms: Date.now() - connectedStarted });

        const used = promptCountsRef.current.get(frame.id) ?? 0;
        if (used >= NEW_CHAT_EVERY_PROMPTS) {
          setStatus(`Reached ${NEW_CHAT_EVERY_PROMPTS} prompts on ${frame.path} — starting a new chat…`);
          await startNewChat(frame);
        }

        let result = await submitOnFrame(frame.id, prompt);
        if (!result.ok) throw new Error(result.error ?? "ChatGPT submit failed");
        setPromptCount(frame.id, (promptCountsRef.current.get(frame.id) ?? 0) + 1);
        let extracted = extractChatGptAnswer(result);

        if (!extracted.valid) {
          setStatus(`Output was not JSON on ${frame.path} — starting a new chat…`);
          await startNewChat(frame);
          result = await submitOnFrame(frame.id, prompt);
          if (!result.ok) throw new Error(result.error ?? "ChatGPT submit failed");
          setPromptCount(frame.id, (promptCountsRef.current.get(frame.id) ?? 0) + 1);
          extracted = extractChatGptAnswer(result);
        }
        return extracted;
      };

      try {
        return await tryOnce();
      } catch (err) {
        if (!isRecoverableSubmitError(err)) throw err;
        const sendBtn = isSendButtonError(err);
        setStatus(
          sendBtn
            ? `Send failed on ${frame.path} — refreshing chat…`
            : `Connection lost on ${frame.path} — reseeding…`
        );
        mastersRef.current.delete(frame.id);
        if (sendBtn) {
          await startNewChat(frame);
        } else {
          await seedFrame(frame.id, frame.path, await loadMasterForFrame(frame));
          setPromptCount(frame.id, 0);
        }
        return tryOnce();
      }
    },
    [ensureFrameConnected, loadMasterForFrame, setPromptCount, startNewChat]
  );

  const enqueueForFrame = useCallback((frameId: string, task: () => Promise<void>) => {
    const prev = queuesRef.current.get(frameId) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(task);
    queuesRef.current.set(
      frameId,
      next.then(
        () => undefined,
        () => undefined
      )
    );
    return next;
  }, []);

  const handleJob = useCallback(
    async (frame: ChatGptFrameRecord, job: RelayJobPrompt) => {
      const started = Date.now();
      console.log("[relay] job:start", {
        path: frame.path,
        frameId: frame.id,
        company: job.company,
        chars: job.prompt.length,
      });
      setStatus(`Answering ${job.company || "job"} on ${frame.path}…`);
      await upsertLocalFrame({ ...frame, status: "busy", error: undefined });
      try {
        const { valid, answer } = await runPromptOnFrame(frame, job.prompt);
        await gqlSubmitApplicationAnswer(job.trackId, valid ? answer : "");
        await upsertLocalFrame({ ...frame, status: "ready", error: undefined });
        console.log("[relay] job:done", {
          path: frame.path,
          valid,
          answerChars: answer.length,
          ms: Date.now() - started,
        });
        setStatus(
          valid
            ? `Answered ${job.company || "job"} on ${frame.path} — listening…`
            : `No valid answer for ${job.company || "job"} — listening…`
        );
      } catch (e) {
        const error = e instanceof Error ? e.message : "Answer failed";
        console.warn("[relay] job:fail", { path: frame.path, error, ms: Date.now() - started });
        await upsertLocalFrame({ ...frame, status: "error", error });
        setStatus(`${error} — listening…`);
      }
    },
    [runPromptOnFrame]
  );

  const stopFrame = useCallback(
    async (frameId: string) => {
      const timer = resubscribeTimersRef.current.get(frameId);
      if (timer) {
        clearTimeout(timer);
        resubscribeTimersRef.current.delete(frameId);
      }
      unsubsRef.current.get(frameId)?.();
      unsubsRef.current.delete(frameId);
      mastersRef.current.delete(frameId);
      queuesRef.current.delete(frameId);
      promptCountsRef.current.delete(frameId);
      setPromptCounts((prev) => {
        if (!(frameId in prev)) return prev;
        const { [frameId]: _removed, ...rest } = prev;
        return rest;
      });

      await chatgptPageRemoveFrame(frameId).catch(() => {});
      await removeLocalFrame(frameId);
      await refreshFrames();

      const remaining = await getListeningFrames();
      setStatus(
        remaining.length
          ? `Stopped frame — ${remaining.length} still listening`
          : "Off — select a prompt, enter a path, and click Listen"
      );
      if (remaining.length === 0) {
        void chrome.runtime.sendMessage({ action: "chatgptPageReleaseKeepAlive" }).catch(() => {});
      }
    },
    [refreshFrames]
  );

  const subscribeFrame = useCallback(
    (frame: ChatGptFrameRecord) => {
      const start = () => {
        unsubsRef.current.get(frame.id)?.();
        const unsub = subscribeJobPrompts(frame.path, {
          next: (job) => {
            const current = framesRef.current.find((f) => f.id === frame.id);
            if (!current) return;
            void enqueueForFrame(frame.id, () => handleJob(current, job));
          },
          error: () => {
            if (!framesRef.current.some((f) => f.id === frame.id)) return;
            setStatus(`Connection dropped on ${frame.path} — reconnecting…`);
            const t = window.setTimeout(start, 2000);
            resubscribeTimersRef.current.set(frame.id, t);
          },
          complete: () => {
            if (!framesRef.current.some((f) => f.id === frame.id)) return;
            const t = window.setTimeout(start, 2000);
            resubscribeTimersRef.current.set(frame.id, t);
          },
        });
        unsubsRef.current.set(frame.id, unsub);
      };
      start();
    },
    [enqueueForFrame, handleJob]
  );

  // Restore frames after browser/side-panel reopen: reopen page + reseed if needed.
  // Key by frame ids only so status upserts during restore don't abort the run.
  const frameIdsKey = frames
    .map((f) => f.id)
    .sort()
    .join(",");

  useEffect(() => {
    if (adding) return;
    if (restoreDoneRef.current || restoringRef.current) return;
    if (!frameIdsKey) return;

    restoringRef.current = true;
    const snapshot = framesRef.current.filter((f) => frameIdsKey.split(",").includes(f.id));

    void (async () => {
      setStatus(`Restoring ${snapshot.length} ChatGPT frame${snapshot.length === 1 ? "" : "s"}…`);
      try {
        await waitForChatGptPagePort();
        for (const frame of snapshot) {
          try {
            await ensureFrameConnected(frame);
            if (!unsubsRef.current.has(frame.id) && frame.path.trim()) {
              subscribeFrame(frame);
            }
          } catch (e) {
            const error = e instanceof Error ? e.message : "Restore failed";
            await upsertLocalFrame({ ...frame, status: "error", error });
            setStatus(`Restore failed on ${frame.path}: ${error}`);
          }
        }
        restoreDoneRef.current = true;
        const list = await getListeningFrames();
        const ready = list.filter((f) => f.status === "ready").length;
        setStatus(
          ready
            ? `Restored ${ready} frame${ready === 1 ? "" : "s"} — listening…`
            : "Restore finished with errors — check frames"
        );
        await refreshFrames();
      } catch (e) {
        setStatus(e instanceof Error ? e.message : "Failed to restore ChatGPT frames");
      } finally {
        restoringRef.current = false;
      }
    })();
  }, [adding, frameIdsKey, ensureFrameConnected, subscribeFrame, refreshFrames]);

  // Re-bind subscriptions when frames list changes (e.g. panel remount).
  useEffect(() => {
    for (const frame of frames) {
      if (unsubsRef.current.has(frame.id)) continue;
      if (!frame.path.trim()) continue;
      // Wait for restore to finish first so we don't answer before master is seeded.
      if (!restoreDoneRef.current && frames.length > 0) continue;
      subscribeFrame(frame);
    }
  }, [frames, subscribeFrame]);

  useEffect(() => {
    return () => {
      for (const timer of resubscribeTimersRef.current.values()) clearTimeout(timer);
      resubscribeTimersRef.current.clear();
      for (const unsub of unsubsRef.current.values()) unsub();
      unsubsRef.current.clear();
    };
  }, []);

  const addListen = useCallback(async () => {
    const activePath = path.trim();
    if (!promptId) {
      setStatus("Select a prompt first.");
      return;
    }
    if (!activePath) {
      setStatus("Enter a listening path first.");
      return;
    }
    if (framesRef.current.some((f) => f.path === activePath)) {
      setStatus(`Already listening on "${activePath}".`);
      return;
    }

    setAdding(true);
    setStatus(`Starting frame for "${activePath}"…`);
    try {
      const master = await gqlRelayPromptContent(promptId);
      if (!master.trim()) throw new Error("Selected prompt is empty");

      const promptName = promptOptions.find((o) => o.id === promptId)?.name ?? promptId;
      const frameId = newFrameId();
      const record: ChatGptFrameRecord = {
        id: frameId,
        path: activePath,
        promptId,
        promptName,
        status: "starting",
        createdAt: Date.now(),
      };

      mastersRef.current.set(frameId, master);
      await upsertLocalFrame(record);
      await chrome.storage.local.set({
        [PATH_KEY]: activePath,
        [PROMPT_KEY]: promptId,
      });

      await seedFrame(frameId, activePath, master);
      await upsertLocalFrame({ ...record, status: "ready" });
      await refreshFrames();
      restoreDoneRef.current = true;
      subscribeFrame({ ...record, status: "ready" });

      setStatus(`Listening on "${activePath}" — frame added`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Failed to start listening");
    } finally {
      setAdding(false);
    }
  }, [path, promptId, promptOptions, refreshFrames, subscribeFrame]);

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <WithHelp help={<>Opens a ChatGPT frame on the extension page and answers Apply / Bot questions for that path. Paths appear as <strong>(local)</strong> in Apply batch.</>}>
          <p className="text-xs font-semibold">Listen path</p>
        </WithHelp>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={adding}
          title="Open the Interviewly ChatGPT frames page"
          onClick={() => void ensureChatGptPageTab({ activate: true, create: true })}
        >
          <ExternalLinkIcon />
          Open page
        </Button>
      </div>

      <Field className="gap-1">
        <WithHelp help="Seeded into each new ChatGPT frame before listening.">
          <FieldLabel htmlFor="relay-prompt">Master prompt</FieldLabel>
        </WithHelp>
        <NativeSelect
          id="relay-prompt"
          size="sm"
          className="w-full"
          value={promptId}
          onChange={(e) => setPromptId(e.target.value)}
          disabled={adding || promptOptions.length === 0}
        >
          {promptOptions.length === 0 ? (
            <NativeSelectOption value="">No prompts</NativeSelectOption>
          ) : (
            promptOptions.map((option) => (
              <NativeSelectOption key={option.id} value={option.id}>
                {option.name}
              </NativeSelectOption>
            ))
          )}
        </NativeSelect>
      </Field>

      <Field className="gap-1">
        <WithHelp help="Server path this browser frame will answer.">
          <FieldLabel htmlFor="relay-path">Listening path</FieldLabel>
        </WithHelp>
        <div className="flex items-center gap-2">
          <Input
            id="relay-path"
            type="text"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="e.g. qa0"
            disabled={adding}
            className="h-7 min-w-0 flex-1 text-xs"
          />
          <Button
            type="button"
            size="sm"
            onClick={() => void addListen()}
            disabled={adding || !promptId || !path.trim()}
            title="Add a ChatGPT frame and register this path"
          >
            {adding ? "Starting…" : "Listen"}
          </Button>
        </div>
      </Field>

      <Card size="sm" className="gap-0 py-0">
        <CardHeader className="flex flex-row items-center justify-between border-b py-2">
          <CardTitle className="text-xs">Running frames</CardTitle>
          <Badge variant="secondary">{frames.length}</Badge>
        </CardHeader>
        <CardContent className="px-0">
          {frames.length === 0 ? (
            <p className="px-3 py-2.5 text-[11px] text-muted-foreground">
              No frames yet. Choose a prompt, enter a path, and click Listen.
            </p>
          ) : (
            <ul className="divide-y">
              {frames.map((frame) => (
                <li key={frame.id} className="flex items-start gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold">{frame.path}</span>
                      <Badge variant="outline" className={cn("h-4 px-1.5 text-[10px]", frameStatusClass(frame.status))}>
                        {frame.status}
                      </Badge>
                    </div>
                    <div className="truncate text-[10px] text-muted-foreground">
                      {frame.promptName || frame.promptId}
                      {" · "}
                      {promptCounts[frame.id] ?? 0}/{NEW_CHAT_EVERY_PROMPTS} this chat
                    </div>
                    {frame.error ? <div className="text-[10px] text-destructive">{frame.error}</div> : null}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => void stopFrame(frame.id)}
                  >
                    Stop
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className={cn("text-[11px] leading-snug text-muted-foreground", frames.length && "text-primary")}>
        {status}
      </p>
    </div>
  );
}
