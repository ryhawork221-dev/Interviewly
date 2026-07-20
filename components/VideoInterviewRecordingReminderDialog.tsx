"use client";

import Image from "next/image";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VIDEO_INTERVIEW_RECORDING_REMINDER } from "@/lib/videoInterviewRecordingReminder";

export function VideoInterviewRecordingReminderDialog({
  open,
  onContinue,
  onClose,
}: {
  open: boolean;
  onContinue: () => void;
  onClose: () => void;
}) {
  const {
    title,
    descriptionIntro,
    uploadInstructions,
    sendGbUrl,
    sendGbLabel,
    receiverEmail,
    imageSrc,
    imageAlt,
  } = VIDEO_INTERVIEW_RECORDING_REMINDER;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[min(92vh,900px)] w-full max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        <div className="relative min-h-80 w-full shrink-0 overflow-hidden bg-muted sm:min-h-100">
          <Image
            src={imageSrc}
            alt={imageAlt}
            fill
            className="object-fit"
            priority
            sizes="(max-width: 768px) 100vw, 768px"
          />
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
          <DialogHeader className="gap-3 text-left">
            <DialogTitle className="text-xl">{title}</DialogTitle>
            <DialogDescription className="space-y-3 text-base leading-relaxed sm:text-[17px]">
              <span className="block">{descriptionIntro}</span>
              <span className="block">
                {uploadInstructions.beforeSendGb}
                <a
                  href={sendGbUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline underline-offset-2"
                >
                  {sendGbLabel}
                </a>
                {uploadInstructions.betweenLinks}
                <a href={`mailto:${receiverEmail}`} className="font-medium text-primary underline underline-offset-2">
                  {receiverEmail}
                </a>
                {uploadInstructions.afterEmail}
              </span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>}
            />
            <Button type="button" onClick={onContinue}>
              View details
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
