import { collections, getDb } from "@/lib/db";
import type { Document } from "mongodb";
import { ObjectId } from "mongodb";

export type UserAccessFields = {
  isAdmin?: boolean;
  accessibleProfiles?: ObjectId[];
  accessibleTemplates?: ObjectId[];
  accessibleInterviewees?: ObjectId[];
};

export function userProfileIds(user: UserAccessFields): ObjectId[] {
  return (user.accessibleProfiles ?? []) as ObjectId[];
}

export function userIntervieweeIds(user: UserAccessFields): ObjectId[] {
  return (user.accessibleInterviewees ?? []) as ObjectId[];
}

export type IntervieweeAccessKeys = {
  /** Restrict by assigned interviewee list (non-empty for non-admin). */
  restrictByInterviewee: boolean;
  idStrings: string[];
  /** Trimmed display names (legacy `who` / dashboard intervieweeKey). */
  names: string[];
  namesLower: string[];
};

export async function loadIntervieweeAccessKeys(
  db: Awaited<ReturnType<typeof getDb>>,
  isAdmin: boolean,
  intervieweeIds: ObjectId[]
): Promise<IntervieweeAccessKeys> {
  if (isAdmin) {
    return { restrictByInterviewee: false, idStrings: [], names: [], namesLower: [] };
  }
  if (!intervieweeIds.length) {
    return { restrictByInterviewee: true, idStrings: [], names: [], namesLower: [] };
  }
  const idStrings = intervieweeIds.map((id) => id.toString());
  const docs = await db
    .collection(collections.users)
    .find({ _id: { $in: intervieweeIds }, isInterviewee: true })
    .project({ name: 1 })
    .toArray();
  const names = [
    ...new Set(
      docs.map((d) => String((d as { name?: string }).name ?? "").trim()).filter(Boolean)
    ),
  ];
  const namesLower = names.map((n) => n.toLowerCase());
  return { restrictByInterviewee: true, idStrings, names, namesLower };
}

/** Match interviews assigned to allowed interviewees (intervieweeId or legacy who name). */
export function interviewIntervieweeAccessMatch(keys: IntervieweeAccessKeys): Document | null {
  if (!keys.restrictByInterviewee) return null;
  if (!keys.idStrings.length && !keys.namesLower.length) {
    return { $match: { _id: { $exists: false } } };
  }
  const or: Document[] = [{ "interview.intervieweeId": { $in: keys.idStrings } }];
  if (keys.namesLower.length) {
    or.push({
      $expr: {
        $in: [
          { $toLower: { $trim: { input: { $ifNull: ["$interview.who", ""] } } } },
          keys.namesLower,
        ],
      },
    });
  }
  return { $match: { $or: or } };
}

/** After intervieweeKey is computed (dashboard metrics pipeline). */
export function intervieweeKeyAccessMatch(keys: IntervieweeAccessKeys): Document | null {
  if (!keys.restrictByInterviewee) return null;
  const allowedKeys = [...keys.idStrings, ...keys.names];
  if (!allowedKeys.length) {
    return { $match: { _id: { $exists: false } } };
  }
  return { $match: { intervieweeKey: { $in: allowedKeys } } };
}

export function interviewHasIntervieweeAccess(
  keys: IntervieweeAccessKeys,
  interview: { intervieweeId?: string; who?: string } | null | undefined
): boolean {
  if (!keys.restrictByInterviewee) return true;
  const iid = String(interview?.intervieweeId ?? "").trim();
  if (iid && keys.idStrings.includes(iid)) return true;
  const who = String(interview?.who ?? "").trim().toLowerCase();
  return Boolean(who && keys.namesLower.includes(who));
}
