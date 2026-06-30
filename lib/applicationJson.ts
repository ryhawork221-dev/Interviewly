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

/** JSON-safe application for API clients (no embedded interview workflow). */
export function serializeApplication(doc: WithId<Document>) {
  const base = { ...doc } as Record<string, unknown>;
  delete base._id;
  delete base.interviewHistory;
  delete base.interview;
  delete base.interviewStatus;
  delete base.scheduleQueueMode;
  delete base.status;
  delete base.bot;
  delete base.stage;
  delete base.templateId;
  return {
    ...base,
    _id: doc._id.toString(),
    associatedProfile: oidToString(doc.associatedProfile),
    templateId: doc.templateId ? oidToString(doc.templateId) : undefined,
    status: typeof doc.status === "string" ? doc.status : "applying",
    bot: doc.bot === true,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}
