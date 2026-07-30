"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ApplicationDetailsSidebar } from "@/components/ApplicationDetailsSidebar";
import {
  ApplicationTabbedPanels,
  type ApplicationContentTab,
} from "@/components/ApplicationTabbedPanels";
import type {
  ApplicationDetailModel,
  ApplicationInterviewListRow,
  ResumeTemplateOption,
} from "@/components/applicationDetailTypes";
import {
  createInterview,
  deleteApplications,
  loadApplication,
  loadIntervieweeOptions,
  loadInterviews,
  loadProfileOptions,
  loadTemplatesWithContent,
  updateApplicationsStatus,
} from "@/lib/graphql/api";

interface Profile {
  _id: string;
  detailLink?: string;
  profileName: string;
  color?: string;
}

export default function ApplicationDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin =
    sessionStatus === "authenticated" &&
    Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin);
  const id = params.id as string;
  const [application, setApplication] = useState<ApplicationDetailModel | null>(null);
  const [templates, setTemplates] = useState<ResumeTemplateOption[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [intervieweeMap, setIntervieweeMap] = useState<Record<string, string>>({});
  const [interviews, setInterviews] = useState<ApplicationInterviewListRow[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<ApplicationContentTab>("resume");
  const [loading, setLoading] = useState(true);

  const startNewInterview = async () => {
    try {
      const data = await createInterview(id);
      if (data?.slug) router.push(`/interviews/${data.slug}`);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!id) return;
    Promise.all([
      loadApplication(id),
      loadTemplatesWithContent(),
      loadProfileOptions(),
      loadIntervieweeOptions(),
    ])
      .then(([app, tmpls, profs, interviewees]) => {
        const appModel = app as unknown as ApplicationDetailModel;
        setApplication(appModel);
        setTemplates(tmpls as ResumeTemplateOption[]);
        setProfiles(profs);
        setIntervieweeMap(
          Object.fromEntries(
            (interviewees ?? []).map((p) => [p._id, p.name?.trim() || p._id])
          )
        );
        const tmplList = tmpls as ResumeTemplateOption[];
        if (appModel.templateId && tmplList.some((t) => t._id === appModel.templateId)) {
          setSelectedTemplateId(appModel.templateId);
        } else if (tmplList.length) {
          setSelectedTemplateId(tmplList[0]._id);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    loadInterviews({ applicationIds: [id], pageSize: 50, page: 1 })
      .then((data) => {
        setInterviews((data.interviews ?? []) as unknown as ApplicationInterviewListRow[]);
      })
      .catch(() => setInterviews([]));
  }, [id]);

  const profileMap = Object.fromEntries(
    profiles.map((p) => [p._id, p.profileName || p._id])
  );
  const profileDetailLinks = Object.fromEntries(
    profiles.map((p) => [p._id, p.detailLink ?? ""])
  );
  const profileColors = Object.fromEntries(
    profiles.map((p) => [p._id, p.color ?? ""])
  );

  const handleChangeStatus = async (status: string) => {
    const prev = application;
    setApplication((a) => (a ? { ...a, status } : a));
    try {
      await updateApplicationsStatus([id], { status });
    } catch {
      setApplication(prev);
    }
  };

  const handleToggleBot = async (bot: boolean) => {
    const prev = application;
    setApplication((a) => (a ? { ...a, bot } : a));
    try {
      await updateApplicationsStatus([id], { bot });
    } catch {
      setApplication(prev);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Delete this application?")) return;
    try {
      await deleteApplications([id]);
      router.push("/applications");
    } catch {
      // ignore
    }
  };

  if (loading || !application) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-muted-foreground">{loading ? "Loading..." : "Application not found."}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-h-full min-h-0 w-full max-w-7xl px-4 py-8">
      <div className="mb-4 flex items-center gap-2">
        <Button variant="link" size="sm" className="h-auto p-0" render={<Link href="/applications" />}>
          ← Applications
        </Button>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[320px_1fr]">
        <ApplicationDetailsSidebar
          application={application}
          applicationId={id}
          profileMap={profileMap}
          profileDetailLinks={profileDetailLinks}
          profileColors={profileColors}
          intervieweeMap={intervieweeMap}
          interviews={interviews}
          onStartNewInterview={startNewInterview}
          onDeleteApplication={handleDelete}
          onChangeStatus={isAdmin ? handleChangeStatus : undefined}
          isAdmin={isAdmin}
          onToggleBot={isAdmin ? handleToggleBot : undefined}
        />
        <ApplicationTabbedPanels
          application={application}
          applicationId={id}
          templates={templates}
          selectedTemplateId={selectedTemplateId}
          onTemplateIdChange={setSelectedTemplateId}
          activeTab={activeTab}
          onActiveTabChange={setActiveTab}
        />
      </div>
    </div>
  );
}
