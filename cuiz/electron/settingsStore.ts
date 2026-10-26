import { app } from "electron"
import fs from "fs"
import path from "path"
import { randomUUID } from "crypto"

export type Provider = "gemini" | "openai"

export type StoredKey = {
  id: string
  provider: Provider
  name: string
  key: string
}

export type StoredFile = {
  id: string
  name: string
  text: string
}

export type StoredMode = {
  id: string
  name: string
  prompt: string
  files: StoredFile[]
}

export type Settings = {
  keys: StoredKey[]
  selectedKeyId: string | null
  selectedModel: string
  modes: StoredMode[]
  selectedModeId: string
}

export type PublicSettings = {
  keys: { id: string; provider: Provider; name: string; hint: string }[]
  selectedKeyId: string | null
  selectedModel: string
  provider: Provider
  modes: { id: string; name: string; prompt: string; files: { id: string; name: string; bytes: number }[]; builtin: boolean }[]
  selectedModeId: string
  models: { id: string; provider: Provider; label: string }[]
}

export const GENERAL_MODE_ID = "general"

export const MODEL_CHOICES: PublicSettings["models"] = [
  { id: "gemini-3.8-flash", provider: "gemini", label: "Gemini 3.8 Flash" },
  { id: "gemini-2.5-flash", provider: "gemini", label: "Gemini 2.5 Flash" },
  { id: "gemini-2.5-pro", provider: "gemini", label: "Gemini 2.5 Pro" },
  { id: "gpt-4.1", provider: "openai", label: "GPT-4.1" },
  { id: "gpt-4.1-mini", provider: "openai", label: "GPT-4.1 mini" },
  { id: "gpt-4o", provider: "openai", label: "GPT-4o" },
  { id: "gpt-4o-mini", provider: "openai", label: "GPT-4o mini" }
]

const DEFAULT_MODEL: Record<Provider, string> = {
  gemini: "gemini-3.8-flash",
  openai: "gpt-4.1"
}

function settingsPath(): string {
  return path.join(app.getPath("userData"), "settings.json")
}

function blank(): Settings {
  return {
    keys: [],
    selectedKeyId: null,
    selectedModel: DEFAULT_MODEL.gemini,
    modes: [{ id: GENERAL_MODE_ID, name: "General", prompt: "", files: [] }],
    selectedModeId: GENERAL_MODE_ID
  }
}

export function providerForModel(model: string): Provider {
  const known = MODEL_CHOICES.find((item) => item.id === model)
  if (known) return known.provider
  if (/^(gpt-|o\d|chatgpt)/i.test(model)) return "openai"
  return "gemini"
}

function hint(secret: string): string {
  const tail = secret.slice(-4)
  return tail ? `••••${tail}` : "••••"
}

function ensureGeneral(settings: Settings): void {
  if (!settings.modes.some((mode) => mode.id === GENERAL_MODE_ID)) {
    settings.modes.unshift({ id: GENERAL_MODE_ID, name: "General", prompt: "", files: [] })
  }
  if (!settings.modes.some((mode) => mode.id === settings.selectedModeId)) {
    settings.selectedModeId = GENERAL_MODE_ID
  }
}

export function loadSettings(): Settings {
  const file = settingsPath()
  if (!fs.existsSync(file)) {
    const settings = blank()
    saveSettings(settings)
    return settings
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Settings
    if (!Array.isArray(parsed.keys)) parsed.keys = []
    if (!Array.isArray(parsed.modes)) parsed.modes = []
    if (typeof parsed.selectedModel !== "string" || !parsed.selectedModel.trim()) {
      parsed.selectedModel = DEFAULT_MODEL.gemini
    }
    ensureGeneral(parsed)
    alignKeyToModel(parsed)
    return parsed
  } catch (error) {
    console.error("[settings] Could not read settings, using defaults:", error)
    return blank()
  }
}

export function saveSettings(settings: Settings): void {
  ensureGeneral(settings)
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), "utf8")
}

function alignKeyToModel(settings: Settings): void {
  const provider = providerForModel(settings.selectedModel)
  const selected = settings.keys.find((item) => item.id === settings.selectedKeyId)
  if (selected && selected.provider === provider) return
  settings.selectedKeyId = settings.keys.find((item) => item.provider === provider)?.id ?? null
}

export function toPublic(settings: Settings): PublicSettings {
  const provider = providerForModel(settings.selectedModel)
  return {
    keys: settings.keys.map((item) => ({
      id: item.id,
      provider: item.provider,
      name: item.name,
      hint: hint(item.key)
    })),
    selectedKeyId: settings.selectedKeyId,
    selectedModel: settings.selectedModel,
    provider,
    modes: settings.modes.map((mode) => ({
      id: mode.id,
      name: mode.name,
      prompt: mode.prompt,
      builtin: mode.id === GENERAL_MODE_ID,
      files: mode.files.map((file) => ({ id: file.id, name: file.name, bytes: Buffer.byteLength(file.text, "utf8") }))
    })),
    selectedModeId: settings.selectedModeId,
    models: MODEL_CHOICES
  }
}

export function runtimeFrom(settings: Settings): { provider: Provider; model: string; apiKey: string; preamble: string } | null {
  const key = settings.keys.find((item) => item.id === settings.selectedKeyId)
  if (!key) return null
  const provider = providerForModel(settings.selectedModel)
  if (key.provider !== provider) return null
  return {
    provider,
    model: settings.selectedModel,
    apiKey: key.key,
    preamble: buildPreamble(settings)
  }
}

export function buildPreamble(settings: Settings): string {
  const mode = settings.modes.find((item) => item.id === settings.selectedModeId) ?? settings.modes[0]
  if (!mode) return ""
  const parts: string[] = []
  if (mode.prompt.trim()) parts.push(`Mode: ${mode.name}\n${mode.prompt.trim()}`)
  for (const file of mode.files) {
    if (!file.text.trim()) continue
    parts.push(`Reference file: ${file.name}\n${file.text.trim()}`)
  }
  return parts.join("\n\n").slice(0, 60000)
}

export function selectSettings(settings: Settings, patch: { keyId?: string | null; model?: string; modeId?: string }): void {
  if (typeof patch.model === "string" && patch.model.trim()) {
    settings.selectedModel = patch.model.trim().slice(0, 120)
    alignKeyToModel(settings)
  }
  if (patch.keyId !== undefined) {
    const key = settings.keys.find((item) => item.id === patch.keyId)
    settings.selectedKeyId = key?.id ?? null
    if (key && providerForModel(settings.selectedModel) !== key.provider) {
      settings.selectedModel = DEFAULT_MODEL[key.provider]
    }
  }
  if (typeof patch.modeId === "string" && settings.modes.some((mode) => mode.id === patch.modeId)) {
    settings.selectedModeId = patch.modeId
  }
}

export function addKey(settings: Settings, input: { provider: Provider; name: string; key: string }): void {
  const secret = input.key.trim()
  if (!secret) throw new Error("Enter an API key.")
  if (input.provider !== "gemini" && input.provider !== "openai") throw new Error("Choose Gemini or OpenAI.")
  const name = input.name.trim().slice(0, 40) || (input.provider === "gemini" ? "Gemini" : "OpenAI")
  const id = randomUUID()
  settings.keys.push({ id, provider: input.provider, name, key: secret })
  if (!settings.selectedKeyId) {
    settings.selectedKeyId = id
    if (providerForModel(settings.selectedModel) !== input.provider) {
      settings.selectedModel = DEFAULT_MODEL[input.provider]
    }
  }
}

export function removeKey(settings: Settings, id: string): void {
  settings.keys = settings.keys.filter((item) => item.id !== id)
  if (settings.selectedKeyId === id) alignKeyToModel(settings)
}

export function saveMode(settings: Settings, input: { id?: string; name: string; prompt: string }): void {
  const prompt = input.prompt.slice(0, 20000)
  if (input.id) {
    const mode = settings.modes.find((item) => item.id === input.id)
    if (!mode) throw new Error("Mode not found.")
    if (mode.id !== GENERAL_MODE_ID) {
      const name = input.name.trim().slice(0, 40)
      if (!name) throw new Error("Name the mode.")
      mode.name = name
    }
    mode.prompt = prompt
    return
  }
  const name = input.name.trim().slice(0, 40)
  if (!name) throw new Error("Name the mode.")
  const id = randomUUID()
  settings.modes.push({ id, name, prompt, files: [] })
  settings.selectedModeId = id
}

export function deleteMode(settings: Settings, id: string): void {
  if (id === GENERAL_MODE_ID) throw new Error("General mode stays available.")
  settings.modes = settings.modes.filter((mode) => mode.id !== id)
  if (settings.selectedModeId === id) settings.selectedModeId = GENERAL_MODE_ID
}

export function addModeFile(settings: Settings, modeId: string, name: string, text: string): void {
  const mode = settings.modes.find((item) => item.id === modeId)
  if (!mode) throw new Error("Mode not found.")
  if (text.includes("\u0000")) throw new Error("Only text files can be added to a mode.")
  const trimmed = text.trim().slice(0, 20000)
  if (!trimmed) throw new Error("That file has no text.")
  mode.files.push({ id: randomUUID(), name: name.slice(0, 80) || "notes.txt", text: trimmed })
  if (mode.files.length > 12) mode.files = mode.files.slice(-12)
}

export function removeModeFile(settings: Settings, modeId: string, fileId: string): void {
  const mode = settings.modes.find((item) => item.id === modeId)
  if (!mode) return
  mode.files = mode.files.filter((file) => file.id !== fileId)
}
