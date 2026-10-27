import { useEffect, useState } from "react"
import { Play } from "lucide-react"
import { Button } from "../components/ui/button"
import { useAppSettings } from "../settings/useAppSettings"
import { cn } from "../lib/utils"
import { deleteSession, getSession, listSessions, watchSessions, type SessionSummary } from "../sessions/sessionLog"
import type { DesktopUser } from "../types/electron"
import ModesManager from "./ModesManager"
import ModelsManager from "./ModelsManager"
import SessionsList from "./SessionsList"
import SessionDetail from "./SessionDetail"
import { WindowTitleBar } from "./WindowTitleBar"

type HomePage = "sessions" | "modes" | "models"

const pageShell = "mx-auto w-full max-w-5xl"

const HomeScreen: React.FC<{ user: DesktopUser }> = ({ user }) => {
  const settingsApi = useAppSettings()
  const [page, setPage] = useState<HomePage>("sessions")
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [openSessionId, setOpenSessionId] = useState<string | null>(null)
  const [focusModeId, setFocusModeId] = useState<string | null>(null)
  const [modeToast, setModeToast] = useState<string | null>(null)

  useEffect(() => {
    const load = () => {
      void listSessions().then(setSessions).catch(() => setSessions([]))
    }
    load()
    return watchSessions(load)
  }, [])

  useEffect(() => {
    const api = window.electronAPI
    if (!api?.onModeCreateStart || !api.onModeCreated || !api.onModeCreateError) return
    const showCreating = () => {
      setPage("modes")
      setModeToast("creating new mode ....")
    }
    const showCreated = (modeId: string) => {
      setPage("modes")
      setModeToast(null)
      setFocusModeId(modeId)
    }
    const showError = (message: string) => {
      setPage("modes")
      setModeToast(message)
    }
    const offStart = api.onModeCreateStart(showCreating)
    const offDone = api.onModeCreated(showCreated)
    const offError = api.onModeCreateError(showError)
    void api.getModeCreateNotice().then((notice) => {
      if (!notice) return
      if (notice.phase === "creating") showCreating()
      else if (notice.phase === "done" && notice.modeId) showCreated(notice.modeId)
      else if (notice.phase === "error" && notice.error) showError(notice.error)
    })
    return () => {
      offStart()
      offDone()
      offError()
    }
  }, [])

  useEffect(() => {
    const clearStartFocus = () => {
      const active = document.activeElement
      if (active instanceof HTMLButtonElement && active.classList.contains("btn-start")) active.blur()
    }
    window.addEventListener("focus", clearStartFocus)
    return () => window.removeEventListener("focus", clearStartFocus)
  }, [])

  const start = (button: HTMLButtonElement) => {
    button.blur()
    const bridge = window.electronAPI as { startSession?: () => Promise<void> } | undefined
    void bridge?.startSession?.()
  }

  const resume = (id: string, button: HTMLButtonElement) => {
    button.blur()
    const bridge = window.electronAPI as { resumeSession?: (sessionId: string) => Promise<void> } | undefined
    if (bridge?.resumeSession) {
      void bridge.resumeSession(id)
      return
    }
    void getSession(id).then((record) => {
      if (!record) return
      sessionStorage.setItem("cuiz-resume", JSON.stringify(record))
      window.location.assign("/?live=1")
    })
  }

  const removeSession = (id: string) => {
    if (openSessionId === id) setOpenSessionId(null)
    setSessions((items) => items.filter((item) => item.id !== id))
    void deleteSession(id).then(setSessions).catch(() => listSessions().then(setSessions))
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#121316] text-white">
      <WindowTitleBar user={user} />
      <div className="flex min-h-0 flex-1 flex-col bg-black/20">
      <header className="shrink-0">
        <div className={cn(pageShell, "flex items-center justify-end px-4 py-3")}>
          <Button
            className="btn-start h-auto min-h-11 min-w-[120px] shrink-0 rounded-[0.5em] border-0 bg-transparent px-[1.4em] py-[0.9em] text-base font-medium text-white shadow-none hover:bg-transparent"
            onClick={(event) => start(event.currentTarget)}
          >
            <Play className="h-4 w-4 fill-current" />
            Start
          </Button>
        </div>
        <nav className="border-b border-white/10">
          <div className={cn(pageShell, "flex items-center gap-1 px-4")}>
            {(
              [
                ["sessions", "Sessions"],
                ["modes", "Manage modes"],
                ["models", "Manage models"],
              ] as const
            ).map(([id, label]) => {
              const active = page === id
              return (
                <Button
                  key={id}
                  variant="ghost"
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "-mb-px h-auto rounded-none border-b-2 px-3 py-2.5 text-sm font-medium hover:bg-transparent",
                    active ? "border-white text-white" : "border-transparent text-white/55 hover:text-white"
                  )}
                  onClick={() => {
                    if (id === "sessions") setOpenSessionId(null)
                    setPage(id)
                  }}
                >
                  {label}
                </Button>
              )
            })}
          </div>
        </nav>
      </header>
      {settingsApi.error && (
        <div className="shrink-0 border-b border-amber-300/20 bg-amber-300/10">
          <p className={cn(pageShell, "px-6 py-2 text-sm text-amber-100")}>{settingsApi.error}</p>
        </div>
      )}
      <main className={cn("min-h-0 flex-1", page === "modes" || (page === "sessions" && openSessionId) ? "overflow-hidden" : "app-scroll overflow-y-auto")}>
        <div className={cn(pageShell, page === "modes" || (page === "sessions" && openSessionId) ? "flex h-full min-h-0" : "")}>
        {page === "sessions" && openSessionId ? (
          <SessionDetail id={openSessionId} onBack={() => setOpenSessionId(null)} onResume={(button) => resume(openSessionId, button)} />
        ) : page === "sessions" ? (
          <SessionsList sessions={sessions} onOpen={setOpenSessionId} onDelete={removeSession} />
        ) : page === "modes" ? (
          <ModesManager
            settings={settingsApi.settings}
            select={settingsApi.select}
            saveMode={settingsApi.saveMode}
            deleteMode={settingsApi.deleteMode}
            addModeFile={settingsApi.addModeFile}
            removeModeFile={settingsApi.removeModeFile}
            focusModeId={focusModeId}
          />
        ) : (
          <ModelsManager
            settings={settingsApi.settings}
            select={settingsApi.select}
            addKey={settingsApi.addKey}
            removeKey={settingsApi.removeKey}
          />
        )}
        </div>
      </main>
      </div>
      {modeToast ? (
        <div className="no-drag pointer-events-none fixed bottom-4 left-4 z-50 max-w-sm rounded-lg bg-[#1c1d22] px-4 py-3 text-sm text-white shadow-lg ring-1 ring-white/10">
          {modeToast}
        </div>
      ) : null}
    </div>
  )
}

export default HomeScreen
