import { createHash, createHmac, randomUUID, timingSafeEqual } from "crypto";
import type { Db } from "mongodb";
import { APP_TIMEZONE } from "@/lib/appTimezone";
import { collections } from "@/lib/db";
import {
  ZADARMA_FILTER_EVENT_LABELS,
  ZADARMA_FILTER_EVENTS,
  type ZadarmaFilterEvent,
} from "@/lib/zadarmaEvents";

export const ZADARMA_SETTINGS_DOC_ID = "global" as const;
export { ZADARMA_FILTER_EVENT_LABELS, ZADARMA_FILTER_EVENTS, type ZadarmaFilterEvent } from "@/lib/zadarmaEvents";

const FILTER_EVENT_SET = new Set<string>(ZADARMA_FILTER_EVENTS);

const MISSED_DISPOSITIONS = new Set([
  "busy",
  "cancel",
  "no answer",
  "failed",
  "no money",
  "unallocated number",
  "no limit",
  "no day limit",
  "line limit",
  "no money, no limit",
]);

export type ZadarmaChannel = {
  id: string;
  name: string;
  slackTeamId: string;
  slackTeamName: string;
  slackChannelId: string;
  slackChannelName: string;
  calledDids: string[];
  events: ZadarmaFilterEvent[];
  enabled: boolean;
};

export type ZadarmaSettingsDoc = {
  _id: string;
  apiKey?: string;
  apiSecret?: string;
  slackClientId?: string;
  slackClientSecret?: string;
  channels?: ZadarmaChannel[];
  updatedAt?: Date;
  lastWebhookAt?: Date;
  lastWebhookEvent?: string | null;
};

export type ZadarmaSettingsPublic = {
  apiKey: string;
  apiSecret: string;
  apiSecretSet: boolean;
  channels: ZadarmaChannel[];
};

export type ZadarmaDirectNumber = {
  number: string;
  label: string;
  status: string;
  pbxNumber: string;
  displayName: string;
};

type ZadarmaPayload = Record<string, unknown>;

export function normalizePhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "");
}

function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function signaturePayload(event: string, body: ZadarmaPayload): string {
  switch (event) {
    case "NOTIFY_START":
    case "NOTIFY_INTERNAL":
    case "NOTIFY_END":
    case "NOTIFY_IVR":
      return `${asString(body.caller_id)}${asString(body.called_did)}${asString(body.call_start)}`;
    case "NOTIFY_ANSWER":
      return `${asString(body.caller_id)}${asString(body.destination)}${asString(body.call_start)}`;
    case "NOTIFY_OUT_START":
    case "NOTIFY_OUT_END":
      return `${asString(body.internal)}${asString(body.destination)}${asString(body.call_start)}`;
    case "NOTIFY_RECORD":
      return `${asString(body.pbx_call_id)}${asString(body.call_id_with_rec)}`;
    case "NUMBER_LOOKUP":
    case "CALL_TRACKING":
    case "SMS":
    case "SPEECH_RECOGNITION":
      return resultSignatureValue(body.result);
    default:
      return `${asString(body.caller_id)}${asString(body.called_did)}${asString(body.call_start)}`;
  }
}

function resultSignatureValue(result: unknown): string {
  if (typeof result === "string") return result;
  if (result == null) return "";
  try {
    return JSON.stringify(result);
  } catch {
    return "";
  }
}

/** PHP `base64_encode(hash_hmac('sha1', $data, $secret))` — hex digest, then Base64. */
export function zadarmaSignature(event: string, body: ZadarmaPayload, secret: string): string {
  return hmacSha1PhpBase64(signaturePayload(event, body), secret);
}

function hmacSha1PhpBase64(payload: string, secret: string): string {
  const hex = createHmac("sha1", secret).update(payload).digest("hex");
  return Buffer.from(hex, "utf8").toString("base64");
}

function hmacSha1RawBase64(payload: string, secret: string): string {
  return createHmac("sha1", secret).update(payload).digest("base64");
}

export function signaturesMatch(expected: string, received: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function zadarmaSignatureValid(event: string, body: ZadarmaPayload, secret: string, received: string): boolean {
  if (!received) return false;
  const payload = signaturePayload(event, body);
  return (
    signaturesMatch(hmacSha1PhpBase64(payload, secret), received) ||
    signaturesMatch(hmacSha1RawBase64(payload, secret), received)
  );
}

export function matchedFilterEvents(body: ZadarmaPayload): ZadarmaFilterEvent[] {
  const event = asString(body.event);
  const disposition = asString(body.disposition).toLowerCase();
  const matched: ZadarmaFilterEvent[] = [];
  switch (event) {
    case "NOTIFY_START":
      matched.push("incoming_start");
      break;
    case "NOTIFY_ANSWER":
      matched.push("incoming_answered");
      break;
    case "NOTIFY_END":
      matched.push("incoming_end");
      if (disposition && disposition !== "answered" && MISSED_DISPOSITIONS.has(disposition)) {
        matched.push("missed");
      }
      break;
    case "NOTIFY_OUT_START":
      matched.push("outgoing_start");
      break;
    case "NOTIFY_OUT_END":
      matched.push("outgoing_end");
      if (disposition && disposition !== "answered" && MISSED_DISPOSITIONS.has(disposition)) {
        matched.push("missed");
      }
      break;
    case "NOTIFY_INTERNAL":
      matched.push("internal");
      break;
    case "NOTIFY_RECORD":
      matched.push("recording");
      break;
    case "SMS":
      matched.push("sms");
      break;
    case "NOTIFY_IVR":
      matched.push("ivr");
      break;
    case "SPEECH_RECOGNITION":
      matched.push("speech");
      break;
    case "NUMBER_LOOKUP":
      matched.push("number_lookup");
      break;
    case "CALL_TRACKING":
      matched.push("call_tracking");
      break;
    default:
      break;
  }
  return matched;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseJsonValue(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function resultRecords(body: ZadarmaPayload): Record<string, unknown>[] {
  const indexed = new Map<number, Record<string, unknown>>();
  for (const [key, value] of Object.entries(body)) {
    const match = /^result\[(\d+)\]\[([^\]]+)\]$/.exec(key);
    if (!match) continue;
    const index = Number(match[1]);
    const rec = indexed.get(index) ?? {};
    rec[match[2]] = value;
    indexed.set(index, rec);
  }
  if (indexed.size > 0) {
    return [...indexed.entries()].sort((a, b) => a[0] - b[0]).map(([, rec]) => rec);
  }

  let result: unknown = body.result;
  if (typeof result === "string") result = parseJsonValue(result);
  if (Array.isArray(result)) return result.filter(isRecord);
  if (isRecord(result)) return [result];
  return [];
}

function fieldFrom(rec: ZadarmaPayload, keys: string[]): string {
  for (const key of keys) {
    const value = asString(rec[key]).trim();
    if (value) return value;
  }
  return "";
}

function fromNumber(rec: ZadarmaPayload): string {
  return fieldFrom(rec, ["caller_id", "from", "sender", "src"]);
}

function toNumber(rec: ZadarmaPayload): string {
  return fieldFrom(rec, ["called_did", "caller_did", "destination", "to", "dst", "number"]);
}

function messageContent(rec: ZadarmaPayload): string {
  return fieldFrom(rec, ["text", "content", "message", "body", "sms"]);
}

function dateRaw(rec: ZadarmaPayload): string {
  return fieldFrom(rec, ["call_start", "date", "datetime", "time", "start", "created", "sent"]);
}

function parseZadarmaDate(raw: string): Date | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    const d = new Date(s.length > 10 ? n : n * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const isoish = s.includes("T") ? s : s.replace(" ", "T");
  const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(isoish);
  const d = new Date(hasZone || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(isoish) ? s : `${isoish}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const SLACK_DATE_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

function formatSlackDate(raw: string): string {
  const d = parseZadarmaDate(raw) ?? new Date();
  return SLACK_DATE_FMT.format(d);
}

function payloadPhoneNumbers(body: ZadarmaPayload): string[] {
  const keys = ["called_did", "destination", "caller_did", "caller_id", "number", "from", "to", "internal"];
  const out: string[] = [];
  const consider = [body, ...resultRecords(body)];
  for (const rec of consider) {
    for (const key of keys) {
      const n = normalizePhone(asString(rec[key]));
      if (n) out.push(n);
    }
  }
  return out;
}

export function channelMatches(channel: ZadarmaChannel, body: ZadarmaPayload): boolean {
  if (!channel.enabled) return false;
  const events = matchedFilterEvents(body);
  if (channel.events.length > 0 && !channel.events.some((event) => events.includes(event))) {
    return false;
  }
  if (channel.calledDids.length === 0) return true;
  const wanted = new Set(channel.calledDids.map(normalizePhone).filter(Boolean));
  if (wanted.size === 0) return true;
  return payloadPhoneNumbers(body).some((n) => wanted.has(n));
}

function slackEventTitle(body: ZadarmaPayload): string {
  const events = matchedFilterEvents(body);
  if (events.includes("missed")) return "Missed call";
  if (events.includes("sms")) return "Incoming SMS";
  if (events[0]) return ZADARMA_FILTER_EVENT_LABELS[events[0]];
  return asString(body.event) || "Zadarma event";
}

function pushSlackField(lines: string[], label: string, value: string): void {
  if (value) lines.push(`*${label}:* ${value}`);
}

function slackLines(body: ZadarmaPayload): string[] {
  const lines: string[] = [];
  const events = matchedFilterEvents(body);
  if (events.includes("sms")) {
    const items = resultRecords(body);
    const rows = items.length > 0 ? items : [body];
    rows.forEach((row, index) => {
      if (index > 0) lines.push("");
      pushSlackField(lines, "From", fromNumber(row));
      pushSlackField(lines, "To", toNumber(row));
      pushSlackField(lines, "Content", messageContent(row));
      pushSlackField(lines, "Date", formatSlackDate(dateRaw(row) || dateRaw(body)));
    });
    return lines;
  }

  const from =
    fromNumber(body) ||
    (asString(body.event) === "NOTIFY_OUT_START" || asString(body.event) === "NOTIFY_OUT_END"
      ? asString(body.internal)
      : "");
  pushSlackField(lines, "From", from);
  pushSlackField(lines, "To", toNumber(body));
  pushSlackField(lines, "Date", formatSlackDate(dateRaw(body)));
  return lines;
}

export function zadarmaSlackText(body: ZadarmaPayload): string {
  const title = slackEventTitle(body);
  return [`*${title}*`, ...slackLines(body)].join("\n");
}

function publicChannel(raw: unknown): ZadarmaChannel | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = asString(row.id).trim();
  if (!id) return null;
  const events = Array.isArray(row.events)
    ? row.events
        .map((event) => String(event))
        .filter((event): event is ZadarmaFilterEvent => FILTER_EVENT_SET.has(event))
    : [];
  const calledDids = Array.isArray(row.calledDids)
    ? [...new Set(row.calledDids.map((did) => String(did).trim()).filter(Boolean))]
    : [];
  return {
    id,
    name: asString(row.name).trim() || "Channel",
    slackTeamId: asString(row.slackTeamId).trim(),
    slackTeamName: asString(row.slackTeamName).trim(),
    slackChannelId: asString(row.slackChannelId).trim(),
    slackChannelName: asString(row.slackChannelName).trim(),
    calledDids,
    events,
    enabled: row.enabled !== false,
  };
}

export async function loadZadarmaSettings(db: Db): Promise<ZadarmaSettingsDoc | null> {
  return db
    .collection<ZadarmaSettingsDoc>(collections.zadarmaSettings)
    .findOne({ _id: ZADARMA_SETTINGS_DOC_ID });
}

export function toPublicSettings(doc: ZadarmaSettingsDoc | null): ZadarmaSettingsPublic {
  return {
    apiKey: doc?.apiKey?.trim() ?? "",
    apiSecret: doc?.apiSecret?.trim() ?? "",
    apiSecretSet: Boolean(doc?.apiSecret?.trim()),
    channels: Array.isArray(doc?.channels)
      ? doc.channels.map(publicChannel).filter((channel): channel is ZadarmaChannel => channel != null)
      : [],
  };
}

function phpHttpBuildQuery(params: Record<string, string>): string {
  return Object.keys(params)
    .sort()
    .map((key) => {
      const enc = (value: string) => encodeURIComponent(value).replace(/%20/g, "+");
      return `${enc(key)}=${enc(params[key])}`;
    })
    .join("&");
}

export function zadarmaRestSignature(methodPath: string, secret: string, params: Record<string, string> = {}): string {
  const paramsStr = phpHttpBuildQuery(params);
  const md5 = createHash("md5").update(paramsStr).digest("hex");
  const hex = createHmac("sha1", secret).update(`${methodPath}${paramsStr}${md5}`).digest("hex");
  return Buffer.from(hex, "utf8").toString("base64");
}

async function zadarmaApiJson(
  path: string,
  apiKey: string,
  apiSecret: string
): Promise<Record<string, unknown>> {
  const sign = zadarmaRestSignature(path, apiSecret);
  const res = await fetch(`https://api.zadarma.com${path}`, {
    headers: { Authorization: `${apiKey}:${sign}` },
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!json || asString(json.status) !== "success") {
    throw new Error(asString(json?.message) || `Zadarma request failed (${res.status}) ${path}`);
  }
  return json;
}

function extensionList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string" || typeof item === "number") {
      const n = String(item).trim();
      if (n) out.push(n);
      continue;
    }
    if (item && typeof item === "object") {
      const n = asString((item as Record<string, unknown>).number).trim();
      if (n) out.push(n);
    }
  }
  return out;
}

function pbxNumberSort(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return a.localeCompare(b, undefined, { numeric: true });
}

export async function fetchZadarmaDirectNumbers(apiKey: string, apiSecret: string): Promise<ZadarmaDirectNumber[]> {
  const pbx = await zadarmaApiJson("/v1/pbx/internal/", apiKey, apiSecret);
  const extensions = extensionList(pbx.numbers);
  const infos = await Promise.all(
    extensions.map((ext) =>
      zadarmaApiJson(`/v1/pbx/internal/${encodeURIComponent(ext)}/info/`, apiKey, apiSecret).catch(() => null)
    )
  );

  const out: ZadarmaDirectNumber[] = [];
  for (let i = 0; i < extensions.length; i++) {
    const info = infos[i];
    const pbxNumber = (info ? asString(info.number).trim() : "") || extensions[i]!;
    const callerId = info ? asString(info.caller_id).trim() : "";
    if (!callerId) continue;
    const displayName = info ? asString(info.name).trim() : "";
    out.push({
      number: callerId,
      label: [pbxNumber, displayName].filter(Boolean).join(" · "),
      status: "",
      pbxNumber,
      displayName,
    });
  }
  out.sort((a, b) => pbxNumberSort(a.pbxNumber, b.pbxNumber));
  return out;
}

function slackLabel(value: unknown): string {
  return asString(value).trim().slice(0, 200);
}

export function sanitizeChannel(raw: unknown): ZadarmaChannel | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Invalid channel" };
  const row = raw as Record<string, unknown>;
  const slackTeamId = asString(row.slackTeamId).trim();
  const slackChannelId = asString(row.slackChannelId).trim();
  if (!slackTeamId) return { error: "Choose a Slack workspace" };
  if (!slackChannelId) return { error: "Choose a Slack channel" };
  if (slackTeamId.length > 64 || slackChannelId.length > 64) {
    return { error: "Choose a Slack channel" };
  }
  const events = Array.isArray(row.events)
    ? row.events
        .map((event) => String(event))
        .filter((event): event is ZadarmaFilterEvent => FILTER_EVENT_SET.has(event))
    : [];
  const calledDids = Array.isArray(row.calledDids)
    ? [...new Set(row.calledDids.map((did) => String(did).trim()).filter(Boolean))]
    : [];
  return {
    id: asString(row.id).trim() || randomUUID(),
    name: asString(row.name).trim() || "Channel",
    slackTeamId,
    slackTeamName: slackLabel(row.slackTeamName),
    slackChannelId,
    slackChannelName: slackLabel(row.slackChannelName),
    calledDids,
    events,
    enabled: row.enabled !== false,
  };
}

export function sanitizeChannels(raw: unknown): ZadarmaChannel[] | { error: string } {
  if (!Array.isArray(raw)) return { error: "Expected channels array" };
  if (raw.length > 50) return { error: "At most 50 channels" };
  const channels: ZadarmaChannel[] = [];
  for (const item of raw) {
    const parsed = sanitizeChannel(item);
    if ("error" in parsed) return parsed;
    channels.push(parsed);
  }
  return channels;
}

export function payloadFromFormData(form: FormData): ZadarmaPayload {
  const body: ZadarmaPayload = {};
  for (const key of new Set(form.keys())) {
    const all = form.getAll(key);
    const value = all.length > 1 ? all.map((item) => String(item)) : String(all[0] ?? "");
    if (key === "result") {
      try {
        body[key] = JSON.parse(String(all[0] ?? ""));
      } catch {
        body[key] = value;
      }
    } else {
      body[key] = value;
    }
  }
  return body;
}

export { asString as zadarmaField };
