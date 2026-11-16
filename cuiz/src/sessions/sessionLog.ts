export type SessionExchange = { question: string; answer: string; latencyMs?: number; sentAt?: string }

export type SessionRecording = {
  id: string
  startedAt: number
  endedAt: number
  durationSec: number
}

export type SessionSummary = {
  id: string
  modeName: string
  startedAt: number
  endedAt: number
  durationSec: number
}

export type SessionDraft = {
  id?: string
  modeName: string
  startedAt: number
  endedAt: number
  durationSec: number
  captions: string
  exchanges: SessionExchange[]
}

export type SessionResume = {
  id: string
  modeName: string
  startedAt: number
  durationSec: number
  captions: string
  exchanges: SessionExchange[]
}

export type SessionRecord = SessionSummary & {
  captions: string
  exchanges: SessionExchange[]
  recordings: SessionRecording[]
}

const STORAGE_KEY = "cuiz-sessions"

function clockOf(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\d{2,}:[0-5]\d:[0-5]\d$/.test(value)) return undefined
  return value
}

type SessionApi = {
  listSessions?: () => Promise<SessionSummary[]>
  getSession?: (id: string) => Promise<SessionRecord | null>
  saveSession?: (draft: SessionDraft) => Promise<SessionSummary[]>
  deleteSession?: (id: string) => Promise<SessionSummary[]>
  onSessionsChanged?: (callback: (sessions: SessionSummary[]) => void) => () => void
}

function bridge(): SessionApi | undefined {
  return window.electronAPI as SessionApi | undefined
}

function readLocal(): SessionRecord[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]") as unknown
    return Array.isArray(parsed) ? (parsed as SessionRecord[]) : []
  } catch {
    return []
  }
}

function summaries(sessions: SessionRecord[]): SessionSummary[] {
  return sessions
    .map(({ id, modeName, startedAt, endedAt, durationSec }) => ({ id, modeName, startedAt, endedAt, durationSec }))
    .sort((a, b) => b.startedAt - a.startedAt)
}

function writeLocal(sessions: SessionRecord[]): SessionSummary[] {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
  window.dispatchEvent(new Event("cuiz-sessions"))
  return summaries(sessions)
}

export async function listSessions(): Promise<SessionSummary[]> {
  const api = bridge()
  if (typeof api?.listSessions === "function") return api.listSessions()
  return summaries(readLocal())
}

export async function getSession(id: string): Promise<SessionRecord | null> {
  const api = bridge()
  if (typeof api?.getSession === "function") return api.getSession(id)
  const found = readLocal().find((item) => item.id === id)
  if (!found) return null
  return {
    ...found,
    captions: typeof found.captions === "string" ? found.captions : "",
    exchanges: Array.isArray(found.exchanges) ? found.exchanges : [],
    recordings: Array.isArray(found.recordings) ? found.recordings : []
  }
}

export function resumeExchanges(session: { exchanges?: SessionExchange[] } | null | undefined): SessionExchange[] {
  if (!session || !Array.isArray(session.exchanges)) return []
  return session.exchanges
    .filter((item) => item && (item.question || item.answer))
    .map((item) => {
      const sentAt = clockOf(item.sentAt)
      return {
        question: String(item.question ?? ""),
        answer: String(item.answer ?? ""),
        ...(typeof item.latencyMs === "number" && Number.isFinite(item.latencyMs) ? { latencyMs: Math.max(0, Math.round(item.latencyMs)) } : {}),
        ...(sentAt ? { sentAt } : {})
      }
    })
}

let browserResume: SessionResume | null | undefined

export function readBrowserResume(): SessionResume | null {
  if (browserResume !== undefined) return browserResume
  try {
    const raw = sessionStorage.getItem("cuiz-resume")
    sessionStorage.removeItem("cuiz-resume")
    const parsed = raw ? (JSON.parse(raw) as SessionResume) : null
    browserResume = parsed && typeof parsed.id === "string" ? parsed : null
  } catch {
    browserResume = null
  }
  return browserResume
}

export async function saveSession(draft: SessionDraft): Promise<void> {
  const api = bridge()
  if (typeof api?.saveSession === "function") {
    await api.saveSession(draft)
    return
  }
  const sessions = readLocal()
  const index = draft.id ? sessions.findIndex((item) => item.id === draft.id) : -1
  const previous = index >= 0 ? sessions[index] : undefined
  const record: SessionRecord = {
    id: index >= 0 && draft.id ? draft.id : crypto.randomUUID(),
    modeName: draft.modeName.trim() || "General",
    startedAt: draft.startedAt,
    endedAt: draft.endedAt,
    durationSec: Math.max(0, Math.round(draft.durationSec) || 0),
    captions: draft.captions,
    exchanges: draft.exchanges,
    recordings: previous?.recordings ?? []
  }
  if (index >= 0) sessions[index] = record
  else sessions.push(record)
  writeLocal(sessions)
}

export async function deleteSession(id: string): Promise<SessionSummary[]> {
  const api = bridge()
  if (typeof api?.deleteSession === "function") return api.deleteSession(id)
  return writeLocal(readLocal().filter((item) => item.id !== id))
}

export function watchSessions(onChange: () => void): () => void {
  const api = bridge()
  if (typeof api?.onSessionsChanged === "function") {
    return api.onSessionsChanged(() => onChange())
  }
  const onLocal = () => onChange()
  window.addEventListener("cuiz-sessions", onLocal)
  window.addEventListener("storage", onLocal)
  return () => {
    window.removeEventListener("cuiz-sessions", onLocal)
    window.removeEventListener("storage", onLocal)
  }
}
