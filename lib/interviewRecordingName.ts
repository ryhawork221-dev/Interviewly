import { interviewDayKey } from "@/lib/appTimezone";
import { parseInterviewClock } from "@/lib/interviewTimeline";

/** Stored recording files may be up to 5 GB. */
export const INTERVIEW_RECORDING_MAX_BYTES = 5 * 1024 * 1024 * 1024;
export const INTERVIEW_RECORDING_TOO_LARGE_MESSAGE = "Each file must be 5 GB or smaller";

const VIDEO_EXT = new Set(["mp4", "webm", "mov", "mkv", "ogv", "avi"]);
const AUDIO_EXT = new Set(["mp3", "wav", "m4a", "aac", "ogg", "flac", "weba"]);

const MIME_EXT: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-matroska": "mkv",
  "video/ogg": "ogv",
  "video/x-msvideo": "avi",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/webm": "weba",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
};

const CONTENT_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  ogv: "video/ogg",
  avi: "video/x-msvideo",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  flac: "audio/flac",
  weba: "audio/webm",
};

export function recordingExtension(filename: string): string {
  const i = filename.lastIndexOf(".");
  if (i < 0 || i === filename.length - 1) return "";
  return filename.slice(i + 1).toLowerCase();
}

export function recordingKind(filename: string): "video" | "audio" | null {
  const ext = recordingExtension(filename);
  if (VIDEO_EXT.has(ext)) return "video";
  if (AUDIO_EXT.has(ext)) return "audio";
  return null;
}

export function recordingContentType(filename: string): string {
  return CONTENT_TYPES[recordingExtension(filename)] ?? "application/octet-stream";
}

/** Extension without a dot, or null when the file is not video/audio. */
export function extensionForRecording(file: { type: string; name: string }): string | null {
  const fromMime = MIME_EXT[file.type.trim().toLowerCase()];
  if (fromMime) return fromMime;
  const fromName = recordingExtension(file.name);
  if (VIDEO_EXT.has(fromName) || AUDIO_EXT.has(fromName)) return fromName;
  return null;
}

function sanitizeSegment(raw?: string | null): string {
  const cleaned = (raw ?? "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "");
  return cleaned.slice(0, 60);
}

/**
 * `yyyy-mm-dd hh-mm _ company _ profile _ interviewee`
 * Time uses a hyphen so the name is a valid filename.
 */
export function interviewRecordingBaseName(parts: {
  date?: string | null;
  time?: string | null;
  company?: string | null;
  profile?: string | null;
  interviewee?: string | null;
}): string {
  const day = interviewDayKey(parts.date) ?? "0000-00-00";
  const clock = parseInterviewClock(parts.time);
  const hhmm = clock
    ? `${String(clock.h).padStart(2, "0")}-${String(clock.m).padStart(2, "0")}`
    : "00-00";
  const company = sanitizeSegment(parts.company) || "Company";
  const profile = sanitizeSegment(parts.profile) || "Profile";
  const interviewee = sanitizeSegment(parts.interviewee) || "Interviewee";
  return `${day} ${hhmm} _ ${company} _ ${profile} _ ${interviewee}`;
}

export type RecordingNamePlan = {
  /** Full `recordings` array to store after this upload. */
  recordings: string[];
  /** Existing solo file renamed to ` (1)` once a second file is added. */
  renames: { from: string; to: string }[];
  created: string[];
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * One file keeps the base name. Additional files for the same interview are
 * `base (1)`, `base (2)`, … A previously unnumbered file is renamed to `(1)`
 * when another recording is added.
 */
export function planRecordingFilenames(
  base: string,
  existing: readonly string[],
  extensions: readonly string[],
  reserved: readonly string[] = []
): RecordingNamePlan {
  const exts = extensions.map((ext) => ext.replace(/^\./, "").toLowerCase());
  const soloRe = new RegExp(`^${escapeRegExp(base)}\\.([a-z0-9]+)$`, "i");
  const numberedRe = new RegExp(`^${escapeRegExp(base)} \\((\\d+)\\)\\.([a-z0-9]+)$`, "i");
  const willBeMultiple = existing.length + exts.length > 1;

  if (!willBeMultiple) {
    if (exts.length !== 1) return { recordings: [...existing], renames: [], created: [] };
    const ext = exts[0]!;
    const taken = new Set([...existing, ...reserved]);
    let name = `${base}.${ext}`;
    let n = 2;
    while (taken.has(name)) {
      name = `${base} (${n}).${ext}`;
      n += 1;
    }
    return { recordings: [...existing, name], renames: [], created: [name] };
  }

  const renames: { from: string; to: string }[] = [];
  const kept: string[] = [];
  const taken = new Set<string>(reserved);
  existing.forEach((name, index) => {
    if (numberedRe.test(name)) {
      kept.push(name);
      taken.add(name);
      return;
    }
    const solo = soloRe.exec(name);
    if (solo) {
      const ext = solo[1]!.toLowerCase();
      let n = index + 1;
      let next = `${base} (${n}).${ext}`;
      while (taken.has(next) && next !== name) {
        n += 1;
        next = `${base} (${n}).${ext}`;
      }
      if (next !== name) renames.push({ from: name, to: next });
      kept.push(next);
      taken.add(next);
      return;
    }
    kept.push(name);
    taken.add(name);
  });

  const created: string[] = [];
  exts.forEach((ext, i) => {
    let n = existing.length + i + 1;
    let name = `${base} (${n}).${ext}`;
    while (taken.has(name)) {
      n += 1;
      name = `${base} (${n}).${ext}`;
    }
    taken.add(name);
    created.push(name);
  });

  return { recordings: [...kept, ...created], renames, created };
}

export function interviewRecordingUrl(interviewId: string, filename: string): string {
  return `/api/interviews/${encodeURIComponent(interviewId)}/recordings?name=${encodeURIComponent(filename)}`;
}
