import { useEffect, useState } from "react"
import { ChevronLeft, Play } from "lucide-react"
import { Button } from "../components/ui/button"
import { cn } from "../lib/utils"
import { getSession, watchSessions, type SessionRecord, type SessionRecording } from "../sessions/sessionLog"

type DetailTab = "captions" | "usage" | "recording"

const detailTabs = [
  ["captions", "Captions"],
  ["usage", "Usage"],
  ["recording", "Recording"]
] as const

function clock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const remain = total % 60
  const mm = String(minutes).padStart(2, "0")
  const ss = String(remain).padStart(2, "0")
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${minutes}:${ss}`
}

const EBML = [0x1a, 0x45, 0xdf, 0xa3]

function useRecordingUrl(sessionId: string, recordingId: string | null): { url: string | null; failed: boolean } {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!recordingId) {
      setUrl(null)
      setFailed(false)
      return
    }
    let cancel = false
    let objectUrl: string | null = null
    setUrl(null)
    setFailed(false)
    const read = window.electronAPI?.readRecording
    if (!read) {
      setFailed(true)
      return
    }
    void read(sessionId, recordingId)
      .then((bytes) => {
        if (cancel) return
        if (!bytes || bytes.byteLength < 32 || !EBML.every((byte, index) => bytes[index] === byte)) {
          setFailed(true)
          return
        }
        const data = new Uint8Array(bytes.byteLength)
        data.set(bytes)
        objectUrl = URL.createObjectURL(new Blob([data], { type: "video/webm" }))
        setUrl(objectUrl)
      })
      .catch(() => {
        if (!cancel) setFailed(true)
      })
    return () => {
      cancel = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [sessionId, recordingId])

  return { url, failed }
}

function RecordingRow({ sessionId, recording }: { sessionId: string; recording: SessionRecording }) {
  const { url, failed } = useRecordingUrl(sessionId, recording.id)
  const [playbackError, setPlaybackError] = useState(false)
  const broken = failed || playbackError
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] text-white/45">
        {whenLabel(recording.startedAt)}
        {recording.durationSec > 0 ? ` · ${clock(recording.durationSec)}` : ""}
      </p>
      {broken ? (
        <p className="text-sm text-white/40">This recording could not be played.</p>
      ) : url ? (
        <video
          className="w-full rounded-lg bg-black"
          src={url}
          controls
          playsInline
          onError={() => setPlaybackError(true)}
        />
      ) : (
        <p className="text-sm text-white/40">Loading recording…</p>
      )}
    </div>
  )
}

function RecordingPane({ sessionId, recordings }: { sessionId: string; recordings: SessionRecording[] }) {
  const ordered = [...recordings].sort((a, b) => b.startedAt - a.startedAt || b.endedAt - a.endedAt)
  if (ordered.length === 0) return <p className="mt-6 text-sm text-white/40">No recording was saved.</p>
  return (
    <div className="mt-6 flex flex-col gap-6">
      {ordered.map((recording) => (
        <RecordingRow key={recording.id} sessionId={sessionId} recording={recording} />
      ))}
    </div>
  )
}

function whenLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const today = new Date()
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const diff = start(today) - start(date)
  const day = diff === 0 ? "Today" : diff === 86_400_000 ? "Yesterday" : date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  return `${day} at ${time}`
}

const SessionDetail: React.FC<{
  id: string
  onBack: () => void
  onResume: (button: HTMLButtonElement) => void
}> = ({ id, onBack, onResume }) => {
  const [session, setSession] = useState<SessionRecord | null | undefined>(undefined)
  const [tab, setTab] = useState<DetailTab>("captions")

  useEffect(() => {
    let cancel = false
    setSession(undefined)
    setTab("captions")
    const load = () => {
      void getSession(id).then((record) => {
        if (!cancel) setSession(record)
      }).catch(() => {
        if (!cancel) setSession(null)
      })
    }
    load()
    const stop = watchSessions(load)
    return () => {
      cancel = true
      stop()
    }
  }, [id])

  if (session === undefined) {
    return <p className="px-6 py-16 text-sm text-white/40">Loading session…</p>
  }

  if (!session) {
    return (
      <div className="px-6 py-6">
        <Button variant="ghost" onClick={onBack} className="mb-4 h-auto px-0 text-[13px] text-white/50 hover:bg-transparent hover:text-white">
          <ChevronLeft className="h-4 w-4" />
          Sessions
        </Button>
        <p className="text-sm text-white/40">This session is no longer available.</p>
      </div>
    )
  }

  const questions = session.exchanges.filter((item) => item.question || item.answer)

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="app-scroll min-h-0 flex-1 overflow-y-auto px-6 py-6">
        <Button variant="ghost" onClick={onBack} className="mb-4 h-auto px-0 text-[13px] text-white/50 hover:bg-transparent hover:text-white">
          <ChevronLeft className="h-4 w-4" />
          Sessions
        </Button>
        <p className="text-[13px] text-white/45">{whenLabel(session.startedAt)}</p>
        <div className="mt-3 flex items-center gap-4">
          <h1 className="min-w-0 flex-1 text-3xl font-semibold tracking-tight text-white">{session.modeName}</h1>
          <Button
            variant="secondary"
            onClick={(event) => onResume(event.currentTarget)}
            className="shrink-0 rounded-full border border-white/15 px-4"
          >
            <Play className="h-4 w-4 fill-current" />
            Resume Session
          </Button>
        </div>

        <div role="tablist" aria-label="Session" className="mt-6 flex items-center gap-1">
          {detailTabs.map(([key, label]) => (
            <Button
              key={key}
              variant="ghost"
              role="tab"
              size="sm"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn("rounded-full", tab === key ? "bg-[#3a3b42] text-white hover:bg-[#3a3b42]" : "text-white/55")}
            >
              {label}
            </Button>
          ))}
        </div>

        {tab === "captions" ? (
          session.captions.trim() ? (
            <p className="mt-6 whitespace-pre-wrap text-[15px] leading-relaxed text-white/85">{session.captions}</p>
          ) : (
            <p className="mt-6 text-sm text-white/40">No captions were saved.</p>
          )
        ) : tab === "recording" ? (
          <RecordingPane sessionId={session.id} recordings={session.recordings ?? []} />
        ) : questions.length === 0 ? (
          <p className="mt-6 text-sm text-white/40">No questions were saved.</p>
        ) : (
          <div className="mt-6 flex flex-col gap-5">
            {questions.map((item, index) => (
              <div key={`${index}-${item.question.slice(0, 24)}`} className="flex flex-col gap-2">
                {item.question && (
                  <div className="flex items-end justify-end gap-2">
                    {item.sentAt && (
                      <span className="shrink-0 pb-1.5 text-[11px] tabular-nums leading-none text-white/35">{item.sentAt}</span>
                    )}
                    <p className="max-w-[80%] rounded-2xl rounded-br-md bg-[#3a3b42] px-3 py-1.5 text-[14px] leading-snug text-white">
                      {item.question}
                    </p>
                  </div>
                )}
                {item.answer && (
                  <div className="flex max-w-[88%] flex-col items-start gap-1">
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-white/85">{item.answer}</p>
                    {typeof item.latencyMs === "number" && (
                      <span className="text-[11px] tabular-nums leading-none text-white/35">{item.latencyMs} ms</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default SessionDetail
