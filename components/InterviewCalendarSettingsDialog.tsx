"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  DEFAULT_INTERVIEW_CALENDAR_SETTINGS,
  loadInterviewCalendarSettings,
  saveInterviewCalendarSettings,
  type InterviewCalendarSettings,
  type InterviewCalendarViewport,
} from "@/lib/interviewCalendarSettings";
import {
  INTERVIEW_TAB_STATUSES,
  INTERVIEW_WORKFLOW_LABELS,
  type InterviewWorkflowStatus,
} from "@/types";

export function InterviewCalendarSettingsDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (settings: InterviewCalendarSettings) => void;
}) {
  const [draft, setDraft] = useState<InterviewCalendarSettings>(() =>
    loadInterviewCalendarSettings()
  );

  useEffect(() => {
    if (!open) return;
    setDraft(loadInterviewCalendarSettings());
  }, [open]);

  const visibleSet = useMemo(() => new Set(draft.visibleStatuses), [draft.visibleStatuses]);
  const allChecked = INTERVIEW_TAB_STATUSES.every((s) => visibleSet.has(s));
  const someChecked = INTERVIEW_TAB_STATUSES.some((s) => visibleSet.has(s));

  const toggleAll = (checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      visibleStatuses: checked
        ? [...INTERVIEW_TAB_STATUSES]
        : [...DEFAULT_INTERVIEW_CALENDAR_SETTINGS.visibleStatuses],
    }));
  };

  const toggleStatus = (status: InterviewWorkflowStatus, checked: boolean) => {
    setDraft((prev) => {
      const set = new Set(prev.visibleStatuses);
      if (checked) set.add(status);
      else set.delete(status);
      const next = INTERVIEW_TAB_STATUSES.filter((s) => set.has(s));
      return {
        ...prev,
        visibleStatuses:
          next.length > 0 ? next : [...DEFAULT_INTERVIEW_CALENDAR_SETTINGS.visibleStatuses],
      };
    });
  };

  const handleSave = () => {
    saveInterviewCalendarSettings(draft);
    onSaved(draft);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" showCloseButton>
        <DialogHeader>
          <DialogTitle>Calendar settings</DialogTitle>
          <DialogDescription>
            Defaults for the interviews calendar. Status filters apply now; period is used when
            opening the tab.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label className="text-sm font-medium">Interview status</Label>
            <div className="space-y-1.5 rounded-lg border border-border p-3">
              <Label className="flex cursor-pointer items-center gap-2 text-sm font-normal">
                <Checkbox
                  checked={allChecked}
                  indeterminate={!allChecked && someChecked}
                  onCheckedChange={(v) => toggleAll(v === true)}
                />
                <span>All statuses</span>
              </Label>
              <div className="my-2 border-t border-border" />
              {INTERVIEW_TAB_STATUSES.map((status) => (
                <Label
                  key={status}
                  className="flex cursor-pointer items-center gap-2 text-sm font-normal"
                >
                  <Checkbox
                    checked={visibleSet.has(status)}
                    onCheckedChange={(v) => toggleStatus(status, v === true)}
                  />
                  <span>{INTERVIEW_WORKFLOW_LABELS[status]}</span>
                </Label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="default-period" className="text-sm font-medium">
              Default period view
            </Label>
            <NativeSelect
              id="default-period"
              value={draft.defaultViewport}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  defaultViewport: e.target.value as InterviewCalendarViewport,
                }))
              }
            >
              <NativeSelectOption value="day">Day</NativeSelectOption>
              <NativeSelectOption value="week">Week</NativeSelectOption>
              <NativeSelectOption value="month">Month</NativeSelectOption>
            </NativeSelect>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSave}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
