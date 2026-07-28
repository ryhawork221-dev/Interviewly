import { NextResponse } from "next/server";
import { processGmailPushNotification } from "@/lib/google/processGmailPush";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Inline OpenAI + Gmail work can exceed default limits on busy batches. */
export const maxDuration = 60;

function tokenIsValid(request: Request): boolean {
  const expected = process.env.GMAIL_PUBSUB_VERIFICATION_TOKEN;
  if (!expected) return false;

  const url = new URL(request.url);
  const fromQuery = url.searchParams.get("token");
  const fromHeader = request.headers.get("x-gmail-pubsub-token");
  return fromQuery === expected || fromHeader === expected;
}

interface PubSubPushBody {
  message?: {
    data?: string;
    messageId?: string;
    publishTime?: string;
  };
  subscription?: string;
}

/**
 * Google Pub/Sub push endpoint for Gmail users.watch notifications.
 * Configure the subscription URL as:
 *   https://{host}/api/webhooks/gmail/pubsub?token={GMAIL_PUBSUB_VERIFICATION_TOKEN}
 */
export async function POST(request: Request): Promise<Response> {
  if (!tokenIsValid(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: PubSubPushBody = {};
  try {
    body = (await request.json()) as PubSubPushBody;
  } catch {
    // Empty / non-JSON — still ack so Pub/Sub does not retry forever.
    return NextResponse.json({ ok: true, ignored: true });
  }

  // Decode for logging; history sync uses our stored historyId, not the
  // notification's (notification historyId is the mailbox tip).
  if (body.message?.data) {
    try {
      const decoded = Buffer.from(body.message.data, "base64").toString("utf8");
      console.info("[gmail-ai] pubsub notification", decoded);
    } catch {
      // ignore decode errors
    }
  }

  try {
    const result = await processGmailPushNotification();
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Push processing failed";
    console.error("[gmail-ai] push processing error", e);
    // Return 200 for transient Gmail/OpenAI failures to avoid hot Pub/Sub retries;
    // the next notification will catch up via historyId.
    return NextResponse.json({ ok: false, error: message }, { status: 200 });
  }
}
