import { useEffect, useState } from "react"
import { Minus, Square, X } from "lucide-react"
import logoUrl from "../../assets/icons/png/64x64.png"
import { Avatar, AvatarFallback, AvatarImage } from "../components/ui/avatar"
import { Button } from "../components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "../components/ui/dropdown-menu"
import { version as bundledVersion } from "../../package.json"
import type { DesktopUser, UpdateState } from "../types/electron"

export function BrandMark({ className = "h-7 w-7" }: { className?: string }) {
  return <img src={logoUrl} alt="" className={className} draggable={false} />
}

function RestoreIcon() {
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
      <rect x="3.2" y="0.6" width="8" height="8" fill="none" stroke="currentColor" strokeWidth="1" />
      <rect x="0.6" y="3.2" width="8" height="8" fill="#121316" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return (parts[0] ?? "?").slice(0, 2).toUpperCase()
}

function AccountMenu({ user }: { user: DesktopUser }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account" title={user.name} className="mr-3 h-8 w-8 rounded-md p-0 hover:bg-transparent">
          <Avatar>
            {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
            <AvatarFallback>{initials(user.name)}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="truncate">{user.name}</DropdownMenuLabel>
        <p className="truncate px-2 pb-1.5 text-xs text-white/50">{user.email}</p>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void window.electronAPI.signOut()}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function versionLabel(version: string): string {
  return version.startsWith("v") ? version : `v${version}`
}

function updateButtonLabel(update: UpdateState): string {
  const version = update.latestVersion ? versionLabel(update.latestVersion) : ""
  if (update.downloading && update.progress != null) {
    const progress = `${Math.round(update.progress)}%`
    return version ? `Downloading ${version} ${progress}` : `Downloading ${progress}`
  }
  if (update.downloaded) return version ? `Restart to update to ${version}` : "Restart to update"
  return version ? `Update to ${version}` : "Update available"
}

function UpdateButtonText({ update }: { update: UpdateState }) {
  const version = update.latestVersion ? versionLabel(update.latestVersion) : ""
  if (update.downloading && update.progress != null) {
    return (
      <span className="relative inline-flex items-center gap-1">
        <span>{version ? `Downloading ${version}` : "Downloading"}</span>
        <span className="inline-block w-[4.5ch] text-right tabular-nums">{Math.round(update.progress)}%</span>
      </span>
    )
  }
  return <span className="relative">{updateButtonLabel(update)}</span>
}

export function WindowTitleBar({ user }: { user?: DesktopUser | null }) {
  const [maximized, setMaximized] = useState(false)
  const [update, setUpdate] = useState<UpdateState | null>(null)

  useEffect(() => {
    const api = window.electronAPI
    if (!api?.windowIsMaximized) return
    void api.windowIsMaximized().then(setMaximized)
    return api.onWindowMaximized?.(setMaximized)
  }, [])

  useEffect(() => {
    const api = window.electronAPI
    if (!api?.getUpdateState) return
    void api.getUpdateState().then(setUpdate)
    return api.onUpdateState?.(setUpdate)
  }, [])

  const run = (action?: () => Promise<void>) => {
    void action?.()
  }

  const busy = !!update && (update.downloading || update.downloaded)
  const progress = update?.downloading ? Math.max(0, Math.min(100, update.progress ?? 0)) : null

  return (
    <div
      className="drag-region relative z-20 flex h-12 shrink-0 items-center bg-black/20 pl-4"
      onDoubleClick={(event) => {
        const target = event.target as HTMLElement
        if (target.closest("button")) return
        run(window.electronAPI?.windowToggleMaximize)
      }}
    >
      <div className="flex items-center gap-2.5">
        <BrandMark />
        <span className="flex items-baseline gap-2">
          <span className="text-base font-semibold tracking-tight text-white">Cuiz</span>
          <span className="text-[11px] font-medium text-white/40">
            {versionLabel(update?.currentVersion || bundledVersion)}
          </span>
        </span>
        {update?.available ? (
          <span className="no-drag ml-1 inline-flex">
            <Button
              size="sm"
              aria-label={updateButtonLabel(update)}
              title={update.error ?? (update.latestVersion ? `Install ${versionLabel(update.latestVersion)}` : "Install the latest version")}
              disabled={busy}
              onClick={() => {
                void window.electronAPI.installUpdate().then(setUpdate)
              }}
              className={`relative h-7 overflow-hidden rounded-full px-4 text-xs disabled:opacity-100 ${progress != null ? "bg-white/10 hover:bg-white/10" : "update-twinkle"}`}
            >
              {progress != null ? (
                <span className="absolute inset-y-0 left-0 bg-[#2f6fed]" style={{ width: `${progress}%` }} />
              ) : null}
              <UpdateButtonText update={update} />
            </Button>
          </span>
        ) : null}
      </div>
      <div className="no-drag absolute right-0 top-0 flex h-full items-center">
        {user ? <AccountMenu user={user} /> : null}
        <div className="flex h-full">
          <Button
            variant="ghost"
            aria-label="Minimize"
            title="Minimize"
            onClick={() => run(window.electronAPI?.windowMinimize)}
            className="h-full w-12 rounded-none text-white/70 hover:bg-white/10"
          >
            <Minus className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            aria-label={maximized ? "Restore" : "Maximize"}
            title={maximized ? "Restore" : "Maximize"}
            onClick={() => run(window.electronAPI?.windowToggleMaximize)}
            className="h-full w-12 rounded-none text-white/70 hover:bg-white/10"
          >
            {maximized ? <RestoreIcon /> : <Square className="h-3.5 w-3.5" />}
          </Button>
          <Button
            variant="ghost"
            aria-label="Close"
            title="Close"
            onClick={() => run(window.electronAPI?.windowClose)}
            className="h-full w-12 rounded-none text-white/70 hover:bg-[#e81123] hover:text-white"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}
