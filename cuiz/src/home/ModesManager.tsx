import { useEffect, useState } from "react"
import { Check, FileText, MoreHorizontal, Plus, Trash2 } from "lucide-react"
import { Button } from "../components/ui/button"
import type { useAppSettings } from "../settings/useAppSettings"
import { cn } from "../lib/utils"

type SettingsApi = ReturnType<typeof useAppSettings>
type Mode = SettingsApi["settings"]["modes"][number]

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} Bytes`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const ModesManager: React.FC<Pick<SettingsApi, "settings" | "select" | "saveMode" | "deleteMode" | "addModeFile" | "removeModeFile">> = ({
  settings,
  select,
  saveMode,
  deleteMode,
  addModeFile,
  removeModeFile
}) => {
  const [openId, setOpenId] = useState<string | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const mode = settings.modes.find((item) => item.id === (openId ?? settings.selectedModeId)) ?? settings.modes[0]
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
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener("pointerdown", close)
    return () => window.removeEventListener("pointerdown", close)
  }, [menu])

  const openMode = (next: Mode) => {
    setOpenId(next.id)
    setMenu(null)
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
              <button
                key={item.id}
                type="button"
                onClick={() => openMode(item)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm",
                  open ? "bg-white/10 text-white" : "text-white/80 hover:bg-white/5"
                )}
              >
                <FileText className="h-4 w-4 shrink-0 text-white/45" />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {active && (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#3b82f6] text-white">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </aside>

      <section className="flex min-h-0 flex-1 flex-col px-8 py-6">
        <div className="flex h-full min-h-0 w-full flex-col gap-8">
          <div className="flex shrink-0 items-start gap-3">
            <input
              value={name}
              disabled={mode.builtin}
              aria-label="Mode name"
              onChange={(event) => setName(event.target.value)}
              className="min-w-0 flex-1 bg-transparent text-3xl font-semibold tracking-tight text-white outline-none disabled:opacity-100"
            />
            <div className="flex shrink-0 items-center gap-2 pt-1.5">
              <button
                type="button"
                aria-pressed={mode.id === settings.selectedModeId}
                disabled={mode.id === settings.selectedModeId}
                onClick={() => void select({ modeId: mode.id })}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
                  mode.id === settings.selectedModeId
                    ? "bg-[#2563eb]/20 text-[#60a5fa]"
                    : "border border-white/15 text-white/80 hover:bg-white/5"
                )}
              >
                {mode.id === settings.selectedModeId && <Check className="h-3.5 w-3.5" />}
                {mode.id === settings.selectedModeId ? "Active" : "Set active"}
              </button>
              {!mode.builtin && (
                <button
                  type="button"
                  aria-label={`Delete ${mode.name}`}
                  title="Delete mode"
                  onClick={() => {
                    setOpenId(null)
                    void deleteMode(mode.id)
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-white/55 hover:bg-red-500/15 hover:text-red-200"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex w-full shrink-0 flex-col">
            <h2 className="mb-3 text-sm font-medium">Real-time prompt</h2>
            <div className="flex h-72 max-h-[40vh] min-h-[8rem] flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
              <textarea
                value={prompt}
                aria-label="Real-time prompt"
                placeholder="Tell Cuiz how to respond during the conversation."
                onChange={(event) => setPrompt(event.target.value)}
                className="app-scroll min-h-0 w-full flex-1 resize-none bg-transparent px-4 py-3 text-sm leading-relaxed text-white/90 outline-none placeholder:text-white/35"
              />
              <div className="flex shrink-0 justify-end border-t border-white/10 px-3 py-2.5">
                <Button variant="secondary" size="sm" disabled={!dirty} onClick={save}>
                  Save
                </Button>
              </div>
            </div>
          </div>

          <div className="shrink-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium">Reference files</h2>
              <Button variant="outline" size="sm" onClick={() => void addModeFile(mode.id)}>
                <Plus className="h-3.5 w-3.5" />
                Add text file
              </Button>
            </div>
            <div className="app-scroll flex max-h-48 flex-col gap-2 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.03] p-3">
              {mode.files.length === 0 && <p className="text-sm text-white/40">No files attached.</p>}
              {mode.files.map((file) => (
                <div key={file.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/5">
                    <FileText className="h-5 w-5 text-white/70" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    {typeof file.bytes === "number" && <p className="text-xs text-white/40">{formatBytes(file.bytes)}</p>}
                  </div>
                  <div className="relative" onPointerDown={(event) => event.stopPropagation()}>
                    <button
                      type="button"
                      aria-label={`Actions for ${file.name}`}
                      onClick={() => setMenu((current) => (current === file.id ? null : file.id))}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-white/50 hover:bg-white/10 hover:text-white"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                    {menu === file.id && (
                      <div className="absolute right-0 top-9 z-20 min-w-36 rounded-lg border border-white/10 bg-[#1c1d22] p-1 shadow-xl">
                        <button
                          type="button"
                          className="flex w-full rounded-md px-2 py-1.5 text-left text-sm text-red-200 hover:bg-white/5"
                          onClick={() => {
                            setMenu(null)
                            void removeModeFile(mode.id, file.id)
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

export default ModesManager
