import { app } from "electron"
import fs from "fs"
import path from "path"
import { randomUUID } from "crypto"

export type SessionExchange = { question: string; answer: string; latencyMs?: number; sentAt?: string }

export type SessionRecording = {
  id: string
  startedAt: number
  endedAt: number
  durationSec: number
}

export type StoredSession = {
  id: string
  modeName: string
  startedAt: number
  endedAt: number
  durationSec: number
  captions: string
  exchanges: SessionExchange[]
  recordings: SessionRecording[]
}

export type SessionSummary = {
  id: string
  modeName: string
  startedAt: number
  endedAt: number
  durationSec: number
}

export type SessionDraft = Omit<StoredSession, "id">

function sessionsPath(): string {
  return path.join(app.getPath("userData"), "sessions.json")
}

function isSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== "object") return false
  const item = value as StoredSession
  return typeof item.id === "string" && typeof item.modeName === "string" && typeof item.startedAt === "number"
}

function readSessions(): StoredSession[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(sessionsPath(), "utf8")) as unknown
    return Array.isArray(parsed) ? parsed.filter(isSession) : []
  } catch {
    return []
  }
}

function recordingsRoot(): string {
  return path.join(app.getPath("userData"), "recordings")
}

function reclaimRecordings(sessions: StoredSession[]): StoredSession[] {
  const root = recordingsRoot()
  if (!fs.existsSync(root)) return sessions
  const known = new Set(sessions.map((item) => item.id))
  const next = sessions.map((item) => ({ ...item, recordings: recordingsOf(item.recordings) }))
  let changed = false
  for (const dir of fs.readdirSync(root)) {
    if (!ID.test(dir) || known.has(dir)) continue
    const folder = path.join(root, dir)
    let entries: string[]
    try {
      if (!fs.statSync(folder).isDirectory()) continue
      entries = fs.readdirSync(folder)
    } catch {
      continue
    }
    for (const name of entries) {
      if (!name.toLowerCase().endsWith(".webm")) continue
      const recordingId = name.slice(0, -5)
      if (!ID.test(recordingId)) continue
      const source = path.join(folder, name)
      let endedAt = 0
      try {
        endedAt = fs.statSync(source).mtimeMs
      } catch {
        continue
      }
      const matches = next.filter((item) => endedAt >= item.startedAt - 10_000 && endedAt <= item.endedAt + 20_000)
      if (matches.length !== 1) continue
      const session = matches[0]
      const destDir = path.join(root, session.id)
      const dest = path.join(destDir, name)
      try {
        fs.mkdirSync(destDir, { recursive: true })
        if (!fs.existsSync(dest)) fs.renameSync(source, dest)
      } catch {
        continue
      }
      if (!session.recordings.some((item) => item.id === recordingId)) {
        session.recordings.push({
          id: recordingId,
          startedAt: endedAt,
          endedAt,
          durationSec: 0
        })
        session.recordings.sort((a, b) => a.startedAt - b.startedAt)
        changed = true
      }
    }
    try {
      if (fs.readdirSync(folder).length === 0) fs.rmdirSync(folder)
    } catch {
      // The folder can stay when a file could not be moved.
    }
  }
  if (changed) write(next)
  return next
}

function load(): StoredSession[] {
  return reclaimRecordings(readSessions())
}

function write(sessions: StoredSession[]): void {
  const file = sessionsPath()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(sessions))
}

const pendingRecordings = new Map<string, SessionRecording[]>()
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function sessionIdOf(value: unknown): string | null {
  return typeof value === "string" && ID.test(value) ? value : null
}

function isRecording(value: unknown): value is SessionRecording {
  if (!value || typeof value !== "object") return false
  const item = value as SessionRecording
  return typeof item.id === "string" && typeof item.startedAt === "number" && typeof item.endedAt === "number"
}

function recordingsOf(value: unknown): SessionRecording[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecording).map((item) => ({
    id: item.id,
    startedAt: item.startedAt,
    endedAt: item.endedAt,
    durationSec: Math.max(0, Math.round(item.durationSec) || Math.round((item.endedAt - item.startedAt) / 1000))
  }))
}

function mergeRecordings(sessionId: string, previous: unknown): SessionRecording[] {
  const queued = pendingRecordings.get(sessionId) ?? []
  pendingRecordings.delete(sessionId)
  const merged = recordingsOf(previous)
  for (const item of queued) {
    if (!merged.some((recording) => recording.id === item.id)) merged.push(item)
  }
  return merged.sort((a, b) => a.startedAt - b.startedAt)
}

export function attachRecording(sessionId: string, recording: SessionRecording): void {
  const sessions = load()
  const index = sessions.findIndex((item) => item.id === sessionId)
  if (index < 0) {
    const queued = pendingRecordings.get(sessionId) ?? []
    if (!queued.some((item) => item.id === recording.id)) pendingRecordings.set(sessionId, [...queued, recording])
    return
  }
  const recordings = recordingsOf(sessions[index].recordings)
  if (recordings.some((item) => item.id === recording.id)) return
  sessions[index] = { ...sessions[index], recordings: [...recordings, recording].sort((a, b) => a.startedAt - b.startedAt) }
  write(sessions)
}

function summarize(sessions: StoredSession[]): SessionSummary[] {
  return sessions
    .map(({ id, modeName, startedAt, endedAt, durationSec }) => ({
      id,
      modeName,
      startedAt,
      endedAt,
      durationSec
    }))
    .sort((a, b) => b.startedAt - a.startedAt)
}

export function listSessions(): SessionSummary[] {
  return summarize(load())
}

export function getSession(id: string): StoredSession | null {
  const found = load().find((item) => item.id === id)
  if (!found) return null
  return {
    ...found,
    captions: typeof found.captions === "string" ? found.captions : "",
    exchanges: Array.isArray(found.exchanges) ? found.exchanges : [],
    recordings: recordingsOf(found.recordings)
  }
}

export function addSession(input: SessionDraft & { id?: string }): SessionSummary[] {
  const exchanges = Array.isArray(input.exchanges) ? input.exchanges.slice(0, 200) : []
  const sessions = load()
  const id = sessionIdOf(input.id) ?? randomUUID()
  const existing = sessions.findIndex((item) => item.id === id)
  const record: StoredSession = {
    id,
    modeName: input.modeName.trim() || "General",
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    durationSec: Math.max(0, Math.round(input.durationSec) || 0),
    captions: String(input.captions ?? "").slice(0, 200_000),
    exchanges: exchanges.map((item) => {
      const latency = typeof item?.latencyMs === "number" && Number.isFinite(item.latencyMs) ? Math.max(0, Math.round(item.latencyMs)) : undefined
      const sentAt = typeof item?.sentAt === "string" && /^\d{2,}:[0-5]\d:[0-5]\d$/.test(item.sentAt) ? item.sentAt : undefined
      return {
        question: String(item?.question ?? "").slice(0, 20_000),
        answer: String(item?.answer ?? "").slice(0, 80_000),
        ...(latency === undefined ? {} : { latencyMs: latency }),
        ...(sentAt ? { sentAt } : {})
      }
    }),
    recordings: mergeRecordings(id, existing >= 0 ? sessions[existing].recordings : [])
  }
  if (existing >= 0) sessions[existing] = record
  else sessions.push(record)
  write(sessions)
  return summarize(sessions)
}

export function deleteSession(id: string): SessionSummary[] {
  const sessions = load().filter((item) => item.id !== id)
  write(sessions)
  return summarize(sessions)
}
