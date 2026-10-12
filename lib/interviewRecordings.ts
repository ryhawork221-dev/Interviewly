import { createWriteStream } from "fs";
import { mkdir, readdir, rename, stat, unlink } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { getServerSession } from "next-auth";
import { ObjectId, type Document, type WithId } from "mongodb";
import { authOptions } from "@/lib/auth";
import { collections, getDb } from "@/lib/db";
import { isInterviewPast, type InterviewScheduleFields } from "@/lib/interviewScheduledAt";
import {
  INTERVIEW_RECORDING_MAX_BYTES,
  INTERVIEW_RECORDING_TOO_LARGE_MESSAGE,
  extensionForRecording,
  interviewRecordingBaseName,
  planRecordingFilenames,
  recordingKind,
} from "@/lib/interviewRecordingName";
import {
  interviewHasIntervieweeAccess,
  loadIntervieweeAccessKeys,
  userIntervieweeIds,
  userProfileIds,
  type UserAccessFields,
} from "@/lib/userAccess";
import { isAdminRole } from "@/lib/userRole";
import type { InterviewDetails } from "@/types";

export const INTERVIEW_RECORDINGS_DIR = path.join(process.cwd(), "public", "uploads", "recordings");

const recordingWriteLocks = new Map<string, Promise<void>>();

function withRecordingWriteLock<T>(interviewId: string, task: () => Promise<T>): Promise<T> {
  const previous = recordingWriteLocks.get(interviewId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(task);
  const settled = run.then(
    () => undefined,
    () => undefined
  );
  recordingWriteLocks.set(interviewId, settled);
  return run.finally(() => {
    if (recordingWriteLocks.get(interviewId) === settled) recordingWriteLocks.delete(interviewId);
  });
}

export class InterviewRecordingError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function profileDisplayName(profile: Document | null | undefined): string {
  if (!profile) return "";
  const detail = profile.detail as { firstName?: string; lastName?: string } | undefined;
  const fromDetail = [detail?.firstName, detail?.lastName].filter(Boolean).join(" ").trim();
  if (fromDetail) return fromDetail;
  const info = (profile.profile as { info?: { name?: string } } | undefined)?.info;
  return (info?.name ?? "").trim();
}

function recordingsFromDoc(doc: Document): string[] {
  if (!Array.isArray(doc.recordings)) return [];
  return doc.recordings.filter((item): item is string => typeof item === "string" && item.length > 0);
}

export type InterviewRecordingContext = {
  interviewId: string;
  interview: WithId<Document>;
  recordings: string[];
};

export async function loadInterviewRecordingContext(
  interviewId: string
): Promise<InterviewRecordingContext> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) throw new InterviewRecordingError("Unauthorized", 401);
  if (!ObjectId.isValid(interviewId)) {
    throw new InterviewRecordingError("Invalid interview", 400);
  }

  const db = await getDb();
  const user = await db.collection(collections.users).findOne({ email });
  if (!user) throw new InterviewRecordingError("User not found", 404);

  const isAdmin = isAdminRole((session?.user as { role?: string } | undefined)?.role);
  const profileIds = userProfileIds(user as UserAccessFields);
  if (!isAdmin && !profileIds.length) throw new InterviewRecordingError("Forbidden", 403);

  const interview = await db.collection(collections.interviews).findOne({
    _id: new ObjectId(interviewId),
  });
  if (!interview) throw new InterviewRecordingError("Interview not found", 404);

  const applicationId = interview.associatedApplication as ObjectId;
  const application = await db.collection(collections.applications).findOne({ _id: applicationId });
  if (!application) throw new InterviewRecordingError("Application not found", 404);

  const profileOid = application.associatedProfile as ObjectId;
  const intervieweeAccess = await loadIntervieweeAccessKeys(
    db,
    isAdmin,
    userIntervieweeIds(user as UserAccessFields)
  );
  const details = interview.interview as InterviewDetails | null | undefined;
  if (
    !isAdmin &&
    !profileIds.some((id) => id.equals(profileOid))
  ) {
    throw new InterviewRecordingError("Forbidden", 403);
  }
  if (!interviewHasIntervieweeAccess(intervieweeAccess, details)) {
    throw new InterviewRecordingError("Forbidden", 403);
  }

  if (!isInterviewPast(details as InterviewScheduleFields | null | undefined)) {
    throw new InterviewRecordingError("Recordings are only available for past interviews", 400);
  }

  return {
    interviewId,
    interview,
    recordings: recordingsFromDoc(interview),
  };
}

export function recordingFilePath(interviewId: string, filename: string): string {
  if (!ObjectId.isValid(interviewId)) {
    throw new InterviewRecordingError("Invalid interview", 400);
  }
  if (!filename || filename !== path.basename(filename) || filename.includes("..")) {
    throw new InterviewRecordingError("Invalid recording name", 400);
  }
  if (!recordingKind(filename)) {
    throw new InterviewRecordingError("Invalid recording name", 400);
  }
  const dir = path.resolve(INTERVIEW_RECORDINGS_DIR);
  const resolved = path.resolve(dir, filename);
  const rel = path.relative(dir, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new InterviewRecordingError("Invalid recording name", 400);
  }
  return resolved;
}

async function recordingNameParts(interview: Document) {
  const db = await getDb();
  const details = (interview.interview ?? {}) as InterviewDetails;
  const application = await db.collection(collections.applications).findOne({
    _id: interview.associatedApplication as ObjectId,
  });
  const company =
    (application?.associatedJob as { company?: string } | undefined)?.company ?? "";
  const profileOid = application?.associatedProfile as ObjectId | undefined;
  const profile = profileOid
    ? await db.collection(collections.profiles).findOne({ _id: profileOid })
    : null;

  let interviewee = "";
  const intervieweeId = details.intervieweeId?.trim();
  if (intervieweeId && ObjectId.isValid(intervieweeId)) {
    const person = await db.collection(collections.users).findOne({
      _id: new ObjectId(intervieweeId),
    });
    interviewee = String((person as { name?: string } | null)?.name ?? "").trim();
  }
  if (!interviewee) interviewee = details.who?.trim() ?? "";

  return interviewRecordingBaseName({
    date: details.date,
    time: details.time,
    company,
    profile: profileDisplayName(profile),
    interviewee,
  });
}

export async function saveInterviewRecordings(
  interviewId: string,
  files: File[],
  signal?: AbortSignal
): Promise<string[]> {
  return withRecordingWriteLock(interviewId, () =>
    saveInterviewRecordingsLocked(interviewId, files, signal)
  );
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException("The operation was aborted", "AbortError");
  }
}

async function saveInterviewRecordingsLocked(
  interviewId: string,
  files: File[],
  signal?: AbortSignal
): Promise<string[]> {
  if (!files.length) throw new InterviewRecordingError("Choose a video or audio file", 400);

  const ctx = await loadInterviewRecordingContext(interviewId);
  const extensions: string[] = [];
  for (const file of files) {
    if (file.size <= 0) throw new InterviewRecordingError("Empty files cannot be uploaded", 400);
    if (file.size > INTERVIEW_RECORDING_MAX_BYTES) {
      throw new InterviewRecordingError(INTERVIEW_RECORDING_TOO_LARGE_MESSAGE, 400);
    }
    const ext = extensionForRecording(file);
    if (!ext) {
      throw new InterviewRecordingError("Only video and audio files can be uploaded", 400);
    }
    extensions.push(ext);
  }

  throwIfAborted(signal);
  const base = await recordingNameParts(ctx.interview);
  throwIfAborted(signal);
  await mkdir(INTERVIEW_RECORDINGS_DIR, { recursive: true });
  const onDisk = await readdir(INTERVIEW_RECORDINGS_DIR).catch(() => [] as string[]);
  const reserved = onDisk.filter((name) => !ctx.recordings.includes(name));
  const plan = planRecordingFilenames(base, ctx.recordings, extensions, reserved);

  const renamed: { from: string; to: string }[] = [];
  const written: string[] = [];
  try {
    for (const change of plan.renames) {
      await rename(
        recordingFilePath(interviewId, change.from),
        recordingFilePath(interviewId, change.to)
      );
      renamed.push(change);
    }
    for (let i = 0; i < files.length; i++) {
      throwIfAborted(signal);
      const filename = plan.created[i]!;
      const dest = recordingFilePath(interviewId, filename);
      const nodeStream = Readable.fromWeb(
        files[i]!.stream() as import("stream/web").ReadableStream<Uint8Array>
      );
      await pipeline(nodeStream, createWriteStream(dest), signal ? { signal } : undefined);
      written.push(filename);
    }

    throwIfAborted(signal);
    const db = await getDb();
    await db.collection(collections.interviews).updateOne(
      { _id: new ObjectId(interviewId) },
      {
        $set: {
          recordings: plan.recordings,
          updatedAt: new Date(),
        },
      }
    );
  } catch (err) {
    await Promise.all(
      written.map((name) => unlink(recordingFilePath(interviewId, name)).catch(() => undefined))
    );
    await Promise.all(
      renamed.map((change) =>
        rename(
          recordingFilePath(interviewId, change.to),
          recordingFilePath(interviewId, change.from)
        ).catch(() => undefined)
      )
    );
    if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) throw err;
    if (err instanceof InterviewRecordingError) throw err;
    console.error("Failed to save interview recordings:", err);
    throw new InterviewRecordingError("Failed to save recordings", 500);
  }

  return plan.recordings;
}

export async function deleteInterviewRecording(
  interviewId: string,
  filename: string
): Promise<string[]> {
  return withRecordingWriteLock(interviewId, () => deleteInterviewRecordingLocked(interviewId, filename));
}

async function deleteInterviewRecordingLocked(
  interviewId: string,
  filename: string
): Promise<string[]> {
  const ctx = await loadInterviewRecordingContext(interviewId);
  if (!ctx.recordings.includes(filename)) {
    throw new InterviewRecordingError("Recording not found", 404);
  }
  const next = ctx.recordings.filter((name) => name !== filename);
  const db = await getDb();
  await db.collection(collections.interviews).updateOne(
    { _id: new ObjectId(interviewId) },
    { $set: { recordings: next, updatedAt: new Date() } }
  );
  await unlink(recordingFilePath(interviewId, filename)).catch((err: NodeJS.ErrnoException) => {
    if (err?.code !== "ENOENT") throw err;
  });
  return next;
}

export async function openInterviewRecording(
  interviewId: string,
  filename: string
): Promise<{ filePath: string; size: number }> {
  const ctx = await loadInterviewRecordingContext(interviewId);
  if (!ctx.recordings.includes(filename)) {
    throw new InterviewRecordingError("Recording not found", 404);
  }
  const filePath = recordingFilePath(interviewId, filename);
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new InterviewRecordingError("Recording not found", 404);
    return { filePath, size: info.size };
  } catch (err) {
    if (err instanceof InterviewRecordingError) throw err;
    throw new InterviewRecordingError("Recording not found", 404);
  }
}
