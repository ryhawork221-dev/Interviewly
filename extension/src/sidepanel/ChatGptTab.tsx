import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { WithHelp } from "./HelpTip";
import RelayListener from "./RelayListener";
import {
  AUTO_SCRIPT_PATH,
  findAutoScriptFrame,
  newFrameId,
  removeLocalFrame,
  upsertLocalFrame,
  type ChatGptFrameRecord,
} from "../chatgpt/frames";
import {
  gqlClaimNextPendingJobJson,
  gqlReleasePendingJobJson,
  gqlExtensionImportJobJson,
  gqlRelayPromptContent,
  gqlRelayPrompts,
} from "../graphql";
import {
  chatgptPageAddFrame,
  chatgptPageNewChat,
  chatgptPagePing,
  chatgptPageRemoveFrame,
  chatgptPageSubmitPrompt,
  ensureChatGptPageTab,
  waitForChatGptPagePort,
} from "../chatgpt/pageClient";
import { parseAndValidateResumeFromCode } from "../parseResumeJson";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pendingJobIdFromData(data: Record<string, unknown> | null | undefined): string | null {
  const id = data?._pendingJobId;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

function isChatGptUnusualActivityError(error: unknown, responseText = ""): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /unusual activity/i.test(`${msg}\n${responseText}`);
}

async function waitForFrameReady(frameId: string, attempts = 60): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    const ping = await chatgptPagePing(frameId).catch(() => null);
    if (ping?.ok) return;
    await sleep(500);
  }
  throw new Error("Auto script ChatGPT frame is not ready");
}

async function seedAutoFrame(frameId: string, master: string): Promise<void> {
  const tabId = await ensureChatGptPageTab({ activate: false, create: true });
  await chrome.runtime.sendMessage({ action: "chatgptPageKeepAlive", tabId }).catch(() => {});
  await waitForChatGptPagePort();

  const added = await chatgptPageAddFrame(frameId, AUTO_SCRIPT_PATH);
  if (!added.ok) throw new Error(added.error ?? "Failed to add auto script frame");

  await waitForFrameReady(frameId);
  await sleep(500);

  const seeded = await chatgptPageSubmitPrompt({
    frameId,
    prompt: master,
    timeoutMs: 240000,
    seedOnly: true,
  });
  if (!seeded.ok) throw new Error(seeded.error ?? "Failed to seed auto script master prompt");
}

async function refreshAutoChat(frameId: string, master: string): Promise<void> {
  const newChat = await chatgptPageNewChat({
    frameId,
    delayMsAfterCreate: 2000,
    timeoutMs: 120000,
  });
  if (!newChat.ok) throw new Error(newChat.error ?? "Failed to create new chat");
  await sleep(1000);
  const seeded = await chatgptPageSubmitPrompt({
    frameId,
    prompt: master,
    timeoutMs: 240000,
    seedOnly: true,
  });
  if (!seeded.ok) throw new Error(seeded.error ?? "Failed to re-seed master prompt");
}

export default function ChatGptTab() {
  const [autoPromptId, setAutoPromptId] = useState("");
  const [autoPromptOptions, setAutoPromptOptions] = useState<{ id: string; name: string }[]>([]);
  const [autoBatchSize, setAutoBatchSize] = useState("10");
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoStarting, setAutoStarting] = useState(false);
  const [autoProcessed, setAutoProcessed] = useState(0);
  const [autoRemaining, setAutoRemaining] = useState<number | null>(null);
  const [autoStatus, setAutoStatus] = useState("Idle");
  const [autoLastError, setAutoLastError] = useState("");
  const [autoLastCodePreview, setAutoLastCodePreview] = useState("");
  const [autoCurrentJsonPreview, setAutoCurrentJsonPreview] = useState("");
  const [autoFrameId, setAutoFrameId] = useState<string | null>(null);

  const autoRunningRef = useRef(false);
  const autoFrameIdRef = useRef<string | null>(null);
  const autoInitialPromptRef = useRef("");
  const claimedPendingJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    chrome.storage.local.get(["autoPromptId", "autoBatchSize"], (data) => {
      if (typeof data.autoPromptId === "string") setAutoPromptId(data.autoPromptId);
      if (typeof data.autoBatchSize === "string") setAutoBatchSize(data.autoBatchSize);
    });
  }, []);

  useEffect(() => {
    void gqlRelayPrompts()
      .then((options) => {
        setAutoPromptOptions(options);
        setAutoPromptId((current) => {
          if (current && options.some((option) => option.id === current)) return current;
          return options[0]?.id ?? "";
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    chrome.storage.local.set({
      autoPromptId,
      autoBatchSize,
    });
  }, [autoBatchSize, autoPromptId]);

  useEffect(() => {
    autoRunningRef.current = autoRunning;
  }, [autoRunning]);

  const cleanupAutoFrame = useCallback(async () => {
    const frameId = autoFrameIdRef.current;
    if (!frameId) return;
    await chatgptPageRemoveFrame(frameId).catch(() => {});
    await removeLocalFrame(frameId).catch(() => {});
    autoFrameIdRef.current = null;
    setAutoFrameId(null);
  }, []);

  const ensureAutoFrame = useCallback(
    async (promptId: string, promptName: string, master: string): Promise<string> => {
      const existing = await findAutoScriptFrame();
      const frameId = existing?.id ?? newFrameId();
      const record: ChatGptFrameRecord = {
        id: frameId,
        path: AUTO_SCRIPT_PATH,
        promptId,
        promptName,
        status: "starting",
        createdAt: existing?.createdAt ?? Date.now(),
      };

      await upsertLocalFrame(record);
      autoFrameIdRef.current = frameId;
      setAutoFrameId(frameId);

      const ping = await chatgptPagePing(frameId).catch(() => null);
      if (ping?.ok && ping.hasConversation) {
        await upsertLocalFrame({ ...record, status: "ready", error: undefined });
        return frameId;
      }

      await seedAutoFrame(frameId, master);
      await upsertLocalFrame({ ...record, status: "ready", error: undefined });
      return frameId;
    },
    []
  );

  /** Tear down the iframe (full chatgpt.com reload) and prepare a fresh seeded frame. */
  const reloadAutoFrame = useCallback(
    async (promptId: string, promptName: string, master: string): Promise<string> => {
      await cleanupAutoFrame();
      await sleep(1500);
      return ensureAutoFrame(promptId, promptName, master);
    },
    [cleanupAutoFrame, ensureAutoFrame]
  );

  const releaseClaimedPendingJob = useCallback(async () => {
    const id = claimedPendingJobIdRef.current;
    claimedPendingJobIdRef.current = null;
    if (!id) return;
    try {
      await gqlReleasePendingJobJson(id);
    } catch {
      /* already imported or released */
    }
  }, []);

  const toggleAutoRun = useCallback(async () => {
    if (autoRunningRef.current) {
      autoRunningRef.current = false;
      setAutoRunning(false);
      setAutoStarting(false);
      setAutoStatus("Stopping...");
      await releaseClaimedPendingJob();
      return;
    }

    if (!autoPromptId) {
      setAutoStatus("Select a prompt first.");
      return;
    }

    autoRunningRef.current = true;
    setAutoRunning(true);
    setAutoStarting(true);
    setAutoLastError("");
    setAutoStatus("Starting...");

    const promptName =
      autoPromptOptions.find((option) => option.id === autoPromptId)?.name ?? autoPromptId;

    try {
      const promptText = await gqlRelayPromptContent(autoPromptId);
      if (!promptText.trim()) throw new Error("Selected prompt is empty");
      autoInitialPromptRef.current = promptText;

      setAutoStatus("Opening ChatGPT page…");
      await ensureChatGptPageTab({ activate: false, create: true });
      await waitForChatGptPagePort();

      setAutoStatus("Preparing auto frame…");
      await ensureAutoFrame(autoPromptId, promptName, promptText);
    } catch (err) {
      autoRunningRef.current = false;
      setAutoRunning(false);
      setAutoStarting(false);
      setAutoStatus(err instanceof Error ? err.message : "Failed to start");
      await cleanupAutoFrame();
      return;
    }

    setAutoStarting(false);

    const batchSize = Math.max(1, Number.parseInt(autoBatchSize, 10) || 10);
    const pollMs = 3000;
    let processedInCurrentChat = 0;
    let frameId = autoFrameIdRef.current;

    while (autoRunningRef.current) {
      try {
        if (!frameId) {
          setAutoStatus("Preparing auto frame…");
          frameId = await ensureAutoFrame(
            autoPromptId,
            promptName,
            autoInitialPromptRef.current
          );
        }

        if (!autoRunningRef.current) break;

        setAutoStatus("Fetching next JSON...");
        const nextData = await gqlClaimNextPendingJobJson();

        setAutoRemaining(nextData.remaining ?? null);
        if (!nextData.data) {
          setAutoStatus("Waiting for jobs...");
          await sleep(pollMs);
          continue;
        }

        claimedPendingJobIdRef.current = pendingJobIdFromData(nextData.data);

        if (!autoRunningRef.current) {
          await releaseClaimedPendingJob();
          break;
        }

        if (processedInCurrentChat >= batchSize) {
          setAutoStatus("Creating new chat on chatgpt.html…");
          await refreshAutoChat(frameId, autoInitialPromptRef.current);
          processedInCurrentChat = 0;
        }

        const jsonText = JSON.stringify(nextData.data);
        setAutoCurrentJsonPreview(jsonText.slice(0, 300));
        setAutoStatus("Sending JSON to ChatGPT frame…");

        await upsertLocalFrame({
          id: frameId,
          path: AUTO_SCRIPT_PATH,
          promptId: autoPromptId,
          promptName,
          status: "busy",
          createdAt: Date.now(),
        });

        const submitRes = await chatgptPageSubmitPrompt({
          frameId,
          prompt: jsonText,
          timeoutMs: 240000,
        });

        if (!submitRes.ok) throw new Error(submitRes.error || "Failed to submit prompt.");

        const codeText = (submitRes.code || submitRes.text || "").trim();
        setAutoLastCodePreview(codeText.slice(0, 300));
        if (isChatGptUnusualActivityError(null, codeText)) {
          throw new Error("ChatGPT unusual activity detected. Please try again later.");
        }
        if (!codeText) {
          setAutoStatus("No resume returned, skipping import...");
          await releaseClaimedPendingJob();
          await sleep(500);
          continue;
        }

        const validated = parseAndValidateResumeFromCode(codeText);
        if ("error" in validated) {
          if (isChatGptUnusualActivityError(validated.error, codeText)) {
            throw new Error("ChatGPT unusual activity detected. Please try again later.");
          }
          setAutoLastError(validated.error);
          setAutoStatus(`Invalid resume · ${validated.error}`);
          await releaseClaimedPendingJob();
          await sleep(800);
          continue;
        }

        setAutoStatus("Saving application...");
        await gqlExtensionImportJobJson({
          data: nextData.data,
          resume: validated.resume,
        });
        claimedPendingJobIdRef.current = null;

        processedInCurrentChat += 1;
        setAutoProcessed((value) => value + 1);
        setAutoStatus(`Imported${nextData.filename ? ` · ${nextData.filename}` : ""}`);
        await upsertLocalFrame({
          id: frameId,
          path: AUTO_SCRIPT_PATH,
          promptId: autoPromptId,
          promptName,
          status: "ready",
          createdAt: Date.now(),
        });
      } catch (err) {
        await releaseClaimedPendingJob();
        if (!autoRunningRef.current) break;
        const message = err instanceof Error ? err.message : "Auto run failed";
        setAutoLastError(message);

        if (isChatGptUnusualActivityError(err)) {
          setAutoStatus("Unusual activity — reloading ChatGPT frame…");
          processedInCurrentChat = 0;
          try {
            frameId = await reloadAutoFrame(
              autoPromptId,
              promptName,
              autoInitialPromptRef.current
            );
            setAutoStatus("Frame reloaded — retrying…");
          } catch (reloadErr) {
            frameId = null;
            autoFrameIdRef.current = null;
            setAutoFrameId(null);
            setAutoLastError(
              reloadErr instanceof Error ? reloadErr.message : "Failed to reload frame"
            );
            setAutoStatus("Reload failed — retrying…");
            await sleep(pollMs);
          }
          continue;
        }

        setAutoStatus("Error - retrying...");
        frameId = null;
        autoFrameIdRef.current = null;
        setAutoFrameId(null);
        await sleep(pollMs);
      }
    }

    await releaseClaimedPendingJob();
    await cleanupAutoFrame();
    setAutoStatus("Stopped");
    autoRunningRef.current = false;
    setAutoRunning(false);
    setAutoStarting(false);
  }, [
    autoBatchSize,
    autoPromptId,
    autoPromptOptions,
    cleanupAutoFrame,
    ensureAutoFrame,
    releaseClaimedPendingJob,
    reloadAutoFrame,
  ]);

  return (
    <div className="space-y-3">
      <WithHelp help={<>Runs on the extension ChatGPT page (<code>chatgpt.html</code>) iframe — not a top-level chatgpt.com tab.</>}>
        <p className="text-xs font-semibold">Auto script</p>
      </WithHelp>
      <Field className="gap-1">
        <FieldLabel>New chat every N items</FieldLabel>
        <Input
          type="number"
          min={1}
          value={autoBatchSize}
          onChange={(e) => setAutoBatchSize(e.target.value)}
          disabled={autoRunning}
          className="h-7 text-xs"
        />
      </Field>
      <div className="flex items-center gap-2">
        <NativeSelect
          size="sm"
          className="min-w-0 flex-1"
          value={autoPromptId}
          onChange={(e) => setAutoPromptId(e.target.value)}
          disabled={autoRunning || autoPromptOptions.length === 0}
          title="Initial prompt for each new chat"
        >
          {autoPromptOptions.length === 0 ? (
            <NativeSelectOption value="">No prompts</NativeSelectOption>
          ) : (
            autoPromptOptions.map((option) => (
              <NativeSelectOption key={option.id} value={option.id}>
                {option.name}
              </NativeSelectOption>
            ))
          )}
        </NativeSelect>
        <Button
          type="button"
          size="sm"
          variant={autoRunning ? "default" : "secondary"}
          onClick={() => void toggleAutoRun()}
          disabled={autoStarting || (!autoRunning && !autoPromptId)}
          title={autoRunning ? "Click to stop" : "Start auto"}
        >
          {autoRunning ? (
            <>
              <Loader2Icon className="animate-spin" />
              Running...
            </>
          ) : (
            "Start auto"
          )}
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Status: {autoStatus}
        {autoFrameId ? ` · frame ${autoFrameId}` : ""}
      </p>
      <p className="text-[11px] text-muted-foreground">
        Processed: {autoProcessed} · Remaining: {autoRemaining ?? "-"}
      </p>
      {autoCurrentJsonPreview && (
        <p className="text-[10px] wrap-break-word text-muted-foreground">Current JSON: {autoCurrentJsonPreview}</p>
      )}
      {autoLastCodePreview && (
        <p className="text-[10px] wrap-break-word text-muted-foreground">Last code: {autoLastCodePreview}</p>
      )}
      {autoLastError && <FieldError>{autoLastError}</FieldError>}
      <Separator />
      <RelayListener />
    </div>
  );
}
