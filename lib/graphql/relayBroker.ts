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
  /** path -> number of active listener subscriptions */
  pathCounts: Map<string, number>;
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
    pathCounts: new Map(),
    answerBuffer: new Map(),
  };
}

// Cache on globalThis so the in-memory broker survives Next.js HMR / repeated
// module evaluation within the same long-running Node process.
const globalRef = globalThis as typeof globalThis & { __relayBroker?: RelayBroker };
const broker: RelayBroker = globalRef.__relayBroker ?? (globalRef.__relayBroker = createBroker());

/** Currently-listening paths (deduplicated, sorted). */
export function getActivePaths(): string[] {
  return [...broker.pathCounts.entries()]
    .filter(([, count]) => count > 0)
    .map(([path]) => path)
    .sort((a, b) => a.localeCompare(b));
}

function registerPath(path: string): void {
  broker.pathCounts.set(path, (broker.pathCounts.get(path) ?? 0) + 1);
}

function unregisterPath(path: string): void {
  const next = (broker.pathCounts.get(path) ?? 0) - 1;
  if (next <= 0) broker.pathCounts.delete(path);
  else broker.pathCounts.set(path, next);
}

export function publishJob(job: JobPrompt): void {
  broker.pubSub.publish("job", job.path, job);
}

/** Listener stream for a path. Registers the path while iterating. */
export async function* subscribeJobs(path: string): AsyncGenerator<JobPrompt> {
  registerPath(path);
  try {
    for await (const payload of broker.pubSub.subscribe("job", path)) {
      yield payload;
    }
  } finally {
    unregisterPath(path);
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
