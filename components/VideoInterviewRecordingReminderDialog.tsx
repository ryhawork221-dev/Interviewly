"use client";

import Image from "next/image";
import { useEffect } from "react";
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

  const linkClassName =
    "font-medium text-blue-600 underline decoration-blue-600/40 underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:decoration-blue-400/50 dark:hover:text-blue-300";

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Close dialog"
        className="fixed inset-0 z-[160] bg-black/45"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-[161] flex items-center justify-center p-4 sm:p-6">
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="video-recording-reminder-title"
          aria-describedby="video-recording-reminder-description"
          className="flex max-h-[min(92vh,900px)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        >
          <div className="relative min-h-[320px] w-full shrink-0 overflow-hidden bg-zinc-100 dark:bg-zinc-800 sm:min-h-[400px]">
            <Image
              src={imageSrc}
              alt={imageAlt}
              fill
              className="object-fit"
              priority
              sizes="(max-width: 768px) 100vw, 768px"
            />
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5 sm:p-6">
            <h2
              id="video-recording-reminder-title"
              className="text-xl font-semibold text-zinc-900 dark:text-zinc-100"
            >
              {title}
            </h2>
            <div
              id="video-recording-reminder-description"
              className="mt-3 space-y-3 text-base leading-relaxed text-zinc-700 dark:text-zinc-300 sm:text-[17px]"
            >
              <p>{descriptionIntro}</p>
              <p>
                {uploadInstructions.beforeSendGb}
                <a
                  href={sendGbUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={linkClassName}
                >
                  {sendGbLabel}
                </a>
                {uploadInstructions.betweenLinks}
                <a href={`mailto:${receiverEmail}`} className={linkClassName}>
                  {receiverEmail}
                </a>
                {uploadInstructions.afterEmail}
              </p>
            </div>
            <div className="mt-6 flex shrink-0 justify-end gap-2 border-t border-zinc-100 pt-5 dark:border-zinc-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onContinue}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600"
              >
                View details
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
