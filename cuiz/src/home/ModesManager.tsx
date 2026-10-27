import { useEffect, useState } from "react"
import { Check, Eye, FileText, Plus, Trash2, X } from "lucide-react"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog"
import { Input } from "../components/ui/input"
import { Textarea } from "../components/ui/textarea"
import type { useAppSettings } from "../settings/useAppSettings"
import { cn } from "../lib/utils"

type SettingsApi = ReturnType<typeof useAppSettings>
type Mode = SettingsApi["settings"]["modes"][number]

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} Bytes`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const ModesManager: React.FC<
  Pick<SettingsApi, "settings" | "select" | "saveMode" | "deleteMode" | "addModeFile" | "removeModeFile"> & {
    focusModeId?: string | null
  }
> = ({
  settings,
  select,
  saveMode,
  deleteMode,
  addModeFile,
  removeModeFile,
  focusModeId = null
}) => {
  const [openId, setOpenId] = useState<string | null>(null)
  const [trackedFocus, setTrackedFocus] = useState<string | null>(null)
  const [viewing, setViewing] = useState<{ name: string; text: string } | null>(null)
  if (focusModeId && focusModeId !== trackedFocus) {
    setTrackedFocus(focusModeId)
    setOpenId(focusModeId)
  }
  const requestedId = openId ?? settings.selectedModeId
  const mode =
    settings.modes.find((item) => item.id === requestedId) ??
    settings.modes.find((item) => item.id === settings.selectedModeId) ??
    settings.modes[0]
  const [name, setName] = useState(mode?.name ?? "")
  const [prompt, setPrompt] = useState(mode?.prompt ?? "")
  const [loaded, setLoaded] = useState({ id: mode?.id ?? "", name: mode?.name ?? "", prompt: mode?.prompt ?? "" })
  if (mode && (loaded.id !== mode.id || loaded.name !== mode.name || loaded.prompt !== mode.prompt)) {
    setLoaded({ id: mode.id, name: mode.name, prompt: mode.prompt })
    setName(mode.name)
    setPrompt(mode.prompt)
  }
  const dirty = !!mode && (prompt !== mode.prompt || (!mode.builtin && name.trim() !== mode.name))

  useEffect(() => {
    if (!focusModeId) return
    document.getElementById(`mode-item-${focusModeId}`)?.scrollIntoView({ block: "nearest" })
  }, [focusModeId, settings.modes])

  const openMode = (next: Mode) => {
    setOpenId(next.id)
  }

  const viewFile = (fileId: string, fileName: string) => {
    const read = window.electronAPI?.getModeFile
    if (!read) return
    void read(mode?.id ?? "", fileId)
      .then((text) => setViewing({ name: fileName, text }))
      .catch(() => setViewing({ name: fileName, text: "Could not open this file." }))
  }

  const createMode = () => {
    const taken = new Set(settings.modes.map((item) => item.name))
    let nextName = "New mode"
    let count = 2
    while (taken.has(nextName)) nextName = `New mode ${count++}`
    setOpenId(null)
    void saveMode({ name: nextName, prompt: "" })
  }

  const save = () => {
    if (!mode || !dirty) return
    void saveMode({ id: mode.id, name: mode.builtin ? mode.name : name, prompt })
  }

  if (!mode) return null

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1">
      <aside className="flex w-60 shrink-0 flex-col border-r border-white/10">
        <div className="p-3">
          <Button variant="outline" className="h-10 w-full rounded-lg border-white/10 bg-white/[0.03]" onClick={createMode}>
            <Plus className="h-4 w-4" />
            New Mode
          </Button>
        </div>
        <div className="app-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {settings.modes.map((item) => {
            const open = item.id === mode.id
            const active = item.id === settings.selectedModeId
            return (
              <Button
                id={`mode-item-${item.id}`}
                key={item.id}
                variant="ghost"
                onClick={() => openMode(item)}
                className={cn(
                  "h-auto w-full justify-start gap-2 rounded-lg px-2 py-2 text-left text-sm font-normal",
                  open ? "bg-white/10 text-white hover:bg-white/10" : "text-white/80"
                )}
              >
                <FileText className="h-4 w-4 shrink-0 text-white/45" />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {active && (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#3b82f6] text-white">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                )}
              </Button>
            )
          })}
        </div>
      </aside>

      <section className="app-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-8 py-6">
        <div className="flex w-full flex-col gap-8">
          <div className="flex shrink-0 items-start gap-3">
            <Input
              value={name}
              disabled={mode.builtin}
              aria-label="Mode name"
              onChange={(event) => setName(event.target.value)}
              className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 text-3xl font-semibold tracking-tight shadow-none focus-visible:ring-0 disabled:opacity-100"
            />
            <div className="flex shrink-0 items-center gap-2 pt-1.5">
              {mode.id === settings.selectedModeId ? (
                <Badge className="gap-1 rounded-full border-transparent bg-[#3b82f6] px-2.5 py-1 text-white">
                  <Check className="h-3.5 w-3.5" />
                  Active
                </Badge>
              ) : (
                <Button variant="outline" size="sm" className="rounded-full" onClick={() => void select({ modeId: mode.id })}>
                  Set active
                </Button>
              )}
              {!mode.builtin && (
                <Button
                  variant="destructive"
                  size="icon"
                  aria-label={`Delete ${mode.name}`}
                  title="Delete mode"
                  onClick={() => {
                    setOpenId(null)
                    void deleteMode(mode.id)
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          <div className="flex w-full shrink-0 flex-col">
            <h2 className="mb-3 text-sm font-medium">Real-time prompt</h2>
            <div className="flex h-72 max-h-[40vh] min-h-[8rem] flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
              <Textarea
                value={prompt}
                aria-label="Real-time prompt"
                placeholder="Tell Cuiz how to respond during the conversation."
                onChange={(event) => setPrompt(event.target.value)}
                className="app-scroll min-h-0 w-full flex-1 resize-none rounded-none border-0 bg-transparent px-4 py-3 text-sm leading-relaxed shadow-none focus-visible:ring-0"
              />
              <div className="flex shrink-0 justify-end border-t border-white/10 px-3 py-2.5">
                <Button variant="secondary" size="sm" disabled={!dirty} onClick={save}>
                  Save
                </Button>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium">Reference files</h2>
              <Button variant="outline" size="sm" onClick={() => void addModeFile(mode.id)}>
                <Plus className="h-3.5 w-3.5" />
                Add file
              </Button>
            </div>
            {mode.files.length === 0 ? (
              <p className="text-sm text-white/40">No files attached.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {mode.files.map((file) => (
                  <div key={file.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/5">
                      <FileText className="h-5 w-5 text-white/70" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{file.name}</p>
                      {typeof file.bytes === "number" && <p className="text-xs text-white/40">{formatBytes(file.bytes)}</p>}
                    </div>
                    <Button variant="ghost" size="icon" aria-label={`View ${file.name}`} title="View" onClick={() => viewFile(file.id, file.name)}>
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="destructive"
                      size="icon"
                      aria-label={`Delete ${file.name}`}
                      title="Delete"
                      onClick={() => void removeModeFile(mode.id, file.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
      <Dialog open={viewing != null} onOpenChange={(open) => { if (!open) setViewing(null) }}>
        <DialogContent className="flex max-h-[80vh] w-[min(42rem,calc(100%-3rem))] max-w-2xl flex-col gap-0 overflow-hidden border border-white/10 bg-[#1c1d22] p-0">
          <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
            <DialogTitle className="min-w-0 flex-1 truncate">{viewing?.name}</DialogTitle>
            <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setViewing(null)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <pre className="app-scroll min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap px-4 py-3 text-sm leading-relaxed text-white/85">
            {viewing?.text}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default ModesManager
