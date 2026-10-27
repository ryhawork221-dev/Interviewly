import { useState } from "react"
import { createPortal } from "react-dom"
import { Check, FileText } from "lucide-react"
import { Button } from "../ui/button"
import { useAppSettings } from "../../settings/useAppSettings"

function snippet(prompt: string) {
  return prompt.replace(/\s+/g, " ").trim()
}

const ModesPage: React.FC = () => {
  const { settings, select } = useAppSettings()
  const [fileTip, setFileTip] = useState<{ name: string; x: number; y: number } | null>(null)

  return (
    <div className="widget-scroll no-drag h-full overflow-y-auto px-3 py-2">
      <section className="mb-4">
        <h3 className="mb-1 text-[12px] font-medium text-white/45">Mode</h3>
        <div className="flex flex-col">
          {settings.modes.map((mode) => {
            const selected = mode.id === settings.selectedModeId
            const preview = snippet(mode.prompt)
            return (
              <Button
                key={mode.id}
                variant="ghost"
                onClick={() => void select({ modeId: mode.id })}
                className="h-auto w-full justify-start gap-2 rounded-lg px-1.5 py-2 text-left font-normal hover:bg-white/5"
              >
                <span className="shrink-0 text-[13px] font-medium text-white">{mode.name}</span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-white/40">{preview}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {mode.files.map((file) => (
                    <span
                      key={file.id}
                      className="flex h-4 w-4 items-center justify-center"
                      onMouseEnter={(event) => {
                        const box = event.currentTarget.getBoundingClientRect()
                        setFileTip({ name: file.name, x: box.left + box.width / 2, y: box.top })
                      }}
                      onMouseLeave={() => setFileTip((tip) => (tip?.name === file.name ? null : tip))}
                    >
                      <FileText className="h-3.5 w-3.5 text-white/70" />
                    </span>
                  ))}
                </span>
                {selected ? (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#3b82f6] text-white">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                ) : (
                  <span className="h-4 w-4 shrink-0" />
                )}
              </Button>
            )
          })}
        </div>
      </section>
      {fileTip &&
        createPortal(
          <span
            className="file-tip pointer-events-none fixed z-50 whitespace-nowrap rounded-md bg-[#2a2b31] px-1.5 py-0.5 text-[11px] text-white shadow-lg"
            style={{ left: fileTip.x, top: fileTip.y - 6 }}
          >
            {fileTip.name}
          </span>,
          document.body
        )}
    </div>
  )
}

export default ModesPage
