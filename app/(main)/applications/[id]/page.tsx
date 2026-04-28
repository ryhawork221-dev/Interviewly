"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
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

interface Profile {
  _id: string;
  detailLink?: string;
  profile: { info: { name: string } };
}

export default function ApplicationDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [application, setApplication] = useState<ApplicationDetailModel | null>(null);
  const [templates, setTemplates] = useState<ResumeTemplateOption[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [interviews, setInterviews] = useState<ApplicationInterviewListRow[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<ApplicationContentTab>("resume");
  const [loading, setLoading] = useState(true);

  const startNewInterview = async () => {
    const res = await fetch("/api/interviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicationId: id }),
    });
    const data = (await res.json()) as { slug?: string };
    if (res.ok && data.slug) {
      router.push(`/interviews/${data.slug}`);
    }
  };

  useEffect(() => {
    if (!id) return;
    Promise.all([
      fetch(`/api/applications/${id}`).then((r) => r.json()),
      fetch("/api/templates").then((r) => r.json()),
      fetch("/api/profiles").then((r) => r.json()),
    ])
      .then(([app, tmpls, profs]) => {
        setApplication(app);
        setTemplates(tmpls);
        setProfiles(profs);
        if (tmpls.length && !selectedTemplateId) setSelectedTemplateId(tmpls[0]._id);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    fetch(`/api/interviews?applicationId=${encodeURIComponent(id)}&pageSize=50&page=1`)
      .then((r) => r.json())
      .then((data: { interviews?: ApplicationInterviewListRow[] }) => {
        setInterviews(data.interviews ?? []);
      })
      .catch(() => setInterviews([]));
  }, [id]);

  const profileMap = Object.fromEntries(
    profiles.map((p) => [p._id, p.profile?.info?.name ?? p._id])
  );
  const profileDetailLinks = Object.fromEntries(
    profiles.map((p) => [p._id, p.detailLink ?? ""])
  );

  const handleDelete = async () => {
    if (!confirm("Delete this application?")) return;
    const res = await fetch(`/api/applications/${id}`, { method: "DELETE" });
    if (res.ok) router.push("/applications");
  };

  if (loading || !application) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-zinc-500">{loading ? "Loading..." : "Application not found."}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-4 flex items-center gap-2">
        <Link href="/applications" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
          ← Applications
        </Link>
      </div>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <ApplicationDetailsSidebar
          application={application}
          applicationId={id}
          profileMap={profileMap}
          profileDetailLinks={profileDetailLinks}
          interviews={interviews}
          onStartNewInterview={startNewInterview}
          onDeleteApplication={handleDelete}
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
