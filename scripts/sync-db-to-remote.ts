/**
 * Sync localhost MongoDB → remote (server) MongoDB.
 *
 * Fast path: change stream starts immediately; reconcile runs in background (incremental + bulkWrite).
 *
 * Usage: npm run db:sync-remote
 *
 * Env:
 *   MONGODB_URI / MONGODB_REMOTE_URI / MONGODB_DB_NAME
 *   SYNC_STARTUP_RECONCILE  — skip | background (default) | blocking
 *   SYNC_RECONCILE_MODE     — incremental (default) | full
 *   SYNC_BATCH_SIZE         — bulkWrite batch size (default 500)
 *   SYNC_RECONCILE_MS       — periodic reconcile interval (default 300000, 0 = off)
 *   SYNC_RETRY_MS           — queue drain interval when remote down (default 5000)
 *   SYNC_POLL_MS            — poll local changes when change streams unavailable (default 10000)
 *   SYNC_VERBOSE            — log each live sync (default false)
 *
 * Change streams require a replica set. Standalone MongoDB uses SYNC_POLL_MS instead.
 */
import "dotenv/config";
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import {
  MongoClient,
  type AnyBulkWriteOperation,
  type ChangeStreamDocument,
  type ChangeStreamInsertDocument,
  type ChangeStreamUpdateDocument,
  type ChangeStreamReplaceDocument,
  type ChangeStreamDeleteDocument,
  type Db,
  type Document,
  type Collection,
} from "mongodb";
import { EJSON } from "bson";
import { collections } from "../lib/db";

const LOCAL_URI = process.env.MONGODB_URI;
const REMOTE_URI = process.env.MONGODB_REMOTE_URI;
const DB_NAME = process.env.MONGODB_DB_NAME;
const STATE_PATH =
  process.env.SYNC_STATE_PATH ||
  path.join(process.cwd(), "data", "mongodb-sync-state.json");
const SYNC_DELETE_ORPHANS = process.env.SYNC_DELETE_ORPHANS === "true";
const SYNC_RECONCILE_MS = Number(process.env.SYNC_RECONCILE_MS ?? 300_000);
const SYNC_RETRY_MS = Number(process.env.SYNC_RETRY_MS ?? 5_000);
const SYNC_POLL_MS = Number(process.env.SYNC_POLL_MS ?? 10_000);
const CHANGE_STREAM_UNSUPPORTED = 40573;
const SYNC_BATCH_SIZE = Math.max(1, Number(process.env.SYNC_BATCH_SIZE ?? 500));
const SYNC_STARTUP_RECONCILE = (process.env.SYNC_STARTUP_RECONCILE ?? "background").toLowerCase();
const SYNC_RECONCILE_MODE = (process.env.SYNC_RECONCILE_MODE ?? "incremental").toLowerCase();
const SYNC_VERBOSE = process.env.SYNC_VERBOSE === "true";

const DEFAULT_COLLECTIONS: string[] = Object.values(collections);

type SyncOp =
  | { op: "insert"; collection: string; document: Document }
  | { op: "replace"; collection: string; document: Document }
  | { op: "update"; collection: string; document: Document }
  | { op: "delete"; collection: string; documentId: unknown };

type SyncState = {
  resumeToken?: unknown;
  pending: Array<{ id: string; enqueuedAt: string; syncOp: SyncOp }>;
  lastReconcileAt?: string;
  lastRemoteOkAt?: string;
  /** Watermark for standalone poll fallback (ISO date). */
  lastPollAt?: string;
};

function parseCollectionList(): string[] {
  const raw = process.env.SYNC_COLLECTIONS?.trim();
  if (!raw) return DEFAULT_COLLECTIONS;
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

function resolveDbName(uri: string): string | undefined {
  if (DB_NAME) return DB_NAME;
  try {
    const u = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, "http://"));
    const name = u.pathname.replace(/^\//, "").split("/")[0];
    return name || undefined;
  } catch {
    return undefined;
  }
}

function getDb(client: MongoClient, uri: string): Db {
  const name = resolveDbName(uri);
  return name ? client.db(name) : client.db();
}

function docUpdatedMs(doc: Document): number | null {
  const u = doc.updatedAt;
  if (u instanceof Date) return u.getTime();
  if (typeof u === "string") {
    const t = Date.parse(u);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

async function loadState(): Promise<SyncState> {
  try {
    const raw = await fs.readFile(STATE_PATH, "utf8");
    return EJSON.parse(raw) as SyncState;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      return { pending: [] };
    }
    throw e;
  }
}

async function saveState(state: SyncState): Promise<void> {
  await fs.mkdir(path.dirname(STATE_PATH), { recursive: true });
  await fs.writeFile(STATE_PATH, EJSON.stringify(state, { relaxed: false }, 2), "utf8");
}

async function localSupportsChangeStreams(localDb: Db): Promise<boolean> {
  try {
    const hello = await localDb.admin().command({ hello: 1 });
    return Boolean(hello.setName);
  } catch {
    return false;
  }
}

function isChangeStreamUnsupportedError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: number }).code === CHANGE_STREAM_UNSUPPORTED
  );
}

async function pollLocalChanges(
  localDb: Db,
  remoteDb: Db,
  collectionNames: string[],
  state: SyncState
): Promise<number> {
  const since = state.lastPollAt ? new Date(state.lastPollAt) : new Date(0);
  const pollStarted = new Date();
  let touched = 0;

  for (const name of collectionNames) {
    const localCol = localDb.collection(name);
    const remoteCol = remoteDb.collection(name);
    const batch: AnyBulkWriteOperation<Document>[] = [];

    const cursor = localCol.find({
      $or: [{ updatedAt: { $gte: since } }, { createdAt: { $gte: since } }],
    });

    for await (const doc of cursor) {
      batch.push({
        replaceOne: {
          filter: { _id: doc._id },
          replacement: doc,
          upsert: true,
        },
      });
      if (batch.length >= SYNC_BATCH_SIZE) {
        const stats = { upserted: 0 };
        await flushBulk(remoteCol, batch, stats);
        touched += stats.upserted;
      }
    }

    const stats = { upserted: 0 };
    await flushBulk(remoteCol, batch, stats);
    touched += stats.upserted;
  }

  state.lastPollAt = pollStarted.toISOString();
  return touched;
}

async function pingRemote(client: MongoClient): Promise<boolean> {
  try {
    await client.db("admin").command({ ping: 1 }, { timeoutMS: 8_000 });
    return true;
  } catch {
    return false;
  }
}

async function flushBulk(
  remoteCol: Collection,
  batch: AnyBulkWriteOperation<Document>[],
  stats: { upserted: number }
): Promise<void> {
  if (batch.length === 0) return;
  const result = await remoteCol.bulkWrite(batch, { ordered: false });
  stats.upserted +=
    (result.upsertedCount ?? 0) + (result.modifiedCount ?? 0) + (result.matchedCount ?? 0);
  batch.length = 0;
}

async function reconcileCollectionIncremental(
  localCol: Collection,
  remoteCol: Collection,
  stats: { upserted: number; deleted: number }
): Promise<void> {
  const remoteMeta = new Map<string, number | null>();
  await remoteCol
    .find({}, { projection: { _id: 1, updatedAt: 1 } })
    .forEach((doc) => {
      remoteMeta.set(EJSON.stringify(doc._id), docUpdatedMs(doc));
    });

  const localIds = new Set<string>();
  const batch: AnyBulkWriteOperation<Document>[] = [];

  for await (const doc of localCol.find({})) {
    const idKey = EJSON.stringify(doc._id);
    localIds.add(idKey);
    const remoteTs = remoteMeta.get(idKey);
    const localTs = docUpdatedMs(doc);

    const needsSync =
      remoteTs === undefined ||
      (localTs !== null && (remoteTs === null || localTs > remoteTs));

    if (needsSync) {
      batch.push({
        replaceOne: {
          filter: { _id: doc._id },
          replacement: doc,
          upsert: true,
        },
      });
      if (batch.length >= SYNC_BATCH_SIZE) {
        await flushBulk(remoteCol, batch, stats);
      }
    }
  }
  await flushBulk(remoteCol, batch, stats);

  if (SYNC_DELETE_ORPHANS) {
    const orphanBatch: AnyBulkWriteOperation<Document>[] = [];
    for await (const doc of remoteCol.find({}, { projection: { _id: 1 } })) {
      if (!localIds.has(EJSON.stringify(doc._id))) {
        orphanBatch.push({ deleteOne: { filter: { _id: doc._id } } });
        if (orphanBatch.length >= SYNC_BATCH_SIZE) {
          const result = await remoteCol.bulkWrite(orphanBatch, { ordered: false });
          stats.deleted += result.deletedCount ?? 0;
          orphanBatch.length = 0;
        }
      }
    }
    if (orphanBatch.length > 0) {
      const result = await remoteCol.bulkWrite(orphanBatch, { ordered: false });
      stats.deleted += result.deletedCount ?? 0;
    }
  }
}

async function reconcileCollectionFull(
  localCol: Collection,
  remoteCol: Collection,
  stats: { upserted: number; deleted: number }
): Promise<void> {
  const localIds = new Set<string>();
  const batch: AnyBulkWriteOperation<Document>[] = [];

  for await (const doc of localCol.find({})) {
    localIds.add(EJSON.stringify(doc._id));
    batch.push({
      replaceOne: {
        filter: { _id: doc._id },
        replacement: doc,
        upsert: true,
      },
    });
    if (batch.length >= SYNC_BATCH_SIZE) {
      await flushBulk(remoteCol, batch, stats);
    }
  }
  await flushBulk(remoteCol, batch, stats);

  if (SYNC_DELETE_ORPHANS) {
    const orphanBatch: AnyBulkWriteOperation<Document>[] = [];
    for await (const doc of remoteCol.find({}, { projection: { _id: 1 } })) {
      if (!localIds.has(EJSON.stringify(doc._id))) {
        orphanBatch.push({ deleteOne: { filter: { _id: doc._id } } });
        if (orphanBatch.length >= SYNC_BATCH_SIZE) {
          const result = await remoteCol.bulkWrite(orphanBatch, { ordered: false });
          stats.deleted += result.deletedCount ?? 0;
          orphanBatch.length = 0;
        }
      }
    }
    if (orphanBatch.length > 0) {
      const result = await remoteCol.bulkWrite(orphanBatch, { ordered: false });
      stats.deleted += result.deletedCount ?? 0;
    }
  }
}

async function reconcile(
  localDb: Db,
  remoteDb: Db,
  collectionNames: string[],
  mode: "incremental" | "full"
): Promise<{ upserted: number; deleted: number }> {
  const stats = { upserted: 0, deleted: 0 };
  const reconcileOne =
    mode === "full" ? reconcileCollectionFull : reconcileCollectionIncremental;

  await Promise.all(
    collectionNames.map(async (name) => {
      await reconcileOne(localDb.collection(name), remoteDb.collection(name), stats);
    })
  );

  return stats;
}

async function applyOp(remoteDb: Db, syncOp: SyncOp): Promise<void> {
  const col = remoteDb.collection(syncOp.collection);
  switch (syncOp.op) {
    case "insert":
    case "replace":
    case "update":
      await col.replaceOne({ _id: syncOp.document._id }, syncOp.document, { upsert: true });
      break;
    case "delete":
      await col.deleteOne({ _id: syncOp.documentId as Document["_id"] });
      break;
    default:
      break;
  }
}

function changeToSyncOp(change: ChangeStreamDocument<Document>): SyncOp | null {
  if (!("ns" in change) || !("coll" in change.ns)) return null;
  const coll = change.ns.coll;

  switch (change.operationType) {
    case "insert": {
      const c = change as ChangeStreamInsertDocument<Document>;
      if (!c.fullDocument) return null;
      return { op: "insert", collection: coll, document: c.fullDocument };
    }
    case "replace": {
      const c = change as ChangeStreamReplaceDocument<Document>;
      if (!c.fullDocument) return null;
      return { op: "replace", collection: coll, document: c.fullDocument };
    }
    case "update": {
      const c = change as ChangeStreamUpdateDocument<Document>;
      if (!c.fullDocument) return null;
      return { op: "update", collection: coll, document: c.fullDocument };
    }
    case "delete": {
      const c = change as ChangeStreamDeleteDocument<Document>;
      return { op: "delete", collection: coll, documentId: c.documentKey._id };
    }
    default:
      return null;
  }
}

async function drainQueue(
  remoteDb: Db,
  state: SyncState
): Promise<{ applied: number; failed: number }> {
  let applied = 0;
  const remaining: SyncState["pending"] = [];

  for (const item of state.pending) {
    try {
      await applyOp(remoteDb, item.syncOp);
      applied += 1;
    } catch (err) {
      remaining.push(item);
      console.warn(`[sync] queue item ${item.id} failed, will retry:`, (err as Error).message);
    }
  }

  state.pending = remaining;
  return { applied, failed: remaining.length };
}

async function main(): Promise<void> {
  if (!LOCAL_URI) {
    console.error("Missing MONGODB_URI (localhost)");
    process.exit(1);
  }
  if (!REMOTE_URI) {
    console.error("Missing MONGODB_REMOTE_URI (server)");
    process.exit(1);
  }

  const collectionNames = parseCollectionList();
  const reconcileMode: "incremental" | "full" =
    SYNC_RECONCILE_MODE === "full" ? "full" : "incremental";

  const localClient = new MongoClient(LOCAL_URI);
  const remoteClient = new MongoClient(REMOTE_URI, {
    serverSelectionTimeoutMS: 10_000,
  });

  await localClient.connect();
  await remoteClient.connect();

  const localDb = getDb(localClient, LOCAL_URI);
  const remoteDb = getDb(remoteClient, REMOTE_URI);
  let state = await loadState();
  let remoteUp = false;
  let changeStreamActive = false;
  let pollFallbackActive = false;
  let reconcileRunning = false;
  let pollRunning = false;
  let wasRemoteDown = false;
  let changeStream: ReturnType<typeof localDb.watch> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  console.log("[sync] local → remote");
  console.log("[sync] collections:", collectionNames.join(", "));
  console.log("[sync] reconcile:", reconcileMode, "| startup:", SYNC_STARTUP_RECONCILE);
  console.log("[sync] state file:", STATE_PATH);

  async function runReconcile(reason: string): Promise<void> {
    if (reconcileRunning) {
      console.log(`[sync] reconcile skipped (${reason}): already running`);
      return;
    }
    if (!remoteUp) return;

    reconcileRunning = true;
    const started = Date.now();
    console.log(`[sync] reconcile start (${reason}, ${reconcileMode})`);

    try {
      const { upserted, deleted } = await reconcile(
        localDb,
        remoteDb,
        collectionNames,
        reconcileMode
      );
      state.lastReconcileAt = new Date().toISOString();
      state.lastRemoteOkAt = state.lastReconcileAt;
      await saveState(state);
      const sec = ((Date.now() - started) / 1000).toFixed(1);
      console.log(
        `[sync] reconcile done (${reason}) in ${sec}s: ${upserted} doc(s) touched` +
          (SYNC_DELETE_ORPHANS ? `, ${deleted} orphan(s) removed` : "")
      );
    } catch (err) {
      console.error(`[sync] reconcile failed (${reason}):`, err);
      remoteUp = false;
    } finally {
      reconcileRunning = false;
    }
  }

  async function drainPendingQueue(reason: string): Promise<void> {
    if (!remoteUp) return;
    const queue = await drainQueue(remoteDb, state);
    if (queue.applied > 0) {
      console.log(`[sync] applied ${queue.applied} queued operation(s) (${reason})`);
      await saveState(state);
    }
  }

  async function refreshRemote(reason: string): Promise<boolean> {
    const ok = await pingRemote(remoteClient);
    if (!ok) {
      if (remoteUp) console.warn(`[sync] remote unreachable (${reason})`);
      remoteUp = false;
      wasRemoteDown = true;
      return false;
    }
    if (!remoteUp) {
      console.log(`[sync] remote reachable (${reason})`);
    }
    remoteUp = true;
    await drainPendingQueue(reason);
    return true;
  }

  async function runPoll(reason: string): Promise<void> {
    if (!remoteUp || pollRunning) return;
    pollRunning = true;
    try {
      const touched = await pollLocalChanges(localDb, remoteDb, collectionNames, state);
      state.lastRemoteOkAt = new Date().toISOString();
      await saveState(state);
      if (SYNC_VERBOSE && touched > 0) {
        console.log(`[sync] poll (${reason}): ${touched} doc(s) synced`);
      }
    } catch (err) {
      console.error(`[sync] poll failed (${reason}):`, err);
      remoteUp = false;
      wasRemoteDown = true;
    } finally {
      pollRunning = false;
    }
  }

  function startPollFallback(reason: string): void {
    if (pollFallbackActive) return;
    pollFallbackActive = true;
    changeStreamActive = false;

    if (changeStream) {
      void changeStream.close().catch(() => {});
      changeStream = null;
    }

    console.warn(`[sync] ${reason}`);
    console.warn(
      `[sync] using poll fallback every ${SYNC_POLL_MS}ms (set local MongoDB replica set for live change streams)`
    );
    console.warn(
      "[sync] tip: mongosh → rs.initiate({ _id: \"rs0\", members: [{ _id: 0, host: \"localhost:27017\" }] })"
    );

    void runPoll("poll-initial");
    pollTimer = setInterval(() => {
      if (remoteUp) void runPoll("poll-interval");
    }, SYNC_POLL_MS);
  }

  async function startChangeStream(): Promise<void> {
    const pipeline = [{ $match: { "ns.coll": { $in: collectionNames } } }];
    const watchOptions: { fullDocument: "updateLookup"; resumeAfter?: unknown } = {
      fullDocument: "updateLookup",
    };
    if (state.resumeToken) {
      watchOptions.resumeAfter = state.resumeToken;
    }

    changeStream = localDb.watch(pipeline, watchOptions);

    changeStream.on("change", (change: ChangeStreamDocument<Document>) => {
      void (async () => {
        if (change._id) {
          state.resumeToken = change._id;
        }

        const syncOp = changeToSyncOp(change);
        if (!syncOp) {
          await saveState(state);
          return;
        }

        if (!remoteUp) {
          await enqueue(syncOp, "remote offline");
          return;
        }

        try {
          await applyOp(remoteDb, syncOp);
          state.lastRemoteOkAt = new Date().toISOString();
          await saveState(state);
          if (SYNC_VERBOSE) {
            const id =
              syncOp.op === "delete"
                ? EJSON.stringify(syncOp.documentId)
                : EJSON.stringify(syncOp.document._id);
            console.log(`[sync] ${syncOp.op} ${syncOp.collection} ${id}`);
          }
        } catch (err) {
          remoteUp = false;
          wasRemoteDown = true;
          await enqueue(syncOp, (err as Error).message);
        }
      })();
    });

    changeStream.on("error", (err) => {
      if (isChangeStreamUnsupportedError(err)) {
        startPollFallback("change stream unsupported on local MongoDB (standalone)");
        return;
      }
      console.error("[sync] change stream error:", err);
    });

    changeStreamActive = true;
    console.log("[sync] change stream active (live sync ready)");
  }

  await refreshRemote("startup");

  const canUseChangeStreams = await localSupportsChangeStreams(localDb);
  if (canUseChangeStreams) {
    await startChangeStream();
  } else {
    startPollFallback("local MongoDB is standalone (no replica set)");
  }

  if (SYNC_STARTUP_RECONCILE === "blocking") {
    await runReconcile("startup-blocking");
  } else if (SYNC_STARTUP_RECONCILE === "background" && remoteUp) {
    void runReconcile("startup-background");
  } else if (SYNC_STARTUP_RECONCILE === "skip") {
    console.log("[sync] startup reconcile skipped (SYNC_STARTUP_RECONCILE=skip)");
  }

  const retryTimer = setInterval(() => {
    void (async () => {
      const ok = await refreshRemote("retry");
      if (ok && wasRemoteDown) {
        wasRemoteDown = false;
        void runReconcile("reconnect");
        if (pollFallbackActive) void runPoll("reconnect");
      }
    })();
  }, SYNC_RETRY_MS);

  const reconcileTimer =
    SYNC_RECONCILE_MS > 0
      ? setInterval(() => {
          if (remoteUp) void runReconcile("scheduled");
        }, SYNC_RECONCILE_MS)
      : null;

  async function enqueue(syncOp: SyncOp, reason: string): Promise<void> {
    state.pending.push({
      id: randomUUID(),
      enqueuedAt: new Date().toISOString(),
      syncOp,
    });
    await saveState(state);
    console.warn(`[sync] queued ${syncOp.op} on ${syncOp.collection} (${reason})`);
  }

  const shutdown = async (signal: string) => {
    console.log(`[sync] ${signal}, saving state…`);
    clearInterval(retryTimer);
    if (pollTimer) clearInterval(pollTimer);
    if (reconcileTimer) clearInterval(reconcileTimer);
    if (changeStream) await changeStream.close().catch(() => {});
    await saveState(state);
    await localClient.close().catch(() => {});
    await remoteClient.close().catch(() => {});
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  if (!changeStreamActive && !pollFallbackActive && SYNC_RECONCILE_MS <= 0) {
    console.warn("[sync] set SYNC_RECONCILE_MS>0 or SYNC_POLL_MS when sync is unavailable");
  }
}

main().catch((err) => {
  console.error("[sync] fatal:", err);
  process.exit(1);
});
