import { ObjectId, type Db } from "mongodb";
import { collections } from "@/lib/db";

/** Profile template when that document still exists, otherwise the default template. */
export async function resolveTemplateIdForProfile(
  db: Db,
  profileTemplateId: unknown
): Promise<ObjectId | undefined> {
  const preferred =
    profileTemplateId instanceof ObjectId
      ? profileTemplateId
      : typeof profileTemplateId === "string" && ObjectId.isValid(profileTemplateId)
        ? new ObjectId(profileTemplateId)
        : null;
  if (preferred) {
    const doc = await db
      .collection(collections.templates)
      .findOne({ _id: preferred }, { projection: { _id: 1 } });
    if (doc?._id) return doc._id;
  }
  const fallback = await db
    .collection(collections.templates)
    .findOne({ default: true }, { projection: { _id: 1 } });
  return fallback?._id;
}
