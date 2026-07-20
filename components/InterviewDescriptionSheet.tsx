"use client";

import { useEffect, useState, type ReactElement } from "react";
import { JobTitleLink } from "@/components/JobTitleLink";
import { MarkdownContent } from "@/components/MarkdownContent";
import { ProfileNameLink } from "@/components/ProfileNameLink";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { interviewDetailSlug } from "@/lib/interviewSlug";
import { updateInterview } from "@/lib/graphql/api";
import {
  type InterviewDetails,
  type InterviewWorkflowStatus,
} from "@/types";

export type InterviewDescriptionSheetRow = {
  _id: string;
  associatedApplication: string;
  associatedProfile: string;
  associatedJob: { company: string; title: string; link: string } | null;
  status?: InterviewWorkflowStatus;
  interview?: InterviewDetails | null;
};

export function InterviewDescriptionSheet({
  row,
  children,
  profileMap,
  profileDetailLinks,
  profileColors,
  onOpenInterview,
  onSaved,
  onBeforeOpen,
}: {
  row: InterviewDescriptionSheetRow;
  children: ReactElement;
  profileMap: Record<string, string>;
  profileDetailLinks?: Record<string, string>;
  profileColors?: Record<string, string>;
  onOpenInterview: () => void;
  onSaved: (description: string) => void;
  /** Return false to defer opening (call `open` later). */
  onBeforeOpen?: (open: () => void) => boolean;
}) {
  const iv = row.interview;
  const storedDescription = iv?.description ?? "";
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(storedDescription);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setEditing(false);
    setDraft(storedDescription);
    setError("");
  }, [row._id, storedDescription]);

  const handleOpenChange = (next: boolean) => {
    if (next && onBeforeOpen && !onBeforeOpen(() => setOpen(true))) {
      return;
    }
    setOpen(next);
  };

  const saveDescription = async () => {
    setSaving(true);
    setError("");
    try {
      const slug = interviewDetailSlug(row.associatedApplication, row._id);
      await updateInterview({
        slug,
        interview: {
          ...(iv ?? {}),
          description: draft.trim(),
        },
      });
      onSaved(draft.trim());
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const company = row.associatedJob?.company?.trim() || "—";
  const profileName = profileMap[row.associatedProfile] ?? row.associatedProfile;

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger render={children} />
      <SheetContent side="right" className="sm:max-w-lg min-w-lg">
        <SheetHeader className="border-b px-4 py-3 text-left">
          <SheetTitle className="text-sm">
            <ProfileNameLink
              profileId={row.associatedProfile}
              label={profileName}
              detailLink={profileDetailLinks?.[row.associatedProfile]}
              color={profileColors?.[row.associatedProfile]}
              className="text-sm font-semibold"
            />
          </SheetTitle>
          <p className="truncate text-xs text-muted-foreground">{company}</p>
          {row.associatedJob?.title ? (
            <JobTitleLink
              title={row.associatedJob.title}
              link={row.associatedJob.link}
              linkClassName="text-xs text-primary hover:underline"
            />
          ) : null}
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Description
            </span>
            {!editing ? (
              <Button type="button" variant="ghost" size="xs" onClick={() => setEditing(true)}>
                Edit
              </Button>
            ) : (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={saving}
                  onClick={() => {
                    setDraft(storedDescription);
                    setEditing(false);
                    setError("");
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="xs"
                  disabled={saving}
                  onClick={() => void saveDescription()}
                >
                  {saving ? "Saving…" : "Save"}
                </Button>
              </div>
            )}
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <div className="px-4 py-3">
              {error ? <p className="mb-2 text-sm text-destructive">{error}</p> : null}
              {editing ? (
                <Textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={16}
                  placeholder="Markdown supported…"
                  className="min-h-48 resize-y font-mono"
                />
              ) : (
                <MarkdownContent markdown={storedDescription} />
              )}
            </div>
          </ScrollArea>
        </div>

        <SheetFooter className="border-t px-4 py-4">
          <Button type="button" className="w-full" onClick={onOpenInterview}>
            Open interview
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
