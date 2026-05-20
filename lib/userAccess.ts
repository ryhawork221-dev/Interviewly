import { collections, getDb } from "@/lib/db";
import type { Document } from "mongodb";
import { ObjectId } from "mongodb";

export type UserAccessFields = {
  isAdmin?: boolean;
  accessibleProfiles?: ObjectId[];
  accessibleTemplates?: ObjectId[];
  accessibleInterviewers?: ObjectId[];
};

export function userProfileIds(user: UserAccessFields): ObjectId[] {
  return (user.accessibleProfiles ?? []) as ObjectId[];
}

export function userInterviewerIds(user: UserAccessFields): ObjectId[] {
  return (user.accessibleInterviewers ?? []) as ObjectId[];
}

export type InterviewerAccessKeys = {
  /** Restrict by assigned interviewer list (non-empty for non-admin). */
  restrictByInterviewer: boolean;
  idStrings: string[];
  /** Trimmed display names (legacy `who` / dashboard interviewerKey). */
  names: string[];
  namesLower: string[];
};

export async function loadInterviewerAccessKeys(
  db: Awaited<ReturnType<typeof getDb>>,
  isAdmin: boolean,
  interviewerIds: ObjectId[]
): Promise<InterviewerAccessKeys> {
  if (isAdmin) {
    return { restrictByInterviewer: false, idStrings: [], names: [], namesLower: [] };
  }
  if (!interviewerIds.length) {
    return { restrictByInterviewer: true, idStrings: [], names: [], namesLower: [] };
  }
  const idStrings = interviewerIds.map((id) => id.toString());
  const docs = await db
    .collection(collections.interviewers)
    .find({ _id: { $in: interviewerIds } })
    .project({ name: 1 })
    .toArray();
  const names = [
    ...new Set(
      docs.map((d) => String((d as { name?: string }).name ?? "").trim()).filter(Boolean)
    ),
  ];
  const namesLower = names.map((n) => n.toLowerCase());
  return { restrictByInterviewer: true, idStrings, names, namesLower };
}

/** Match interviews assigned to allowed interviewers (interviewerId or legacy who name). */
export function interviewInterviewerAccessMatch(keys: InterviewerAccessKeys): Document | null {
  if (!keys.restrictByInterviewer) return null;
  if (!keys.idStrings.length && !keys.namesLower.length) {
    return { $match: { _id: { $exists: false } } };
  }
  const or: Document[] = [{ "interview.interviewerId": { $in: keys.idStrings } }];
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

/** After interviewerKey is computed (dashboard metrics pipeline). */
export function interviewerKeyAccessMatch(keys: InterviewerAccessKeys): Document | null {
  if (!keys.restrictByInterviewer) return null;
  const allowedKeys = [...keys.idStrings, ...keys.names];
  if (!allowedKeys.length) {
    return { $match: { _id: { $exists: false } } };
  }
  return { $match: { interviewerKey: { $in: allowedKeys } } };
}

export function interviewHasInterviewerAccess(
  keys: InterviewerAccessKeys,
  interview: { interviewerId?: string; who?: string } | null | undefined
): boolean {
  if (!keys.restrictByInterviewer) return true;
  const iid = String(interview?.interviewerId ?? "").trim();
  if (iid && keys.idStrings.includes(iid)) return true;
  const who = String(interview?.who ?? "").trim().toLowerCase();
  return Boolean(who && keys.namesLower.includes(who));
}
