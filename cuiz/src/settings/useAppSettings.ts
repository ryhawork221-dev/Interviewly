import { useCallback, useEffect, useState } from "react"
import { applyLocalSelection, emptySettings, type Provider, type PublicSettings } from "./types"

type SelectPatch = { keyId?: string | null; model?: string; modeId?: string }

type SettingsApi = {
  getSettings?: () => Promise<PublicSettings>
  selectSettings?: (patch: SelectPatch) => Promise<PublicSettings>
  addApiKey?: (input: { provider: Provider; name: string; key: string }) => Promise<PublicSettings>
  removeApiKey?: (id: string) => Promise<PublicSettings>
  saveMode?: (input: { id?: string; name: string; prompt: string }) => Promise<PublicSettings>
  deleteMode?: (id: string) => Promise<PublicSettings>
  addModeFile?: (modeId: string) => Promise<PublicSettings>
  removeModeFile?: (modeId: string, fileId: string) => Promise<PublicSettings>
  onSettingsChanged?: (callback: (settings: PublicSettings) => void) => () => void
}

function api(): SettingsApi | undefined {
  return window.electronAPI as SettingsApi | undefined
}

function startingSettings(): PublicSettings {
  const base = emptySettings()
  if (typeof window.electronAPI?.getSettings === "function") return base
  return {
    ...base,
    modes: [
      { ...base.modes[0], prompt: "Answer helpfully and concisely." },
      {
        id: "interview",
        name: "Interview",
        prompt: "Answer like a senior engineer. Keep it practical.",
        files: [
          { id: "resume", name: "resume.pdf", bytes: 455 },
          { id: "role", name: "job-description.md", bytes: 11 * 1024 }
        ],
        builtin: false
      }
    ]
  }
}

export function useAppSettings() {
  const [settings, setSettings] = useState<PublicSettings>(startingSettings)
  const [error, setError] = useState("")

  useEffect(() => {
    const bridge = api()
    if (!bridge?.getSettings) return
    let stop = () => {}
    bridge.getSettings().then(setSettings).catch((err) => setError(String(err)))
    if (bridge.onSettingsChanged) stop = bridge.onSettingsChanged(setSettings)
    return stop
  }, [])

  const run = useCallback(async (work: () => Promise<PublicSettings | void>, local?: (current: PublicSettings) => PublicSettings) => {
    const bridge = api()
    if (!bridge?.getSettings && local) {
      setError("")
      setSettings(local)
      return true
    }
    setError("")
    try {
      const next = await work()
      if (next) setSettings(next)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return false
    }
  }, [])

  return {
    settings,
    error,
    select: (patch: SelectPatch) => run(async () => api()?.selectSettings?.(patch), (current) => applyLocalSelection(current, patch)),
    addKey: (input: { provider: Provider; name: string; key: string }) =>
      run(
        async () => api()?.addApiKey?.(input),
        (current) => {
          if (!input.key.trim()) return current
          const id = Math.random().toString(36).slice(2)
          const keys = [...current.keys, { id, provider: input.provider, name: input.name.trim() || input.provider, hint: "••••" }]
          const next = { ...current, keys }
          return current.selectedKeyId ? next : applyLocalSelection(next, { keyId: id })
        }
      ),
    removeKey: (id: string) =>
      run(
        async () => api()?.removeApiKey?.(id),
        (current) => applyLocalSelection({ ...current, keys: current.keys.filter((item) => item.id !== id) }, { keyId: current.selectedKeyId === id ? null : current.selectedKeyId })
      ),
    saveMode: (input: { id?: string; name: string; prompt: string }) =>
      run(
        async () => api()?.saveMode?.(input),
        (current) => {
          if (input.id) {
            return {
              ...current,
              modes: current.modes.map((mode) =>
                mode.id === input.id
                  ? { ...mode, name: mode.builtin ? mode.name : input.name.trim() || mode.name, prompt: input.prompt }
                  : mode
              )
            }
          }
          const name = input.name.trim()
          if (!name) return current
          const id = Math.random().toString(36).slice(2)
          return {
            ...current,
            selectedModeId: id,
            modes: [...current.modes, { id, name, prompt: input.prompt, files: [], builtin: false }]
          }
        }
      ),
    deleteMode: (id: string) =>
      run(
        async () => api()?.deleteMode?.(id),
        (current) => ({
          ...current,
          selectedModeId: current.selectedModeId === id ? "general" : current.selectedModeId,
          modes: current.modes.filter((mode) => mode.builtin || mode.id !== id)
        })
      ),
    addModeFile: (modeId: string) => run(async () => api()?.addModeFile?.(modeId)),
    removeModeFile: (modeId: string, fileId: string) => run(async () => api()?.removeModeFile?.(modeId, fileId))
  }
}
