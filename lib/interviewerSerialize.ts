import type { Document, WithId } from "mongodb";

export function serializeInterviewer(doc: WithId<Document>) {
  const toIso = (d: unknown) => (d instanceof Date ? d.toISOString() : typeof d === "string" ? d : "");
  return {
    _id: doc._id.toString(),
    name: String(doc.name ?? ""),
    email: String(doc.email ?? ""),
    location: String(doc.location ?? ""),
    linkedin: String(doc.linkedin ?? ""),
    phone: String(doc.phone ?? ""),
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
}
