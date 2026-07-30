"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApplicationDetailsSidebar } from "@/components/ApplicationDetailsSidebar";
import {
  ApplicationTabbedPanels,
  type ApplicationContentTab,
} from "@/components/ApplicationTabbedPanels";
import { InterviewSchedulingPanel } from "@/components/InterviewSchedulingPanel";
import { normalizeStoredInterviewTime } from "@/components/InterviewSlotPicker";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import type {
  ApplicationDetailModel,
  ApplicationInterviewListRow,
  ResumeTemplateOption,
} from "@/components/applicationDetailTypes";
import type { AssociatedJob, InterviewDetails, InterviewWorkflowStatus, ScheduleQueueMode } from "@/types";
import {
  createInterview,
  deleteApplications,
  loadApplication,
  loadInterview,
  loadIntervieweeOptions,
  loadInterviews,
  loadProfileOptions,
  loadTemplatesWithContent,
  updateApplicationsStatus,
  updateInterview,
} from "@/lib/graphql/api";
import { toastPromise } from "@/lib/toast";

interface InterviewPayload {
  _id: string;
  applicationId: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: AssociatedJob | null;
  applicationCreatedAt?: string;
  status: InterviewWorkflowStatus;
  scheduleQueueMode?: ScheduleQueueMode | null;
  interview: InterviewDetails | null;
  createdAt: string;
  updatedAt: string;
  /** Present when this row was superseded by a new scheduling interview. */
  rescheduledToInterviewId?: string | null;
}

interface IntervieweeOption {
  _id: string;
  name: string;
  avatar?: string | null;
}

interface Profile {
  _id: string;
  detailLink?: string;
  profileName: string;
  color?: string;
}

export default function InterviewDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin =
    sessionStatus === "authenticated" &&
    Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin);
  const slug = typeof params.slug === "string" ? params.slug : "";
  const [data, setData] = useState<InterviewPayload | null>(null);
  const [application, setApplication] = useState<ApplicationDetailModel | null>(null);
  const [templates, setTemplates] = useState<ResumeTemplateOption[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [interviews, setInterviews] = useState<ApplicationInterviewListRow[]>([]);
  const [interviewees, setInterviewees] = useState<IntervieweeOption[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [activeTab, setActiveTab] = useState<ApplicationContentTab>("resume");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [error, setError] = useState("");

  const loadApplicationContext = useCallback(async (appId: string) => {
    const [app, tmpls, profs, ivList] = await Promise.all([
      loadApplication(appId),
      loadTemplatesWithContent(),
      loadProfileOptions(),
      loadInterviews({ applicationIds: [appId], pageSize: 50, page: 1 }),
    ]);
    if (!app) throw new Error("Failed to load application");
    setApplication(app as unknown as ApplicationDetailModel);
    setTemplates(tmpls as ResumeTemplateOption[]);
    setProfiles(profs as Profile[]);
    setInterviews((ivList.interviews ?? []) as unknown as ApplicationInterviewListRow[]);
    setSelectedTemplateId((prev) => (tmpls.length && !prev ? tmpls[0]!._id : prev));
  }, []);

  const load = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError("");
    try {
      const iv = await loadInterview(slug);
      if (!iv) throw new Error("Failed to load interview");
      const payload = iv as unknown as InterviewPayload;
      setData(payload);
      await loadApplicationContext(payload.applicationId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
      setData(null);
      setApplication(null);
    } finally {
      setLoading(false);
    }
  }, [slug, loadApplicationContext]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    loadIntervieweeOptions()
      .then((arr) => {
        if (Array.isArray(arr)) setInterviewees(arr as IntervieweeOption[]);
      })
      .catch(() => {});
  }, []);

  const patchField = <K extends keyof InterviewPayload>(key: K, value: InterviewPayload[K]) => {
    setData((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const patchInterview = (partial: Partial<InterviewDetails>) => {
    setData((prev) => {
      if (!prev) return prev;
      const cur = (prev.interview && typeof prev.interview === "object" ? prev.interview : {}) as InterviewDetails;
      return {
        ...prev,
        interview: { ...cur, ...partial },
      };
    });
  };

  const handleSave = async () => {
    if (!slug || !data) return;
    setSaving(true);
    try {
      const rawIv = { ...(data.interview ?? {}) } as InterviewDetails;
      const interview = {
        ...rawIv,
        time: normalizeStoredInterviewTime(rawIv.time as string | undefined),
        platform: rawIv.platform === "phone" ? ("phone" as const) : ("video" as const),
      };
      const j = await toastPromise(
        updateInterview({
          slug,
          status: data.status,
          scheduleQueueMode: data.status === "scheduling" ? data.scheduleQueueMode ?? "todo" : null,
          interview,
        }),
        {
          loading: "Saving interview…",
          success: "Interview saved",
          error: (e) => (e instanceof Error ? e.message : "Save failed"),
        },
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              ...(j as Partial<InterviewPayload>),
              applicationId: prev.applicationId,
            }
          : (j as unknown as InterviewPayload)
      );
    } catch {
      // toastPromise already surfaced the error
    } finally {
      setSaving(false);
    }
  };

  const handleReschedule = async () => {
    if (!slug || !data) return;
    if (
      !confirm(
        "Reschedule? This interview will stay on file as “Rescheduled” with the same details, and a new scheduling row will appear on the Schedule tab for a new slot."
      )
    ) {
      return;
    }
    setRescheduling(true);
    try {
      const j = await toastPromise(updateInterview({ slug, reschedule: true }), {
        loading: "Rescheduling…",
        success: "Interview rescheduled",
        error: (e) => (e instanceof Error ? e.message : "Reschedule failed"),
      });
      const next = j as unknown as InterviewPayload;
      const appId = data.applicationId;
      const newSlug = interviewDetailSlug(appId, next._id);
      setData({ ...next, applicationId: appId });
      router.replace(`/interviews/${encodeURIComponent(newSlug)}`);
      await loadApplicationContext(appId);
    } catch {
      // toastPromise already surfaced the error
    } finally {
      setRescheduling(false);
    }
  };

  const startNewInterview = async () => {
    if (!application) return;
    try {
      const body = await createInterview(application._id);
      if (body?.slug) router.push(`/interviews/${body.slug}`);
    } catch {
      // ignore
    }
  };

  const handleDeleteApplication = async () => {
    if (!application) return;
    if (!confirm("Delete this application? All interviews for it will be removed.")) return;
    try {
      await deleteApplications([application._id]);
      router.push("/applications");
    } catch {
      // ignore
    }
  };

  const handleChangeStatus = async (status: string) => {
    if (!application) return;
    const prev = application;
    setApplication({ ...application, status });
    try {
      await updateApplicationsStatus([application._id], { status });
    } catch {
      setApplication(prev);
    }
  };

  const handleToggleBot = async (bot: boolean) => {
    if (!application) return;
    const prev = application;
    setApplication({ ...application, bot });
    try {
      await updateApplicationsStatus([application._id], { bot });
    } catch {
      setApplication(prev);
    }
  };

  if (!slug) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-muted-foreground">Invalid link.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-muted-foreground">Loading…</p>
      </div>
    );
  }

  if (error && (!data || !application)) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
        <Button
          type="button"
          variant="link"
          className="mt-4 h-auto p-0"
          onClick={() => router.push("/interviews")}
        >
          Back to Interviews
        </Button>
      </div>
    );
  }

  if (!data || !application) return null;

  const profileMap = Object.fromEntries(
    profiles.map((p) => [p._id, p.profileName || p._id])
  );
  const profileDetailLinks = Object.fromEntries(
    profiles.map((p) => [p._id, p.detailLink ?? ""])
  );
  const profileColors = Object.fromEntries(
    profiles.map((p) => [p._id, p.color ?? ""])
  );
  const intervieweeMap = Object.fromEntries(
    interviewees.map((p) => [p._id, p.name?.trim() || p._id])
  );

  return (
    <div className="mx-auto max-w-400 px-4 py-8">
      {data.status === "rescheduled" && data.rescheduledToInterviewId ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
          This interview was rescheduled. The details below are the record from before the change.{" "}
          <Link
            href={`/interviews/${interviewDetailSlug(data.applicationId, data.rescheduledToInterviewId)}`}
            className="font-medium text-blue-700 underline hover:text-blue-800 dark:text-blue-300 dark:hover:text-blue-200"
          >
            Open the new scheduling row
          </Link>
          .
        </div>
      ) : null}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Button variant="link" size="sm" className="h-auto p-0" render={<Link href="/interviews" />}>
          ← Interviews
        </Button>
        <span className="text-border">·</span>
        <Button variant="link" size="sm" className="h-auto p-0" render={<Link href="/applications" />}>
          Applications
        </Button>
        <span className="text-border">·</span>
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0"
          render={<Link href={`/applications/${application._id}`} />}
        >
          Application only view
        </Button>
      </div>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(240px,280px)_1fr_minmax(260px,300px)] lg:items-start">
        <div className="order-1 lg:order-0">
          <ApplicationDetailsSidebar
            application={application}
            applicationId={application._id}
            profileMap={profileMap}
            profileDetailLinks={profileDetailLinks}
            profileColors={profileColors}
            intervieweeMap={intervieweeMap}
            interviews={interviews}
            onStartNewInterview={startNewInterview}
            onDeleteApplication={handleDeleteApplication}
            highlightInterviewId={data._id}
            onChangeStatus={isAdmin ? handleChangeStatus : undefined}
            isAdmin={isAdmin}
            onToggleBot={isAdmin ? handleToggleBot : undefined}
          />
        </div>

        <div className="order-3 min-w-0 lg:order-0">
          <ApplicationTabbedPanels
            application={application}
            applicationId={application._id}
            templates={templates}
            selectedTemplateId={selectedTemplateId}
            onTemplateIdChange={setSelectedTemplateId}
            activeTab={activeTab}
            onActiveTabChange={setActiveTab}
          />
        </div>

        <div className="order-2 lg:order-0">
          <InterviewSchedulingPanel
            data={{
              _id: data._id,
              status: data.status,
              scheduleQueueMode: data.scheduleQueueMode,
              interview: data.interview,
            }}
            interviewees={interviewees}
            saving={saving}
            rescheduling={rescheduling}
            patchField={(key, value) =>
              patchField(key as keyof InterviewPayload, value as InterviewPayload[keyof InterviewPayload])
            }
            patchInterview={patchInterview}
            onSave={handleSave}
            onReschedule={handleReschedule}
          />
        </div>
      </div>
    </div>
  );
}
