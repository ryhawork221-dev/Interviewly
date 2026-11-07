import { app, BrowserWindow } from "electron"
import { autoUpdater, type ProgressInfo, type UpdateInfo } from "electron-updater"

const CHECK_INTERVAL_MS = 30 * 60 * 1000
const MIN_CHECK_GAP_MS = 10 * 60 * 1000

// Downloads are published to the public cuiz repo. The source repo is private.
const UPDATE_FEED = {
  provider: "github" as const,
  owner: "richaxe",
  repo: "cuiz",
  releaseType: "release" as const
}

export interface UpdateState {
  currentVersion: string
  latestVersion: string | null
  available: boolean
  downloading: boolean
  downloaded: boolean
  progress: number | null
  error: string | null
}

let state: UpdateState = {
  currentVersion: "",
  latestVersion: null,
  available: false,
  downloading: false,
  downloaded: false,
  progress: null,
  error: null
}

let installWhenReady = false
let installing = false
let checking = false
let started = false
let lastCheckAt = 0

function currentState(): UpdateState {
  return { ...state, currentVersion: app.getVersion() }
}

function broadcast(): void {
  const snapshot = currentState()
  state = snapshot
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send("update-state", snapshot)
  }
}

function installDownloaded(): void {
  if (installing || !state.downloaded) return
  installing = true
  try {
    autoUpdater.quitAndInstall(true, true)
  } catch (error: unknown) {
    installing = false
    installWhenReady = false
    state = {
      ...currentState(),
      error: error instanceof Error ? error.message : "Could not install the update."
    }
    broadcast()
  }
}

export function getUpdateState(): UpdateState {
  return currentState()
}

export function requestInstall(): UpdateState {
  if (!app.isPackaged || !state.available) return currentState()
  installWhenReady = true
  if (state.downloaded) {
    installDownloaded()
    return currentState()
  }
  if (state.downloading) return currentState()

  state = { ...currentState(), downloading: true, progress: 0, error: null }
  broadcast()
  void autoUpdater.downloadUpdate().catch((error: unknown) => {
    installWhenReady = false
    state = {
      ...currentState(),
      downloading: false,
      error: error instanceof Error ? error.message : "Could not download the update."
    }
    broadcast()
  })
  return currentState()
}

function checkForUpdates(): void {
  if (!app.isPackaged || checking || state.downloading || state.downloaded) return
  const now = Date.now()
  if (now - lastCheckAt < MIN_CHECK_GAP_MS) return
  lastCheckAt = now
  checking = true
  void autoUpdater
    .checkForUpdates()
    .catch((error: unknown) => {
      console.error("Update check failed:", error instanceof Error ? error.message : error)
    })
    .finally(() => {
      checking = false
    })
}

export function initAutoUpdater(): void {
  if (started) return
  started = true
  state = currentState()
  if (!app.isPackaged) return

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.setFeedURL(UPDATE_FEED)

  autoUpdater.on("update-available", (info: UpdateInfo) => {
    state = {
      ...currentState(),
      latestVersion: info.version,
      available: true,
      error: null
    }
    broadcast()
  })

  autoUpdater.on("update-not-available", () => {
    if (state.downloaded) return
    state = {
      ...currentState(),
      latestVersion: null,
      available: false,
      downloading: false,
      progress: null,
      error: null
    }
    broadcast()
  })

  autoUpdater.on("download-progress", (progress: ProgressInfo) => {
    state = {
      ...currentState(),
      available: true,
      downloading: true,
      progress: progress.percent
    }
    broadcast()
  })

  autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
    state = {
      ...currentState(),
      latestVersion: info.version,
      available: true,
      downloading: false,
      downloaded: true,
      progress: 100,
      error: null
    }
    broadcast()
    if (installWhenReady) installDownloaded()
  })

  autoUpdater.on("error", (error: Error) => {
    console.error("Update error:", error.message)
    if (!state.available && !state.downloading) return
    installWhenReady = false
    state = {
      ...currentState(),
      downloading: false,
      error: error.message
    }
    broadcast()
  })

  checkForUpdates()
  setInterval(checkForUpdates, CHECK_INTERVAL_MS)
  app.on("browser-window-focus", () => {
    checkForUpdates()
  })
}
