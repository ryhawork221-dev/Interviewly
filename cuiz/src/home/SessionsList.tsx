import { Trash2 } from "lucide-react"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import type { SessionSummary } from "../sessions/sessionLog"

function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remain = seconds % 60
  const pad = (value: number) => String(value).padStart(2, "0")
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(remain)}`
  return `${minutes}:${pad(remain)}`
}

function formatClock(timestamp: number): string {
  return new Date(timestamp)
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(" ", "")
    .toLowerCase()
}

function dayKey(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

function dayLabel(timestamp: number): string {
  const date = new Date(timestamp)
  const today = new Date()
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const diff = start(today) - start(date)
  if (diff === 0) return "Today"
  if (diff === 86_400_000) return "Yesterday"
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
}

const SessionsList: React.FC<{
  sessions: SessionSummary[]
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}> = ({ sessions, onOpen, onDelete }) => {
  if (sessions.length === 0) {
    return <p className="px-4 py-16 text-center text-sm text-white/40">No sessions yet.</p>
  }

  const groups: { label: string; items: SessionSummary[] }[] = []
  for (const session of sessions) {
    const key = dayKey(session.startedAt)
    const current = groups.find((group) => group.label === dayLabel(session.startedAt) && dayKey(group.items[0].startedAt) === key)
    if (current) current.items.push(session)
    else groups.push({ label: dayLabel(session.startedAt), items: [session] })
  }

  return (
    <div className="flex flex-col gap-6 px-4 py-4">
      {groups.map((group) => (
        <section key={`${group.label}-${group.items[0].id}`}>
          <h2 className="mb-1 px-3 text-[13px] text-white/40">{group.label}</h2>
          <div className="flex flex-col">
            {group.items.map((session) => (
              <div
                key={session.id}
                className="group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-white/[0.06]"
                onClick={() => onOpen(session.id)}
              >
                <span className="min-w-0 flex-1 truncate text-left text-[15px] font-semibold text-white">{session.modeName}</span>
                <Badge className="rounded-full bg-white/10 text-[12px] tabular-nums text-white/80">{formatDuration(session.durationSec)}</Badge>
                <span className="flex w-16 justify-end">
                  <span className="text-[13px] text-white/45 group-hover:hidden">{formatClock(session.startedAt)}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${session.modeName}`}
                    title="Delete"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDelete(session.id)
                    }}
                    className="hidden h-7 w-7 text-white/55 group-hover:flex"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export default SessionsList
