import { randomUUID } from "crypto";
import { createPubSub } from "graphql-yoga";

export interface JobPrompt {
  trackId: string;
  applicationId: string;
  path: string;
  company: string;
  title: string;
  prompt: string;
  createdAt: string;
}

export interface AnswerResult {
  trackId: string;
  answer: string;
  createdAt: string;
}

type RelayPubSub = ReturnType<
  typeof createPubSub<{
    job: [path: string, payload: JobPrompt];
    answer: [trackId: string, payload: AnswerResult];
  }>
>;

interface RelayBroker {
  pubSub: RelayPubSub;
  /** path -> active listener subscription ids */
  pathListeners: Map<string, Set<string>>;
  /** trackId -> answer awaiting a (possibly not-yet-subscribed) sender */
  answerBuffer: Map<string, { answer: AnswerResult; expiresAt: number }>;
}

const ANSWER_TTL_MS = 5 * 60 * 1000;

function createBroker(): RelayBroker {
  return {
    pubSub: createPubSub<{
      job: [path: string, payload: JobPrompt];
      answer: [trackId: string, payload: AnswerResult];
    }>(),
    pathListeners: new Map(),
    answerBuffer: new Map(),
  };
}

// Cache on globalThis so the in-memory broker survives Next.js HMR / repeated
// module evaluation within the same long-running Node process.
const globalRef = globalThis as typeof globalThis & { __relayBroker?: RelayBroker };
const broker: RelayBroker = globalRef.__relayBroker ?? (globalRef.__relayBroker = createBroker());

/** Currently-listening paths (deduplicated, sorted). */
export function getActivePaths(): string[] {
  return [...broker.pathListeners.keys()].sort((a, b) => a.localeCompare(b));
}

function registerPath(path: string, listenerId: string): void {
  let listeners = broker.pathListeners.get(path);
  if (!listeners) {
    listeners = new Set();
    broker.pathListeners.set(path, listeners);
  }
  listeners.add(listenerId);
}

function unregisterPath(path: string, listenerId: string): void {
  const listeners = broker.pathListeners.get(path);
  if (!listeners) return;
  listeners.delete(listenerId);
  if (listeners.size === 0) broker.pathListeners.delete(path);
}

export function publishJob(job: JobPrompt): void {
  broker.pubSub.publish("job", job.path, job);
}

/** Listener stream for a path. Registers the path while iterating. */
export async function* subscribeJobs(path: string, signal?: AbortSignal): AsyncGenerator<JobPrompt> {
  const listenerId = randomUUID();
  registerPath(path, listenerId);

  const cleanup = () => unregisterPath(path, listenerId);
  signal?.addEventListener("abort", cleanup, { once: true });

  try {
    for await (const payload of broker.pubSub.subscribe("job", path)) {
      if (signal?.aborted) break;
      yield payload;
    }
  } finally {
    signal?.removeEventListener("abort", cleanup);
    cleanup();
  }
}

function pruneAnswers(): void {
  const now = Date.now();
  for (const [trackId, entry] of broker.answerBuffer) {
    if (entry.expiresAt <= now) broker.answerBuffer.delete(trackId);
  }
}

export function publishAnswer(answer: AnswerResult): void {
  pruneAnswers();
  // Buffer so a sender that subscribes slightly after the answer arrives still gets it.
  broker.answerBuffer.set(answer.trackId, { answer, expiresAt: Date.now() + ANSWER_TTL_MS });
  broker.pubSub.publish("answer", answer.trackId, answer);
}

/** Sender stream for a trackId. Yields the single answer, then completes. */
export async function* subscribeAnswer(trackId: string): AsyncGenerator<AnswerResult> {
  pruneAnswers();
  const buffered = broker.answerBuffer.get(trackId);
  if (buffered) {
    broker.answerBuffer.delete(trackId);
    yield buffered.answer;
    return;
  }
  for await (const payload of broker.pubSub.subscribe("answer", trackId)) {
    broker.answerBuffer.delete(trackId);
    yield payload;
    return;
  }
}
