export type Provider = "gemini" | "openai"

export type PublicSettings = {
  keys: { id: string; provider: Provider; name: string; hint: string }[]
  selectedKeyId: string | null
  selectedModel: string
  provider: Provider
  modes: { id: string; name: string; prompt: string; files: { id: string; name: string; bytes?: number }[]; builtin: boolean }[]
  selectedModeId: string
  models: { id: string; provider: Provider; label: string }[]
}

export const MODEL_CHOICES: PublicSettings["models"] = [
  { id: "gemini-3.8-flash", provider: "gemini", label: "Gemini 3.8 Flash" },
  { id: "gemini-2.5-flash", provider: "gemini", label: "Gemini 2.5 Flash" },
  { id: "gemini-2.5-pro", provider: "gemini", label: "Gemini 2.5 Pro" },
  { id: "gpt-4.1", provider: "openai", label: "GPT-4.1" },
  { id: "gpt-4.1-mini", provider: "openai", label: "GPT-4.1 mini" },
  { id: "gpt-4o", provider: "openai", label: "GPT-4o" },
  { id: "gpt-4o-mini", provider: "openai", label: "GPT-4o mini" }
]

export function providerForModel(model: string, models: PublicSettings["models"]): Provider {
  return models.find((item) => item.id === model)?.provider ?? (model.startsWith("gpt-") ? "openai" : "gemini")
}

const defaultModel: Record<Provider, string> = {
  gemini: "gemini-3.8-flash",
  openai: "gpt-4.1"
}

export function applyLocalSelection(settings: PublicSettings, patch: { keyId?: string | null; model?: string; modeId?: string }): PublicSettings {
  const next = { ...settings, keys: settings.keys.slice(), modes: settings.modes.slice() }
  if (patch.model?.trim()) {
    next.selectedModel = patch.model.trim()
    const provider = providerForModel(next.selectedModel, next.models)
    const selected = next.keys.find((item) => item.id === next.selectedKeyId)
    if (!selected || selected.provider !== provider) {
      next.selectedKeyId = next.keys.find((item) => item.provider === provider)?.id ?? null
    }
    next.provider = provider
  }
  if (patch.keyId !== undefined) {
    const key = next.keys.find((item) => item.id === patch.keyId)
    next.selectedKeyId = key?.id ?? null
    if (key && providerForModel(next.selectedModel, next.models) !== key.provider) {
      next.selectedModel = defaultModel[key.provider]
    }
    next.provider = providerForModel(next.selectedModel, next.models)
  }
  if (patch.modeId && next.modes.some((mode) => mode.id === patch.modeId)) next.selectedModeId = patch.modeId
  return next
}

export function emptySettings(): PublicSettings {
  return {
    keys: [],
    selectedKeyId: null,
    selectedModel: "gemini-3.8-flash",
    provider: "gemini",
    modes: [{ id: "general", name: "General", prompt: "", files: [], builtin: true }],
    selectedModeId: "general",
    models: MODEL_CHOICES
  }
}
