import { useEffect, useState } from "react"
import { ChevronLeft, Play } from "lucide-react"
import { cn } from "../lib/utils"
import { getSession, type SessionRecord } from "../sessions/sessionLog"

type DetailTab = "captions" | "usage"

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
    void getSession(id).then((record) => {
      if (!cancel) setSession(record)
    }).catch(() => {
      if (!cancel) setSession(null)
    })
    return () => {
      cancel = true
    }
  }, [id])

  if (session === undefined) {
    return <p className="px-6 py-16 text-sm text-white/40">Loading session…</p>
  }

  if (!session) {
    return (
      <div className="px-6 py-6">
        <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-[13px] text-white/50 hover:text-white">
          <ChevronLeft className="h-4 w-4" />
          Sessions
        </button>
        <p className="text-sm text-white/40">This session is no longer available.</p>
      </div>
    )
  }

  const questions = session.exchanges.filter((item) => item.question || item.answer)

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="app-scroll min-h-0 flex-1 overflow-y-auto px-6 py-6">
        <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-[13px] text-white/50 hover:text-white">
          <ChevronLeft className="h-4 w-4" />
          Sessions
        </button>
        <p className="text-[13px] text-white/45">{whenLabel(session.startedAt)}</p>
        <div className="mt-3 flex items-center gap-4">
          <h1 className="min-w-0 flex-1 text-3xl font-semibold tracking-tight text-white">{session.modeName}</h1>
          <button
            type="button"
            onClick={(event) => onResume(event.currentTarget)}
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/15"
          >
            <Play className="h-4 w-4 fill-current" />
            Resume Session
          </button>
        </div>

        <div role="tablist" aria-label="Session" className="mt-6 flex items-center gap-1">
          {(["captions", "usage"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "rounded-full px-3 py-1 text-[13px]",
                tab === key ? "bg-[#3a3b42] text-white" : "text-white/55 hover:bg-white/10 hover:text-white"
              )}
            >
              {key === "captions" ? "Captions" : "Usage"}
            </button>
          ))}
        </div>

        {tab === "captions" ? (
          session.captions.trim() ? (
            <p className="mt-6 whitespace-pre-wrap text-[15px] leading-relaxed text-white/85">{session.captions}</p>
          ) : (
            <p className="mt-6 text-sm text-white/40">No captions were saved.</p>
          )
        ) : questions.length === 0 ? (
          <p className="mt-6 text-sm text-white/40">No questions were saved.</p>
        ) : (
          <div className="mt-6 flex flex-col gap-5">
            {questions.map((item, index) => (
              <div key={`${index}-${item.question.slice(0, 24)}`} className="flex flex-col gap-2">
                {item.question && (
                  <div className="flex justify-end">
                    <p className="max-w-[80%] rounded-2xl rounded-br-md bg-[#3a3b42] px-3 py-1.5 text-[14px] leading-snug text-white">
                      {item.question}
                    </p>
                  </div>
                )}
                {item.answer && (
                  <p className="max-w-[88%] whitespace-pre-wrap text-[15px] leading-relaxed text-white/85">{item.answer}</p>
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
