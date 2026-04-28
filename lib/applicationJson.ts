import type { Document, ObjectId, WithId } from "mongodb";

function toIso(d: unknown): string {
  if (d instanceof Date) return d.toISOString();
  if (typeof d === "string") return d;
  return "";
}

function oidToString(v: unknown): string {
  if (v && typeof v === "object" && "toString" in v) {
    return String((v as ObjectId).toString());
  }
  return String(v ?? "");
}

/** JSON-safe application for API clients (no pipeline stage or interview workflow). */
export function serializeApplication(doc: WithId<Document>) {
  const base = { ...doc } as Record<string, unknown>;
  delete base._id;
  delete base.interviewHistory;
  delete base.interview;
  delete base.interviewStatus;
  delete base.scheduleQueueMode;
  delete base.status;
  delete base.stage;
  return {
    ...base,
    _id: doc._id.toString(),
    associatedProfile: oidToString(doc.associatedProfile),
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}
