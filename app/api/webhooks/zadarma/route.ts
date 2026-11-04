import { NextResponse } from "next/server";
import { collections, getDb } from "@/lib/db";
import { getSlackBotToken, postSlackChatMessage } from "@/lib/slack";
import {
  channelMatches,
  loadZadarmaSettings,
  payloadFromFormData,
  zadarmaField,
  zadarmaSignatureValid,
  zadarmaSlackText,
  ZADARMA_SETTINGS_DOC_ID,
  type ZadarmaSettingsDoc,
} from "@/lib/zadarma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function echoResponse(request: Request): Response | null {
  const echo = new URL(request.url).searchParams.get("zd_echo");
  if (echo == null) return null;
  return new Response(echo, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function signatureFromRequest(request: Request, body: Record<string, unknown>): string {
  return (
    request.headers.get("signature") ||
    request.headers.get("x-signature") ||
    zadarmaField(body.signature) ||
    ""
  ).trim();
}

function payloadFromUrlEncoded(raw: string): Record<string, unknown> {
  const params = new URLSearchParams(raw);
  const body: Record<string, unknown> = {};
  for (const key of new Set(params.keys())) {
    const all = params.getAll(key);
    const value = all.length > 1 ? all : (all[0] ?? "");
    if (key === "result" && typeof value === "string") {
      try {
        body[key] = JSON.parse(value);
      } catch {
        body[key] = value;
      }
    } else {
      body[key] = value;
    }
  }
  return body;
}

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("content-type") ?? "";
  const raw = await request.text().catch(() => "");
  if (contentType.includes("application/json")) {
    try {
      const json = JSON.parse(raw) as unknown;
      return json && typeof json === "object" && !Array.isArray(json)
        ? (json as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (raw) return payloadFromUrlEncoded(raw);
  try {
    const form = await request.formData();
    return payloadFromFormData(form);
  } catch {
    return {};
  }
}

export async function GET(request: Request): Promise<Response> {
  const echo = echoResponse(request);
  if (echo) return echo;
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request): Promise<Response> {
  const echo = echoResponse(request);
  if (echo) return echo;

  const body = await parseBody(request);
  const event = zadarmaField(body.event);
  const db = await getDb();
  const settings = await loadZadarmaSettings(db);
  const secret = settings?.apiSecret?.trim() ?? "";
  if (!secret) {
    console.warn("[zadarma] webhook received before API secret was saved");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const received = signatureFromRequest(request, body);
  if (!zadarmaSignatureValid(event, body, secret, received)) {
    console.warn("[zadarma] invalid signature", event, received ? "mismatch" : "missing header");
    return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
  }

  const channels = (settings?.channels ?? []).filter((channel) => channelMatches(channel, body));
  await Promise.all(
    channels.map(async (channel) => {
      try {
        const teamId = String(channel.slackTeamId ?? "").trim();
        const slackChannelId = String(channel.slackChannelId ?? "").trim();
        if (!teamId || !slackChannelId) {
          console.error("[zadarma] slack destination missing", channel.id);
          return;
        }
        const token = await getSlackBotToken(db, teamId);
        await postSlackChatMessage(token, slackChannelId, zadarmaSlackText(body));
      } catch (error) {
        console.error("[zadarma] slack post failed", channel.id, error);
      }
    })
  );

  void db.collection<ZadarmaSettingsDoc>(collections.zadarmaSettings).updateOne(
    { _id: ZADARMA_SETTINGS_DOC_ID },
    { $set: { lastWebhookAt: new Date(), lastWebhookEvent: event || null } }
  );

  return NextResponse.json({});
}
