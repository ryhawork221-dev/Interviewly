import { useState } from "react"
import { Check, Plus, Trash2 } from "lucide-react"
import { Badge } from "../components/ui/badge"
import { Button } from "../components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card"
import { Input } from "../components/ui/input"
import type { Provider } from "../settings/types"
import type { useAppSettings } from "../settings/useAppSettings"
import { cn } from "../lib/utils"

type SettingsApi = ReturnType<typeof useAppSettings>

const groups: { provider: Provider; label: string }[] = [
  { provider: "gemini", label: "Gemini" },
  { provider: "openai", label: "OpenAI" }
]

const ModelsManager: React.FC<Pick<SettingsApi, "settings" | "select" | "addKey" | "removeKey">> = ({
  settings,
  select,
  addKey,
  removeKey
}) => {
  const [keyProvider, setKeyProvider] = useState<Provider>("gemini")
  const [keyName, setKeyName] = useState("")
  const [keyValue, setKeyValue] = useState("")
  const [customModel, setCustomModel] = useState("")
  const knownModel = settings.models.some((item) => item.id === settings.selectedModel)
  const activeKey = settings.keys.find((item) => item.id === settings.selectedKeyId)
  const modelLabel = settings.models.find((item) => item.id === settings.selectedModel)?.label ?? settings.selectedModel

  return (
    <div className="flex flex-col gap-4 px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight">Manage models</h1>
        <p className="text-sm text-white/55">
          <span className="text-white">{modelLabel}</span>
          <span> · {activeKey ? activeKey.name : "No API key"}</span>
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Model</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {groups.map((group) => (
              <div key={group.provider}>
                <p className="mb-2 text-xs text-white/40">{group.label}</p>
                <div className="flex flex-wrap gap-2">
                  {settings.models
                    .filter((item) => item.provider === group.provider)
                    .map((item) => {
                      const selected = item.id === settings.selectedModel
                      return (
                        <Button
                          key={item.id}
                          variant={selected ? "secondary" : "outline"}
                          aria-pressed={selected}
                          onClick={() => {
                            setCustomModel("")
                            void select({ model: item.id })
                          }}
                          className={cn("h-auto rounded-full px-3 py-1.5", selected && "border-[#3b82f6] bg-[#2563eb]/20 hover:bg-[#2563eb]/20")}
                        >
                          {selected && <Check className="h-3.5 w-3.5 text-[#60a5fa]" />}
                          {item.label}
                        </Button>
                      )
                    })}
                </div>
              </div>
            ))}
          <form
            className="mt-4 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const model = customModel.trim()
              if (!model) return
              void select({ model })
            }}
          >
            <Input
              value={customModel || (knownModel ? "" : settings.selectedModel)}
              onChange={(event) => setCustomModel(event.target.value)}
              placeholder="Custom model id"
              aria-label="Custom model id"
            />
            <Button type="submit" variant="secondary" disabled={!customModel.trim() && knownModel}>
              Use
            </Button>
          </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>API key</CardTitle>
          </CardHeader>
          <CardContent>
          {!activeKey && <p className="mt-2 text-sm text-amber-100/90">Add a key for this model.</p>}
          <div className="mt-3 flex flex-col gap-1.5">
            {settings.keys.length === 0 && <p className="text-sm text-white/40">No keys yet.</p>}
            {settings.keys.map((item) => {
              const selected = item.id === settings.selectedKeyId
              return (
                <div
                  key={item.id}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2 py-1.5",
                    selected ? "bg-[#2563eb]/15" : "hover:bg-white/5"
                  )}
                >
                  <Button
                    variant="ghost"
                    aria-pressed={selected}
                    onClick={() => void select({ keyId: item.id })}
                    className="h-auto min-w-0 flex-1 justify-start gap-2 px-0 font-normal hover:bg-transparent"
                  >
                    <span
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded-full",
                        selected ? "bg-[#3b82f6] text-white" : "border border-white/25"
                      )}
                    >
                      {selected && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 truncate text-sm">{item.name}</span>
                    <Badge className="shrink-0">{item.provider === "gemini" ? "Gemini" : "OpenAI"}</Badge>
                    <span className="ml-auto shrink-0 text-xs text-white/35">{item.hint}</span>
                  </Button>
                  <Button variant="destructive" size="icon" aria-label={`Remove ${item.name}`} onClick={() => void removeKey(item.id)} className="h-7 w-7">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )
            })}
          </div>
          <form
            className="mt-3 flex flex-col gap-2 border-t border-white/10 pt-3"
            onSubmit={(event) => {
              event.preventDefault()
              void addKey({ provider: keyProvider, name: keyName, key: keyValue }).then((saved) => {
                if (!saved) return
                setKeyName("")
                setKeyValue("")
              })
            }}
          >
            <div className="flex gap-1">
              {groups.map((group) => (
                <Button
                  key={group.provider}
                  variant="ghost"
                  size="sm"
                  aria-pressed={keyProvider === group.provider}
                  onClick={() => setKeyProvider(group.provider)}
                  className={cn("rounded-full", keyProvider === group.provider ? "bg-white/15 text-white hover:bg-white/15" : "text-white/45")}
                >
                  {group.label}
                </Button>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={keyName}
                onChange={(event) => setKeyName(event.target.value)}
                placeholder="Name"
                aria-label="Key name"
                className="w-28 shrink-0"
              />
              <Input
                value={keyValue}
                onChange={(event) => setKeyValue(event.target.value)}
                placeholder="API key"
                aria-label="API key"
                type="password"
                autoComplete="off"
              />
              <Button type="submit" variant="secondary" size="icon" disabled={!keyValue.trim()} aria-label="Add key">
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default ModelsManager
