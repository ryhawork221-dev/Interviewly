import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";

const RELAY_DIR = process.env.EXTENSION_RELAY_DIR || "data/extension-relay";
const PROMPT_FILE = "prompt-queue.json";

export interface RelayApplicationPayload {
  id: string;
  questions: string;
  company: string;
  title: string;
  description: string;
  profile: unknown;
  link: string | null;
  jobIndex: number | null;
  batchKey: string | null;
  createdAt: string;
  status: "pending" | "consumed";
  consumedAt: string | null;
}

/** @deprecated use questions — kept when reading old queue entries */
export interface RelayPromptMessage extends RelayApplicationPayload {
  prompt?: string;
}

interface RelayQueueFile {
  message: RelayPromptMessage | null;
}

function getRelayPath(): string {
  const dir = path.isAbsolute(RELAY_DIR) ? RELAY_DIR : path.join(process.cwd(), RELAY_DIR);
  return path.join(dir, PROMPT_FILE);
}

async function readQueue(): Promise<RelayQueueFile> {
  const filePath = getRelayPath();
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const data = JSON.parse(raw) as RelayQueueFile;
    if (!data || typeof data !== "object") return { message: null };
    return data;
  } catch {
    return { message: null };
  }
}

async function writeQueue(data: RelayQueueFile): Promise<void> {
  const filePath = getRelayPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

export async function publishRelayApplication(input: {
  questions: string;
  company?: string;
  title?: string;
  description?: string;
  profile?: unknown;
  link?: string | null;
  jobIndex?: number | null;
  batchKey?: string | null;
}): Promise<RelayApplicationPayload> {
  const message: RelayApplicationPayload = {
    id: randomUUID(),
    questions: input.questions.trim(),
    company: typeof input.company === "string" ? input.company.trim() : "",
    title: typeof input.title === "string" ? input.title.trim() : "",
    description: typeof input.description === "string" ? input.description.trim() : "",
    profile: input.profile ?? null,
    link: typeof input.link === "string" ? input.link.trim() : null,
    jobIndex: input.jobIndex ?? null,
    batchKey: input.batchKey ?? null,
    createdAt: new Date().toISOString(),
    status: "pending",
    consumedAt: null,
  };
  await writeQueue({ message });
  return message;
}

/** @deprecated use publishRelayApplication */
export async function publishRelayPrompt(input: {
  prompt: string;
  jobIndex?: number | null;
  batchKey?: string | null;
  company?: string | null;
}): Promise<RelayPromptMessage> {
  return publishRelayApplication({
    questions: input.prompt,
    company: input.company ?? "",
    jobIndex: input.jobIndex,
    batchKey: input.batchKey,
  });
}

function normalizeMessage(msg: RelayPromptMessage): RelayApplicationPayload {
  const questions =
    typeof msg.questions === "string" && msg.questions.trim()
      ? msg.questions.trim()
      : typeof msg.prompt === "string"
        ? msg.prompt.trim()
        : "";
  return {
    id: msg.id,
    questions,
    company: msg.company ?? "",
    title: msg.title ?? "",
    description: msg.description ?? "",
    profile: msg.profile ?? null,
    link: msg.link ?? null,
    jobIndex: msg.jobIndex ?? null,
    batchKey: msg.batchKey ?? null,
    createdAt: msg.createdAt,
    status: msg.status,
    consumedAt: msg.consumedAt,
  };
}

/** Returns pending message and marks it consumed (one consumer). */
export async function consumeRelayPrompt(): Promise<RelayApplicationPayload | null> {
  const queue = await readQueue();
  const msg = queue.message;
  if (!msg || msg.status !== "pending") return null;

  const consumed: RelayPromptMessage = {
    ...msg,
    status: "consumed",
    consumedAt: new Date().toISOString(),
  };
  await writeQueue({ message: consumed });
  return normalizeMessage(msg);
}

export async function peekRelayPrompt(): Promise<RelayApplicationPayload | null> {
  const queue = await readQueue();
  const msg = queue.message;
  if (!msg || msg.status !== "pending") return null;
  return normalizeMessage(msg);
}

export function buildApplicationQuestionsPrompt(payload: {
  company: string;
  title: string;
  description: string;
  profile: unknown;
  questions: string;
}): string {
  const profileText =
    payload.profile != null
      ? JSON.stringify(payload.profile, null, 2)
      : "(no profile data)";

  return [
    "Answer the following job application questions using the candidate profile and job context below.",
    "",
    "## Company",
    payload.company || "(unknown)",
    "",
    "## Job title",
    payload.title || "(unknown)",
    "",
    "## Job description",
    payload.description || "(none)",
    "",
    "## Candidate profile",
    profileText,
    "",
    "## Application questions",
    payload.questions,
  ].join("\n");
}
