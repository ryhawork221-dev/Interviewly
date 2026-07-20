export const VIDEO_INTERVIEW_RECORDING_REMINDER = {
    title: "Remember to record this video interview",
    descriptionIntro:
      "Start your call recording before the interview begins. A recording helps you review answers, capture feedback, and prepare for the next round. This ensures you don't miss any important details during the interview and can improve your performance for future opportunities.",
    uploadInstructions: {
      beforeSendGb: "After the interview ends, upload the recording to ",
      betweenLinks: " using the correct receiver email (",
      afterEmail:
        ") and your own sender email. Make sure the file is properly named and fully uploaded before submitting so the recipient can access it without issues.",
    },
    sendGbUrl: "https://sendgb.com",
    sendGbLabel: "SendGB",
    receiverEmail: "richardar0306@gmail.com",
    imageSrc: "/images/video-recording-reminder.png",
    imageAlt: "Video interview call recording reminder",
  } as const;
  
  export function isVideoInterviewPlatform(
    platform: string | null | undefined
  ): boolean {
    return platform === "video";
  }
  