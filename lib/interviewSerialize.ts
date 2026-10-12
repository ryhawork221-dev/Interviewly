import type { Document, ObjectId, WithId } from "mongodb";
import type { AssociatedJob } from "@/types";

export function interviewToIso(d: unknown): string {
  if (d instanceof Date) return d.toISOString();
  if (typeof d === "string") return d;
  return "";
}

export function oidToString(v: unknown): string {
  if (v && typeof v === "object" && "toString" in v) {
    return String((v as ObjectId).toString());
  }
  return String(v ?? "");
}

export function serializeInterviewForClient(
  doc: WithId<Document>,
  opts?: {
    associatedJob?: AssociatedJob | null;
    applicationCreatedAt?: Date | string | null;
    includeHistory?: boolean;
  }
) {
  const aca = opts?.applicationCreatedAt;
  let applicationCreatedAt: string | undefined;
  if (aca instanceof Date) applicationCreatedAt = aca.toISOString();
  else if (typeof aca === "string" && aca) applicationCreatedAt = aca;
  const out: Record<string, unknown> = {
    _id: doc._id.toString(),
    associatedApplication: oidToString(doc.associatedApplication),
    associatedProfile: oidToString(doc.associatedProfile),
    associatedJob: opts?.associatedJob ?? null,
    status: doc.status,
    scheduleQueueMode: doc.scheduleQueueMode ?? null,
    interview: doc.interview ?? null,
    recordings: Array.isArray(doc.recordings)
      ? doc.recordings.filter((item): item is string => typeof item === "string" && item.length > 0)
      : [],
    createdAt: interviewToIso(doc.createdAt),
    updatedAt: interviewToIso(doc.updatedAt),
  };
  if (applicationCreatedAt) out.applicationCreatedAt = applicationCreatedAt;
  if (opts?.includeHistory && Array.isArray(doc.interviewHistory)) {
    out.interviewHistory = doc.interviewHistory;
  }
  if (doc.rescheduledToInterviewId) {
    out.rescheduledToInterviewId = oidToString(doc.rescheduledToInterviewId);
  }
  return out;
}
