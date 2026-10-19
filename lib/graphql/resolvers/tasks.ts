import { ObjectId, type Document } from "mongodb";
import { collections } from "@/lib/db";
import { APP_TIMEZONE, endOfDayKeyIso, toDayKey, todayDayKey } from "@/lib/appTimezone";
import {
  TASK_STATUSES,
  TASK_TYPES,
  type TaskStatus,
  type TaskType,
} from "@/types";
import { userIntervieweeIds, userProfileIds, type UserAccessFields } from "@/lib/userAccess";
import type { GraphQLContext } from "../context";
import { badRequest, forbidden, notFound } from "../errors";
import { requireAuth } from "../middleware";

const TASK_TYPE_SET = new Set<string>(TASK_TYPES);
const TASK_STATUS_SET = new Set<string>(TASK_STATUSES);
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

interface TaskInput {
  applicationId?: string;
  deadline?: string | null;
  type?: string;
  assigneeId?: string | null;
  status?: string | null;
  description?: string | null;
}

interface TaskAccess {
  isAdmin: boolean;
  profileIds: ObjectId[];
  intervieweeIds: ObjectId[];
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.trim()) return value;
  return null;
}

function objectIds(values: string[] | undefined): ObjectId[] {
  const ids: ObjectId[] = [];
  for (const value of values ?? []) {
    const raw = value.trim();
    if (ObjectId.isValid(raw)) ids.push(new ObjectId(raw));
  }
  return ids;
}

function idString(value: unknown): string {
  if (!value) return "";
  return String(value);
}

function isPastDeadline(deadline: string | null | undefined, now = new Date()): boolean {
  if (!deadline) return false;
  if (DAY_KEY.test(deadline)) return deadline < toDayKey(now);
  const ms = Date.parse(deadline);
  return !Number.isNaN(ms) && ms < now.getTime();
}

/** Pending tasks whose deadline has passed are shown as overdue. */
export function effectiveTaskStatus(
  status: string,
  deadline: string | null | undefined,
  now = new Date()
): TaskStatus {
  if (status === "pending" && isPastDeadline(deadline, now)) return "overdue";
  if (TASK_STATUS_SET.has(status)) return status as TaskStatus;
  return "pending";
}

function pastDeadlineClause(today: string, nowIso: string): Document {
  return {
    $or: [
      {
        $and: [
          { deadline: { $type: "string", $regex: /T/ } },
          { deadline: { $lt: nowIso } },
        ],
      },
      {
        $and: [
          { deadline: { $type: "string", $regex: /^\d{4}-\d{2}-\d{2}$/ } },
          { deadline: { $lt: today } },
        ],
      },
    ],
  };
}

/** Open pending tasks first, soonest deadline first. Every other status follows by created date. */
function taskListSortStages(today: string, nowIso: string): Document[] {
  const deadlineText = { $ifNull: ["$deadline", ""] };
  const pastDeadline = {
    $or: [
      {
        $and: [
          { $regexMatch: { input: deadlineText, regex: "T" } },
          { $lt: ["$deadline", nowIso] },
        ],
      },
      {
        $and: [
          { $regexMatch: { input: deadlineText, regex: "^\\d{4}-\\d{2}-\\d{2}$" } },
          { $lt: ["$deadline", today] },
        ],
      },
    ],
  };
  const deadlineAt = {
    $switch: {
      branches: [
        {
          case: { $regexMatch: { input: deadlineText, regex: "T" } },
          then: { $dateFromString: { dateString: "$deadline", onError: null, onNull: null } },
        },
        {
          case: { $regexMatch: { input: deadlineText, regex: "^\\d{4}-\\d{2}-\\d{2}$" } },
          then: {
            $dateFromString: {
              dateString: { $concat: ["$deadline", "T23:59:59"] },
              timezone: APP_TIMEZONE,
              onError: null,
              onNull: null,
            },
          },
        },
      ],
      default: null,
    },
  };
  return [
    {
      $addFields: {
        _openPending: {
          $and: [{ $eq: [{ $ifNull: ["$status", "pending"] }, "pending"] }, { $not: pastDeadline }],
        },
        _deadlineAt: deadlineAt,
      },
    },
    {
      $addFields: {
        _pendingDeadline: { $cond: ["$_openPending", "$_deadlineAt", null] },
        _otherCreated: { $cond: ["$_openPending", null, "$createdAt"] },
      },
    },
    { $sort: { _openPending: -1, _pendingDeadline: 1, _otherCreated: -1, _id: -1 } },
  ];
}

/** Stored pending tasks that are not past their deadline. */
function pendingCountMatch(today: string, nowIso: string): Document {
  return {
    status: "pending",
    $nor: [pastDeadlineClause(today, nowIso)],
  };
}

function statusFilter(statuses: TaskStatus[], today: string, nowIso: string): Document | null {
  if (!statuses.length) return null;
  const ors: Document[] = [];
  for (const status of statuses) {
    if (status === "overdue") {
      ors.push({ status: "overdue" });
      ors.push({ status: "pending", ...pastDeadlineClause(today, nowIso) });
    } else if (status === "pending") {
      ors.push(pendingCountMatch(today, nowIso));
    } else {
      ors.push({ status });
    }
  }
  return ors.length === 1 ? ors[0]! : { $or: ors };
}

async function loadTaskAccess(ctx: GraphQLContext): Promise<TaskAccess> {
  const user = await ctx.loadUser();
  if (!user) throw notFound("User not found");
  return {
    isAdmin: ctx.isAdmin,
    profileIds: userProfileIds(user as UserAccessFields),
    intervieweeIds: userIntervieweeIds(user as UserAccessFields),
  };
}

/** Admins see every task. Others see tasks assigned to an accessible person, on an accessible profile or with no application. */
function taskScope(auth: TaskAccess): Document | null {
  if (auth.isAdmin) return {};
  if (!auth.intervieweeIds.length) return null;
  const assigned = { assigneeId: { $in: auth.intervieweeIds } };
  const unlinked = {
    $or: [{ associatedProfile: null }, { associatedProfile: { $exists: false } }],
  };
  if (!auth.profileIds.length) return { $and: [assigned, unlinked] };
  return {
    $and: [
      assigned,
      {
        $or: [
          { associatedProfile: { $in: auth.profileIds } },
          { associatedProfile: null },
          { associatedProfile: { $exists: false } },
        ],
      },
    ],
  };
}

function normalizeDeadline(value: unknown): string | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (DAY_KEY.test(raw)) {
    const [year, month, day] = raw.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw badRequest("Deadline must be a date");
    }
    return endOfDayKeyIso(raw);
  }
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) throw badRequest("Deadline must be a date");
  return new Date(ms).toISOString();
}

function normalizeType(value: unknown): TaskType {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!TASK_TYPE_SET.has(raw)) throw badRequest("Task type is required");
  return raw as TaskType;
}

function normalizeStatus(value: unknown): TaskStatus {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "pending";
  if (!TASK_STATUS_SET.has(raw)) throw badRequest("Invalid task status");
  return raw as TaskStatus;
}

function normalizeDescription(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length > 20000) throw badRequest("Description is too long");
  return text;
}

function requireDeadline(value: unknown): string {
  const deadline = normalizeDeadline(value);
  if (!deadline) throw badRequest("Deadline is required");
  return deadline;
}

function requireDescription(value: unknown): string {
  const text = normalizeDescription(value);
  if (!text) throw badRequest("Description is required");
  return text;
}

async function resolveApplication(
  ctx: GraphQLContext,
  auth: TaskAccess,
  applicationId: string | null | undefined
) {
  const raw = (applicationId ?? "").trim();
  if (!raw) return null;
  if (!ObjectId.isValid(raw)) throw badRequest("Valid application is required");
  const application = await ctx.db.collection(collections.applications).findOne(
    { _id: new ObjectId(raw) },
    { projection: { associatedProfile: 1, associatedJob: 1 } }
  );
  if (!application) throw notFound("Application not found");
  const profileOid = application.associatedProfile as ObjectId;
  if (!auth.isAdmin && !auth.profileIds.some((id) => id.equals(profileOid))) {
    throw forbidden();
  }
  return { applicationId: new ObjectId(raw), profileOid };
}

async function resolveAssignee(
  ctx: GraphQLContext,
  auth: TaskAccess,
  assigneeId: string | null | undefined
): Promise<ObjectId> {
  const raw = (assigneeId ?? "").trim();
  if (!raw) throw badRequest("Assignee is required");
  if (!ObjectId.isValid(raw)) throw badRequest("Valid assignee is required");
  const oid = new ObjectId(raw);
  const assignee = await ctx.db.collection(collections.users).findOne(
    { _id: oid, role: { $ne: "bidder" } },
    { projection: { _id: 1 } }
  );
  if (!assignee) throw badRequest("Assignee not found");
  if (!auth.isAdmin && !auth.intervieweeIds.some((id) => id.equals(oid))) {
    throw forbidden("You cannot assign this user");
  }
  return oid;
}

function profileName(profile: Document | null | undefined): string {
  if (!profile) return "";
  const detail = profile.detail as { firstName?: string; lastName?: string } | undefined;
  const fromDetail = [detail?.firstName, detail?.lastName].filter(Boolean).join(" ").trim();
  if (fromDetail) return fromDetail;
  const info = (profile.profile as { info?: { name?: string } } | undefined)?.info;
  return (info?.name ?? "").trim();
}

function serializeTask(doc: Document) {
  const app = (Array.isArray(doc.app) ? doc.app[0] : doc.app) as
    | { status?: string; associatedJob?: { company?: string; title?: string; link?: string } }
    | null
    | undefined;
  const profile = (Array.isArray(doc.profile) ? doc.profile[0] : doc.profile) as Document | null | undefined;
  const assignee = (Array.isArray(doc.assignee) ? doc.assignee[0] : doc.assignee) as
    | { name?: string; avatar?: string }
    | null
    | undefined;
  const creator = (Array.isArray(doc.creator) ? doc.creator[0] : doc.creator) as
    | { name?: string; avatar?: string }
    | null
    | undefined;
  const job = app?.associatedJob;
  const detail = profile?.detail as { color?: string } | undefined;
  const deadline = typeof doc.deadline === "string" ? doc.deadline : null;
  const storedStatus = typeof doc.status === "string" ? doc.status : "pending";
  const type = typeof doc.type === "string" && TASK_TYPE_SET.has(doc.type) ? (doc.type as TaskType) : "other";
  const createdAt = iso(doc.createdAt) ?? new Date(0).toISOString();
  return {
    _id: idString(doc._id),
    applicationId: doc.associatedApplication ? idString(doc.associatedApplication) : null,
    profileId: doc.associatedProfile ? idString(doc.associatedProfile) : null,
    company: (job?.company ?? "").trim(),
    jobTitle: (job?.title ?? "").trim(),
    jobLink: (job?.link ?? "").trim() || null,
    profileName: profileName(profile),
    profileDetailLink: typeof profile?.detailLink === "string" ? profile.detailLink : "",
    profileColor: typeof detail?.color === "string" ? detail.color : "",
    applicationStatus: typeof app?.status === "string" ? app.status : "",
    deadline,
    type,
    assigneeId: doc.assigneeId ? idString(doc.assigneeId) : null,
    assigneeName: (assignee?.name ?? "").trim(),
    assigneeAvatar: typeof assignee?.avatar === "string" ? assignee.avatar : "",
    createdById: doc.creatorId ? idString(doc.creatorId) : null,
    createdByName: (creator?.name ?? "").trim(),
    createdByAvatar: typeof creator?.avatar === "string" ? creator.avatar : "",
    status: effectiveTaskStatus(storedStatus, deadline),
    description: typeof doc.description === "string" ? doc.description : "",
    createdAt,
    updatedAt: iso(doc.updatedAt) ?? createdAt,
    submittedAt: iso(doc.submittedAt),
    passedAt: iso(doc.passedAt),
  };
}

const lookupStages: Document[] = [
  {
    $lookup: {
      from: collections.applications,
      let: { id: "$associatedApplication" },
      pipeline: [
        { $match: { $expr: { $eq: ["$_id", "$$id"] } } },
        { $project: { associatedJob: 1, status: 1 } },
      ],
      as: "app",
    },
  },
  { $unwind: { path: "$app", preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: collections.profiles,
      let: { id: "$associatedProfile" },
      pipeline: [
        { $match: { $expr: { $eq: ["$_id", "$$id"] } } },
        {
          $project: {
            detailLink: 1,
            "detail.firstName": 1,
            "detail.lastName": 1,
            "detail.color": 1,
            "profile.info.name": 1,
          },
        },
      ],
      as: "profile",
    },
  },
  { $unwind: { path: "$profile", preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: collections.users,
      let: { id: "$assigneeId" },
      pipeline: [
        { $match: { $expr: { $eq: ["$_id", "$$id"] } } },
        { $project: { name: 1, avatar: 1 } },
      ],
      as: "assignee",
    },
  },
  { $unwind: { path: "$assignee", preserveNullAndEmptyArrays: true } },
  {
    $lookup: {
      from: collections.users,
      let: { id: "$creatorId" },
      pipeline: [
        { $match: { $expr: { $eq: ["$_id", "$$id"] } } },
        { $project: { name: 1, avatar: 1 } },
      ],
      as: "creator",
    },
  },
  { $unwind: { path: "$creator", preserveNullAndEmptyArrays: true } },
];

function stampTimes(status: TaskStatus, now: Date, previous?: Document | null) {
  let submittedAt = (previous?.submittedAt as Date | null | undefined) ?? null;
  let passedAt = (previous?.passedAt as Date | null | undefined) ?? null;
  if ((status === "submitted" || status === "passed") && !submittedAt) submittedAt = now;
  if (status === "passed" && !passedAt) passedAt = now;
  return { submittedAt, passedAt };
}

export const taskQueryResolvers = {
  tasks: requireAuth(
    async (
      _p: unknown,
      args: {
        page?: number;
        pageSize?: number;
        search?: string;
        applicationId?: string;
        statuses?: string[];
        types?: string[];
        profileIds?: string[];
        assigneeIds?: string[];
      },
      ctx: GraphQLContext
    ) => {
      const auth = await loadTaskAccess(ctx);
      const scope = taskScope(auth);
      if (!scope) return { tasks: [], total: 0 };

      const page = Math.max(1, args.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, args.pageSize ?? 10));
      const search = (args.search ?? "").trim();
      const today = todayDayKey();
      const nowIso = new Date().toISOString();
      const statuses = (args.statuses ?? []).filter((s): s is TaskStatus => TASK_STATUS_SET.has(s));
      const types = (args.types ?? []).filter((t): t is TaskType => TASK_TYPE_SET.has(t));

      const clauses: Document[] = [];
      if (Object.keys(scope).length) clauses.push(scope);
      const applicationId = (args.applicationId ?? "").trim();
      if (applicationId) {
        if (!ObjectId.isValid(applicationId)) return { tasks: [], total: 0 };
        clauses.push({ associatedApplication: new ObjectId(applicationId) });
      }
      if (types.length) clauses.push({ type: { $in: types } });
      const profileIds = objectIds(args.profileIds);
      if ((args.profileIds ?? []).some((id) => id.trim())) {
        if (!profileIds.length) return { tasks: [], total: 0 };
        clauses.push({ associatedProfile: { $in: profileIds } });
      }
      const assigneeIds = objectIds(args.assigneeIds);
      if ((args.assigneeIds ?? []).some((id) => id.trim())) {
        if (!assigneeIds.length) return { tasks: [], total: 0 };
        clauses.push({ assigneeId: { $in: assigneeIds } });
      }
      const statusClause = statusFilter(statuses, today, nowIso);
      if (statusClause) clauses.push(statusClause);

      const match = clauses.length ? { $and: clauses } : {};
      const pipeline: Document[] = [{ $match: match }, ...lookupStages];
      if (search) {
        const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        pipeline.push({
          $match: {
            $or: [
              { description: re },
              { "app.associatedJob.company": re },
              { "app.associatedJob.title": re },
              { "assignee.name": re },
            ],
          },
        });
      }
      pipeline.push(...taskListSortStages(today, nowIso));
      pipeline.push({
        $facet: {
          meta: [{ $count: "total" }],
          rows: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }],
        },
      });

      const [result] = await ctx.db.collection(collections.tasks).aggregate(pipeline).toArray();
      const total = (result?.meta?.[0]?.total as number | undefined) ?? 0;
      const rows = (result?.rows ?? []) as Document[];
      return { tasks: rows.map((row) => serializeTask(row)), total };
    }
  ),

  task: requireAuth(async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
    const id = (args.id ?? "").trim();
    if (!id || !ObjectId.isValid(id)) return null;
    const auth = await loadTaskAccess(ctx);
    const scope = taskScope(auth);
    if (!scope) return null;

    const match: Document = { _id: new ObjectId(id), ...scope };
    const [doc] = await ctx.db
      .collection(collections.tasks)
      .aggregate([{ $match: match }, ...lookupStages])
      .toArray();
    if (!doc) return null;
    return serializeTask(doc);
  }),

  tasksPendingCount: requireAuth(async (_p: unknown, _a: unknown, ctx: GraphQLContext) => {
    const auth = await loadTaskAccess(ctx);
    const scope = taskScope(auth);
    if (!scope) return 0;
    const now = new Date();
    const filter: Document = { ...pendingCountMatch(todayDayKey(), now.toISOString()) };
    if (Object.keys(scope).length) Object.assign(filter, scope);
    return ctx.db.collection(collections.tasks).countDocuments(filter);
  }),
};

export const taskMutationResolvers = {
  createTask: requireAuth(async (_p: unknown, args: { input: TaskInput }, ctx: GraphQLContext) => {
    const auth = await loadTaskAccess(ctx);
    const input = args.input ?? {};
    const linked = await resolveApplication(ctx, auth, input.applicationId);
    const type = normalizeType(input.type);
    const status = normalizeStatus(input.status);
    const assigneeId = await resolveAssignee(ctx, auth, input.assigneeId);
    const creator = await ctx.loadUser();
    if (!creator) throw notFound("User not found");
    const now = new Date();
    const times = stampTimes(status, now, null);
    const result = await ctx.db.collection(collections.tasks).insertOne({
      associatedApplication: linked?.applicationId ?? null,
      associatedProfile: linked?.profileOid ?? null,
      deadline: requireDeadline(input.deadline),
      type,
      assigneeId,
      creatorId: creator._id,
      status,
      description: requireDescription(input.description),
      createdAt: now,
      updatedAt: now,
      submittedAt: times.submittedAt,
      passedAt: times.passedAt,
    });
    return { id: result.insertedId.toString() };
  }),

  updateTask: requireAuth(
    async (_p: unknown, args: { id: string; input: TaskInput }, ctx: GraphQLContext) => {
      const id = (args.id ?? "").trim();
      if (!id || !ObjectId.isValid(id)) throw badRequest("Valid task is required");
      const auth = await loadTaskAccess(ctx);
      const scope = taskScope(auth);
      if (!scope) throw forbidden();
      const existing = await ctx.db.collection(collections.tasks).findOne({
        _id: new ObjectId(id),
        ...scope,
      });
      if (!existing) throw notFound("Task not found");

      const input = args.input ?? {};
      const storedStatus =
        typeof existing.status === "string" && TASK_STATUS_SET.has(existing.status)
          ? (existing.status as TaskStatus)
          : "pending";
      const status =
        input.status == null || String(input.status).trim() === ""
          ? storedStatus
          : normalizeStatus(input.status);
      const now = new Date();
      const times = stampTimes(status, now, existing);

      if (!auth.isAdmin) {
        await ctx.db.collection(collections.tasks).updateOne(
          { _id: existing._id },
          {
            $set: {
              status,
              updatedAt: now,
              submittedAt: times.submittedAt,
              passedAt: times.passedAt,
            },
          }
        );
        return { ok: true };
      }

      const linked = await resolveApplication(ctx, auth, input.applicationId);
      await ctx.db.collection(collections.tasks).updateOne(
        { _id: existing._id },
        {
          $set: {
            associatedApplication: linked?.applicationId ?? null,
            associatedProfile: linked?.profileOid ?? null,
            deadline: requireDeadline(input.deadline),
            type: normalizeType(input.type),
            assigneeId: await resolveAssignee(ctx, auth, input.assigneeId),
            status,
            description: requireDescription(input.description),
            updatedAt: now,
            submittedAt: times.submittedAt,
            passedAt: times.passedAt,
          },
        }
      );
      return { ok: true };
    }
  ),

  deleteTask: requireAuth(async (_p: unknown, args: { id: string }, ctx: GraphQLContext) => {
    const id = (args.id ?? "").trim();
    if (!id || !ObjectId.isValid(id)) throw badRequest("Valid task is required");
    const auth = await loadTaskAccess(ctx);
    const scope = taskScope(auth);
    if (!scope) throw forbidden();
    const result = await ctx.db.collection(collections.tasks).deleteOne({
      _id: new ObjectId(id),
      ...scope,
    });
    if (!result.deletedCount) throw notFound("Task not found");
    return { ok: true };
  }),
};
