/** Local ChatGPT frame registry (same-browser listeners on chatgpt.html). */

export const FRAMES_STORAGE_KEY = "chatGptFrames";

/** Reserved path for Auto script frame (not a server listen path). */
export const AUTO_SCRIPT_PATH = "__auto_script__";

export type ChatGptFrameRecord = {
  id: string;
  path: string;
  promptId: string;
  promptName: string;
  status: "starting" | "ready" | "busy" | "error";
  error?: string;
  createdAt: number;
};

export function isAutoScriptFrame(frame: { path: string }): boolean {
  return frame.path === AUTO_SCRIPT_PATH;
}

export function newFrameId(): string {
  return `frame-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function getLocalFrames(): Promise<ChatGptFrameRecord[]> {
  const data = await chrome.storage.local.get(FRAMES_STORAGE_KEY);
  const raw = data[FRAMES_STORAGE_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (row): row is ChatGptFrameRecord =>
      !!row &&
      typeof row === "object" &&
      typeof (row as ChatGptFrameRecord).id === "string" &&
      typeof (row as ChatGptFrameRecord).path === "string"
  );
}

export async function getListeningFrames(): Promise<ChatGptFrameRecord[]> {
  return (await getLocalFrames()).filter((f) => !isAutoScriptFrame(f));
}

export async function findAutoScriptFrame(): Promise<ChatGptFrameRecord | null> {
  return (await getLocalFrames()).find(isAutoScriptFrame) ?? null;
}

export async function setLocalFrames(frames: ChatGptFrameRecord[]): Promise<void> {
  await chrome.storage.local.set({ [FRAMES_STORAGE_KEY]: frames });
}

export async function upsertLocalFrame(frame: ChatGptFrameRecord): Promise<ChatGptFrameRecord[]> {
  const frames = await getLocalFrames();
  const idx = frames.findIndex((f) => f.id === frame.id);
  const next = [...frames];
  if (idx >= 0) next[idx] = frame;
  else next.push(frame);
  await setLocalFrames(next);
  return next;
}

export async function removeLocalFrame(frameId: string): Promise<ChatGptFrameRecord[]> {
  const next = (await getLocalFrames()).filter((f) => f.id !== frameId);
  await setLocalFrames(next);
  return next;
}

export type QaPathOption = {
  path: string;
  /** True when this browser has a chatgpt.html frame for the path. */
  local: boolean;
};

/** Merge server listening paths with local frames; mark same-browser paths. */
export async function getQaPathOptions(serverPaths: string[]): Promise<QaPathOption[]> {
  const frames = await getListeningFrames();
  const localPaths = new Set(frames.map((f) => f.path.trim()).filter(Boolean));
  const all = new Set<string>();
  for (const p of serverPaths) {
    const t = p.trim();
    if (t) all.add(t);
  }
  for (const p of localPaths) all.add(p);
  return [...all]
    .sort((a, b) => a.localeCompare(b))
    .map((path) => ({ path, local: localPaths.has(path) }));
}

export function formatQaPathLabel(option: QaPathOption): string {
  return option.local ? `${option.path} (local)` : option.path;
}
