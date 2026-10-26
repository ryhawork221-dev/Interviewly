import { useEffect, useState } from "react"
import { Minus, Play, Square, X } from "lucide-react"
import { Button } from "../components/ui/button"
import { useAppSettings } from "../settings/useAppSettings"
import { cn } from "../lib/utils"
import { deleteSession, getSession, listSessions, watchSessions, type SessionSummary } from "../sessions/sessionLog"
import ModesManager from "./ModesManager"
import ModelsManager from "./ModelsManager"
import SessionsList from "./SessionsList"
import SessionDetail from "./SessionDetail"
import logoUrl from "../../assets/icons/png/64x64.png"

type HomePage = "sessions" | "modes" | "models"

const pageShell = "mx-auto w-full max-w-5xl"

function BrandMark() {
  return (
    <img src={logoUrl} alt="" className="h-7 w-7" draggable={false} />
  )
}

function RestoreIcon() {
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
      <rect x="3.2" y="0.6" width="8" height="8" fill="none" stroke="currentColor" strokeWidth="1" />
      <rect x="0.6" y="3.2" width="8" height="8" fill="#121316" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

function WindowTitleBar() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    const api = window.electronAPI
    if (!api?.windowIsMaximized) return
    void api.windowIsMaximized().then(setMaximized)
    return api.onWindowMaximized?.(setMaximized)
  }, [])

  const run = (action?: () => Promise<void>) => {
    void action?.()
  }

  return (
    <div
      className="drag-region relative flex h-12 shrink-0 items-center bg-black/20 pl-4"
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest("button")) return
        run(window.electronAPI?.windowToggleMaximize)
      }}
    >
      <div className="flex items-center gap-2.5">
        <BrandMark />
        <span className="text-base font-semibold tracking-tight text-white">Cuiz</span>
      </div>
      <div className="no-drag absolute right-0 top-0 flex h-full">
        <button
          type="button"
          aria-label="Minimize"
          title="Minimize"
          onClick={() => run(window.electronAPI?.windowMinimize)}
          className="flex h-full w-12 items-center justify-center text-white/70 hover:bg-white/10"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label={maximized ? "Restore" : "Maximize"}
          title={maximized ? "Restore" : "Maximize"}
          onClick={() => run(window.electronAPI?.windowToggleMaximize)}
          className="flex h-full w-12 items-center justify-center text-white/70 hover:bg-white/10"
        >
          {maximized ? <RestoreIcon /> : <Square className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          aria-label="Close"
          title="Close"
          onClick={() => run(window.electronAPI?.windowClose)}
          className="flex h-full w-12 items-center justify-center text-white/70 hover:bg-[#e81123] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

const HomeScreen: React.FC = () => {
  const settingsApi = useAppSettings()
  const [page, setPage] = useState<HomePage>("sessions")
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [openSessionId, setOpenSessionId] = useState<string | null>(null)

  useEffect(() => {
    const load = () => {
      void listSessions().then(setSessions).catch(() => setSessions([]))
    }
    load()
    return watchSessions(load)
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
      <WindowTitleBar />
      <div className="flex min-h-0 flex-1 flex-col bg-black/20">
      <header className="shrink-0 border-b border-white/10">
        <div className={cn(pageShell, "flex items-center gap-3 px-4 py-3")}>
        <nav className="flex items-center gap-1">
          <Button
            variant="ghost"
            className={cn(page === "sessions" && "bg-white/10 text-white")}
            aria-current={page === "sessions" ? "page" : undefined}
            onClick={() => {
              setOpenSessionId(null)
              setPage("sessions")
            }}
          >
            Sessions
          </Button>
          <Button
            variant="ghost"
            className={cn(page === "modes" && "bg-white/10 text-white")}
            aria-current={page === "modes" ? "page" : undefined}
            onClick={() => setPage("modes")}
          >
            Manage modes
          </Button>
          <Button
            variant="ghost"
            className={cn(page === "models" && "bg-white/10 text-white")}
            aria-current={page === "models" ? "page" : undefined}
            onClick={() => setPage("models")}
          >
            Manage models
          </Button>
        </nav>
        <button type="button" className="btn-start ml-auto" onClick={(event) => start(event.currentTarget)}>
          <Play className="h-4 w-4 fill-current" />
          Start
        </button>
        </div>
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
    </div>
  )
}

export default HomeScreen
