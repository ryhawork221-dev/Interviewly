import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { collections, getDb } from "@/lib/db";
import { parseInterviewDetailSlug } from "@/lib/interviewSlug";
import { serializeInterviewForClient } from "@/lib/interviewSerialize";
import { normalizeInterviewForStorage } from "@/lib/interviewNormalize";
import {
  validateInterviewOptionalNumericFields,
  validateInterviewScheduledNumerics,
} from "@/lib/interviewFormValidation";
import {
  buildInterviewHistoryWithArchivedRound,
  hasScheduledSlot,
  shouldArchivePreviousInterviewRound,
} from "@/lib/interviewHistory";
import {
  APPLICATION_STAGES,
  INTERVIEW_WORKFLOW_STATUSES,
  type ApplicationStage,
  type AssociatedJob,
  type InterviewDetails,
  type InterviewWorkflowStatus,
  type ScheduleQueueMode,
} from "@/types";
import { ObjectId, type Document, type WithId } from "mongodb";
import {
  interviewHasInterviewerAccess,
  loadInterviewerAccessKeys,
  userInterviewerIds,
  userProfileIds,
  type UserAccessFields,
} from "@/lib/userAccess";

const APPLICATION_STAGE_SET = new Set<string>(APPLICATION_STAGES);
const INTERVIEW_STATUS_SET = new Set<string>(INTERVIEW_WORKFLOW_STATUSES);

async function loadUserAccess(db: Awaited<ReturnType<typeof getDb>>, email: string) {
  const user = await db.collection(collections.users).findOne({ email });
  if (!user) return null;
  const isAdmin = Boolean((user as { isAdmin?: boolean }).isAdmin);
  const profileIds = userProfileIds(user as UserAccessFields);
  const interviewerIds = userInterviewerIds(user as UserAccessFields);
  const interviewerAccess = await loadInterviewerAccessKeys(db, isAdmin, interviewerIds);
  return { isAdmin, profileIds, interviewerAccess };
}

function canAccessProfile(isAdmin: boolean, profileIds: ObjectId[], profileOid: ObjectId): boolean {
  if (isAdmin) return true;
  return profileIds.some((p) => p.equals(profileOid));
}

function canAccessInterview(
  isAdmin: boolean,
  profileIds: ObjectId[],
  profileOid: ObjectId,
  interviewDetails: InterviewDetails | null | undefined,
  interviewerAccess: Awaited<ReturnType<typeof loadInterviewerAccessKeys>>
): boolean {
  if (!canAccessProfile(isAdmin, profileIds, profileOid)) return false;
  return interviewHasInterviewerAccess(
    interviewerAccess,
    interviewDetails as { interviewerId?: string; who?: string } | null | undefined
  );
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { slug } = await params;
    const parsed = parseInterviewDetailSlug(decodeURIComponent(slug));
    if (!parsed) {
      return NextResponse.json({ error: "Invalid interview link" }, { status: 400 });
    }
    const interviewOid = new ObjectId(parsed.interviewId);
    const applicationOid = new ObjectId(parsed.applicationId);

    const db = await getDb();
    const auth = await loadUserAccess(db, session.user.email);
    if (!auth) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const { isAdmin, profileIds, interviewerAccess } = auth;
    if (!isAdmin && !profileIds.length) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const ivColl = db.collection(collections.interviews);
    const interview = await ivColl.findOne({ _id: interviewOid });
    if (!interview) return NextResponse.json({ error: "Interview not found" }, { status: 404 });
    const appOnIv = interview.associatedApplication as ObjectId;
    if (!appOnIv.equals(applicationOid)) {
      return NextResponse.json({ error: "Invalid interview link" }, { status: 400 });
    }

    const application = await db.collection(collections.applications).findOne({ _id: applicationOid });
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });
    const profileOid = application.associatedProfile as ObjectId;
    if (
      !canAccessInterview(
        isAdmin,
        profileIds,
        profileOid,
        interview.interview as InterviewDetails | undefined,
        interviewerAccess
      )
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const payload = {
      ...serializeInterviewForClient(interview as WithId<Document>, {
        associatedJob: application.associatedJob as AssociatedJob,
        applicationCreatedAt: application.createdAt as Date,
        includeHistory: true,
      }),
      applicationId: applicationOid.toString(),
    };
    return NextResponse.json(payload);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to load interview" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { slug } = await params;
    const parsed = parseInterviewDetailSlug(decodeURIComponent(slug));
    if (!parsed) {
      return NextResponse.json({ error: "Invalid interview link" }, { status: 400 });
    }
    const interviewOid = new ObjectId(parsed.interviewId);
    const applicationOid = new ObjectId(parsed.applicationId);

    const db = await getDb();
    const auth = await loadUserAccess(db, session.user.email);
    if (!auth) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const { isAdmin, profileIds, interviewerAccess } = auth;
    if (!isAdmin && !profileIds.length) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const ivColl = db.collection(collections.interviews);
    const existing = await ivColl.findOne({ _id: interviewOid });
    if (!existing) return NextResponse.json({ error: "Interview not found" }, { status: 404 });
    const appOnIv = existing.associatedApplication as ObjectId;
    if (!appOnIv.equals(applicationOid)) {
      return NextResponse.json({ error: "Invalid interview link" }, { status: 400 });
    }

    const application = await db.collection(collections.applications).findOne({ _id: applicationOid });
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });
    const profileOid = application.associatedProfile as ObjectId;
    if (
      !canAccessInterview(
        isAdmin,
        profileIds,
        profileOid,
        existing.interview as InterviewDetails | undefined,
        interviewerAccess
      )
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json()) as {
      stage?: string;
      status?: string;
      scheduleQueueMode?: ScheduleQueueMode | null;
      interview?: Record<string, unknown>;
      reschedule?: boolean;
    };

    const now = new Date();

    if (body.reschedule === true) {
      if (existing.status !== "scheduled") {
        return NextResponse.json({ error: "Only scheduled interviews can be rescheduled" }, { status: 400 });
      }
      const otherScheduling = await ivColl.findOne({
        associatedApplication: applicationOid,
        status: "scheduling" as InterviewWorkflowStatus,
      });
      if (otherScheduling) {
        return NextResponse.json(
          {
            error:
              "Another interview for this application is already in scheduling. Finish or delete it before rescheduling this one.",
          },
          { status: 409 }
        );
      }

      const prevIvRaw = existing.interview;
      const prevIv =
        prevIvRaw && typeof prevIvRaw === "object" && !Array.isArray(prevIvRaw)
          ? { ...(prevIvRaw as Record<string, unknown>) }
          : {};
      const clearedBase = { ...prevIv } as Record<string, unknown>;
      delete clearedBase.date;
      delete clearedBase.time;
      delete clearedBase.durationMinutes;
      const newInterviewSub = normalizeInterviewForStorage(clearedBase);

      const insertDoc = {
        associatedApplication: applicationOid,
        associatedProfile: profileOid,
        stage: existing.stage,
        status: "scheduling" as InterviewWorkflowStatus,
        scheduleQueueMode: "todo" as const,
        interview: newInterviewSub,
        createdAt: now,
        updatedAt: now,
      };
      const insertResult = await ivColl.insertOne(insertDoc);
      const newId = insertResult.insertedId;

      const markPrev = await ivColl.updateOne(
        { _id: interviewOid, status: "scheduled" as InterviewWorkflowStatus },
        {
          $set: {
            status: "rescheduled" as InterviewWorkflowStatus,
            rescheduledToInterviewId: newId,
            scheduleQueueMode: null,
            updatedAt: now,
          },
        }
      );
      if (markPrev.modifiedCount !== 1) {
        await ivColl.deleteOne({ _id: newId });
        return NextResponse.json({ error: "Could not mark the original interview as rescheduled" }, { status: 500 });
      }

      const created = await ivColl.findOne({ _id: newId });
      if (!created) {
        return NextResponse.json({ error: "Failed to load new interview row" }, { status: 500 });
      }
      const payload = serializeInterviewForClient(created as WithId<Document>, {
        associatedJob: application.associatedJob as AssociatedJob,
        applicationCreatedAt: application.createdAt as Date,
        includeHistory: true,
      }) as Record<string, unknown>;
      payload.applicationId = applicationOid.toString();
      payload.rescheduledFromInterviewId = interviewOid.toString();
      return NextResponse.json(payload);
    }

    const $set: Record<string, unknown> = { updatedAt: now };

    if (body.stage !== undefined) {
      if (!APPLICATION_STAGE_SET.has(body.stage)) {
        return NextResponse.json({ error: "Invalid stage" }, { status: 400 });
      }
      $set.stage = body.stage as ApplicationStage;
    }
    if (body.status !== undefined) {
      if (!INTERVIEW_STATUS_SET.has(body.status)) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      }
      $set.status = body.status as InterviewWorkflowStatus;
    }
    if (body.scheduleQueueMode !== undefined) {
      if (body.scheduleQueueMode === null) {
        $set.scheduleQueueMode = null;
      } else if (body.scheduleQueueMode === "todo" || body.scheduleQueueMode === "waiting") {
        $set.scheduleQueueMode = body.scheduleQueueMode;
      } else {
        return NextResponse.json({ error: "Invalid schedule queue mode" }, { status: 400 });
      }
    }

    const prevIvRaw = existing.interview;
    const prevIv =
      prevIvRaw && typeof prevIvRaw === "object" && !Array.isArray(prevIvRaw)
        ? { ...(prevIvRaw as Record<string, unknown>) }
        : {};

    if (body.interview !== undefined) {
      if (body.interview !== null && typeof body.interview !== "object") {
        return NextResponse.json({ error: "Invalid interview payload" }, { status: 400 });
      }
      const incoming = (body.interview ?? {}) as Record<string, unknown>;
      const merged = normalizeInterviewForStorage({ ...prevIv, ...incoming }) as Record<string, unknown>;
      const partialErr = validateInterviewOptionalNumericFields(merged as InterviewDetails);
      if (partialErr) {
        return NextResponse.json({ error: partialErr }, { status: 400 });
      }
      if (shouldArchivePreviousInterviewRound(prevIv, merged)) {
        const archivedAtIso = now.toISOString();
        const priorHistory = Array.isArray(existing.interviewHistory) ? existing.interviewHistory : [];
        $set.interviewHistory = buildInterviewHistoryWithArchivedRound(priorHistory, prevIv, archivedAtIso);
      }
      $set.interview = merged;
    }

    const effectiveInterview = (
      $set.interview !== undefined
        ? ($set.interview as Record<string, unknown>)
        : (normalizeInterviewForStorage({ ...prevIv }) as Record<string, unknown>)
    ) as InterviewDetails;

    const statusAfterPatch =
      ($set.status as InterviewWorkflowStatus | undefined) ?? (existing.status as InterviewWorkflowStatus);

    if (statusAfterPatch === "scheduled") {
      const schedErr = validateInterviewScheduledNumerics(effectiveInterview);
      if (schedErr) {
        return NextResponse.json({ error: schedErr }, { status: 400 });
      }
    }

    /** Full slot while still in scheduling → treat as confirmed; list under Interviews, not Schedule. */
    if (
      statusAfterPatch === "scheduling" &&
      hasScheduledSlot(effectiveInterview) &&
      validateInterviewScheduledNumerics(effectiveInterview) === null
    ) {
      $set.status = "scheduled";
      $set.scheduleQueueMode = null;
    }

    await ivColl.updateOne({ _id: interviewOid }, { $set });
    const updated = await ivColl.findOne({ _id: interviewOid });
    if (!updated) return NextResponse.json({ error: "Update failed" }, { status: 500 });

    return NextResponse.json(
      serializeInterviewForClient(updated as WithId<Document>, {
        associatedJob: application.associatedJob as AssociatedJob,
        applicationCreatedAt: application.createdAt as Date,
        includeHistory: true,
      })
    );
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to update interview" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { slug } = await params;
    const parsed = parseInterviewDetailSlug(decodeURIComponent(slug));
    if (!parsed) {
      return NextResponse.json({ error: "Invalid interview link" }, { status: 400 });
    }
    const interviewOid = new ObjectId(parsed.interviewId);
    const applicationOid = new ObjectId(parsed.applicationId);

    const db = await getDb();
    const auth = await loadUserAccess(db, session.user.email);
    if (!auth) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const { isAdmin, profileIds, interviewerAccess } = auth;
    if (!isAdmin && !profileIds.length) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const ivColl = db.collection(collections.interviews);
    const interview = await ivColl.findOne({ _id: interviewOid });
    if (!interview) return NextResponse.json({ error: "Interview not found" }, { status: 404 });
    const appOnIv = interview.associatedApplication as ObjectId;
    if (!appOnIv.equals(applicationOid)) {
      return NextResponse.json({ error: "Invalid interview link" }, { status: 400 });
    }

    const application = await db.collection(collections.applications).findOne({ _id: applicationOid });
    if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });
    const profileOid = application.associatedProfile as ObjectId;
    if (
      !canAccessInterview(
        isAdmin,
        profileIds,
        profileOid,
        interview.interview as InterviewDetails | undefined,
        interviewerAccess
      )
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const result = await ivColl.deleteOne({ _id: interviewOid });
    if (result.deletedCount !== 1) {
      return NextResponse.json({ error: "Delete failed" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to delete interview" }, { status: 500 });
  }
}
