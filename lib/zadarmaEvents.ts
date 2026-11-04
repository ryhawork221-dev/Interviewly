export const ZADARMA_FILTER_EVENTS = [
  "missed",
  "incoming_start",
  "incoming_answered",
  "incoming_end",
  "outgoing_start",
  "outgoing_end",
  "internal",
  "recording",
  "sms",
  "ivr",
  "speech",
  "number_lookup",
  "call_tracking",
] as const;

export type ZadarmaFilterEvent = (typeof ZADARMA_FILTER_EVENTS)[number];

export const ZADARMA_FILTER_EVENT_LABELS: Record<ZadarmaFilterEvent, string> = {
  missed: "Missed call",
  incoming_start: "Incoming start",
  incoming_answered: "Answered",
  incoming_end: "Incoming end",
  outgoing_start: "Outgoing start",
  outgoing_end: "Outgoing end",
  internal: "Internal",
  recording: "Recording ready",
  sms: "SMS",
  ivr: "IVR",
  speech: "Speech recognition",
  number_lookup: "Number lookup",
  call_tracking: "Call tracking",
};
