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

/** On-disk mode files are named by id. settings.json keeps only id and display name. */
function modeFilesDir(): string {
  return path.join(app.getPath("userData"), "mode-files")
}

function isFileId(id: string): boolean {
  return /^[a-zA-Z0-9-]{8,80}$/.test(id)
}

function storedFilePath(id: string): string {
  if (!isFileId(id)) throw new Error("File not found.")
  return path.join(modeFilesDir(), id)
}

function writeStoredFile(id: string, text: string): void {
  fs.mkdirSync(modeFilesDir(), { recursive: true })
  fs.writeFileSync(storedFilePath(id), text, "utf8")
}

function readStoredFile(id: string): string {
  return fs.readFileSync(storedFilePath(id), "utf8")
}

function deleteStoredFile(id: string): void {
  if (!isFileId(id)) return
  try {
    fs.unlinkSync(storedFilePath(id))
  } catch {
    // Already removed.
  }
}

function storedFileBytes(id: string): number {
  try {
    return fs.statSync(storedFilePath(id)).size
  } catch {
    return 0
  }
}

export const MODE_FILE_EXTENSIONS = [
  "txt",
  "md",
  "markdown",
  "mdx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "scala",
  "c",
  "h",
  "cc",
  "cpp",
  "cxx",
  "hpp",
  "hh",
  "cs",
  "php",
  "swift",
  "sh",
  "bash",
  "zsh",
  "ps1",
  "sql",
  "html",
  "htm",
  "css",
  "scss",
  "sass",
  "less",
  "vue",
  "svelte",
  "astro",
  "json",
  "xml",
  "yml",
  "yaml",
  "toml",
  "lua",
  "pl",
  "r",
  "dart",
  "ex",
  "exs",
  "hs",
  "clj"
] as const

const MODE_FILE_EXTENSION_SET = new Set<string>(MODE_FILE_EXTENSIONS)

export function isSupportedModeFile(name: string): boolean {
  const ext = path.extname(name).slice(1).toLowerCase()
  return MODE_FILE_EXTENSION_SET.has(ext)
}

function migrateModeFiles(settings: Settings): boolean {
  let changed = false
  for (const mode of settings.modes) {
    if (!Array.isArray(mode.files)) {
      mode.files = []
      changed = true
      continue
    }
    const next: StoredFile[] = []
    for (const raw of mode.files as Array<StoredFile & { text?: unknown }>) {
      const id = typeof raw.id === "string" ? raw.id : ""
      const name = typeof raw.name === "string" && raw.name.trim() ? raw.name : "notes.txt"
      if (!isFileId(id)) {
        changed = true
        continue
      }
      if ("text" in raw) {
        if (typeof raw.text === "string") writeStoredFile(id, raw.text)
        changed = true
      }
      next.push({ id, name })
    }
    mode.files = next
  }
  return changed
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
    if (migrateModeFiles(parsed)) saveSettings(parsed)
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
      files: mode.files.map((file) => ({ id: file.id, name: file.name, bytes: storedFileBytes(file.id) }))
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
    let text = ""
    try {
      text = readStoredFile(file.id).trim()
    } catch {
      text = ""
    }
    if (!text) continue
    parts.push(`Reference file: ${file.name}\n${text}`)
  }
  return parts.join("\n\n").slice(0, 120000)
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
      const name = input.name.trim().slice(0, 120)
      if (!name) throw new Error("Name the mode.")
      mode.name = name
    }
    mode.prompt = prompt
    return
  }
  const name = input.name.trim().slice(0, 120)
  if (!name) throw new Error("Name the mode.")
  const id = randomUUID()
  settings.modes.push({ id, name, prompt, files: [] })
  settings.selectedModeId = id
}

const MODE_FILE_LIMIT = 100000

function modeFile(name: string, text: string): StoredFile | null {
  const trimmed = text.trim().slice(0, MODE_FILE_LIMIT)
  if (!trimmed) return null
  const id = randomUUID()
  writeStoredFile(id, trimmed)
  const safeName = name.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160)
  return { id, name: safeName || "notes.txt" }
}

/** New interview mode: General prompt, set active, with resume and job description files. */
export function createInterviewMode(
  settings: Settings,
  input: { company: string; profileName: string; resume: string; jobDescription: string }
): string {
  const general = settings.modes.find((mode) => mode.id === GENERAL_MODE_ID)
  const company = input.company.trim() || "Company"
  const profileName = input.profileName.trim() || "Profile"
  const id = randomUUID()
  const files = [
    modeFile(`${profileName}, ${company} - CV.txt`, input.resume),
    modeFile(`${company} - JD.txt`, input.jobDescription)
  ].filter((file): file is StoredFile => file != null)
  settings.modes.push({
    id,
    name: `${company} - ${profileName}`.slice(0, 120),
    prompt: general?.prompt ?? "",
    files
  })
  settings.selectedModeId = id
  return id
}

export function deleteMode(settings: Settings, id: string): void {
  if (id === GENERAL_MODE_ID) throw new Error("General mode stays available.")
  const mode = settings.modes.find((item) => item.id === id)
  settings.modes = settings.modes.filter((item) => item.id !== id)
  if (settings.selectedModeId === id) settings.selectedModeId = GENERAL_MODE_ID
  for (const file of mode?.files ?? []) deleteStoredFile(file.id)
}

export function addModeFile(settings: Settings, modeId: string, name: string, text: string): void {
  const mode = settings.modes.find((item) => item.id === modeId)
  if (!mode) throw new Error("Mode not found.")
  const baseName = path.basename(name)
  if (!isSupportedModeFile(baseName)) throw new Error("Only .txt, Markdown, and code files can be added.")
  if (text.includes("\u0000")) throw new Error("Only .txt, Markdown, and code files can be added.")
  const trimmed = text.trim().slice(0, 20000)
  if (!trimmed) throw new Error("That file has no text.")
  const id = randomUUID()
  writeStoredFile(id, trimmed)
  mode.files.push({ id, name: baseName.slice(0, 160) || "notes.txt" })
  if (mode.files.length > 12) {
    for (const dropped of mode.files.slice(0, mode.files.length - 12)) deleteStoredFile(dropped.id)
    mode.files = mode.files.slice(-12)
  }
}

export function readModeFile(settings: Settings, modeId: string, fileId: string): string {
  const mode = settings.modes.find((item) => item.id === modeId)
  const file = mode?.files.find((item) => item.id === fileId)
  if (!file) throw new Error("File not found.")
  try {
    return readStoredFile(file.id)
  } catch {
    throw new Error("File not found.")
  }
}

export function removeModeFile(settings: Settings, modeId: string, fileId: string): void {
  const mode = settings.modes.find((item) => item.id === modeId)
  if (!mode) return
  const file = mode.files.find((item) => item.id === fileId)
  mode.files = mode.files.filter((item) => item.id !== fileId)
  if (file) deleteStoredFile(file.id)
}
