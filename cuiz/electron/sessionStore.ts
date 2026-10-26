import { app } from "electron"
import fs from "fs"
import path from "path"
import { randomUUID } from "crypto"

export type SessionExchange = { question: string; answer: string }

export type StoredSession = {
  id: string
  modeName: string
  startedAt: number
  endedAt: number
  durationSec: number
  captions: string
  exchanges: SessionExchange[]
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

function load(): StoredSession[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(sessionsPath(), "utf8")) as unknown
    return Array.isArray(parsed) ? parsed.filter(isSession) : []
  } catch {
    return []
  }
}

function write(sessions: StoredSession[]): void {
  const file = sessionsPath()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(sessions))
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
    exchanges: Array.isArray(found.exchanges) ? found.exchanges : []
  }
}

export function addSession(input: SessionDraft & { id?: string }): SessionSummary[] {
  const exchanges = Array.isArray(input.exchanges) ? input.exchanges.slice(0, 200) : []
  const sessions = load()
  const existing = input.id ? sessions.findIndex((item) => item.id === input.id) : -1
  const record: StoredSession = {
    id: existing >= 0 && input.id ? input.id : randomUUID(),
    modeName: input.modeName.trim() || "General",
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    durationSec: Math.max(0, Math.round(input.durationSec) || 0),
    captions: String(input.captions ?? "").slice(0, 200_000),
    exchanges: exchanges.map((item) => ({
      question: String(item?.question ?? "").slice(0, 20_000),
      answer: String(item?.answer ?? "").slice(0, 80_000)
    }))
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
